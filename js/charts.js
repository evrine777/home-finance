import { esc } from './ui.js';
import { fmt, fmt0 } from './core/util.js';

/** Słupki dochody/wydatki; dotknięcie miesiąca pokazuje wartości. */
export function trendChart(data) {
  const W = 360, H = 170, max = Math.max(1, ...data.flatMap(d => [d.income, d.expense]));
  const slot = W / data.length, bw = Math.min(11, slot / 2 - 3);
  const rect = (x, v, cls) => { const h = Math.max(0, v) / max * (H - 30); return `<rect x="${x}" y="${H - 20 - h}" width="${bw}" height="${h}" rx="3" class="${cls}"/>`; };
  const tip = d => `${d.label}: dochody ${fmt(d.income)}, wydatki ${fmt(d.expense)}, bilans ${fmt(d.income - d.expense)}`;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Trend dochodów i wydatków">
    <line x1="0" x2="${W}" y1="${H - 20}" y2="${H - 20}" class="axis"/><text x="0" y="9">${esc(fmt0(max))}</text>
    ${data.map((d, i) => { const c = i * slot + slot / 2; return `<g data-action="tip" data-tip="${esc(tip(d))}">
      <rect x="${i * slot}" y="0" width="${slot}" height="${H}" fill="transparent"/>${rect(c - bw - 1, d.income, 'in')}${rect(c + 1, d.expense, 'out')}
      <text x="${c}" y="${H - 6}" text-anchor="middle">${esc(d.short)}</text><title>${esc(tip(d))}</title></g>`; }).join('')}
  </svg><div class="legend"><span><i class="in"></i>Dochody</span><span><i class="out"></i>Wydatki</span></div><p class="tip muted">Dotknij miesiąc, aby zobaczyć kwoty.</p>`;
}

export function donut(items) {
  const total = items.reduce((a, x) => a + x.value, 0);
  if (!total) return '<p class="empty">Brak wydatków w tym okresie.</p>';
  let offset = 25;
  const arcs = items.map(x => {
    const share = x.value / total * 100;
    const out = `<circle r="15.915" cx="21" cy="21" fill="none" stroke="${esc(x.color)}" stroke-width="6" stroke-dasharray="${share} ${100 - share}" stroke-dashoffset="${offset}" data-action="drill" data-category="${esc(x.id)}"><title>${esc(x.label)}: ${esc(fmt(x.value))}</title></circle>`;
    offset -= share;
    return out;
  }).join('');
  return `<div class="donut"><div class="ring"><svg viewBox="0 0 42 42">${arcs}</svg><div><b>${esc(fmt0(total))}</b><small>razem</small></div></div>
    <ul>${items.map(x => `<li><button data-action="drill" data-category="${esc(x.id)}"><i style="background:${esc(x.color)}"></i><span>${esc(x.label)}</span><b>${esc(fmt0(x.value))}</b><small>${Math.round(x.value / total * 100)}%</small></button></li>`).join('')}</ul></div>`;
}

/** Narastające wydatki: bieżący miesiąc vs poprzedni, z prognozą (linia przerywana). */
export function paceChart({ current, previous, forecast, days }) {
  const W = 360, H = 130, max = Math.max(1, forecast || 0, ...current, ...previous);
  const pt = (v, i) => `${(i / Math.max(1, days - 1) * W).toFixed(1)},${(H - 8 - v / max * (H - 20)).toFixed(1)}`;
  const line = (arr, cls) => arr.length ? `<polyline class="${cls}" points="${arr.slice(0, days).map(pt).join(' ')}"/>` : '';
  const dash = forecast && current.length && current.length < days ? `<polyline class="fc" points="${pt(current.at(-1), current.length - 1)} ${pt(forecast, days - 1)}"/>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" class="chart pace" role="img" aria-label="Wydatki narastająco">${line(previous, 'prev')}${line(current, 'cur')}${dash}</svg>
    <div class="legend"><span><i class="cur"></i>Ten miesiąc</span><span><i class="prev"></i>Poprzedni</span></div>`;
}

export function columns(data) {
  const max = Math.max(1, ...data.map(d => d.value));
  return `<div class="columns">${data.map(d => `<button data-action="tip" data-tip="${esc(`${d.label}: ${fmt(d.value)}`)}"><i style="height:${Math.max(1, d.value / max * 80)}px"></i><small>${esc(d.short)}</small></button>`).join('')}</div><p class="tip muted">Maks. ${esc(fmt0(max))}</p>`;
}
