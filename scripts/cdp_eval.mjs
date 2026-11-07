// Minimal CDP client (Node >=22 global WebSocket) — evaluate an expression on the Votex page.
// Usage: node scripts/cdp_eval.mjs '<js expression returning JSON-able value>'
const port = process.env.CDP_PORT || "9333";
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find((t) => t.type === "page" && /Votex/i.test(t.title)) || list[0];
if (!page) { console.error("no page target"); process.exit(2); }
const expr = process.argv[2];
if (!expr) { console.error("no expression"); process.exit(2); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const send = (method, params) => new Promise((res, rej) => {
  const mid = ++id;
  pending.set(mid, { res, rej });
  ws.send(JSON.stringify({ id: mid, method, params }));
});
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { res, rej } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? rej(new Error(JSON.stringify(msg.error))) : res(msg.result);
  }
};
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
const out = await send("Runtime.evaluate", {
  expression: expr,
  awaitPromise: true,
  returnByValue: true,
});
if (out.exceptionDetails) {
  console.error(JSON.stringify(out.exceptionDetails, null, 2));
  process.exit(1);
}
const v = out.result.value;
console.log(typeof v === "string" ? v : JSON.stringify(v, null, 2));
ws.close();
process.exit(0);
