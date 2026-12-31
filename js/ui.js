import { fmt, fmt0, addMonths, monthOf, addDays, diffDays, monthName, dayIn, fmtDate } from './core/util.js';

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const opts = (list, selected) => list.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(selected ?? '') ? ' selected' : ''}>${esc(l)}</option>`).join('');
export const catOpts = (cats, selected, { empty, income = true } = {}) =>
  (empty ? `<option value="">${esc(empty)}</option>` : '') + opts(cats.filter(c => income || c.kind === 'expense').map(c => [c.id, `${c.icon} ${c.name}`]), selected);
export const field = (label, html) => `<label class="field"><span>${esc(label)}</span>${html}</label>`;
export const money = (g, cls = '') => `<span class="num ${cls}">${fmt(g)}</span>`;
export const bar = (ratio, color) => `<div class="bar"><i style="width:${Math.min(100, Math.max(0, ratio * 100))}%${color ? `;background:${esc(color)}` : ''}" class="${ratio > 1 ? 'over' : ratio >= 0.8 ? 'warn' : ''}"></i></div>`;
export const card = (title, body, extra = '') => `<section class="card">${title ? `<header><h2>${esc(title)}</h2>${extra}</header>` : ''}${body}</section>`;
export const empty = text => `<p class="empty">${esc(text)}</p>`;

export function sheet(title, html) {
  const d = $('#sheet');
  const msg = d.querySelector('#toast');
  if (msg) { msg.hidden = true; document.body.append(msg); }
  d.innerHTML = `<div class="sheet-head"><h2>${esc(title)}</h2><button class="icon" data-action="close" aria-label="Zamknij">✕</button></div><div class="sheet-body">${html}</div>`;
  if (!d.open) d.showModal();
  $('.sheet-body', d).scrollTop = 0;
}
export const closeSheet = () => $('#sheet').open && $('#sheet').close();

let timer;
export function toast(message, label, onClick) {
  const t = $('#toast');
  // Toast musi być wewnątrz otwartego dialogu, inaczej chowa się pod nim.
  (($('#sheet').open) ? $('#sheet') : document.body).append(t);
  t.innerHTML = `<span>${esc(message)}</span>${label ? `<button>${esc(label)}</button>` : ''}`;
  t.hidden = false;
  if (label) $('button', t).onclick = () => { t.hidden = true; onClick(); };
  clearTimeout(timer);
  timer = setTimeout(() => { t.hidden = true; }, label ? 7000 : 3500);
}

/** Zakres dat dla filtrów oraz okres porównawczy. */
export function period(f, today) {
  if (f.mode === 'year') {
    const y = f.month.slice(0, 4), current = y === today.slice(0, 4);
    return { from: `${y}-01-01`, to: `${y}-12-31`, label: y, prev: { from: `${y - 1}-01-01`, to: current ? `${y - 1}${today.slice(4).replace('02-29', '02-28')}` : `${y - 1}-12-31` }, prevLabel: current ? 'ten sam okres rok wcześniej' : String(y - 1) };
  }
  if (f.mode === 'range' && f.from && f.to) {
    const len = diffDays(f.to, f.from) + 1;
    return { from: f.from, to: f.to, label: `${fmtDate(f.from)} – ${fmtDate(f.to)}`, prev: { from: addDays(f.from, -len), to: addDays(f.from, -1) }, prevLabel: 'poprzedni okres' };
  }
  if (f.mode === 'all') return { from: '', to: '', label: 'Cała historia', prev: null };
  const m = f.month, p = addMonths(m, -1), current = m === monthOf(today);
  return { from: `${m}-01`, to: dayIn(m, 31), label: monthName(m), month: m, prev: { from: `${p}-01`, to: dayIn(p, current ? +today.slice(8) : 31) }, prevLabel: current ? 'te same dni poprz. miesiąca' : 'poprzedni miesiąc' };
}

export function filterBar(ctx) {
  const f = ctx.filters, p = period(f, ctx.today);
  const active = [f.account && ctx.accountName(f.account), f.category && ctx.cat(f.category).name, f.merchant, f.skipHome && 'bez wykończenia domu'].filter(Boolean);
  const step = f.mode === 'month' || f.mode === 'year';
  return `<div class="filters">
    <div class="stepper">${step ? '<button class="icon" data-action="step" data-d="-1" aria-label="Poprzedni">‹</button>' : ''}<strong>${esc(p.label)}</strong>${step ? '<button class="icon" data-action="step" data-d="1" aria-label="Następny">›</button>' : ''}</div>
    <button class="btn ghost" data-action="filters">Filtry${active.length ? ` (${active.length})` : ''}</button>
  </div>${active.length ? `<div class="chips">${active.map(a => `<span class="chip">${esc(a)}</span>`).join('')}<button class="link" data-action="clear-filters">Wyczyść</button></div>` : ''}`;
}
export { fmt, fmt0 };
