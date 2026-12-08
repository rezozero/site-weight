# Site Weight Journey Runner

This project measures the network weight of a user journey through a website and scores it with EcoIndex.

EcoIndex scores one page loaded on its own, as a first visit. A visitor who goes through several pages does not download everything again on each one: the browser cache keeps the shared files, and a site that navigates client-side (Nuxt, Next…) only fetches the content of the next page. This tool replays a journey in one browser and measures what each page view downloads. The first page is measured with the parameters of EcoIndex; [METHODOLOGY.md](METHODOLOGY.md) lists them, and every difference with an EcoIndex result.

Goals:
- Reproduce a realistic user journey with configurable actions (clicks, waits, multi-action steps).
- Measure request count and transfer sizes per step within a controlled time window.
- Compute EcoIndex the way the reference implementation does, per step and for the whole journey.
- Provide two CSV outputs, a human-friendly summary and a technical report, plus a JSON file with per-request details.
- Stay compatible with SPA navigation (URL changes, late async calls, prefetch behavior).

This repo contains a small Playwright-based CLI that measures network weight for a user journey. It executes a journey described in a `journey.js` file you provide.

## Install

Node 22.15 or later (any maintained LTS). Run it without installing:

```bash
npx @rezo-zero/site-weight ./journey.js
```

Or add it to a project, which also exposes the shorter `site-weight` command:

```bash
npm install --save-dev @rezo-zero/site-weight
npx site-weight ./journey.js
```

Always use the scoped name `@rezo-zero/site-weight` when the package is not installed: `npx site-weight` alone would look for an unrelated, unscoped `site-weight` package on npm.

Playwright is a peer dependency (`>=1.50 <2`): site-weight runs with the Playwright your project already uses, so tools built on it share one Playwright and one Chromium download. npm 7 and later install a matching Playwright by themselves when the project has none, `npx` included. pnpm and Yarn do not install peer dependencies: add Playwright yourself.

```bash
pnpm add --save-dev @rezo-zero/site-weight playwright
```

Playwright needs a Chromium build the first time: `npx playwright install chromium`. To measure with another Chromium-based browser instead, see `--channel` and `--executable-path` below.

To work on this repository, use pnpm:

```bash
pnpm install
pnpm exec playwright install chromium
pnpm journey   # runs journey.sample.js
```

## Usage

Pass either a folder (the CLI will look for `journey.js` inside it) or a direct path to a `journey.js` file.

```bash
npx @rezo-zero/site-weight ./journey.js
```

```bash
npx @rezo-zero/site-weight ./example.com/
```

