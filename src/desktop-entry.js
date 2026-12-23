
import { appendFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { startDesktopHost } from "./desktop-host.js";

import { routeTask } from "./router.js";
import { lunaThreadParams, planLunaTurn } from "./luna-dispatch.js";
                                       

try {
  const project = process.env.JEV_DESKTOP_PROJECT ;
  const executable = process.env.JEV_DESKTOP_CODEX ;
  if (!project || !executable) throw new Error("Missing launch environment");
  const router = process.env.JEV_DESKTOP_ROUTER ?? "jev";
  const mode = (process.env.JEV_DESKTOP_MODE ?? "balanced")        ;
  if (!["luna", "rules", "manual"].includes(router) || !["balanced", "economy", "quality"].includes(mode)) throw new Error("Invalid launch options");
  const models = JSON.parse(process.env.JEV_DESKTOP_MODELS ?? "{}");
  const metadata = entry => {
    if (!process.env.JEV_DESKTOP_LOG || entry.event !== "route-selected") return;
    const chat = createHash("sha256").update(entry.threadId).digest("hex").slice(0, 12);
    const line = [new Date().toISOString(), entry.model, entry.effort, entry.source,
      "chat=" + chat, "router=" + process.pid,
      ...(entry.source === "luna-first" ? ["triage=v4"] : []),
      ...(entry.fallback ? ["triage=config-unavailable"] : [])].join("  ");
    try { appendFileSync(process.env.JEV_DESKTOP_LOG, line + "\r\n"); } catch {}
  };
  metadata({ event: "proxy-started", router, mode });
  const host = startDesktopHost({ project, executable, args: process.argv.slice(2), env: process.env, input: process.stdin, output: process.stdout,
    manual: router === "manual",
    prepareThread: router === "luna" ? lunaThreadParams : undefined,
    planTurn: router === "luna" ? (params, task) => planLunaTurn(params, task, models) : undefined,
    manageThread: (p) => !p.remote && !p.remoteUrl,
    
    route: (task, context, signal, onRequestTiming) => Promise.resolve(routeTask(task, mode, { models })),
    metadata,
  });
  process.once("SIGINT", () => { void host.close(130); }); process.once("SIGTERM", () => { void host.close(143); });
  void host.closed.then((code) => { process.stdout.write("", () => process.exit(code)); });
} catch { process.stderr.write("Desktop proxy failed; no automatic retry.\n"); process.exitCode = 1; }
