import { emulationReport } from "../utils/emulation.js";
import { NAVIGATION_TIMEOUT_MS, StepTimeoutError, withTimeout } from "../utils/time.js";
import { normalizeTrailingSlash } from "../utils/url.js";
import { linkLocator } from "./find-link.js";
import { NavigationFallbackError, performAction, stepActions, withBrowserContext } from "./journey-actions.js";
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

// Performs `cfg`'s journey in the browser, viewport and emulation of a measured
// run, to tell whether each step can be performed, without measuring anything.
// Stops at the first failing step. `onStep` gets each step result as it ends.
export async function checkJourney({ cfg, viewport, emulation, headed = false, channel, executablePath, onProgress, onStep }) {
  const stepTimeoutMs = resolveStepTimeoutMs(cfg);
  return withBrowserContext(
    { cfg, viewport, emulation, headed, channel, executablePath, log: (message) => onProgress?.(message) },
    async ({ context, viewport: resolvedViewport, emulation: resolvedEmulation }) => {
      const page = await context.newPage();
      const result = await checkSteps({ cfg, page, stepTimeoutMs, onStep });
      const emulationResult = emulationReport(resolvedEmulation);
      return { ...result, viewport: resolvedViewport, ...(emulationResult && { emulation: emulationResult }) };
    }
  );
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
        i === 0 ? land(page, cfg.startUrl) : performStep(page, step),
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
  for (const action of stepActions(step)) {
    await checkAction(page, action);
  }
  await waitForIdle(page);
}

// Step 0: a measured run settles the landing page before the next step, so
// that a menu button has its script before it is clicked.
async function land(page, startUrl) {
  await checkAction(page, { action: "goto", url: startUrl });
  await waitForIdle(page);
}

// Performs `action` as a measured run does, without its fallbacks, then
// checks that it led where it should.
async function checkAction(page, action) {
  const urlBefore = page.url();
  let result;
  try {
    result = await performAction(page, action, { strict: true });
  } catch (error) {
    throw await actionFailure(page, action, error);
  }
  if (action.action === "goto" && page.url() === urlBefore) {
    throw new CheckFailure(CHECK_REASONS.noNavigation, `goto ${action.url}`);
  }
  if (action.action === "linkOrLocation") {
    await expectTarget(page, linkLabel(result.linkHref), action.absoluteUrl, urlBefore);
  }
}

const linkLabel = (href) => `link a[href="${href}"]`;

// What failed in `action`, for the report: the action and its selector or URL.
function actionLabel(action) {
  switch (action.action) {
    case "goto":
      return `goto ${action.url}`;
    case "click":
      return `click ${action.selector}`;
    case "waitForSelector":
      return `waitForSelector ${action.selector} (${action.state || "visible"})`;
    default:
      return null;
  }
}

// Why `action` threw `error`.
async function actionFailure(page, action, error) {
  if (error instanceof NavigationFallbackError) {
    return linkFailure(page, error);
  }
  const label = actionLabel(action);
  if (!label) {
    return new CheckFailure(CHECK_REASONS.actionFailed, firstLine(error));
  }
  const state = action.state || "visible";
  if (action.action === "click" || (action.action === "waitForSelector" && (state === "visible" || state === "attached"))) {
    return locatorFailure(page, action.selector, label, error);
  }
  return new CheckFailure(CHECK_REASONS.actionFailed, `${label}: ${firstLine(error)}`);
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

// A URL step that a measured run would only perform through a fallback.
async function linkFailure(page, error) {
  if (!error.href) {
    return new CheckFailure(CHECK_REASONS.fallbackNeeded, `no link to ${error.target}`);
  }
  const label = linkLabel(error.href);
  if (isInterceptedClick(error.cause)) {
    return new CheckFailure(CHECK_REASONS.clickIntercepted, label);
  }
  if (!(await linkLocator(page, error.href).isVisible().catch(() => false))) {
    return new CheckFailure(CHECK_REASONS.elementNotVisible, label);
  }
  return new CheckFailure(CHECK_REASONS.fallbackNeeded, `${label}: ${firstLine(error.cause)}`);
}

// A clicked link must lead to its target, give or take a hash or a trailing slash.
async function expectTarget(page, label, target, urlBefore) {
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