| Option | Effect |
| --- | --- |
| `--out <dir>` | Writes the run folders into `<dir>` instead of `<journey-folder>/reports/`. |
| `--check` | Validates the journey without measuring it: see [Checking a journey](#checking-a-journey). |
| `--json` | With `--check`, prints the result as JSON on stdout. |
| `--viewport <WxH>` | Browser viewport, e.g. `1920x1080`. Overrides the journey's `viewport`. |
| `--device-scale-factor <n>` | Device pixel ratio, e.g. `1.75`. Overrides the journey's `deviceScaleFactor`. |
| `--user-agent <ua>` | User agent the browser sends. Overrides the journey's `userAgent`. |
| `--mobile` | Emulates a mobile device with a touch screen: sets `isMobile` and `hasTouch`. |
| `--headed` | Shows the browser window, to watch or debug a journey. |
| `--channel <name>` | Measures with a browser installed on the machine, by its Playwright [channel](https://playwright.dev/docs/browsers#google-chrome--microsoft-edge): `chrome`, `chrome-beta`, `msedge`… |
| `--executable-path <path>` | Measures with the given Chromium-based browser binary: a file path, relative to the current folder or absolute, not a command looked up in the `PATH`. |
| `-h`, `--help` | Prints the usage. |

The default viewport is 1920×1080, the window size EcoIndex measures with. With another viewport, the scores are no longer comparable with EcoIndex results.

### Mobile emulation

A phone is more than a window size. Four journey keys, or their CLI options, emulate one:

| Key | Default | Effect |
| --- | --- | --- |
| `deviceScaleFactor` | `1` | Device pixel ratio: a page may load other image sizes (`srcset`, `image-set()`). `--device-scale-factor` overrides it. |
| `userAgent` | the browser's | User agent sent with every request and read by scripts: a server may send other markup or files to a mobile user agent. `--user-agent` overrides it. |
| `isMobile` | `false` | Applies the page's meta viewport, as a mobile browser does: a page without one is laid out 980 px wide. `--mobile` sets it. |
| `hasTouch` | `false` | Touch screen: `(pointer: coarse)` and `(hover: none)` media queries match. `--mobile` sets it. |

Without them, the browser is a desktop one, as EcoIndex measures with. To measure as Lighthouse's mobile emulation does (a Moto G Power):

```bash
npx @rezo-zero/site-weight ./journey.js --viewport 412x823 --device-scale-factor 1.75 --mobile \
  --user-agent "<Lighthouse's mobile user agent>"
```

Lighthouse's mobile user agent changes with its versions: copy it from `lighthouse/core/config/constants.js` for the version to match. The browser derives its client hints from `userAgent` and `isMobile` together: `Sec-CH-UA-Mobile: ?1` is sent only when both are set, and `Sec-CH-UA` keeps the name and version of the browser that runs the journey. `--mobile` cannot turn off a journey's `isMobile` or `hasTouch`: remove the key from the journey instead. A link may sit behind a closed menu button on a phone: run `--check` with the same options first (see [Checking a journey](#checking-a-journey)). EcoIndex has no mobile measurement: a score measured with mobile emulation is not comparable with an EcoIndex result.

### Browser

By default, the journey runs in the Chromium build bundled with Playwright. `--channel` and `--executable-path` launch another Chromium-based browser; they exclude each other, and giving both is a usage error. A wrapper that cannot change the command line can set them through the environment instead:

| Variable | Same as |
| --- | --- |
| `SITE_WEIGHT_CHANNEL` | `--channel` |
| `SITE_WEIGHT_EXECUTABLE_PATH` | `--executable-path` |

When either option is on the command line, both variables are ignored. Setting both variables is a usage error too.

```bash
SITE_WEIGHT_CHANNEL=chrome npx @rezo-zero/site-weight ./journey.js
```

Each run records the browser it used (see [Output](#output)).

## Journey Config (journey.js)

Export a default object. Use `steps` for detailed journeys. If `steps` is empty or missing, the script uses `urls` instead.

With `steps`, `startUrl` is required and must be an absolute `http(s)` URL. The first step measures the landing on `startUrl`: its `action` or `actions` are not run (a warning says so), so keep it as `noop`.

`journey.js` is always loaded as an ES module, whatever the `type` field of your `package.json` says. A CommonJS `module.exports = { ... }` also works. The local `.js` files it imports follow the same rule: ES module syntax loads as an ES module, anything else as CommonJS.

Each step runs its action(s), then settles: a first settle pass, a pause, the scroll, and a second settle pass. These keys tune it:

| Key | Default | Effect |
| --- | --- | --- |
| `settle.waitUntil` | `"networkidle"` | Load state awaited by each settle pass; `"networkidle"` gives up after 5 s. |
| `settle.extraMs` | `1000` | Fixed wait at the end of each settle pass. |
| `settle.pauseMs` | `1000` | Pause between the two passes, for requests that start once the network is idle (hydration, lazy widgets). `0` skips it. |
| `scroll.enabled` | `true` | Scrolls down to the bottom after the pause, like EcoIndex, so that lazy-loaded content is counted. `false` turns it off. |
| `scroll.mode` | `"page"` | `"page"` scrolls the window; `"selector"` scrolls the element matched by `scroll.selector`, for sites that scroll inside a container. |
| `scroll.selector` | none | Scrollable element used by `mode: "selector"`. When no element matches, nothing scrolls. |
| `scroll.stepPx` | `800` | Distance of each scroll step, in pixels. |
| `scroll.pauseMs` | `250` | Wait after each scroll step, before waiting (up to 2 s) for the network to go idle. |
| `scroll.maxMs` | `30000` | Maximum scroll time. Scrolling stops earlier at the bottom of the page or element; when the time runs out first, a warning says the content further down may not be counted. |
| `scroll.backToTop` | `false` | Scrolls back to the top once done. |
| `viewport` | `{ width: 1920, height: 1080 }` | Browser viewport. `--viewport` overrides it. |
| `deviceScaleFactor`, `userAgent`, `isMobile`, `hasTouch` | desktop | Mobile emulation: see [Mobile emulation](#mobile-emulation). |

### Actions

A step runs its `action` (or each entry of `actions`), with these keys:

| `action` | Keys | Effect |
| --- | --- | --- |
| `noop` | none | Does nothing: the step only settles and measures. |
| `click` | `selector` | Waits up to 15 s for the element to be visible, then clicks it. |
| `waitForSelector` | `selector`, `state` (default `"visible"`) | Waits up to 15 s for the element to reach `state`: `"attached"`, `"detached"`, `"visible"` or `"hidden"`. |
| `goto` | `url` | Loads `url`, an absolute URL, as a full page load (waits for `domcontentloaded`). |

An unknown `action` is reported as a failed action (see [Failed steps and timeout](#failed-steps-and-timeout)).

### Full steps example

```js
export default {
  name: "Example journey",
  startUrl: "https://www.example.com/",
  mode: "per_step",
  settle: {
    waitUntil: "networkidle",
    extraMs: 1200,
  },
  scroll: {
    enabled: true,
    mode: "page",
    stepPx: 800,
    pauseMs: 250,
    maxMs: 30000,
    backToTop: false,
  },
  steps: [
    {
      name: "Home (SSR)",
      action: "noop",
    },
    {
      name: "Go to the programme",
      action: "click",
      selector: "a[href*='programmation'], a[href*='spectacles']",
    },
    {
      name: "Open a show page",
      action: "click",
      selector: "main a[href*='spectacle'], main a[href*='spectacles']",
    },
  ],
};
```

### Measurement mode

`mode` sets what the transferred size, the request count and the EcoIndex of a step cover:

- `"per_step"` (default): only the requests started during the step.
- `"cumulative"`: the requests of every step since the start of the journey, up to this one (the sum of the step windows). The EcoIndex then uses these totals with the DOM of the current page.

Any other value is rejected. The decompressed size is reported both ways in every mode: per step and as a running total.

### Failed steps and timeout

When an action fails (selector not found, click refused…), the journey goes on and the step reports the failure in the `error` / `erreur` column of both CSV files and in `requests_<runId>.json`.

`stepTimeoutMs` (default `120000`, in milliseconds) bounds each step, from its first action to the end of its measurement. When a step goes over it, the journey stops: the reports contain the steps measured so far plus the timed-out step (name, URL and error only), and the CLI exits with code 1.

The first step is the exception. There, `stepTimeoutMs` bounds the landing on `startUrl` and its settling, not the measurement that follows. When the landing goes over it, the run fails with an error, writes no report and exits with code 1.

```js
export default {
  startUrl: "https://www.example.com/",
  stepTimeoutMs: 60000,
  steps: [/* ... */],
};
```

### Simple urls example

`urls` can contain absolute or relative URLs, and each URL becomes a step named after the URL. The first URL is the landing page: it is loaded directly and measured as the first step. For each following URL, the script tries to click a link whose `href` matches the target URL (absolute match first, then relative, with a trailing slash tolerance). If no link is found, or the click fails, it falls back to `window.location.href` and logs a warning. In this mode, the journey starts on the first URL: `startUrl` only serves as the base of relative URLs, and is required when there are any.

```js
export default {
  name: "Simple journey",
  urls: [
    "https://www.example.com/",
    "https://www.example.com/programme/",
  ],
};
```

### Multi-actions step example

Use `actions` to run multiple actions in a single step. Actions run in order, with no settle between them; settle happens once at the end of the step. The report `action` field concatenates the action names (e.g. `click>click`) and `page_url` captures the final URL after the step finishes.

```js
export default {
  name: "Example journey",
  startUrl: "https://www.example.com/",
  steps: [
    {
      name: "Go to the programme",
      actions: [
        {
          action: "click",
          selector: "button[aria-controls='menu-id-api-menus-25']",
        },
        {
          action: "click",
          selector: "a[href='/programme/saison-25-26']",
        },
      ],
    },
  ],
};
```

## Checking a journey

A measured run goes on after a step it cannot perform, and the reports only show it afterwards. `--check` performs the journey first, to validate it: a valid journey checks in seconds, and a step that fails takes up to the wait of its action, 15 s for a selector.

```bash
npx @rezo-zero/site-weight ./journey.js --check
```

It uses the browser, the viewport and the mobile emulation of a measured run (`--viewport`, the emulation options, `--channel`, `--executable-path` and `--headed` apply; `--headed` shows where it fails) and performs each step's actions with the same waits, but captures no request, makes no settle pause, does not scroll and writes no report: `--out` is a usage error. After each step, the landing on `startUrl` included, it waits for the network to go idle, 5 s at most. `stepTimeoutMs` still bounds each step.

It stops at the first step that fails, and prints one line per step, then a summary:

```
Step 0 ok "Home" https://www.example.com/
Step 1 failed "Go to the programme" https://www.example.com/ - element not visible (click a[href*='programmation'])
Check failed at step 1: element not visible
```

The CLI exits with code 0 when every step passes, 1 otherwise (as for any other error), so a wrapper can refuse to measure a broken journey.

A step fails for one of these reasons:

| Reason | When |
| --- | --- |
| `selector not found` | No element matches the selector of a `click` or a `waitForSelector`. |
| `element not visible` | The element exists but is not visible at the journey's viewport and emulation: inside a closed menu, a collapsed accordion… For a URL step, the matching link is hidden. |
| `click intercepted` | Another element covers the element to click. |
| `no navigation` | A URL step or a `goto` leaves the URL unchanged. A `click` may stay on the same URL: opening a menu is a valid step. |
| `fallback needed` | A URL step has no matching link, or its click fails otherwise: a measured run would use a forced click or `window.location.href`. |
| `unexpected url` | The click of a URL step lands on another URL than the step's (redirect, script). |
| `action failed` | Any other error: unknown `action`, page that does not load, `waitForSelector` with `state: "hidden"` or `"detached"` that times out. |
| `timeout` | The step took more than `stepTimeoutMs`. |

Steps do not declare the page they expect: each line shows the URL reached, to compare with the one the next step needs. `--check` also warns when a step that changed the URL reaches a page an earlier step already reached (the `#hash` and a trailing slash aside; coming back to the landing page does not count): a selector may match another link than intended. A warning does not fail the check.

`--check --json` prints the result as a single JSON object on stdout; the progress lines go to stderr. An error before the first step (invalid journey, browser that does not launch) prints no JSON: the message goes to stderr and the CLI exits with code 1.

```json
{
  "ok": false,
  "name": "Example journey",
  "step_count": 3,
  "steps": [
    { "index": 0, "name": "Home", "status": "ok", "url": "https://www.example.com/", "reason": null, "detail": null },
    {
      "index": 1,
      "name": "Go to the programme",
      "status": "failed",
      "url": "https://www.example.com/",
      "reason": "element not visible",
      "detail": "click a[href*='programmation']"
    }
  ],
  "warnings": [],
  "viewport": { "width": 1920, "height": 1080 }
}
```

- `ok`: `true` when every step passed.
- `step_count`: the number of steps in the journey; `steps` stops at the failed one.
- `steps[].url`: the URL after the step, or where it failed.
- `steps[].reason`: one of the reasons above, `null` for a step that passed; `detail` names the action and the selector or link.
- `warnings[]`: `{ "type": "duplicate url", "url": "…", "steps": [2, 4] }`, the first step that reached the URL and the one that reached it again.
- `emulation`: only with a [mobile emulation](#mobile-emulation), as in `requests_<runId>.json` (see [Output](#output)).

## Output

Each run writes its reports to its own folder, `<journey-folder>/reports/<runId>/`, or `<dir>/<runId>/` with `--out <dir>`. The run id is the local date and time of the run followed by the journey `name` as a slug, e.g. `2026-11-18_15-17-32_example-journey`: run folders sort chronologically. Two runs started in the same second get a `-2`, `-3`… suffix. Add `reports/` to your `.gitignore`. `request_count` counts the requests started during a step, except `data:`, `blob:`, `about:` and WebSocket (`ws:`, `wss:`) URLs; a request started between two steps counts in the next one. `window_duration_ms` reports the length of the step window. Each row also includes `page_url`, the current page URL after the step finishes. Sizes are in kB of 1000 bytes, the unit of EcoIndex, and EcoIndex scores are whole numbers, rounded as EcoIndex does before grading them. The last two columns, `ecoindex_ges_gco2e` (`GES (gCO2e)`) and `ecoindex_water_cl` (`eau (cl)`), give the greenhouse gas emissions and the water consumption of the page view, derived from its EcoIndex score with the EcoIndex formulas (`2 + 2 × (50 − score) / 100` gCO2e, `3 + 3 × (50 − score) / 100` cl): they are not measured. Four files are produced: `<runId>.csv` (human-friendly), `technical_<runId>.csv` (full technical report), `requests_<runId>.json` (every request observed, per step) and `versions_<runId>.json` (what produced the run).

`requests_<runId>.json` records the `viewport` of the run and, only when one is set, its [mobile emulation](#mobile-emulation):

```json
"emulation": { "device_scale_factor": 1.75, "user_agent": "Mozilla/5.0 (Linux; Android …", "is_mobile": true, "has_touch": true }
```

`user_agent` is `null` when the browser sends its own.

`versions_<runId>.json` tells two runs apart when the tooling changed between them. `requests_<runId>.json` holds the same object under `versions`:

```json
{
  "site_weight": "3.0.0",
  "playwright": "1.60.0",
  "browser": {
    "name": "chromium",
    "version": "145.0.7632.6",
    "channel": null,
    "executable_path": null
  }
}
```

`playwright` is the version actually loaded, `browser.version` the one the launched browser reports. `channel` and `executable_path` are the `--channel` or `--executable-path` value, `null` with the bundled Chromium.

### Journey EcoIndex

The last row of both CSV files, `Moyenne`, scores the whole journey: it is the EcoIndex of the journey's average page view.

A page view starts on the first step and on each step that ends on another URL (the `#hash` aside). A step that stays on the same URL, such as opening a menu or a tab, is part of the current page view: its requests and transferred size add to it, and the page view keeps the largest DOM it reached. The transferred size, the request count and the DOM size are averaged over the page views, and EcoIndex is computed from these three averages. The row shows them in the transferred size, request count and DOM cells; its decompressed sizes average the column above them. The averages use the values of each step on its own, whatever the `mode`. Failed steps are left out; the CLI says how many. The CLI prints the score at the end of the run:

```
Journey EcoIndex: 57 (C) over 12 page view(s) - per page view: 318.9 kB, 30.7 requests, 910.7 DOM nodes
```

The pages after the first one reuse what the browser already has, so the journey score depends on the pages the journey goes through: compare journeys made of the same steps. The first step is the one comparable with an EcoIndex result.

[METHODOLOGY.md](METHODOLOGY.md) explains, for non-developers, what the numbers mean, what the measurement shares with EcoIndex and where it differs.

## EcoIndex sources

The measurement and the score follow [EcoIndex_python](https://github.com/cnumr/EcoIndex_python), the implementation behind [ecoindex.fr](https://www.ecoindex.fr/):

- Quantiles: https://raw.githubusercontent.com/cnumr/EcoIndex_python/main/components/ecoindex/data/quantiles.py
- Grades: https://raw.githubusercontent.com/cnumr/EcoIndex_python/main/components/ecoindex/data/grades.py
- Formula and rounding, greenhouse gas emissions and water consumption: https://raw.githubusercontent.com/cnumr/EcoIndex_python/main/components/ecoindex/compute/ecoindex.py
- Measurement (window size, scroll, transferred size, DOM count): https://raw.githubusercontent.com/cnumr/EcoIndex_python/main/components/ecoindex/scraper/scrap.py
- Methodology: https://www.ecoindex.fr/comment-ca-marche/

Other references:

- GreenIT-Analysis: https://github.com/cnumr/GreenIT-Analysis

## Contributing

Pull requests are welcome. The repository follows [git flow](https://danielkummer.github.io/git-flow-cheatsheet/):

- branch from `develop` and open the pull request against `develop`;
- write commit messages and the PR title as [Conventional Commits](https://www.conventionalcommits.org/), in English: PRs are squash-merged, and [git-cliff](https://git-cliff.org/) builds `CHANGELOG.md` from those titles;
- keep one logical change per pull request;
- run `pnpm smoke` first: it serves a small local site from `ci/site/`, checks the reports of three journeys, one of them with a mobile emulation, then checks how the CLI handles conflicting browser options, an invalid config, an unreachable site, a failed action and a step timeout, then `--check` on valid and broken journeys (from the `ci/site/check/` page), and the EcoIndex computation on fixed values. CI runs it on Node 22, 24 and 26.

## License

[MIT](LICENSE) © Rezo Zero
