import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { desktopLaunchEnvironment } from "./desktop-launch.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const powershell = (command, options = {}) => execFileSync("powershell.exe",
  ["-NoProfile", "-NonInteractive", "-Command", command],
  { encoding: "utf8", windowsHide: true, timeout: 15000, ...options });

function findBackend(app) {
  const bundled = statSync(join(dirname(app), "resources", "codex.exe"));
  const bin = join(process.env.LOCALAPPDATA, "OpenAI", "Codex", "bin");
  const distance = path => Math.abs(statSync(path).mtimeMs - bundled.mtimeMs);
  const candidates = readdirSync(bin)
    .filter(name => /^[a-f0-9]{16}$/i.test(name))
    .map(name => join(bin, name, "codex.exe"))
    .filter(path => existsSync(path) && statSync(path).size === bundled.size)
    .sort((a, b) => distance(a) - distance(b));
  if (!candidates.length) throw Error("После обновления запустите обычный Codex и полностью выйдите из него.");
  return candidates[0];
}

function main() {
  const string = {type: "string"};
  const flag = {type: "boolean"};
  const { values: args } = parseArgs({options: {
    check: flag, prepare: flag, manual: flag, help: flag,
    app: string, codex: string, project: string, router: string, mode: string,
    "model-cheap": string, "model-standard": string, "model-hard": string,
  }});
  if (args.help) {
    console.log("node src/desktop.js [--check | --prepare] [--router luna|rules] [--manual] [--project PATH]");
    return;
  }
  if (process.platform !== "win32") throw Error("Codex Auto requires Windows");
  const router = args.manual ? "manual" : args.router ?? "luna";
  const mode = args.mode ?? "balanced";
  if (!["manual", "rules", "luna"].includes(router) || !["balanced", "economy", "quality"].includes(mode)) {
    throw Error("Invalid router or mode");
  }
  const app = args.app ?? join(powershell("(Get-AppxPackage OpenAI.Codex | Sort-Object Version -Descending | Select-Object -First 1).InstallLocation").trim(), "app", "ChatGPT.exe");
  const codex = args.codex ?? findBackend(app);
  execFileSync(codex, ["--version"], {windowsHide: true, timeout: 10000, stdio: "ignore"});
  const project = realpathSync(args.project ?? root);
  if (!statSync(project).isDirectory()) throw Error("Project must be a directory");
  const output = join(root, ".router-memory", "desktop");
  const csc = join(process.env.WINDIR, "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
  const shim = join(output, "jev-desktop-shim.exe");
  if (args.check) {
    const running = powershell("@(Get-Process ChatGPT,chatgpt-desktop -ErrorAction SilentlyContinue).Count").trim() !== "0";
    console.log(JSON.stringify({app, codex, compiler:existsSync(csc), running, project, router, launch:false}));
    return;
  }
  if (args.prepare || !existsSync(shim)) {
    mkdirSync(output, {recursive:true});
    execFileSync(csc, ["/nologo", "/target:exe", "/optimize+", "/out:" + shim, join(root, "src", "desktop-shim.cs")],
      {windowsHide:true, timeout:30000, stdio:"inherit"});
  }
  if (args.prepare) return;
  const models = {};
  for (const tier of ["cheap", "standard", "hard"]) {
    models[tier] = args["model-" + tier] ?? process.env["ROUTER_MODEL_" + tier.toUpperCase()];
  }
  const env = {
    ...desktopLaunchEnvironment(process.env),
    CODEX_CLI_PATH: shim, JEV_DESKTOP_CODEX: codex, JEV_DESKTOP_NODE: process.execPath,
    JEV_DESKTOP_ENTRY: join(root, "src", "desktop-entry.js"), JEV_DESKTOP_PROJECT: project,
    JEV_DESKTOP_ROUTER: router, JEV_DESKTOP_MODE: mode, JEV_DESKTOP_MODELS: JSON.stringify(models),
    JEV_DESKTOP_LOG: join(root, "routes.log"),
  };
  powershell(readFileSync(join(root, "src", "start-desktop.ps1"), "utf8"),
    {env, cwd:project, stdio:["ignore","ignore","inherit"]});
}

try { main(); }
catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
