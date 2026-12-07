import { chromium } from "playwright";

import {
  LINK_CLICK_TIMEOUT_MS,
  NAVIGATION_TIMEOUT_MS,
  SELECTOR_TIMEOUT_MS,
  StepTimeoutError,
  withTimeout,
} from "../utils/time.js";
import { normalizeTrailingSlash } from "../utils/url.js";
import { collectVersions } from "../utils/versions.js";
import { DEFAULT_VIEWPORT } from "../utils/viewport.js";
import { findLink, linkLocator } from "./find-link.js";
import { resolveStepTimeoutMs } from "./load-config.js";

// No settle pause and no scroll: only lets the page finish what the step started.
const IDLE_TIMEOUT_MS = 5000;

// Why a step fails. README.md documents each one: they are part of the --json output.
const CHECK_REASONS = {
  selectorNotFound: "selector not found",
  elementNotVisible: "element not visible",
  clickIntercepted: "click intercepted",
  noNavigation: "no navigation",
  fallbackNeeded: "fallback needed",
  unexpectedUrl: "unexpected url",
  actionFailed: "action failed",
  timeout: "timeout",
};

class CheckFailure extends Error {
  constructor(reason, detail) {
    super(`${reason}: ${detail}`);
    this.reason = reason;
    this.detail = detail;
  }
}

const firstLine = (error) => String(error?.message || error).split("\n")[0];
const isInterceptedClick = (error) => /intercepts pointer events/.test(error?.message || "");

// A URL without its hash and its trailing slash, which do not make another page.
function pageKey(url) {
  const parsed = new URL(url);
  parsed.hash = "";
  return normalizeTrailingSlash(parsed.href);
}

// Lets the page finish what the step started, as a measured run settles it.
function waitForIdle(page) {
  return page.waitForLoadState("networkidle", { timeout: IDLE_TIMEOUT_MS }).catch(() => {});
}

// Performs `cfg`'s journey in the browser and viewport of a measured run, to
// tell whether each step can be performed, without measuring anything.
// Stops at the first failing step. `onStep` gets each step result as it ends.
export async function checkJourney({ cfg, viewport, headed = false, channel, executablePath, onProgress, onStep }) {
  const stepTimeoutMs = resolveStepTimeoutMs(cfg);
  const resolvedViewport = viewport ?? cfg.viewport ?? DEFAULT_VIEWPORT;
  const browser = await chromium.launch({ headless: !headed, channel, executablePath });
  try {
    const versions = collectVersions(browser, { channel, executablePath });
    onProgress?.(`Browser ${versions.browser.name} ${versions.browser.version}, Playwright ${versions.playwright}`);
    onProgress?.(`Viewport ${resolvedViewport.width}x${resolvedViewport.height}`);
    const context = await browser.newContext({
      viewport: { width: resolvedViewport.width, height: resolvedViewport.height },
    });
    const page = await context.newPage();
    const result = await checkSteps({ cfg, page, stepTimeoutMs, onStep });
    return { ...result, viewport: { width: resolvedViewport.width, height: resolvedViewport.height } };
  } finally {
    // Also on failure: a leftover headless Chromium keeps running otherwise.
    await browser.close();
  }
}

async function checkSteps({ cfg, page, stepTimeoutMs, onStep }) {
  const steps = cfg.steps || [];
  const results = [];
  const warnings = [];
  // Page reached -> first step that navigated to it. The landing page is left
  // out: coming back to it ends many journeys.
  const reachedBy = new Map();
  let landingKey = null;

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    const name = step?.name || (i === 0 ? "Start" : `Step ${i}`);
    const urlBefore = page.url();
    let failure = null;
    try {
      await withTimeout(
        // Step 0 is the landing on startUrl: its own actions are never run.
        i === 0 ? land(page, cfg.startUrl, urlBefore) : performStep(page, step),
        stepTimeoutMs,
        `step ${i} took more than ${stepTimeoutMs} ms`
      );
    } catch (error) {
      if (error instanceof CheckFailure) {
        failure = error;
      } else if (error instanceof StepTimeoutError) {
        failure = new CheckFailure(CHECK_REASONS.timeout, error.message);
      } else {
        failure = new CheckFailure(CHECK_REASONS.actionFailed, firstLine(error));
      }
    }

    const url = page.url();
    const result = {
      index: i,
      name,
      status: failure ? "failed" : "ok",
      url,
      reason: failure?.reason ?? null,
      detail: failure?.detail ?? null,
    };
    results.push(result);
    onStep?.(result);
    if (failure) break;

    const key = pageKey(url);
    if (i === 0) {
      landingKey = key;
    } else if (key !== pageKey(urlBefore) && key !== landingKey) {
      if (reachedBy.has(key)) {
        warnings.push({ type: "duplicate url", url, steps: [reachedBy.get(key), i] });
      } else {
        reachedBy.set(key, i);
      }
    }
  }

  return {
    ok: results.length === steps.length && results.every((result) => result.status === "ok"),
    name: cfg.name || "journey",
    step_count: steps.length,
    steps: results,
    warnings,
  };
}

