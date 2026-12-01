import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// site-weight's own version, from the package.json shipped with it.
const SITE_WEIGHT_VERSION = JSON.parse(
  fs.readFileSync(new URL("../../package.json", import.meta.url), "utf-8")
).version;

// The versions that produce a run: site-weight, the Playwright copy actually
// loaded (a peer dependency, so the caller's), and the launched browser with
// the channel or executable it was launched from.
export function collectVersions(browser, { channel, executablePath }) {
  return {
    site_weight: SITE_WEIGHT_VERSION,
    playwright: require("playwright/package.json").version,
    browser: {
      name: browser.browserType().name(),
      version: browser.version(),
      channel: channel ?? null,
      executable_path: executablePath ?? null,
    },
  };
}
