// Device emulation of the browser context, on top of the viewport. The
// defaults make the desktop context EcoIndex measures with.
const DEFAULT_EMULATION = { deviceScaleFactor: 1, userAgent: null, isMobile: false, hasTouch: false };

function isDeviceScaleFactor(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function isUserAgent(value) {
  return typeof value === "string" && value.trim() !== "";
}

// "1.75" → 1.75; null when the value is not a positive decimal number.
export function parseDeviceScaleFactor(value) {
  if (!/^\d+(\.\d+)?$/.test(String(value).trim())) return null;
  const factor = Number(value);
  return isDeviceScaleFactor(factor) ? factor : null;
}

// Why the emulation keys of a journey are invalid, or null when they are valid.
export function emulationKeysError(cfg) {
  if (cfg.deviceScaleFactor !== undefined && !isDeviceScaleFactor(cfg.deviceScaleFactor)) {
    return "deviceScaleFactor must be a positive number.";
  }
  if (cfg.userAgent !== undefined && !isUserAgent(cfg.userAgent)) {
    return "userAgent must be a non-empty string.";
  }
  for (const key of ["isMobile", "hasTouch"]) {
    if (cfg[key] !== undefined && typeof cfg[key] !== "boolean") {
      return `${key} must be true or false.`;
    }
  }
  return null;
}

// The emulation of a run: `overrides`, from the CLI, over the journey's keys,
// over the defaults.
export function resolveEmulation(cfg, overrides = {}) {
  const emulation = {};
  for (const [key, defaultValue] of Object.entries(DEFAULT_EMULATION)) {
    emulation[key] = overrides[key] ?? cfg[key] ?? defaultValue;
  }
  return emulation;
}

export function isDefaultEmulation(emulation) {
  return Object.entries(DEFAULT_EMULATION).every(([key, value]) => emulation[key] === value);
}

// The browser context options of `emulation`: only the values that differ from
// the defaults, so that a default run opens the same context as before.
export function emulationContextOptions(emulation) {
  const options = {};
  for (const [key, defaultValue] of Object.entries(DEFAULT_EMULATION)) {
    if (emulation[key] !== defaultValue) options[key] = emulation[key];
  }
  return options;
}

// One line for the progress log, e.g. `device scale factor 1.75, mobile, touch, user agent "…"`.
export function describeEmulation(emulation) {
  const parts = [`device scale factor ${emulation.deviceScaleFactor}`];
  if (emulation.isMobile) parts.push("mobile");
  if (emulation.hasTouch) parts.push("touch");
  if (emulation.userAgent) parts.push(`user agent "${emulation.userAgent}"`);
  return parts.join(", ");
}

// The `emulation` key of a report, to spread into it; empty for the default
// emulation, which the reports leave out.
export function emulationReport(emulation) {
  if (isDefaultEmulation(emulation)) return {};
  return {
    emulation: {
      device_scale_factor: emulation.deviceScaleFactor,
      user_agent: emulation.userAgent,
      is_mobile: emulation.isMobile,
      has_touch: emulation.hasTouch,
    },
  };
}