async function performStep(page, step) {
  const actions = Array.isArray(step.actions) && step.actions.length > 0 ? step.actions : [step];
  for (const action of actions) {
    await performAction(page, action);
  }
  await waitForIdle(page);
}

// Step 0: a measured run settles the landing page before the next step, so
// that a menu button has its script before it is clicked.
async function land(page, startUrl, urlBefore) {
  await gotoOrFail(page, startUrl, urlBefore);
  await waitForIdle(page);
}

async function performAction(page, action) {
  const urlBefore = page.url();
  switch (action.action) {
    case "noop":
      return;
    case "goto":
      return gotoOrFail(page, action.url, urlBefore);
    case "click":
      return clickSelector(page, action.selector);
    case "waitForSelector":
      return waitForSelector(page, action.selector, action.state || "visible");
    case "linkOrLocation":
      return followLink(page, action, urlBefore);
    default:
      throw new CheckFailure(CHECK_REASONS.actionFailed, `Unknown step.action: ${action.action}`);
  }
}

async function gotoOrFail(page, url, urlBefore) {
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
  } catch (error) {
    throw new CheckFailure(CHECK_REASONS.actionFailed, `goto ${url}: ${firstLine(error)}`);
  }
  if (page.url() === urlBefore) {
    throw new CheckFailure(CHECK_REASONS.noNavigation, `goto ${url}`);
  }
}

// Why `selector` could not be waited for or clicked.
async function locatorFailure(page, selector, label, error) {
  if (isInterceptedClick(error)) {
    return new CheckFailure(CHECK_REASONS.clickIntercepted, label);
  }
  const locator = page.locator(selector);
  const count = await locator.count().catch(() => 0);
  if (count === 0) {
    return new CheckFailure(CHECK_REASONS.selectorNotFound, label);
  }
  if (!(await locator.first().isVisible().catch(() => false))) {
    return new CheckFailure(CHECK_REASONS.elementNotVisible, label);
  }
  return new CheckFailure(CHECK_REASONS.actionFailed, `${label}: ${firstLine(error)}`);
}

async function clickSelector(page, selector) {
  const label = `click ${selector}`;
  try {
    await page.waitForSelector(selector, { state: "visible", timeout: SELECTOR_TIMEOUT_MS });
    // No timeout of its own, as in a measured run: Playwright's default.
    await page.click(selector);
  } catch (error) {
    throw await locatorFailure(page, selector, label, error);
  }
}

async function waitForSelector(page, selector, state) {
  const label = `waitForSelector ${selector} (${state})`;
  try {
    await page.waitForSelector(selector, { state, timeout: SELECTOR_TIMEOUT_MS });
  } catch (error) {
    if (state === "visible" || state === "attached") {
      throw await locatorFailure(page, selector, label, error);
    }
    throw new CheckFailure(CHECK_REASONS.actionFailed, `${label}: ${firstLine(error)}`);
  }
}

// A URL step: a measured run clicks the matching link and falls back to a
// forced click, then to window.location.href. Here, needing a fallback fails.
async function followLink(page, step, urlBefore) {
  const target = step.absoluteUrl;
  const link = await findLink(page, step);
  if (link.match === "none" || !link.href) {
    throw new CheckFailure(CHECK_REASONS.fallbackNeeded, `no link to ${target}`);
  }

  const label = `link a[href="${link.href}"]`;
  const locator = linkLocator(page, link.href);
  try {
    await locator.scrollIntoViewIfNeeded({ timeout: LINK_CLICK_TIMEOUT_MS });
    await locator.click({ timeout: LINK_CLICK_TIMEOUT_MS });
  } catch (error) {
    if (isInterceptedClick(error)) {
      throw new CheckFailure(CHECK_REASONS.clickIntercepted, label);
    }
    if (!(await locator.isVisible().catch(() => false))) {
      throw new CheckFailure(CHECK_REASONS.elementNotVisible, label);
    }
    throw new CheckFailure(CHECK_REASONS.fallbackNeeded, `${label}: ${firstLine(error)}`);
  }

  const targetKey = pageKey(target);
  const reached = await page
    .waitForURL((url) => pageKey(url.href) === targetKey, { timeout: NAVIGATION_TIMEOUT_MS })
    .then(() => true, () => false);
  if (reached) return;
  if (page.url() === urlBefore) {
    throw new CheckFailure(CHECK_REASONS.noNavigation, `${label}, expected ${target}`);
  }
  throw new CheckFailure(CHECK_REASONS.unexpectedUrl, `${label}, expected ${target}`);
}
