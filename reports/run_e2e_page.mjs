// Scratch: e2e sayfa betiğini CDP ile koştur ve raporu bas (kalıcı değil).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const script = readFileSync(join(HERE, '..', 'scripts', 'e2e_panel_framing_page.js'), 'utf8');
const port = process.env.CDP_PORT || '9333';
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find((t) => t.type === 'page' && /Votex/i.test(t.title)) || list.find((t) => t.type === 'page');
if (!page) { console.error('no page target'); process.exit(2); }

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

// Taze sayfa: aynı sekmede ikinci koşum panel durumunu devralırdı.
await send('Page.enable', {});
await send('Page.navigate', { url: process.env.E2E_URL || 'http://127.0.0.1:1420/' });
await new Promise((r) => setTimeout(r, 5000));

const target = await send('Runtime.evaluate', { expression: 'JSON.stringify({href: location.href, module: document.body?.dataset?.module, ready: document.readyState})', returnByValue: true });
console.log('sayfa:', target.result.value);

const out = await send('Runtime.evaluate', { expression: script, awaitPromise: true, returnByValue: true, timeout: 300000 });
if (out.exceptionDetails) {
  console.error('EXCEPTION:', JSON.stringify(out.exceptionDetails, null, 2).slice(0, 4000));
  process.exit(1);
}
const report = out.result.value || {};
const checks = report.checks || [];
for (const c of checks) console.log(`${c.ok ? '✓' : '✗'} ${c.name}${c.detail ? ` — ${c.detail}` : ''}`);
console.log('\ninfo:', JSON.stringify(report.info, null, 2));
if (report.errors?.length) console.log('errors:', report.errors.slice(0, 10));
const failed = checks.filter((c) => !c.ok);
console.log(`\n${failed.length ? '✗ BAŞARISIZ' : '✓ TAMAM'} — ${checks.length - failed.length}/${checks.length} kontrol geçti`);
ws.close();
process.exit(failed.length ? 1 : 0);
