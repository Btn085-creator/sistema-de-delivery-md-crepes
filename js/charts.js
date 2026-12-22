// Gráfico de barras em SVG, sem dependências: dica ao passar o mouse e tabela alternativa.
import { esc } from './util.js';

function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

/**
 * data: [{ label, value, tip }]; opts: { fmt(v), fmtAxis(v), labelEvery, height, caption }
 */
export function barChart(el, data, opts = {}) {
  const W = 640, H = opts.height || 220, L = 52, R = 8, T = 10, B = 26;
  const fmt = opts.fmt || ((v) => String(v));
  const fmtAxis = opts.fmtAxis || fmt;
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const iw = W - L - R, ih = H - T - B;
  const bw = iw / Math.max(1, data.length);
  const gap = Math.min(4, bw * 0.25);
  const every = opts.labelEvery || Math.ceil(data.length / 10);
  const y = (v) => T + ih - (v / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const bars = data.map((d, i) => {
    const x = L + i * bw + gap / 2, w = Math.max(1, bw - gap), h = Math.max(0, T + ih - y(d.value));
    const r = Math.min(4, w / 2, h);
    // topo arredondado, base reta no eixo
    const path = h <= 0 ? '' : `M${x},${T + ih} V${T + ih - h + r} Q${x},${T + ih - h} ${x + r},${T + ih - h} H${x + w - r} Q${x + w},${T + ih - h} ${x + w},${T + ih - h + r} V${T + ih} Z`;
    return `<path class="bar" data-i="${i}" d="${path}"/>`;
  }).join('');
  const hits = data.map((d, i) => `<rect class="hit" data-i="${i}" x="${L + i * bw}" y="${T}" width="${bw}" height="${ih}"/>`).join('');
  const xl = data.map((d, i) => (i % every === 0 ? `<text x="${L + i * bw + bw / 2}" y="${H - 8}" text-anchor="middle">${esc(d.label)}</text>` : '')).join('');
  const yl = ticks.map((t) => `<text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${esc(fmtAxis(t))}</text>`).join('');
  const gl = ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>`).join('');
  const tableId = 'tb' + Math.random().toString(36).slice(2, 7);
  el.innerHTML = `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.caption || 'Gráfico')}">
      <g class="grid">${gl}</g><g>${bars}</g><g class="axis">${yl}${xl}</g><g>${hits}</g></svg><div class="tip"></div></div>
    <button class="link-sm" data-toggle-table="${tableId}">Ver como tabela</button>
    <div id="${tableId}" hidden class="tbl-wrap"><table class="tbl"><thead><tr><th>${esc(opts.labelHead || 'Período')}</th><th class="num">${esc(opts.valueHead || 'Valor')}</th></tr></thead>
    <tbody>${data.map((d) => `<tr><td>${esc(d.tip || d.label)}</td><td class="num">${esc(fmt(d.value))}</td></tr>`).join('')}</tbody></table></div>`;
  const svg = el.querySelector('svg'), tip = el.querySelector('.tip'), box = el.querySelector('.chart');
  const show = (e) => {
    const i = e.target.dataset?.i; if (i == null) return;
    const d = data[i];
    svg.querySelectorAll('.bar').forEach((b) => b.classList.toggle('hover', b.dataset.i === i));
    const rect = svg.getBoundingClientRect(), s = rect.width / W;
    tip.style.display = 'block';
    tip.style.left = (L + i * bw + bw / 2) * s + 'px';
    tip.style.top = Math.max(18, y(d.value) * s) + 'px';
    tip.innerHTML = `${esc(d.tip || d.label)}<br><b>${esc(fmt(d.value))}</b>`;
  };
  svg.addEventListener('mousemove', show);
  svg.addEventListener('touchstart', show, { passive: true });
  box.addEventListener('mouseleave', () => { tip.style.display = 'none'; svg.querySelectorAll('.bar').forEach((b) => b.classList.remove('hover')); });
  el.querySelector('[data-toggle-table]').onclick = (e) => { const t = el.querySelector('#' + tableId); t.hidden = !t.hidden; e.target.textContent = t.hidden ? 'Ver como tabela' : 'Ocultar tabela'; };
}
