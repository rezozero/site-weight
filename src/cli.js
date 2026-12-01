#!/usr/bin/env node
import path from "node:path";
import { parseArgs } from "node:util";

import { checkJourney } from "./flow/check-journey.js";
import { loadConfig } from "./flow/load-config.js";
import { runJourney } from "./flow/run-journey.js";
import { writeReport } from "./flow/write-report.js";
import { logProgress } from "./utils/logger.js";
import { parseViewport } from "./utils/viewport.js";

const USAGE = `Usage: site-weight <journey.js|folder> [options]

Options:
  --out <dir>        Folder that receives one sub-folder per run (default: <journey folder>/reports)
  --check            Performs the journey to validate it, without measuring it nor writing reports;
                     exits with 1 at the first step that fails
  --json             With --check, prints the result as JSON on stdout
  --viewport <WxH>   Browser viewport, e.g. 1920x1080 (default: the journey "viewport", else 1920x1080)
  --headed           Show the browser window instead of running headless
  --channel <name>   Browser channel installed on this machine, e.g. chrome, msedge
                     (env SITE_WEIGHT_CHANNEL; default: Playwright's bundled Chromium)
  --executable-path <path>
                     Chromium-based browser binary to launch (env SITE_WEIGHT_EXECUTABLE_PATH)
  -h, --help         Show this help

--channel and --executable-path exclude each other. Either option, when given,
replaces both environment variables.`;

class UsageError extends Error {}

function parseCliArgs(args) {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        out: { type: "string" },
        check: { type: "boolean", default: false },
        json: { type: "boolean", default: false },
        viewport: { type: "string" },
        headed: { type: "boolean", default: false },
        channel: { type: "string" },
        "executable-path": { type: "string" },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (error) {
    throw new UsageError(error.message);
  }

  const { values, positionals } = parsed;
  if (values.help) {
    return { help: true };
  }
  if (positionals.length !== 1) {
    throw new UsageError("Expected exactly one journey path.");
  }

  if (values.json && !values.check) {
    throw new UsageError("--json requires --check.");
  }
  if (values.check && values.out !== undefined) {
    throw new UsageError("--check writes no report: --out does not apply.");
  }

  let viewport;
  if (values.viewport !== undefined) {
    viewport = parseViewport(values.viewport);
    if (!viewport) {
      throw new UsageError(`Invalid --viewport "${values.viewport}": expected WIDTHxHEIGHT, e.g. 1920x1080.`);
    }
  }

  const { channel, executablePath } = resolveBrowser(values, process.env);

  return {
    journeyPath: positionals[0],
    channel,
    executablePath,
    outRoot: values.out === undefined ? undefined : path.resolve(process.cwd(), values.out),
    viewport,
    headed: values.headed,
    check: values.check,
    json: values.json,
  };
}

// The browser to launch: the CLI options, else the environment, which serves
// wrappers that cannot change the command line. Empty values count as unset.
function resolveBrowser(cliValues, env) {
  const fromCli = cliValues.channel !== undefined || cliValues["executable-path"] !== undefined;
  const channel = (fromCli ? cliValues.channel : env.SITE_WEIGHT_CHANNEL) || undefined;
  const executablePath = (fromCli ? cliValues["executable-path"] : env.SITE_WEIGHT_EXECUTABLE_PATH) || undefined;
  if (channel && executablePath) {
    const source = fromCli
      ? "--channel and --executable-path"
      : "SITE_WEIGHT_CHANNEL and SITE_WEIGHT_EXECUTABLE_PATH";
    throw new UsageError(`${source} exclude each other: choose one browser.`);
  }
  return {
    channel,
    executablePath: executablePath === undefined ? undefined : path.resolve(process.cwd(), executablePath),
  };
}

async function main() {
  const options = parseCliArgs(process.argv.slice(2));
  if (options.help) {
    console.log(USAGE);
    return;
  }

  // --check keeps stdout for its result: progress goes to stderr.
  const progress = options.check ? (message) => console.error(`[journey] ${message}`) : logProgress;
  const { cfg, cfgPath } = await loadConfig(options.journeyPath);
  progress(`Loading config from ${cfgPath}`);
  progress(`Config loaded (name: ${cfg.name || "journey"}, steps: ${cfg.steps?.length || 0})`);

  if (options.check) {
    await runCheck(cfg, options, progress);
    return;
  }

  const { report, outDir, runId, requestDetails, incomplete } = await runJourney({
    cfg,
    cfgPath,
    outRoot: options.outRoot,
    viewport: options.viewport,
    headed: options.headed,
    channel: options.channel,
    executablePath: options.executablePath,
  });
  const { csvPath, technicalCsvPath, requestsPath, versionsPath } = writeReport({
    report,
    outDir,
    runId,
    requestDetails,
  });

  const journey = report.journeyEcoindex;
  if (journey) {
    const leftOut = journey.leftOutCount > 0 ? `, ${journey.leftOutCount} failed step(s) left out` : "";
    console.log(
      `Journey EcoIndex: ${journey.score} (${journey.grade}) over ${journey.pageCount} page view(s)${leftOut}` +
        ` - per page view: ${journey.compressedKb.toFixed(1)} kB, ${journey.requests.toFixed(1)} requests,` +
        ` ${journey.domNodes.toFixed(1)} DOM nodes`
    );
  } else {
    console.log("Journey EcoIndex: none, every step failed");
  }
  console.log(`OK: ${csvPath}`);
  console.log(`OK: ${technicalCsvPath}`);
  if (requestsPath) {
    console.log(`OK: ${requestsPath}`);
  }
  console.log(`OK: ${versionsPath}`);
  if (incomplete) {
    console.error("Journey stopped on a step timeout: the reports only cover the steps before it.");
    process.exitCode = 1;
  }
}

function formatCheckedStep(step) {
  const line = `Step ${step.index} ${step.status} "${step.name}" ${step.url}`;
  return step.status === "ok" ? line : `${line} - ${step.reason} (${step.detail})`;
}

async function runCheck(cfg, options, progress) {
  const result = await checkJourney({
    cfg,
    viewport: options.viewport,
    headed: options.headed,
    channel: options.channel,
    executablePath: options.executablePath,
    onProgress: progress,
    onStep: options.json ? undefined : (step) => console.log(formatCheckedStep(step)),
  });

  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const warning of result.warnings) {
      console.log(`Warning: steps ${warning.steps.join(" and ")} both reach ${warning.url}`);
    }
    const failed = result.steps.find((step) => step.status === "failed");
    console.log(
      failed
        ? `Check failed at step ${failed.index}: ${failed.reason}`
        : `Check passed: ${result.step_count} steps`
    );
  }
  if (!result.ok) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  if (err instanceof UsageError) {
    console.error(`${err.message}\n\n${USAGE}`);
  } else {
    console.error(err);
  }
  process.exit(1);
});
