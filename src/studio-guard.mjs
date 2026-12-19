/**
 * Decides who may use Ludic Studio and which project files it will serve.
 *
 * On this computer: pages on other sites are refused, including ones that reach Studio through a
 * look-alike address. Other programs already running as you are trusted, as they can edit your files anyway.
 * Beyond this computer: refused unless confirmed, and then every request needs the token.
 *
 * The game runs at its own address, with a port that depends on the project. So a game, its saves and
 * its service workers can reach neither Studio nor another project's game.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** What a game may send to Studio: its play data, the question "anything new?", and values that the player saved in the game's overlay. */
const FROM_GAMES = new Set(["/api/telemetry", "/api/link", "/api/tuning-values"]);
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".cjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".flac": "audio/flac",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
};

/** Other formats games load, including the web builds of Unity, Godot, Defold and RPG Maker. */
const OTHER_GAME_EXTS = new Set([
  ".bin", ".fbx", ".obj", ".mtl", ".dae", ".ply", ".stl", ".vrm", ".bvh", ".hdr", ".exr", ".cube", ".ktx", ".ktx2", ".basis",
  ".dds", ".pvr", ".astc", ".drc", ".atlas", ".skel", ".fnt", ".tmx", ".tsx", ".tmj", ".tsj", ".ldtk", ".xml", ".txt", ".csv",
  ".vtt", ".glsl", ".vert", ".frag", ".wgsl", ".map", ".opus", ".aac", ".cur", ".pck", ".data", ".unityweb", ".bundle", ".hash",
  ".efkefc", ".efkmat", ".efkmodel", ".png_", ".ogg_", ".m4a_", ".rpgmvp", ".rpgmvo", ".rpgmvm",
]);
const DEFOLD_FILE = /(\.(arc[di]|projectc|dmanifest)|\.public\.der)\d*$/;
const COMPRESSED = { ".br": "br", ".gz": "gzip" };

/** Keys and passwords are kept in text files, so art and sound may have any name. */
const TEXT_EXTS = new Set([".json", ".js", ".mjs", ".cjs", ".txt", ".csv", ".xml", ".map"]);
const SERVICES = "api|access|auth|bearer|refresh|oauth|github|gitlab|npm|slack|discord|aws|azure|gcp|google|openai|anthropic|stripe";
/**
 * Matches names such as secrets, my-passwords and aws-credentials2, after simpleName. Names that only contain such
 * a word are common in games, so secret-room and password-door do not match, and neither do keys and tokens alone.
 */
const PRIVATE_NAME = new RegExp(
  "(" +
    [
      "(^|-|my|app)secrets?",
      "(^|-)client-?secret.*",
      "credentials?|passwords?|passwds?|passphrases?",
      `(^|-)(${SERVICES}|private|secret|root|ssh|signing|encryption|deploy|service-?accounts?)-?keys?`,
      `(^|-)(${SERVICES})-?tokens?`,
      "(^|-)(service-?accounts?|logins|id-(rsa|dsa|ecdsa|ed25519)|(recovery|backup)-codes?|(recovery|seed)-phrases?|adminsdk.*)",
    ].join("|") +
    ")\\d*$"
);
/** Data files with exactly these names usually hold passwords. Code named env.js does not. */
const DATA_EXTS = new Set([".json", ".txt", ".csv"]);
const PRIVATE_DATA_NAME = /^((my|prod|production|dev|development|staging|local|test|server)-)?env$|^auth$/;
/** What browsers and file managers add to the name of a copy, and the usual marks of other versions. */
const COPY_MARK = /-(copy|kopie|copie|copia|cópia)(-\d+)?$/;
const VERSION_MARK = /-(\d+|old|backup|bak|prod|production|dev|development|staging|local|live)$/;

