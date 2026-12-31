import * as db from './db.js';
import { DEFAULT_CATEGORIES } from './core/categories.js';
import { buildLedger } from './core/finance.js';
import { todayISO, monthOf, addMonths } from './core/util.js';
import { $, esc, sheet, closeSheet, toast, field, opts, catOpts } from './ui.js';
import * as dashboard from './views/dashboard.js';
import * as transactions from './views/transactions.js';
import * as analytics from './views/analytics.js';
import * as budget from './views/budget.js';
import * as home from './views/home.js';
import * as settings from './views/settings.js';
import * as importer from './views/import.js';

const VIEWS = [
  ['pulpit', 'Pulpit', dashboard, 'M3 12h7V3H3zm11 9h7v-9h-7zM3 21h7v-6H3zM14 3v6h7V3z'],
  ['transakcje', 'Transakcje', transactions, 'M4 6h16M4 12h16M4 18h10'],
  ['analizy', 'Analizy', analytics, 'M4 20V10M10 20V4M16 20v-7M22 20H2'],
  ['budzet', 'Budżet', budget, 'M12 3a9 9 0 1 0 9 9h-9zM15 3.5V9h5.500A9 9 0 0 0 15 3.500z'],
  ['dom', 'Dom i kredyt', home, 'M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6'],
  ['ustawienia', 'Ustawienia', settings, 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4'],
];

let today = todayISO();
const filters = { mode: 'month', month: monthOf(today), from: '', to: '', account: '', category: '', merchant: '', skipHome: false, q: '', show: '' };

const ctx = {
  state: null, ledger: [], today, filters,
  cat: id => ctx.state.categories.find(c => c.id === id) || { id, name: 'Inne', icon: '❔', color: '#94a3b8', subs: [] },
  accountName: id => ctx.state.accounts.find(a => a.id === id)?.name || '—',
  refresh: () => render(),
  async commit(changes) {
    try { await db.write(changes); }
    catch (e) { console.error(e); toast('Nie udało się zapisać. Sprawdź miejsce na urządzeniu.'); throw e; }
    await ctx.reload();
  },
  async reload() {
    const state = await db.loadAll();
    const custom = new Map(state.categories.map(c => [c.id, c]));
    state.categories = [...DEFAULT_CATEGORIES.map(c => custom.get(c.id) || c), ...state.categories.filter(c => !DEFAULT_CATEGORIES.some(d => d.id === c.id))];
    const main = state.settings.find(s => s.id === 'main') || {};
    ctx.state = state;
    ctx.ledger = buildLedger({ ...state, settings: main }, today);
    document.documentElement.dataset.theme = main.theme || 'auto';
    render();
  },
};

function currentView() {
  const name = location.hash.replace('#/', '');
  return VIEWS.find(v => v[0] === name) || VIEWS[0];
}

let shown = '';
function render() {
  if (!ctx.state) return;
  const [name, label, view] = currentView();
  const y = scrollY;
  $('#title').textContent = label;
  $('#view').innerHTML = view.render(ctx);
  $('#nav').innerHTML = VIEWS.map(([n, l, , d]) => `<a href="#/${n}" class="${n === name ? 'on' : ''}"${n === name ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24"><path d="${d}"/></svg><span>${esc(n === 'dom' ? 'Dom' : l)}</span></a>`).join('');
  scrollTo(0, shown === name ? y : 0);
  shown = name;
}

const go = hash => { if (location.hash === hash) render(); else location.hash = hash; };

function filterSheet() {
  const f = filters, merchants = [...new Set(ctx.ledger.map(e => e.merchant))].sort((a, b) => a.localeCompare(b, 'pl'));
  sheet('Filtry', `<form data-form="filter-apply">
    ${field('Okres', `<select name="mode">${opts([['month', 'Miesiąc'], ['year', 'Rok'], ['range', 'Własny zakres'], ['all', 'Cała historia']], f.mode)}</select>`)}
    ${field('Miesiąc / rok', `<input type="month" name="month" value="${f.month}">`)}
    <div class="two">${field('Od (zakres)', `<input type="date" name="from" value="${f.from}">`)}${field('Do (zakres)', `<input type="date" name="to" value="${f.to}">`)}</div>
    ${field('Rachunek', `<select name="account">${opts([['', 'Wszystkie'], ...ctx.state.accounts.map(a => [a.id, a.name])], f.account)}</select>`)}
    ${field('Kategoria', `<select name="category">${catOpts(ctx.state.categories, f.category, { empty: 'Wszystkie', income: false })}</select>`)}
    ${field('Sklep', `<select name="merchant">${opts([['', 'Wszystkie'], ...merchants.map(m => [m, m])], f.merchant)}</select>`)}
    <label class="check"><input type="checkbox" name="skipHome" ${f.skipHome ? 'checked' : ''}> Pomiń wykończenie domu (pokazuje zwykłe życie)</label>
    <p class="muted">Filtr rachunku pomija ręczne zobowiązania, bo nie należą do żadnego rachunku.</p>
    <button class="btn wide">Pokaż</button></form>`);
}

const clearFilters = () => Object.assign(filters, { account: '', category: '', merchant: '', skipHome: false });

const actions = {
  close: closeSheet,
  go: (c, el) => go(el.dataset.href),
  'go-review': () => { clearFilters(); filters.q = ''; filters.show = 'review'; go('#/transakcje'); },
  drill: (c, el) => {
    if (el.dataset.category) filters.category = el.dataset.category;
    if (el.dataset.merchant) filters.merchant = el.dataset.merchant;
    filters.show = ''; filters.q = '';
    go('#/transakcje');
  },
  step: (c, el) => { filters.month = addMonths(filters.month, +el.dataset.d * (filters.mode === 'year' ? 12 : 1)); render(); },
  filters: filterSheet,
  'filter-apply': (c, form) => {
    const d = Object.fromEntries(new FormData(form));
    if (d.mode === 'range' && !(d.from && d.to && d.from <= d.to)) return toast('Podaj poprawny zakres dat');
    Object.assign(filters, d, { month: d.month || filters.month, skipHome: !!d.skipHome, show: '' });
    closeSheet(); render();
  },
  'clear-filters': () => { clearFilters(); render(); },
  tip: (c, el) => { const t = el.closest('.card')?.querySelector('.tip'); if (t) t.textContent = el.dataset.tip; },
  ...transactions.actions, ...analytics.actions, ...budget.actions, ...home.actions, ...settings.actions, ...importer.actions,
};

const run = (name, el) => Promise.resolve(actions[name]?.(ctx, el)).catch(e => { console.error(e); toast('Coś poszło nie tak: ' + e.message); });

document.addEventListener('click', e => { const el = e.target.closest('[data-action]'); if (el) { if (el.tagName === 'BUTTON') e.preventDefault(); run(el.dataset.action, el); } });
document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el) run(el.dataset.change, el); });
document.addEventListener('input', e => { const el = e.target.closest('[data-input]'); if (el) run(el.dataset.input, el); });
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.dataset.form) run(e.target.dataset.form, e.target); });
window.addEventListener('hashchange', () => { closeSheet(); render(); });

// Aplikacja na iPhonie bywa wznawiana po kilku dniach – odświeżamy "dziś".
document.addEventListener('visibilitychange', () => {
  const now = todayISO();
  if (document.hidden || now === today || !ctx.state) return;
  if (filters.month === monthOf(today)) filters.month = monthOf(now);
  today = ctx.today = now;
  ctx.reload();
});

(async () => {
  try {
    await db.open();
    await ctx.reload();
    navigator.storage?.persist?.();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);
  } catch (e) {
    console.error(e);
    $('#view').innerHTML = `<div class="card"><h2>Nie można uruchomić</h2><p>Przeglądarka nie udostępnia pamięci lokalnej (np. tryb prywatny). ${esc(e.message)}</p></div>`;
  }
})();
