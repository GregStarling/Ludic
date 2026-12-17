/**
 * Opens a finished web game in the user's own browser, with an empty profile, and waits for what it reports.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { GROUP_OPTIONS, watchGroup } from "./child-group.mjs";
import { headersFor } from "./studio-guard.mjs";

const MAX_RESULT_BYTES = 8 * 1024 * 1024;
/** A game that still works after an error reports that by itself, within this time or at the end of a short run. */
const AFTER_ERROR_MS = 15_000;
const WINDOW = { width: 1280, height: 720 };

function installedBrowsers() {
  const inFolder = (folder, names) => names.map((name) => path.join(folder, name));
  if (process.platform === "darwin") {
    const apps = ["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"];
    return ["/Applications", path.join(os.homedir(), "Applications")].flatMap((dir) => inFolder(dir, apps.map((a) => `${a}.app/Contents/MacOS/${a}`)));
  }
  if (process.platform === "win32") {
    const programs = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA].filter(Boolean);
    return programs.flatMap((dir) => inFolder(dir, ["Google\\Chrome\\Application\\chrome.exe", "Chromium\\Application\\chrome.exe", "Microsoft\\Edge\\Application\\msedge.exe", "BraveSoftware\\Brave-Browser\\Application\\brave.exe"]));
  }
  return (process.env.PATH || "").split(path.delimiter).filter(Boolean)
    .flatMap((dir) => inFolder(dir, ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"]));
}

export function findBrowser() {
  const chosen = process.env.LUDIC_BROWSER;
  const found = chosen || installedBrowsers().find((file) => fs.existsSync(file));
  if (found && fs.existsSync(found)) return found;
  throw new Error(
    chosen
      ? `There is no browser at ${chosen}, which LUDIC_BROWSER names.`
      : "The test run of a web game needs Chrome, Edge, Brave or Chromium, and none was found. Install one, or set LUDIC_BROWSER to its program file."
  );
}

/** Serves one folder on this computer only. Everything that was asked for and is missing is remembered. */
function serveFolder(folder, onResult) {
  const root = fs.realpathSync(folder);
  const missing = new Set();
  const seen = new Set();
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, "http://127.0.0.1");
    // A page on another site could reach this address too.
    if (req.headers.host !== `127.0.0.1:${server.address().port}`) {
      res.writeHead(403).end();
      return;
    }
    if (req.method === "POST" && pathname === "/ludic.capture") {
      const chunks = [];
      let size = 0;
      req.on("data", (chunk) => ((size += chunk.length) > MAX_RESULT_BYTES ? req.destroy() : chunks.push(chunk)));
      req.on("end", () => {
        res.writeHead(204).end();
        try {
          onResult(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch {
          // Not a result. The wait goes on and ends with "never reported".
        }
      });
      return;
    }
    let rel = "";
    try {
      rel = decodeURIComponent(pathname).replace(/^\/+/, "") || "index.html";
    } catch {
      // Handled as missing.
    }
    let file = path.join(root, rel);
    if (rel && fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    const isInside = rel && !rel.includes("\0") && fs.existsSync(file) && fs.realpathSync(file).startsWith(root + path.sep);
    if (!isInside) {
      // Asked for on every run: by the browser itself, and by a test run that has no drive file.
      if (!["favicon.ico", "ludic.drive.json"].includes(rel)) missing.add(rel);
      res.writeHead(404).end();
      return;
    }
    seen.add(rel);
    res.writeHead(200, { ...headersFor(file), "Cache-Control": "no-store" });
    fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => resolve({
      url: `http://127.0.0.1:${server.address().port}/`,
      missing,
      seen,
      close: () => new Promise((done) => { server.close(done); server.closeAllConnections?.(); }),
    }));
  });
}

/** A browser without a history, extensions or sign-ins, that sends nothing about itself. */
export const browserArgs = (profile, isVisible) => [
  ...(isVisible ? [] : ["--headless=new"]), `--user-data-dir=${profile}`, `--window-size=${WINDOW.width},${WINDOW.height}`,
  "--no-first-run", "--no-default-browser-check", "--disable-background-networking", "--disable-component-update", "--disable-sync",
  "--disable-extensions", "--disable-default-apps", "--disable-breakpad", "--metrics-recording-only", "--mute-audio", "--use-mock-keychain",
  "--autoplay-policy=no-user-gesture-required",
];

/** Removes the browser's folder. The browser may still be writing its last files, and what the game did matters more. */
export function removeProfile(profile) {
  try {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    // It is in the folder for temporary files.
  }
}

/**
 * Opens the game and waits until it reports, or for `watchMs` when it is a build that reports nothing.
 * Nothing of the user's own browser profile is used or changed.
 */
export async function openWebGame(folder, { timeoutMs = 60_000, watchMs, window: isVisible = false } = {}) {
  const browser = findBrowser();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ludic-browser-"));
  let settle;
  const finished = new Promise((resolve) => (settle = resolve));
  const site = await serveFolder(folder, (result) => settle({ result }));
  const errors = [];
  const args = [...browserArgs(profile, isVisible), "--enable-logging=stderr", "--log-level=0", site.url];
  const child = spawn(browser, args, { stdio: ["ignore", "ignore", "pipe"], ...GROUP_OPTIONS });
  const group = watchGroup(child, { guarded: true });
  let rest = "";
  let giveUp;
  child.stderr.on("data", (data) => {
    const lines = (rest + data).split(/\r?\n/);
    rest = lines.pop();
    for (const line of lines) {
      const said = line.match(/CONSOLE[:(]\d+\)?\] "(Uncaught [^]*?)", source: (\S*)/);
      if (said && !watchMs) giveUp ??= setTimeout(() => settle({ problem: "The game never reported." }), AFTER_ERROR_MS);
      if (said && errors.length < 20) errors.push(`${said[1].replace(/^Uncaught (\(in promise\) )?/, "")} (${said[2].split("/").slice(3).join("/") || "index.html"})`);
    }
  });
  child.on("error", (err) => settle({ problem: `The browser could not be started: ${err.message}` }));
  child.on("exit", (code) => settle({ problem: `The browser closed by itself (${code}).` }));
  const timer = setTimeout(() => settle(watchMs ? {} : { problem: "The game never reported." }), watchMs ?? timeoutMs);
  try {
    const { result = null, problem = null } = await finished;
    return { result, problem, errors, missing: [...site.missing], opened: site.seen.has("index.html"), window: isVisible ? "visible" : "none" };
  } finally {
    clearTimeout(timer);
    clearTimeout(giveUp);
    group.release();
    await site.close();
    removeProfile(profile);
  }
}