const PRIVATE_JSON = /"(private_key|client_secret|aws_secret_access_key|httpOnly|hostOnly)"\s*:/i;
/** The header alone is common in code that reads keys. A key has a long block of letters and numbers after it. */
const PRIVATE_TEXT =
  /-----BEGIN [A-Z ]*PRIVATE KEY( BLOCK)?-----[\s\S]{0,200}?[A-Za-z0-9+/]{40}|aws_secret_access_key["']?\s*[=:]|AWSSecretKey\s*=|# (Netscape )?HTTP Cookie File/i;
/** Tokens that can be recognised by their form. Google's "AIza" keys are missing, because web games must contain them. */
const ACCESS_TOKEN = new RegExp(
  [
    "(AKIA|ASIA)(?![A-Z0-9]*EXAMPLE)[A-Z0-9]{16}\\b",
    "gh[pousr]_[A-Za-z0-9]{36}|github_pat_\\w{60}|glpat-[\\w-]{20}|npm_[A-Za-z0-9]{36}",
    "xox[abeprs]-\\d[\\w-]{19}|xapp-\\d-[\\w-]{20}",
    "[sr]k_(live|test)_[A-Za-z0-9]{16}",
    "sk-(proj|svcacct|admin|ant)-[\\w-]{32}|sk-[A-Za-z0-9]{20}T3BlbkFJ|hf_[A-Za-z]{34}\\b",
    "SG\\.[\\w-]{22}\\.[\\w-]{43}|GOCSPX-[\\w-]{28}",
  ].map((p) => `\\b(${p})`).join("|")
);
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

const innerName = (name) => (COMPRESSED[path.extname(name)] ? path.basename(name, path.extname(name)) : name);

/** "Credentials (1)" and "credentials - Copy 2" become "credentials". */
function simpleName(name, marks) {
  let simple = name.replace(/\(\d+\)/g, " copy").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").replace(/^copy-of-/, "");
  for (let last; last !== simple; ) {
    last = simple;
    for (const mark of marks) simple = simple.replace(mark, "");
  }
  return simple;
}

function isPrivateName(folders, stem, ext) {
  const own = stem.split(".")[0];
  // github-token is a password, but hero-token-2 is more likely a piece of a board game.
  const isPrivate = (name) => PRIVATE_NAME.test(simpleName(name, [COPY_MARK, VERSION_MARK])) || /[a-z]-token$/.test(simpleName(name, [COPY_MARK]));
  if ([...folders, stem, own].some(isPrivate)) return true;
  const isPrivateData = (name) => PRIVATE_DATA_NAME.test(simpleName(name, [COPY_MARK, VERSION_MARK])) || simpleName(name, [COPY_MARK]) === "token";
  return DATA_EXTS.has(ext) && [stem, own].some(isPrivateData);
}

/** What to tell someone whose game does need a file that was refused. Keeps what they already allowed. */
const serveAdvice = (allowed, value) => `restart Studio with ${[...allowed.given, value].map((v) => `--serve "${v}"`).join(" ")}.`;

/** Turns --serve values into file types (".lvl") and project paths ("data/level1"). */
export function parseServeOptions(values = []) {
  // A comma separates file types. File names may contain commas themselves.
  const given = values.flatMap((v) => String(v).split(/,(?=\.)/)).map((v) => v.trim()).filter(Boolean);
  const clean = given.map((v) => v.toLowerCase());
  return {
    given,
    exts: clean.filter((v) => /^\.[^./\\]+$/.test(v)),
    paths: clean.filter((v) => !/^\.[^./\\]+$/.test(v)).map((v) => path.posix.normalize(v.replace(/\\/g, "/")).replace(/\/$/, "")),
  };
}

/** Says why a file is not served to a running game, or returns null when it is. */
export function gameFileRefusal(relPath, allowed = { given: [], exts: [], paths: [] }) {
  const parts = relPath.toLowerCase().split(/[\\/]+/).filter(Boolean);
  if (!parts.length) return "That is not a file.";
  const isHidden = (p, i) => p.startsWith(".") && !(p === ".pnpm" && parts[i - 1] === "node_modules");
  if (parts.some(isHidden)) return "Studio never serves hidden files.";
  // On Windows, a colon opens hidden data inside a file.
  if (process.platform === "win32" && relPath.includes(":")) return "Studio does not serve names with a colon.";

  const name = innerName(parts[parts.length - 1]);
  const ext = path.extname(name);
  const inRecords = parts[0] === "ludic" && parts.length > 1 && ext === ".json" && name !== "ludic.tuning.json";
  // A folder named ludic elsewhere may be part of the game, or another project's records.
  const isRecord = (p, i) => parts[i - 1] === "ludic" && (/^(state|interaction-matrix)\.json$/.test(p) || (/^(playtests|checks|backups)$/.test(p) && i < parts.length - 1));
  if (inRecords || parts.some(isRecord)) {
    return "Studio never serves your project records to a game.";
  }

  const full = parts.join("/");
  if (allowed.paths.some((p) => full === p || full.startsWith(`${p}/`))) return null;
  // A type that was allowed by hand, such as .yaml, may also hold text.
  if ((TEXT_EXTS.has(ext) || allowed.exts.includes(ext)) && isPrivateName(parts.slice(0, -1), name.slice(0, -ext.length), ext)) {
    return `The name ${relPath} suggests passwords or keys. If it is safe and part of your game, ${serveAdvice(allowed, relPath)}`;
  }
  if (ext in MIME_TYPES || OTHER_GAME_EXTS.has(ext) || DEFOLD_FILE.test(name) || allowed.exts.includes(ext)) return null;
  // The licence of a library the game includes, such as vendor/three/LICENSE. It must go wherever the game goes.
  if (/^(licen[cs]e|notice|copying)$/.test(name)) return null;
  return `Studio does not know this type of file. If your game needs it, ${serveAdvice(allowed, ext || relPath)}`;
}

const CHUNK = 1024 * 1024;

/** Looks through a text file of any size, whatever it is called, for a private key or a well-known access token. */
function holdsPrivateKey(filePath) {
  const isJson = path.extname(filePath).toLowerCase() === ".json";
  const isPrivate = (text) => PRIVATE_TEXT.test(text) || ACCESS_TOKEN.test(text) || (isJson && PRIVATE_JSON.test(text));
  const fd = fs.openSync(filePath, "r");
  try {
    const buffer = Buffer.alloc(CHUNK);
    let last = "";
    for (let size, start = true; (size = fs.readSync(fd, buffer, 0, CHUNK, null)); start = false) {
      const chunk = buffer.toString("latin1", 0, size);
      // Art, sound and packed files hold bytes that text never has. Windows may save text with a zero in every letter.
      if (start && /[\0-\x08]/.test(chunk.slice(0, 8000)) && !/^(\xff\xfe|\xfe\xff)/.test(chunk)) return false;
      const text = last + chunk.replace(/\0/g, "");
      if (isPrivate(text)) return true;
      last = text.slice(-1000);
    }
    return false;
  } finally {
    fs.closeSync(fd);
  }
}

/** Says why a file is not served because of what is in it, or returns null when it is. */
export function contentRefusal(filePath, relPath, allowed) {
  if (allowed.paths.includes(relPath.toLowerCase()) || !holdsPrivateKey(filePath)) return null;
  return `${relPath} seems to hold a private key or an access token, which everyone who gets your game could read. If it is safe, ${serveAdvice(allowed, relPath)}`;
}

/** Engines compress a whole build, so its .wasm is packed too. Other packed files are unpacked by the game itself. */
function isCompressedBuild(filePath) {
  const outer = path.extname(filePath);
  if (/\.(js|wasm)$/i.test(path.basename(filePath, outer))) return true;
  return fs.readdirSync(path.dirname(filePath)).some((name) => name.toLowerCase().endsWith(`.wasm${outer.toLowerCase()}`));
}

/** Response headers for a game file, including builds that were compressed in advance. */
export function headersFor(filePath) {
  const outer = path.extname(filePath).toLowerCase();
  const encoding = COMPRESSED[outer] && isCompressedBuild(filePath) ? COMPRESSED[outer] : null;
  const ext = encoding ? path.extname(path.basename(filePath, path.extname(filePath))).toLowerCase() : outer;
  return {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    ...(encoding ? { "Content-Encoding": encoding } : {}),
  };
}

function sameText(a, b) {
  const digest = (v) => crypto.createHash("sha256").update(String(v)).digest();
  return crypto.timingSafeEqual(digest(a), digest(b));
}

function isOwnAddress(origin, port) {
  try {
    const url = new URL(origin);
    return LOOPBACK_HOSTS.has(url.hostname) && Number(url.port || 80) === port;
  } catch {
    return false;
  }
}

function normalizeOrigin(value) {
  let url;
  try {
    url = new URL(String(value).trim());
  } catch {
    throw new Error(`"${value}" is not a web address. Use a form like http://localhost:5173.`);
  }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error(`"${value}" must start with http:// or https://.`);
  return url.origin;
}

/** Replaces a service worker that an older Studio let a game install at this address. It removes itself. */
const REMOVE_WORKER = `addEventListener("install", () => skipWaiting());
addEventListener("activate", (e) => e.waitUntil(registration.unregister().then(() => clients.matchAll()).then((all) => all.forEach((c) => c.navigate(c.url)))));`;

export function createGuard({ host, allowRemote = false, gameOrigins = [], onRefusedGame = () => {} }) {
  const remote = !LOOPBACK_HOSTS.has(String(host).toLowerCase());
  if (remote && !allowRemote) {
    throw new Error(
      `Listening on ${host} would let other devices view and change this project. Add --allow-remote to confirm; ` +
        "Studio will then require a private token."
    );
  }
  const allowedGames = new Set(gameOrigins.map(normalizeOrigin));
  const refusedGames = new Set();
  const token = crypto.randomBytes(24).toString("base64url");
  const session = crypto.randomBytes(24).toString("base64url");
  const humanProof = crypto.randomBytes(24).toString("base64url");
  const HEADLESS_UA = /HeadlessChrome|Playwright|Puppeteer|PhantomJS/i;
  const deny = (error, status = 403) => ({ status, error });

  // Browsers share cookies between ports, so two Studios need different names.
  const ports = { studio: null, game: null };
  const cookieName = () => `ludic_studio_${ports.studio}`;

  function hasToken(req, url) {
    const offered = req.headers["x-ludic-token"] || url.searchParams.get("token");
    if (offered && (sameText(offered, token) || sameText(offered, session))) return true;
    const prefix = `${cookieName()}=`;
    // A game can add a cookie with the same name, so one right answer is enough.
    const cookies = (req.headers.cookie || "").split(/;\s*/).filter((c) => c.startsWith(prefix));
    return cookies.some((c) => sameText(c.slice(prefix.length), session));
  }

  /** Gives the browser a cookie in place of the token and opens the same address without it, because a game can read its own address. */
  function swapToken(req, url, script = "") {
    if (!remote || req.method !== "GET" || !/^\/($|game\/)/.test(url.pathname) || !sameText(url.searchParams.get("token"), token)) return null;
    const query = url.search.slice(1).split("&").filter((part) => !new URLSearchParams(part).has("token")).join("&");
    const next = (url.pathname + (query && `?${query}`)).replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`);
    // A redirect would lose the cookie when the link was clicked on another site, so this page moves on by itself.
    return {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Set-Cookie": `${cookieName()}=${session}; HttpOnly; SameSite=Strict; Path=/`,
      },
      body: `<!doctype html><title>Ludic Studio</title>${script}<meta http-equiv="refresh" content="0;url=${next}"><a href="${next}">Open Studio</a>`,
    };
  }

  /** Returns the address that was asked for, or the refusal to send. */
  function readAddress(req, res) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    let url;
    let hostUrl;
    try {
      hostUrl = new URL(`http://${req.headers.host}`);
      url = new URL(req.url || "/", hostUrl);
    } catch {
      return { refusal: deny("Malformed request.", 400) };
    }
    if (!remote && (!LOOPBACK_HOSTS.has(hostUrl.hostname) || Number(hostUrl.port || 80) !== req.socket.localPort)) {
      return { refusal: deny("Studio only answers to its own address on this computer.") };
    }
    return { url, hostUrl };
  }

  /** For the game's own address: the game's files, and a place to send play data. */
  function checkGame(req, res) {
    const { refusal, url, hostUrl } = readAddress(req, res);
    if (refusal) return refusal;
    res.setHeader("Content-Security-Policy", `frame-ancestors 'self' http://${hostUrl.hostname}:${ports.studio}`);
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    if (remote && !hasToken(req, url)) return deny("Open Studio first, with the full address it printed.", 401);
    if (req.method === "GET" && /^\/(game|runtime)\//.test(url.pathname)) return swapToken(req, url);
    if (req.method !== "POST" || !FROM_GAMES.has(url.pathname)) return deny("Only the game is at this address. Open Studio for everything else.", 404);
    if (!/^application\/json\b/i.test(req.headers["content-type"] || "")) return deny("Play data must be sent as application/json.", 415);
    return req.headers.origin === hostUrl.origin ? null : deny("Play data is only accepted from the game itself here.");
  }

  /** For Studio's address. Returns null when the request may continue, otherwise the response to send. */
  function check(req, res) {
    const { refusal, url, hostUrl } = readAddress(req, res);
    if (refusal) return refusal;
    res.setHeader("Content-Security-Policy", "frame-ancestors 'self'");
    if (req.headers["service-worker"]) {
      return { status: 200, headers: { "Content-Type": MIME_TYPES[".js"], "Cache-Control": "no-store" }, body: REMOVE_WORKER };
    }

    const origin = req.headers.origin;
    const fromStudio = origin === hostUrl.origin;
    const isTelemetry = FROM_GAMES.has(url.pathname) && req.method !== "GET";
    // A game that names Studio's address itself, instead of sending play data to its own.
    const fromOwnGame = !remote && isTelemetry && isOwnAddress(origin, ports.game);
    const fromGame = allowedGames.has(origin) || fromOwnGame;
    const gameMayUse = isTelemetry || (url.pathname.startsWith("/runtime/") && req.method === "GET");

    if (fromGame && (gameMayUse || req.method === "OPTIONS")) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Ludic-Token");
    } else {
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    }
    if (isTelemetry && origin && origin !== "null" && !fromStudio && !fromGame && !refusedGames.has(origin) && refusedGames.size < 20) {
      refusedGames.add(origin);
      onRefusedGame(origin);
    }
    if (req.method === "OPTIONS") return fromStudio || fromGame ? { status: 204, headers: {} } : deny("This site may not use Studio.");

    if (remote) {
      if (!hasToken(req, url)) return deny("Open Studio with the full address it printed, including the token.", 401);
      // A game can set so many cookies that the browser drops Studio's, so Studio's own pages also remember the session. Games cannot read it there.
      const swapped = swapToken(req, url, `<script>sessionStorage.setItem("ludic", "${session}")</script>`);
      if (swapped) return swapped;
    }
    if (req.method === "GET" || req.method === "HEAD") return null;

    if (!/^application\/json\b/i.test(req.headers["content-type"] || "")) {
      return deny("Changes must be sent as application/json.", 415);
    }
    if (fromStudio || (fromGame && isTelemetry)) return null;
    if (origin !== undefined) {
      if (isTelemetry && origin === "null") {
        return deny("A page opened straight from disk may not send play data. Open the game through Studio at /game/ or from a local web server.");
      }
      return deny(
        isTelemetry
          ? `${origin} may not send play data. If that is your game, restart Studio with --game-origin ${origin}.`
          : "Changes are only accepted from the Studio page."
      );
    }
    // Engine builds (Godot, Unity, Unreal) are not web pages and send no origin.
    const site = req.headers["sec-fetch-site"];
    if (isTelemetry && (site === undefined || site === "same-origin")) return null;
    return deny("Changes are only accepted from the Studio page.");
  }

  /**
   * Verifies that a human-gated decision originated from a real click in Studio's browser UI,
   * blocking MCP/scripted requests, automated browsers, and cross-origin calls.
   */
  function verifyHumanConfirm(req, body = {}, { requiredPhrase = null } = {}) {
    if (req.headers["sec-fetch-site"] !== "same-origin") {
      return deny("Only a person clicking inside Ludic Studio can confirm this (same-origin browser check failed).");
    }
    if (HEADLESS_UA.test(String(req.headers["user-agent"] || ""))) {
      return deny("Automated browsers cannot confirm human decisions.");
    }
    const offered = String(req.headers["x-ludic-human-proof"] || "");
    if (!offered || !sameText(offered, humanProof)) {
      return deny("Studio human confirmation proof is missing or stale. Reload Ludic Studio and try again.");
    }
    if (body?.trusted_click !== true || body?.webdriver !== false) {
      return deny("Human confirmation requires a real click in a non-automated browser.");
    }
    const name = String(body?.confirm_name ?? body?.observer ?? "").trim().slice(0, 80);
    if (!name) {
      return deny("Enter your name or nickname to confirm this decision.", 400);
    }
    if (requiredPhrase !== null) {
      const expected = String(requiredPhrase).trim().toLowerCase();
      const typed = String(body?.confirm_phrase ?? "").trim().toLowerCase();
      if (typed !== expected) {
        return deny(`Type "${requiredPhrase}" to confirm this high-stakes action.`, 400);
      }
    }
    return null;
  }

  return {
    ports,
    check,
    checkGame,
    verifyHumanConfirm,
    humanProof,
    refusedGames,
    remote,
    token: remote ? token : null,
    openUrl: (baseUrl) => (remote ? `${baseUrl}/?token=${token}` : baseUrl),
  };
}
