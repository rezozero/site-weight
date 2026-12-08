import { chromium } from "playwright";

import { describeEmulation, emulationContextOptions, isDefaultEmulation, resolveEmulation } from "../utils/emulation.js";
import { warnProgress } from "../utils/logger.js";
import { LINK_CLICK_TIMEOUT_MS, SELECTOR_TIMEOUT_MS } from "../utils/time.js";
import { collectVersions } from "../utils/versions.js";
import { DEFAULT_VIEWPORT } from "../utils/viewport.js";
import { findLink, linkLocator } from "./find-link.js";

// Launches the browser of a run, logs it, the viewport and the device emulation
// through `log`, opens a browser context with them and hands it to `use`.
// `viewport` and `emulation` come from the CLI and override the journey's.
// Without `channel` or `executablePath`, the browser is Playwright's bundled Chromium.
export async function withBrowserContext({ cfg, viewport, emulation, headed = false, channel, executablePath, log }, use) {
  const { width, height } = viewport ?? cfg.viewport ?? DEFAULT_VIEWPORT;
  const resolvedEmulation = resolveEmulation(cfg, emulation);
  const browser = await chromium.launch({ headless: !headed, channel, executablePath });
  try {
    const versions = collectVersions(browser, { channel, executablePath });
    log(`Browser ${versions.browser.name} ${versions.browser.version}, Playwright ${versions.playwright}`);
    log(`Viewport ${width}x${height}`);
    if (!isDefaultEmulation(resolvedEmulation)) {
      log(`Emulation: ${describeEmulation(resolvedEmulation)}`);
    }
    const context = await browser.newContext({
      viewport: { width, height },
      ...emulationContextOptions(resolvedEmulation),
    });
    return await use({ context, versions, viewport: { width, height }, emulation: resolvedEmulation });
  } finally {
    // Also on failure: a leftover headless Chromium keeps running otherwise.
    await browser.close();
  }
}

// The actions of a step: its `actions` list, or the step itself.
export function stepActions(step) {
  return Array.isArray(step.actions) && step.actions.length > 0 ? step.actions : [step];
}

// Thrown in strict mode when a URL step could only be performed by a fallback:
// `href` is the link that could not be clicked (and `cause` why), or null when
// no link leads to `target`.
export class NavigationFallbackError extends Error {
  constructor(target, href, cause) {
    super(href ? `Click failed for ${target}` : `No matching link for ${target}`, { cause });
    this.target = target;
    this.href = href;
  }
}

const NO_NAVIGATION = { linkMatch: "", navigationFallback: "", navigationTarget: "" };

// Performs one action of a step. A measured run falls back, on a URL step, to
// a forced click, then to window.location.href; with `strict`, --check throws a
// NavigationFallbackError instead. Returns what the reports record about it.
export async function performAction(page, action, { strict = false } = {}) {
  switch (action.action) {
    case "noop":
      return { action: "noop", ...NO_NAVIGATION };
    case "goto":
      await page.goto(action.url, { waitUntil: "domcontentloaded" });
      return { action: "goto", ...NO_NAVIGATION, navigationTarget: action.url || "" };
    case "click":
      await page.waitForSelector(action.selector, { state: "visible", timeout: SELECTOR_TIMEOUT_MS });
      // No timeout of its own: Playwright's default.
      await page.click(action.selector);
      return { action: "click", ...NO_NAVIGATION };
    case "waitForSelector":
      await page.waitForSelector(action.selector, { state: action.state || "visible", timeout: SELECTOR_TIMEOUT_MS });
      return { action: "waitForSelector", ...NO_NAVIGATION };
    case "linkOrLocation":
      return followLink(page, action, strict);
    default:
      throw new Error(`Unknown step.action: ${action.action}`);
  }
}

async function followLink(page, action, strict) {
  const target = action.absoluteUrl;
  const link = await findLink(page, action);
  if (link.match === "none" || !link.href) {
    if (strict) throw new NavigationFallbackError(target, null);
    warnProgress(`No matching link for ${target} (current page: ${page.url()}). Using window.location.href.`);
    return navigateByLocation(page, target);
  }

  const locator = linkLocator(page, link.href);
  try {
    // --check gives up on an unreachable link sooner than a measured run.
    await locator.scrollIntoViewIfNeeded(strict ? { timeout: LINK_CLICK_TIMEOUT_MS } : {});
    await locator.click({ timeout: LINK_CLICK_TIMEOUT_MS });
  } catch (error) {
    if (strict) throw new NavigationFallbackError(target, link.href, error);
    try {
      await locator.click({ force: true, timeout: LINK_CLICK_TIMEOUT_MS });
    } catch {
      warnProgress(`Click failed for ${target} (current page: ${page.url()}). Using window.location.href.`);
      return navigateByLocation(page, target);
    }
  }

  return {
    action: "click",
    linkMatch: link.match,
    linkHref: link.href,
    navigationFallback: "",
    navigationTarget: target || "",
  };
}

async function navigateByLocation(page, target) {
  await page.evaluate((url) => {
    window.location.href = url;
  }, target);
  return {
    action: "location",
    linkMatch: "none",
    navigationFallback: "window.location.href",
    navigationTarget: target || "",
  };
}
