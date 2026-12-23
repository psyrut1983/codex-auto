const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const { readFileSync, writeFileSync } = require("node:fs");
const assert = require("node:assert/strict");
const { resolve, join } = require("node:path");
const profile = join(process.env.LOCALAPPDATA, "CodexAuto");
const log = join(__dirname, "luna-test.log");
const source = resolve(process.argv[3] ?? join(__dirname, "src"));
writeFileSync(log, "");
const child = spawn(join(profile, ".router-memory/desktop/jev-desktop-shim.exe"), ["app-server"], {
  windowsHide: true,
  env: { ...process.env, JEV_DESKTOP_CODEX: process.argv[2], JEV_DESKTOP_NODE: process.execPath,
    JEV_DESKTOP_ENTRY: join(source, "desktop-entry.js"), JEV_DESKTOP_PROJECT: __dirname,
    JEV_DESKTOP_ROUTER: "luna", JEV_DESKTOP_LOG: log },
});
child.stderr.pipe(process.stderr);
const pending = new Map();
const turns = [];
const threads = new Set();
const activeTurns = new Set();
let overlapping = false;
let sequence = 0;
const send = message => child.stdin.write(JSON.stringify(message) + "\n");
const ask = (method, params) => new Promise((resolve, reject) => {
  const id = ++sequence;
  pending.set(id, { resolve, reject });
  send({ id, method, params });
});
const answers = new Map();
createInterface({ input: child.stdout }).on("line", line => {
  const message = JSON.parse(line);
  if (message.method === "thread/started") threads.add(message.params.thread.id);
  if (message.method === "turn/started") {
    activeTurns.add(message.params.turn.id);
    if (activeTurns.size > 1) overlapping = true;
  }
  if (message.method === "turn/completed") activeTurns.delete(message.params.turn.id);
  if (!message.method && pending.has(message.id)) {
    const request = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) request.reject(Error(message.error.message));
    else request.resolve(message.result);
  }
  if (message.method === "item/completed" && message.params.item.type === "agentMessage") {
    answers.set(message.params.turnId, message.params.item.text);
  }
  if (message.method === "turn/completed") turns.push(message.params);
  if (message.method && message.id != null) {
    send({ id: message.id, error:{code:-32601,message:"Not available in verification."} });
  }
});
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const timer = setTimeout(() => { console.error("Verification timed out"); process.exitCode = 1; child.kill(); }, 240000);
child.on("exit", () => clearTimeout(timer));
async function check(threadId, text, expected, answerMatch) {
  const entries = () => readFileSync(log,"utf8").trim().split(/\r?\n/).filter(Boolean);
  const start = entries().length, turnStart = turns.length;
  await ask("turn/start", { threadId, input:[{ type:"text", text, text_elements:[] }],
    collaborationMode: {mode:"default", settings:{model:"gpt-6-luna", developer_instructions:null}} });
  for (let attempt = 0; turns.length < turnStart + expected.length && attempt < 240; attempt++) {
    await wait(250);
    if (turns.length === turnStart + 1 && expected.length === 2 &&
        !answers.get(turns.at(-1).turn.id)?.startsWith("Передаю задачу")) break;
  }
  await wait(700);
  const routes = entries().slice(start).map(line => line.split(/\s+/)[1]);
  const completed = turns.slice(turnStart);
  console.log(JSON.stringify({text, routes, turns: completed.map(x=>[x.turn.status, answers.get(x.turn.id)?.slice(0,200)])}));
  const rows = entries().slice(start);
  if (expected.length === 2 || expected[0] === "gpt-6-luna" && !text.startsWith("Луна:")) {
    assert.match(rows[0] ?? "", /gpt-6-luna\s+medium\s+luna-first\s+.*triage=v4/);
  } else {
    assert.match(rows[0] ?? "", /\s+rules\s/);
  }
  if (expected.length === 2) {
    assert.match(rows[1] ?? "", /\s+luna-handoff\s/);
    assert.equal(answers.get(completed[0].turn.id).trim(), expected[1] === "gpt-6.2-sol"
      ? "Передаю задачу в Sol." : "Передаю задачу в Astra.");
  }
  assert.deepEqual(routes, expected);
  assert.equal(completed.length, expected.length);
  assert.ok(completed.every(x => x.threadId === threadId && x.turn.status === "completed"));
  if (answerMatch) assert.match(answers.get(completed.at(-1).turn.id) ?? "", answerMatch);
}
(async () => {
  await ask("initialize",{clientInfo:{name:"codex_auto_verify",version:"1"},capabilities:{experimentalApi:true}});
  send({method:"initialized"});
  const {thread} = await ask("thread/start",{cwd:__dirname,ephemeral:true,sandbox:"read-only",approvalPolicy:"never"});
  const luna="gpt-6-luna",sol="gpt-6.2-sol",astra="gpt-6.3-astra";
  await check(thread.id,"Переведи «Доброе утро» на английский. Ответь только переводом.",[luna],/good morning/i);
  await check(thread.id,"Напиши пример реализации Python функции unique_27 для выделения уникальных значений с сохранением порядка и обработкой невалидного ввода. Приведи короткий тест. Ответь не более чем 12 строками.",[luna,sol],/def\s+unique_27/);
  await check(thread.id,"Как называлась функция в предыдущем ответе? Ответь только именем.",[luna],/unique_27/);
  await check(thread.id,"Спроектируй архитектуру распределённой системы бронирования с failover между регионами, идемпотентностью и гарантией отсутствия двойной брони. Дай краткую архитектурную записку в четырёх пунктах.",[luna,astra],/регион/i);
  for (const [prefix,model] of [["Луна",luna],["Sol",sol],["Астра",astra]]) {
    await check(thread.id,prefix+": ответь только числом 42",[model],/42/);
  }
  const rows = readFileSync(log,"utf8").trim().split(/\r?\n/);
  const ids = new Set(rows.map(row=>row.match(/chat=\w+\s+router=\d+/)?.[0]));
  console.log({threadCount:threads.size, turns:turns.length, overlapping, ids});
  assert.equal(threads.size,1);
  assert.equal(overlapping,false);
  assert.equal(ids.size,1);
  assert.ok(!ids.has(undefined));
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>child.stdin.end());

