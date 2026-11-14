import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const summary = JSON.parse(fs.readFileSync(path.join(dir, 'summary.json')));
const input = fs.readFileSync(summary.input);
const hash = crypto.createHash('sha256').update(input).digest('hex');
const esc = v => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const counts = [];
const panels = summary.cases.map(test => {
  const data = JSON.parse(fs.readFileSync(path.join(dir, `${test.case}.json`)));
  const s = data.structures;
  for (const k of ['chambers', 'tunnels', 'metals']) assert.equal(s[k].length, test[k]);
  counts.push({ case: test.case, chambers: s.chambers.length, tunnels: s.tunnels.length, metals: s.metals.length,
    greenLineTunnels: s.tunnels.filter(v => v.evidence.reasons.includes('green_line')).length,
    linkedTunnels: s.tunnels.filter(v => v.evidence.reasons.some(r => r === 'vpe/geo_link' || r === 'path_link')).length,
    redHostTunnels: s.tunnels.filter(v => v.evidence.reasons.includes('rewrite:red_interior_host')).length,
    rescuedTunnels: s.tunnels.filter(v => v.evidence.reasons.includes('rewrite:through_red_rescue')).length,
    visibleAt50: s.chambers.filter(v => v.confidence >= .5).length + s.tunnels.filter(v => v.confidence >= .5).length + s.metals.length });
  const marks = [];
  const rows = [];
  const colors = { chambers: '#56caff', tunnels: '#ffe074', metals: '#ff7575' };
  for (const k of ['chambers', 'tunnels', 'metals']) s[k].forEach((v, i) => {
    const id = `${k === 'chambers' ? 'O' : k === 'tunnels' ? 'T' : 'M'}${i + 1}`;
    const color = colors[k];
    let x = v.cx, y = v.cy;
    if (k === 'tunnels') {
      x = (v.x0 + v.x1) / 2; y = (v.y0 + v.y1) / 2;
      marks.push(`<line x1="${v.x0*1000}" y1="${v.y0*600}" x2="${v.x1*1000}" y2="${v.y1*600}" stroke="${color}" stroke-width="3" stroke-dasharray="8 5"/>`);
    }
    marks.push(`<circle cx="${x*1000}" cy="${y*600}" r="12" fill="#101722" stroke="${color}" stroke-width="2"/><text x="${x*1000}" y="${y*600+4}" text-anchor="middle" fill="white" font-size="12">${id}</text>`);
    rows.push(`<tr><td>${id}</td><td>${esc(v.kind ?? k)}</td><td>${(v.confidence*100).toFixed(1)}%</td><td>${esc(v.evidence.reasons.join(' · '))}</td></tr>`);
  });
  const crop = data.crop;
  assert.ok(crop?.cleanedW > 0 && crop?.cleanedH > 0);
  // Source preview matches the production crop; normalized candidate coordinates use this crop.
  const srcW = data.sourceW, srcH = data.sourceH;
  const nested = `<svg viewBox="${crop.left} ${crop.top} ${crop.cleanedW} ${crop.cleanedH}" x="0" y="0" width="1000" height="600" preserveAspectRatio="none"><image width="${srcW}" height="${srcH}" href="data:image/jpeg;base64,${input.toString('base64')}"/></svg>`;
  return `<section><h2>${esc(test.case)}</h2><p>${s.chambers.length} oda/şaft · ${s.tunnels.length} tünel · ${s.metals.length} metal anomalisi</p><svg viewBox="0 0 1000 600" role="img" aria-label="${esc(test.case)} aday konumları">${nested}${marks.join('')}</svg><p class="note">İşaretler kırpılmış 2D görüntü koordinatlarıdır; gerçek saha konumu veya doğrulanmış duvar sınırı değildir.</p><table><thead><tr><th>Aday</th><th>Tür</th><th>Skor</th><th>Üretim gerekçeleri</th></tr></thead><tbody>${rows.join('')}</tbody></table></section>`;
});
fs.writeFileSync(path.join(dir, 'candidate-counts.json'), JSON.stringify({ inputSha256: hash, counts }, null, 2));
fs.writeFileSync(path.join(dir, 'comparison.html'), `<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sarnıç — aday üretim teşhisi</title><style>body{font:16px system-ui;background:#101722;color:#e5edf6;margin:24px auto;max-width:1100px;padding:0 20px}h1,h2{color:#83d6ff}section{background:#192432;padding:20px;margin:24px 0;border-radius:12px}svg{width:100%;max-height:650px}table{width:100%;border-collapse:collapse;font-size:13px}td,th{padding:9px;text-align:left;border-bottom:1px solid #3a4657}td:last-child{overflow-wrap:anywhere}.note{color:#bec9d7;font-size:14px}code{overflow-wrap:anywhere}</style><h1>Sarnıç: hangi kural kaç aday üretiyor?</h1><p>Bugünkü kaynak kod, yerel yedek hesap motoru, min güven 0,45; sinyal/duvar ayarı 0,50; ek ipucu ve kademeli/derin tarama kapalı. Fiziksel kalibrasyon yok.</p><p><strong>Bu karşılaştırma aday üretimini gösterir; gerçek oda sayısını kanıtlamaz.</strong> Yan/üstten modlar tanı amaçlı karşılaştırıldı; açı haritasının fiziksel dönüşümü doğrulanmadı.</p><p>Motor durumu: ${esc(summary.engineStatus.label)}. HTTP hatası nedeniyle VPE kararı uygulanmadı.</p><p class="note">Girdi SHA256: <code>${hash}</code></p>${panels.join('')}</html>`);
console.log(JSON.stringify({ inputSha256: hash, counts }, null, 2));
