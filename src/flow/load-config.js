import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { FORCE_ESM_PARAM, load, resolve } from "../utils/force-esm-hooks.js";
import { emulationKeysError } from "../utils/emulation.js";
import { warnProgress } from "../utils/logger.js";
import { isAbsoluteHttpUrl } from "../utils/url.js";
import { isViewport } from "../utils/viewport.js";

const JOURNEY_MODES = ["per_step", "cumulative"];

const DEFAULT_STEP_TIMEOUT_MS = 120000;

// The journey's `stepTimeoutMs`, validated, or the default.
export function resolveStepTimeoutMs(cfg) {
  const stepTimeoutMs = Number(cfg.stepTimeoutMs ?? DEFAULT_STEP_TIMEOUT_MS);
  if (!Number.isFinite(stepTimeoutMs) || stepTimeoutMs <= 0) {
    throw new Error("Invalid config: stepTimeoutMs must be a positive number of milliseconds.");
  }
  return stepTimeoutMs;
}

const COMMONJS_GLOBAL_ERROR = /\b(module|exports|require) is not defined\b/;

// journey.js is written as an ES module (`export default`), but Node reads a
// `.js` file as CommonJS when the user's package.json has no "type": "module".
// The hooks force the module format for this import only.
async function importJourneyModule(cfgPath) {
  registerHooks({ resolve, load });

  const esmUrl = pathToFileURL(cfgPath);
  esmUrl.searchParams.set(FORCE_ESM_PARAM, "");
  let esmModule;
  try {
    esmModule = await import(esmUrl.href);
  } catch (error) {
    if (!(error instanceof ReferenceError && COMMONJS_GLOBAL_ERROR.test(error.message))) {
      throw error;
    }
  }
  if (esmModule && "default" in esmModule) {
    return esmModule;
  }

  // A CommonJS config (`module.exports = ...`) has no default export once read
  // as ESM (or throws on `module`, depending on the Node version): load it the regular way.
  return import(pathToFileURL(cfgPath).href);
}

function normalizeUrlEntry(url, startUrl) {
  if (typeof url !== "string" || !url.trim()) {
    throw new Error("Invalid urls: each entry must be a non-empty string.");
  }
  if (isAbsoluteHttpUrl(url)) {
    const parsed = new URL(url);
    const relativeUrl = `${parsed.pathname}${parsed.search}${parsed.hash}` || "/";
    return { absoluteUrl: url, relativeUrl };
  }
  if (!startUrl) {
    throw new Error("Invalid urls: relative entries require startUrl.");
  }
  const absoluteUrl = new URL(url, startUrl).toString();
  return { absoluteUrl, relativeUrl: url };
}

function isNonNegativeNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function normalizeConfig(rawCfg) {
  if (!rawCfg || typeof rawCfg !== "object") {
    throw new Error("Invalid config: expected an object export from journey.js.");
  }
  if (rawCfg.settle?.pauseMs !== undefined && !isNonNegativeNumber(rawCfg.settle.pauseMs)) {
    throw new Error("Invalid config: settle.pauseMs must be a number of milliseconds, 0 or more.");
  }
  if (rawCfg.viewport !== undefined && !isViewport(rawCfg.viewport)) {
    throw new Error("Invalid config: viewport must be { width, height }, in whole pixels.");
  }
  const emulationError = emulationKeysError(rawCfg);
  if (emulationError) {
    throw new Error(`Invalid config: ${emulationError}`);
  }

  const steps = Array.isArray(rawCfg.steps) ? rawCfg.steps : [];
  if (steps.length > 0) {
    if (!isAbsoluteHttpUrl(rawCfg.startUrl)) {
      throw new Error("Invalid config: steps require startUrl, an absolute http(s) URL.");
    }
    // Step 0 is the landing on startUrl: run-journey.js never runs its actions.
    const first = steps[0] || {};
    const firstHasActions = Array.isArray(first.actions) ? first.actions.length > 0 : false;
    if (firstHasActions || (first.action && first.action !== "noop")) {
      warnProgress("The first step measures the landing on startUrl: its action(s) are not run.");
    }
    return { ...rawCfg, steps, usesUrls: false };
  }

  const urls = Array.isArray(rawCfg.urls) ? rawCfg.urls : [];
  if (urls.length === 0) {
    throw new Error("Invalid config: provide non-empty steps or urls.");
  }
  if (!rawCfg.startUrl) {
    for (const url of urls) {
      if (!isAbsoluteHttpUrl(url)) {
        throw new Error("Invalid urls: relative entries require startUrl.");
      }
    }
  }

  const normalizedUrls = urls.map((url) => normalizeUrlEntry(url, rawCfg.startUrl));
  const startUrl = normalizedUrls[0].absoluteUrl;
  const mappedSteps = normalizedUrls.map((entry) => ({
    name: entry.absoluteUrl,
    action: "linkOrLocation",
    absoluteUrl: entry.absoluteUrl,
    relativeUrl: entry.relativeUrl,
  }));

  return {
    ...rawCfg,
    startUrl,
    steps: mappedSteps,
    usesUrls: true,
  };
}

export async function loadConfig(inputArg) {
  if (!inputArg) {
    throw new Error("Usage: site-weight <path-to-journey.js|folder>");
  }

  const resolvedPath = path.resolve(process.cwd(), inputArg);
  let cfgPath = resolvedPath;
  let stats;

  try {
    stats = fs.statSync(resolvedPath);
  } catch {
    throw new Error(`Missing journey config: ${resolvedPath}`);
  }

  if (stats.isDirectory()) {
    cfgPath = path.join(resolvedPath, "journey.js");
  } else if (!stats.isFile()) {
    throw new Error(`Invalid journey path: ${resolvedPath}`);
  }

  if (!fs.existsSync(cfgPath)) {
    throw new Error(`Missing journey config: ${cfgPath}`);
  }

  const cfgModule = await importJourneyModule(cfgPath);
  const cfg = normalizeConfig(cfgModule?.default);
  if (cfg.mode !== undefined && !JOURNEY_MODES.includes(cfg.mode)) {
    throw new Error(`Invalid config: mode must be one of ${JOURNEY_MODES.join(", ")}.`);
  }
  return { cfg, cfgPath };
}
