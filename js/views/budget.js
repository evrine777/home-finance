import { esc, card, bar, fmt, fmt0, field, sheet, closeSheet, toast } from '../ui.js';
import { budgetStatus, summarize } from '../core/finance.js';
import { addMonths, monthName, monthOf, parseAmount, groszToInput, pct } from '../core/util.js';

export function render(ctx) {
  const month = ctx.filters.month, b = budgetStatus(ctx.state, ctx.ledger.filter(e => e.date <= ctx.today), month);
  const rows = [...b.rows].sort((x, y) => (y.ratio ?? -1) - (x.ratio ?? -1) || y.used - x.used);
  const over = rows.filter(r => r.ratio > 1), near = rows.filter(r => r.ratio >= 0.8 && r.ratio <= 1);
  return `<div class="filters"><div class="stepper"><button class="icon" data-action="bmonth" data-d="-1">‹</button><strong>${esc(monthName(month))}</strong><button class="icon" data-action="bmonth" data-d="1">›</button></div>
    <button class="btn ghost" data-action="suggest">Zaproponuj limity</button></div>
  <section class="hero card"><small>Pozostało w budżecie</small><b class="big num ${b.limit - b.used >= 0 ? 'pos' : 'neg'}">${fmt(b.limit - b.used)}</b>
    <div class="between"><span class="muted">wydano ${fmt0(b.used)} z ${fmt0(b.limit)}</span><b>${pct(b.ratio)}</b></div>${bar(b.ratio || 0)}
    <small class="muted">Poza limitami: ${fmt(b.unbudgeted)}</small></section>
  ${over.length ? `<div class="banner danger">Przekroczone: ${over.map(r => `${esc(r.category.name)} (${fmt0(-r.left)})`).join(', ')}</div>` : ''}
  ${near.length ? `<div class="banner warn">Blisko limitu (≥80%): ${near.map(r => esc(r.category.name)).join(', ')}</div>` : ''}
  ${card('Limity kategorii', `<ul class="list">${rows.map(r => `<li><button class="row col" data-action="edit-budget" data-id="${esc(r.category.id)}">
    <div class="between"><span>${r.category.icon} ${esc(r.category.name)}${r.override ? ' <small class="info">tylko ten miesiąc</small>' : ''}</span>
    <span class="num">${r.limit ? `${fmt0(r.used)} / ${fmt0(r.limit)}` : `${fmt0(r.used)} <small class="muted">bez limitu</small>`}</span></div>
    ${r.limit ? `${bar(r.ratio)}<small class="${r.left < 0 ? 'neg' : 'muted'}">${r.left < 0 ? `przekroczenie ${fmt(-r.left)}` : `zostało ${fmt(r.left)}`}</small>` : ''}</button></li>`).join('')}</ul>`)}`;
}

export const actions = {
  bmonth: (ctx, el) => { ctx.filters.month = addMonths(ctx.filters.month, +el.dataset.d); ctx.refresh(); },
  'edit-budget': (ctx, el) => {
    const c = ctx.cat(el.dataset.id), month = ctx.filters.month;
    const own = ctx.state.budgets.find(b => b.categoryId === c.id && b.month === month);
    const def = ctx.state.budgets.find(b => b.categoryId === c.id && !b.month);
    sheet(`Limit: ${c.name}`, `<form data-form="budget" data-id="${esc(c.id)}">
      ${field('Limit miesięczny (zł, puste = brak)', `<input name="limit" inputmode="decimal" value="${groszToInput((own || def)?.limit)}">`)}
      <label class="check"><input type="checkbox" name="only" ${own ? 'checked' : ''}> Tylko ${esc(monthName(month))}</label><button class="btn wide">Zapisz</button></form>`);
  },
  budget: async (ctx, form) => {
    const categoryId = form.dataset.id, month = ctx.filters.month, only = form.only.checked;
    const limit = form.limit.value.trim() ? parseAmount(form.limit.value) : 0;
    if (limit == null || limit < 0) return toast('Nieprawidłowa kwota');
    const id = only ? `${month}:${categoryId}` : categoryId, del = [];
    const put = limit ? [{ id, categoryId, month: only ? month : null, limit }] : [];
    if (!limit) del.push(id);
    if (!only) del.push(`${month}:${categoryId}`);
    closeSheet();
    await ctx.commit({ put: { budgets: put }, del: { budgets: del } });
  },
  suggest: async ctx => {
    const now = monthOf(ctx.today);
    const hist = [1, 2, 3].map(n => summarize(ctx.ledger.filter(e => e.month === addMonths(now, -n)))).filter(s => s.expense);
    const put = ctx.state.categories.filter(c => c.kind === 'expense' && c.id !== 'other' && !ctx.state.budgets.some(b => b.categoryId === c.id && !b.month)).map(c => {
      const avg = hist.reduce((a, s) => a + (s.byCategory[c.id] || 0), 0) / (hist.length || 1);
      return { id: c.id, categoryId: c.id, month: null, limit: Math.ceil(avg / 5000) * 5000 };
    }).filter(b => b.limit > 0);
    if (!put.length) return toast('Brak nowych propozycji (potrzebna historia)');
    if (!confirm(`Ustawić limity dla ${put.length} kategorii bez limitu na podstawie średniej z ${hist.length} mies.?`)) return;
    await ctx.commit({ put: { budgets: put } });
    toast('Limity ustawione');
  },
};
