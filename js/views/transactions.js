import { esc, card, filterBar, period, fmt, catOpts, opts, field, empty, sheet, closeSheet, toast, $, $$ } from '../ui.js';
import { TYPES } from '../core/categories.js';
import { linkable, linkTotals } from '../core/finance.js';
import { matchObligations } from '../core/loans.js';
import { uid, norm, fmtDate, parseAmount, parseDate, diffDays, groszToInput, monthOf, addMonths, monthName } from '../core/util.js';
import { categorize, isP2P } from '../core/categorize.js';

let limit = 80;
const byId = (ctx, id) => ctx.state.transactions.find(t => t.id === id);

function rows(ctx) {
  const f = ctx.filters, p = period(f, ctx.today), q = norm(f.q || '');
  const { byExpense, byRefund } = linkTotals(ctx.state.refundLinks);
  const rata = f.category === 'loan' ? matchObligations(ctx.state).byTx : null;
  let list = ctx.state.transactions.filter(t => {
    if (f.show === 'review') return t.needsReview;
    return (!p.from || t.date >= p.from) && (!p.to || t.date <= p.to) &&
      (f.show !== 'out' || t.amount < 0) && (f.show !== 'in' || t.amount > 0);
  }).filter(t => (!f.account || t.accountId === f.account) &&
    (!f.category || t.categoryId === f.category || t.splits?.some(s => s.categoryId === f.category) || rata?.has(t.id)) &&
    (!f.merchant || t.merchant === f.merchant) && (!f.skipHome || t.categoryId !== 'home'));
  // Ręczne zobowiązania pokazujemy obok operacji bankowych (tylko do odczytu).
  if (f.show !== 'review' && f.show !== 'in' && !f.account) list = list.concat(ctx.ledger.filter(e => e.manual &&
    (!p.from || e.date >= p.from) && (!p.to || e.date <= p.to) && (!f.category || e.categoryId === f.category) && (!f.merchant || e.merchant === f.merchant))
    .map(e => ({ ...e, id: null, amount: -e.amount })));
  if (q) list = list.filter(t => norm(`${t.merchant} ${t.description || ''} ${t.counterparty || ''} ${t.comment || ''} ${(t.tags || []).join(' ')} ${ctx.cat(t.categoryId).name} ${fmt(t.amount)} ${(Math.abs(t.amount) / 100).toFixed(2).replace('.', ',')}`).includes(q));
  list.sort((a, b) => b.date.localeCompare(a.date));
  if (!list.length) return empty(f.show === 'review' ? 'Wszystko zweryfikowane.' : 'Brak transakcji dla wybranych filtrów.');
  let last = '', html = '';
  for (const t of list.slice(0, limit)) {
    if (t.date !== last) { last = t.date; html += `<h3 class="day">${fmtDate(t.date)}</h3>`; }
    const c = ctx.cat(t.categoryId);
    if (!t.id) { html += `<div class="tx"><span class="ico">${c.icon}</span><div class="grow"><b>${esc(t.merchant)}</b><small class="muted">zobowiązanie spoza importu</small></div><b class="num">${fmt(t.amount)}</b></div>`; continue; }
    const linked = byExpense.get(t.id) || byRefund.get(t.id) || 0;
    html += `<div class="tx${t.needsReview ? ' review' : ''}">
      <button class="ico" data-action="open-tx" data-id="${t.id}" aria-label="Szczegóły">${c.icon}</button>
      <div class="grow"><button class="name" data-action="open-tx" data-id="${t.id}">${esc(t.merchant)}</button>
        <div class="meta">${t.type === 'pending' ? '' : t.splits?.length ? `<button class="pill" data-action="open-tx" data-id="${t.id}">Podział ×${t.splits.length}</button>`
          : `<select class="pill" data-change="quick-cat" data-id="${t.id}" aria-label="Kategoria">${catOpts(ctx.state.categories, t.categoryId)}</select>`}
        <small class="muted">${[t.type === 'expense' ? '' : esc(TYPES[t.type]), t.needsReview && t.type !== 'pending' ? `pewność ${Math.round(t.confidence * 100)}%` : ''].filter(Boolean).join(' · ')}${(t.tags || []).map(x => ` #${esc(x)}`).join('')}${t.comment ? ' · 💬' : ''}</small></div></div>
      <div class="amt"><b class="num ${t.amount > 0 ? 'pos' : ''}">${fmt(t.amount)}</b>
        ${linked ? `<small class="info num">${t.amount < 0 ? `netto ${fmt(t.amount + linked)}`  : t.type === 'pending' ? 'częściowo' : 'rozliczony'}</small>` : ''}
        ${t.type === 'pending' ? `<button class="btn small" data-action="open-tx" data-id="${t.id}">Wyjaśnij</button>` : t.needsReview ? `<button class="btn small" data-action="approve" data-id="${t.id}">✓ OK</button>` : ''}</div></div>`;
  }
  return html + (list.length > limit ? `<button class="btn ghost wide" data-action="more">Pokaż więcej (${list.length - limit})</button>` : '');
}

export function render(ctx) {
  const f = ctx.filters;
  return `${filterBar(ctx)}
  <div class="toolbar"><input type="search" id="q" data-input="search" placeholder="Szukaj: sklep, kwota, tag, komentarz" value="${esc(f.q || '')}">
    <button class="btn" data-action="import">Import</button><button class="btn ghost" data-action="add-tx">+ Dodaj</button></div>
  <div class="seg">${[['', 'Wszystkie'], ['review', `Do weryfikacji (${ctx.state.transactions.filter(t => t.needsReview).length})`], ['out', 'Obciążenia'], ['in', 'Wpływy']]
    .map(([v, l]) => `<button class="${(f.show || '') === v ? 'on' : ''}" data-action="show" data-v="${v}">${esc(l)}</button>`).join('')}</div>
  <div class="card list-card" id="tx-list">${rows(ctx)}</div>`;
}

/** Po korekcie proponuje zapamiętanie reguły dla tego sklepu. */
function offerRule(ctx, t) {
  if (isP2P(t.description)) return toast('Zapisano');
  const pattern = t.merchant;
  if (!pattern || pattern === 'Nieznany' || pattern === 'Bankomat') return toast('Zapisano');
  toast(`Zapamiętać kategorię dla „${pattern}”?`, 'Zapamiętaj', () => remember(ctx, t));
}

export async function remember(ctx, t) {
  if (isP2P(t.description)) return toast('Zapisano');
  // Wzorzec z oryginalnego opisu, żeby działał też po zmianie nazwy sklepu.
  const auto = categorize({ title: t.title, description: t.original?.description || t.description, counterparty: t.original?.counterparty || t.counterparty, amount: t.amount });
  const pattern = auto.merchant === 'Nieznany' ? t.merchant : auto.merchant;
  const rule = { id: ctx.state.rules.find(r => r.learned && norm(r.pattern) === norm(pattern) && r.direction === (t.amount < 0 ? 'out' : 'in'))?.id || uid(), pattern, categoryId: t.categoryId, sub: t.sub, merchant: t.merchant, direction: t.amount < 0 ? 'out' : 'in', learned: true, priority: 10 };
  if (t.type !== auto.type) rule.type = t.type;
  const others = auto.merchant === 'Nieznany' ? [] : ctx.state.transactions.filter(o => o.id !== t.id && !o.userEdited && (o.amount < 0) === (t.amount < 0) && o.type !== 'transfer' && !isP2P(o.description) &&
    categorize({ title: o.title, description: o.original?.description || o.description, counterparty: o.original?.counterparty || o.counterparty, amount: o.amount }).merchant === auto.merchant);
  const updated = others.map(o => ({ ...o, type: rule.type || o.type, categoryId: rule.categoryId, sub: rule.sub, merchant: rule.merchant, needsReview: false, confidence: 1 }));
  await ctx.commit({ put: { rules: [rule], transactions: updated } });
  toast(`Reguła zapisana${updated.length ? `, zaktualizowano ${updated.length}` : ''}`);
}

const splitRow = (ctx, s = {}) => `<div class="split"><select name="splitCat">${catOpts(ctx.state.categories, s.categoryId, { income: false })}</select><input name="splitAmount" inputmode="decimal" placeholder="reszta" value="${groszToInput(s.amount)}"><button type="button" class="icon" data-action="remove-split" aria-label="Usuń">✕</button></div>`;

function refunds(ctx, t) {
  const isExpense = t.amount < 0;
  if (t.type === 'transfer') return '';
  const links = ctx.state.refundLinks.filter(l => (isExpense ? l.expenseId : l.refundId) === t.id);
  const candidates = ctx.state.transactions
    .filter(o => (o.amount > 0) === isExpense && o.type !== 'transfer' && o.type !== 'salary')
    .map(o => ({ o, max: isExpense ? linkable(ctx.state, t, o) : linkable(ctx.state, o, t), days: isExpense ? diffDays(o.date, t.date) : diffDays(t.date, o.date) }))
    .filter(x => x.max > 0 && x.days >= -7 && x.days <= 120)
    .sort((a, b) => Math.abs(Math.abs(a.o.amount) - Math.abs(t.amount)) - Math.abs(Math.abs(b.o.amount) - Math.abs(t.amount)) || Math.abs(a.days) - Math.abs(b.days))
    .slice(0, 8);
  const label = o => `${esc(o.merchant)} · ${fmtDate(o.date)} · ${fmt(o.amount)}`;
  return `<h3>${isExpense ? 'Otrzymane zwroty' : 'Zwrot za wydatek'}</h3>
    ${links.map(l => { const o = byId(ctx, isExpense ? l.refundId : l.expenseId); return `<div class="between line"><span>${label(o)}<br><small class="info">powiązano ${fmt(l.amount)}</small></span><button type="button" class="btn small ghost" data-action="unlink" data-id="${l.id}" data-tx="${t.id}">Odłącz</button></div>`; }).join('')}
    ${candidates.length ? `<details${links.length ? '' : ' open'}><summary>Powiąż (${candidates.length} propozycji)</summary>${candidates.map(({ o, max }) =>
      `<div class="between line"><span>${label(o)}</span><span class="linkbox"><input inputmode="decimal" value="${groszToInput(max)}" aria-label="Kwota zwrotu"><button type="button" class="btn small" data-action="link" data-tx="${t.id}" data-other="${o.id}">Powiąż</button></span></div>`).join('')}</details>`
      : links.length ? '' : '<p class="muted">Brak pasujących operacji (od 7 dni przed do 120 dni po).</p>'}`;
}

export function openTx(ctx, id) {
  const t = byId(ctx, id);
  const match = matchObligations(ctx.state).byTx.get(id);
  const subs = [...new Set(ctx.state.categories.flatMap(c => c.subs))];
  const obValue = t.obligationId || '';
  const pending = t.type === 'pending';
  const rest = t.amount - (linkTotals(ctx.state.refundLinks).byRefund.get(t.id) || 0);
  const choices = Object.entries(TYPES).filter(([k]) => t.amount < 0 ? ['expense','transfer','loan','cash'].includes(k) : ['salary','income','refund','reimbursement','transfer','topup'].includes(k) || (pending && k === 'pending'));
  const typeField = field('Rodzaj operacji', `<select name="type">${opts(choices, t.type)}</select>`);
  const months = [-1, 0, 1].map(n => addMonths(monthOf(t.date), n));
  sheet(t.merchant, `
    <div class="between"><span class="muted">${fmtDate(t.date)} · ${esc(ctx.accountName(t.accountId))}</span><b class="big num ${t.amount > 0 ? 'pos' : ''}">${fmt(t.amount)}</b></div>
    <form data-form="tx" data-id="${id}">
      ${t.title ? `<small class="muted bank-title">${esc(t.title)}</small>` : ''}
      ${pending ? `<p class="import-note">Do wyjaśnienia <b>${fmt(rest)}</b>. Kwota jest we wpływach bankowych. Wybierz rodzaj operacji lub powiąż ją z zakupem poniżej.</p>${typeField}` : ''}
      ${field('Sklep / odbiorca', `<input name="merchant" value="${esc(t.merchant)}" required>`)}
      <div class="two">${field('Kategoria', `<select name="categoryId">${catOpts(ctx.state.categories, t.categoryId)}</select>`)}
      ${field('Podkategoria', `<input name="sub" list="subs" value="${esc(t.sub)}"><datalist id="subs">${subs.map(s => `<option value="${esc(s)}">`).join('')}</datalist>`)}</div>
      ${pending ? '' : typeField}
      ${field('Komentarz', `<input name="comment" value="${esc(t.comment)}">`)}
      ${field('Tagi (po przecinku)', `<input name="tags" value="${esc((t.tags || []).join(', '))}">`)}
      ${t.amount < 0 ? `${ctx.state.houseItems.length ? field('Pozycja wykończenia domu', `<select name="houseItemId">${opts([['', '—'], ...ctx.state.houseItems.map(h => [h.id, h.name])], t.houseItemId)}</select>`) : ''}
        ${ctx.state.obligations.length ? `<div class="two">${field('Rata zobowiązania', `<select name="obligationId">${opts([['', match ? `Auto: ${ctx.state.obligations.find(o => o.id === match.obligationId)?.name}` : 'Auto: nie wykryto'], ['none', 'To nie jest rata'], ...ctx.state.obligations.map(o => [o.id, o.name])], obValue)}</select>`)}
        ${field('Za miesiąc', `<select name="obligationMonth">${opts(months.map(m => [m, monthName(m)]), t.obligationMonth || match?.month || monthOf(t.date))}</select>`)}</div>` : ''}
        <h3>Podział na kategorie</h3><div id="splits">${(t.splits || []).map(s => splitRow(ctx, s)).join('')}</div>
        <button type="button" class="btn small ghost" data-action="add-split" data-id="${id}">+ Dodaj część</button>` : ''}
      ${isP2P(t.description) ? '' : '<label class="check"><input type="checkbox" name="remember"> Zapamiętaj kategorię i nazwę dla tego sklepu</label>'}
      <button class="btn wide">Zapisz</button>
    </form>
    ${refunds(ctx, t)}
    <details><summary>Oryginalne dane z banku</summary><dl>${Object.entries(t.original?.raw || {}).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></details>
    <button class="btn danger ghost" data-action="delete-tx" data-id="${id}">Usuń transakcję</button>`);
}

export const actions = {
  'open-tx': (ctx, el) => openTx(ctx, el.dataset.id),
  more: ctx => { limit += 100; ctx.refresh(); },
  show: (ctx, el) => { ctx.filters.show = el.dataset.v; limit = 80; ctx.refresh(); },
  search: (ctx, el) => { ctx.filters.q = el.value; limit = 80; $('#tx-list').innerHTML = rows(ctx); },
  'quick-cat': async (ctx, el) => {
    const t = byId(ctx, el.dataset.id), income = ['income', 'salary'].includes(el.value);
    let type = income && t.amount > 0 ? el.value : ['income', 'salary'].includes(t.type) && t.amount > 0 ? 'refund' : t.type;
    // Nadanie kategorii przelewowi/zasileniu/wypłacie oznacza, że to jednak zwykła operacja.
    if (['transfer', 'topup', 'cash'].includes(t.type) && !income && !['other', 'cash'].includes(el.value)) type = t.amount < 0 ? 'expense' : 'refund';
    const next = { ...t, categoryId: el.value, sub: '', type, needsReview: false, confidence: 1, userEdited: true };
    const put = [next], other = t.transferPairId && type !== 'transfer' && byId(ctx, t.transferPairId);
    if (other) { next.transferPairId = undefined; put.push({ ...other, transferPairId: undefined, needsReview: true }); }
    await ctx.commit({ put: { transactions: put } });
    offerRule(ctx, next);
  },
  approve: async (ctx, el) => {
    const next = { ...byId(ctx, el.dataset.id), needsReview: false, confidence: 1, userEdited: true };
    await ctx.commit({ put: { transactions: [next] } });
  },
  'add-split': (ctx, el) => {
    const box = $('#splits'), t = byId(ctx, el.dataset.id);
    if (!box.children.length) box.insertAdjacentHTML('beforeend', splitRow(ctx, { categoryId: t.categoryId }));
    box.insertAdjacentHTML('beforeend', splitRow(ctx, { categoryId: 'other' }));
  },
  'remove-split': (ctx, el) => el.closest('.split').remove(),
  tx: async (ctx, form) => {
    const t = byId(ctx, form.dataset.id), d = Object.fromEntries(new FormData(form));
    let splits = $$('.split', form).map(r => ({ categoryId: $('select', r).value, sub: '', amount: $('input', r).value.trim() ? Math.abs(parseAmount($('input', r).value) ?? NaN) : null }));
    if (splits.length) {
      const known = splits.reduce((a, s) => a + (s.amount ?? 0), 0), blanks = splits.filter(s => s.amount === null);
      if (blanks.length === 1) blanks[0].amount = -t.amount - known;
      if (splits.some(s => !(s.amount > 0)) || splits.reduce((a, s) => a + s.amount, 0) !== -t.amount) return toast(`Części muszą dać razem ${fmt(-t.amount)}`);
      if (splits.length === 1) splits = [];
    } else if (t.amount > 0) splits = t.splits || [];
    if (d.type === 'pending') return toast('Wybierz rodzaj wpływu lub powiąż go z wydatkiem');
    if (['income', 'salary'].includes(d.type)) { d.categoryId = d.type; d.sub = ''; }
    else if (['income', 'salary'].includes(d.categoryId) || ['transfer','topup'].includes(d.type)) { d.categoryId = 'other'; d.sub = ''; }
    const positive = ['salary', 'income', 'refund', 'reimbursement', 'topup', 'transfer'];
    if (t.amount < 0 ? ['salary', 'income', 'refund', 'reimbursement', 'topup'].includes(d.type) : !positive.includes(d.type)) return toast(`Rodzaj „${TYPES[d.type]}” nie pasuje do ${t.amount < 0 ? 'obciążenia' : 'wpływu'}`);
    const next = { ...t, pendingLink: false, merchant: d.merchant.trim(), categoryId: d.categoryId, sub: d.sub.trim(), type: d.type, comment: d.comment.trim(),
      tags: d.tags.split(',').map(x => x.trim().replace(/^#/, '')).filter(Boolean), splits, needsReview: false, confidence: 1, userEdited: true,
      houseItemId: d.houseItemId ?? t.houseItemId, obligationId: d.obligationId ?? t.obligationId, obligationMonth: d.obligationId && d.obligationId !== 'none' ? d.obligationMonth : undefined };
    const put = { transactions: [next] }, del = {};
    // Zmiana rodzaju na przelew/zasilenie unieważnia powiązania zwrotów i parę.
    if (['transfer', 'topup'].includes(next.type)) del.refundLinks = ctx.state.refundLinks.filter(l => l.expenseId === t.id || l.refundId === t.id).map(l => l.id);
    if (t.transferPairId && next.type !== 'transfer') {
      const other = byId(ctx, t.transferPairId);
      next.transferPairId = undefined;
      if (other) put.transactions.push({ ...other, transferPairId: undefined, needsReview: true });
    }
    await ctx.commit({ put, del });
    closeSheet();
    if (d.remember) await remember(ctx, next); else toast('Zapisano');
  },
  link: async (ctx, el) => {
    const a = byId(ctx, el.dataset.tx), b = byId(ctx, el.dataset.other);
    const [expense, refund] = a.amount < 0 ? [a, b] : [b, a];
    const max = linkable(ctx.state, expense, refund), amount = parseAmount(el.previousElementSibling.value);
    if (!(amount > 0) || amount > max) return toast(`Podaj kwotę do ${fmt(max)}`);
    const pendingLink = refund.type === 'pending' || refund.pendingLink;
    const unassigned = pendingLink && (linkTotals(ctx.state.refundLinks).byRefund.get(refund.id) || 0) + amount < refund.amount;
    const type = unassigned ? 'pending' : ['refund', 'reimbursement'].includes(refund.type) ? refund.type : categorize(expense, []).categoryId && norm(refund.merchant) === norm(expense.merchant) ? 'refund' : 'reimbursement';
    await ctx.commit({ put: {
      refundLinks: [{ id: uid(), expenseId: expense.id, refundId: refund.id, amount }],
      transactions: [{ ...refund, type, pendingLink: !!pendingLink, needsReview: !!unassigned, userEdited: true }] } });
    openTx(ctx, a.id); toast('Zwrot powiązany');
  },
  unlink: async (ctx, el) => {
    const link = ctx.state.refundLinks.find(l => l.id === el.dataset.id);
    const refund = byId(ctx, link?.refundId);
    const restore = refund?.pendingLink ? [{...refund, type: 'pending', needsReview: true}] : [];
    await ctx.commit({ del: { refundLinks: [el.dataset.id] }, put:{transactions:restore} });
    openTx(ctx, el.dataset.tx);
  },
  'delete-tx': async (ctx, el) => {
    if (!confirm('Usunąć transakcję? Ponowny import pliku może ją przywrócić.')) return;
    const id = el.dataset.id, t = byId(ctx, id), other = t.transferPairId && byId(ctx, t.transferPairId);
    closeSheet();
    await ctx.commit({ del: { transactions: [id], refundLinks: ctx.state.refundLinks.filter(l => l.expenseId === id || l.refundId === id).map(l => l.id) },
      put: other ? { transactions: [{ ...other, transferPairId: undefined, needsReview: true }] } : {} });
  },
  'add-tx': ctx => sheet('Nowa transakcja', !ctx.state.accounts.length ? '<p>Najpierw dodaj rachunek w Ustawieniach (np. „Gotówka”).</p>' : `<form data-form="new-tx">
    <div class="two">${field('Data', `<input type="date" name="date" value="${ctx.today}" required>`)}${field('Kierunek', `<select name="dir">${opts([['-1', 'Wydatek'], ['1', 'Wpływ']], '-1')}</select>`)}</div>
    ${field('Kwota (zł)', '<input name="amount" inputmode="decimal" required>')}
    ${field('Sklep / opis', '<input name="description" required>')}
    ${field('Kategoria', `<select name="categoryId">${catOpts(ctx.state.categories, '', { empty: 'Automatycznie' })}</select>`)}
    ${field('Rachunek', `<select name="accountId">${opts(ctx.state.accounts.map(a => [a.id, a.name]))}</select>`)}
    <button class="btn wide">Dodaj</button></form>`),
  'new-tx': async (ctx, form) => {
    const d = Object.fromEntries(new FormData(form)), abs = Math.abs(parseAmount(d.amount) || 0), date = parseDate(d.date);
    if (!abs || !date) return toast('Uzupełnij datę i kwotę');
    const amount = abs * +d.dir, description = d.description.trim();
    const c = categorize({ description, amount }, ctx.state.rules);
    const categoryId = d.categoryId || c.categoryId;
    const type = amount > 0 && ['income', 'salary'].includes(categoryId) ? categoryId : c.type;
    await ctx.commit({ put: { transactions: [{ id: uid(), accountId: d.accountId, date, amount, description, counterparty: '', original: { date, amount, description, counterparty: '', raw: { Źródło: 'wpis ręczny' } },
      type, merchant: c.merchant === 'Nieznany' ? description : c.merchant, categoryId, sub: d.categoryId ? '' : c.sub, confidence: type === 'pending' ? 0 : 1, needsReview: type === 'pending', userEdited: true, comment: '', tags: [], splits: [] }] } });
    closeSheet(); toast('Dodano');
  },
};
