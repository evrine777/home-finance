import { esc, card, bar, fmt, fmt0, field, opts, catOpts, sheet, closeSheet, toast, empty, $ } from '../ui.js';
import { loanSchedule, remainingOn, obligationPayments } from '../core/loans.js';
import { columns } from '../charts.js';
import { summarize } from '../core/finance.js';
import { uid, addMonths, addDays, monthOf, monthName, monthShort, fmtDate, parseAmount, groszToInput, pct } from '../core/util.js';

const KINDS = { mortgage: 'Kredyt hipoteczny', loan: 'Kredyt / leasing', bill: 'Rachunek cykliczny' };
const STATUS = { paid: ['Opłacone', 'pos'], imported: ['Z importu', 'pos'], planned: ['Zaplanowane', 'info'], overdue: ['Po terminie', 'neg'], skipped: ['Pominięte', 'muted'] };
const find = (ctx, id) => ctx.state.obligations.find(o => o.id === id);
const badge = s => `<span class="badge ${STATUS[s][1]}">${STATUS[s][0]}</span>`;

function houseActual(ctx, item) {
  const linked = ctx.ledger.filter(e => e.houseItemId === item.id).reduce((a, e) => a + e.amount, 0);
  return (item.spent || 0) + linked;
}

export function render(ctx) {
  const { state, today } = ctx, now = monthOf(today);
  const payments = state.obligations.length ? obligationPayments(state, addMonths(now, -2), addMonths(now, 2), today)
    .filter(p => p.status === 'overdue' || p.status === 'planned' && p.due <= addDays(today, 45) || p.month === now) : [];

  const obligations = state.obligations.map(o => {
    const next = obligationPayments({ ...state, obligations: [o] }, now, addMonths(now, 13), today).find(p => p.due >= today && p.status !== 'skipped');
    let body = `<div class="between"><span class="muted">${KINDS[o.kind]}${o.rate ? ` · ${String(o.rate).replace('.', ',')}%` : ''}</span><b class="num">${fmt(o.payment)}</b></div>`;
    if (o.kind !== 'bill' && o.remaining) {
      const rem = remainingOn(o, state.overpayments, today), sched = loanSchedule(o, state.overpayments);
      const total = o.principal || o.remaining;
      body += `<div class="between"><span>Pozostały kapitał</span><b class="num">${fmt0(rem)}</b></div>${bar((total - rem) / total * 0.79, 'var(--pos)')}
        <small class="muted">spłacono ${pct((total - rem) / total)} z ${fmt0(total)}${sched.broken ? '' : ` · koniec: ${sched.endMonth ? monthName(sched.endMonth) : '—'}`}</small>
        ${sched.broken ? '<p class="neg">Rata nie pokrywa odsetek – sprawdź dane.</p>' : ''}`;
    }
    return card(o.name, `${body}<small>Następna płatność: ${next ? `${fmtDate(next.due)} · ${fmt(next.amount)}` : '—'}</small>
      <div class="actions">${o.kind !== 'bill' ? `<button class="btn small" data-action="schedule" data-id="${o.id}">Harmonogram i nadpłaty</button>` : `<button class="btn small" data-action="schedule" data-id="${o.id}">Płatności</button>`}<button class="btn small ghost" data-action="edit-ob" data-id="${o.id}">Edytuj</button></div>`);
  }).join('');

  const upcoming = card('Terminy płatności', payments.length ? `<ul class="list">${payments.map(p => `<li class="row"><span class="grow">${esc(p.obligation.name)}<small class="muted">${fmtDate(p.due)} · ${fmt(p.amount)}</small></span>${badge(p.status)}${['planned', 'overdue'].includes(p.status) ? `<button class="btn small" data-action="pay" data-key="${esc(p.key)}" data-status="paid">Opłacone</button>` : ''}</li>`).join('')}</ul>` : empty('Brak nadchodzących płatności.'));

  const settings = state.settings.find(s => s.id === 'house') || {};
  const actual = state.houseItems.reduce((a, h) => a + houseActual(ctx, h), 0);
  const planned = state.houseItems.reduce((a, h) => a + (h.planned || 0), 0);
  const unassigned = ctx.ledger.filter(e => e.categoryId === 'home' && !e.houseItemId).reduce((a, e) => a + e.amount, 0);
  const invest = settings.investmentBudget || 0;
  const house = card('Wykończenie domu', `
    ${invest ? `<div class="between"><span>Budżet inwestycyjny</span><b class="num">${fmt0(invest)}</b></div>${bar(actual / invest)}
    <div class="between"><small class="muted">wydano ${fmt0(actual)}</small><small class="${invest - actual < 0 ? 'neg' : 'pos'}">zostało ${fmt0(invest - actual)}</small></div>
    ${planned > invest ? `<p class="neg">Plan pozycji przekracza budżet o ${fmt0(planned - invest)}.</p>` : `<small class="muted">Zaplanowane pozycje: ${fmt0(planned)}</small>`}` : empty('Ustaw budżet inwestycyjny.')}
    <ul class="list">${state.houseItems.map(h => { const a = houseActual(ctx, h); return `<li><button class="row col" data-action="edit-house" data-id="${h.id}"><div class="between"><span>${esc(h.name)}</span><span class="num">${fmt0(a)} / ${fmt0(h.planned)}</span></div>${bar(h.planned ? a / h.planned : 0)}</button></li>`; }).join('')}</ul>
    ${unassigned > 0 ? `<small class="muted">Wydatki „Dom i wykończenie” bez przypisanej pozycji: ${fmt0(unassigned)} (przypiszesz w szczegółach transakcji).</small>` : ''}
    <div class="actions"><button class="btn small" data-action="edit-house">+ Pozycja</button><button class="btn small ghost" data-action="invest">Budżet inwestycyjny</button></div>`);

  const months = Array.from({ length: 12 }, (_, i) => addMonths(now, i - 11));
  const keep = m => summarize(ctx.ledger.filter(e => e.month === m && e.date <= today && (e.categoryId === 'bills' || e.categoryId === 'loan'))).expense;
  const upkeep = card('Koszty utrzymania domu i raty', `${columns(months.map(m => ({ label: monthName(m), short: monthShort(m), value: keep(m) })))}<small class="muted">Kategorie „Rachunki i media” oraz „Kredyty i zobowiązania”.</small>`);

  return `<div class="toolbar"><span class="grow muted">Zobowiązania i inwestycja</span><button class="btn" data-action="edit-ob">+ Zobowiązanie</button></div>
    <div class="columns2"><div>${upcoming}${obligations || `<div class="card">${empty('Dodaj kredyt lub rachunek opłacany z konta, którego nie importujesz.')}</div>`}</div><div>${house}${upkeep}</div></div>`;
}

function scheduleSheet(ctx, id) {
  const o = find(ctx, id), now = monthOf(ctx.today);
  const loan = o.kind !== 'bill' && o.remaining;
  const sched = loan ? loanSchedule(o, ctx.state.overpayments) : null;
  const history = obligationPayments({ ...ctx.state, obligations: [o] }, o.countFrom > addMonths(now, -12) ? o.countFrom : addMonths(now, -12), addMonths(now, 6), ctx.today);
  const ops = ctx.state.overpayments.filter(x => x.obligationId === id);
  sheet(o.name, `
    <h3>Płatności</h3><ul class="list">${history.map(p => `<li class="row"><span class="grow">${monthName(p.month)}<small class="muted">${fmtDate(p.due)} · ${fmt(p.amount)}</small></span>${badge(p.status)}
      ${p.status === 'imported' ? '' : `<select class="pill" data-change="pay-status" data-key="${esc(p.key)}">${opts([['', 'Zmień'], ['paid', 'Opłacone'], ['planned', 'Nieopłacone'], ['skipped', 'Pomiń'], ['amount', 'Inna kwota…'], ['auto', 'Automatycznie']], '')}</select>`}</li>`).join('')}</ul>
    ${loan ? `<h3>Nadpłaty</h3>${ops.map(x => `<div class="between line"><span>${fmtDate(x.date)} · ${fmt(x.amount)} · ${x.effect === 'payment' ? 'niższa rata' : 'krótszy okres'}</span><button class="btn small ghost" data-action="del-over" data-id="${x.id}" data-ob="${id}">Usuń</button></div>`).join('') || '<p class="muted">Brak.</p>'}
    <form data-form="overpay" data-id="${id}"><div class="two">${field('Data', `<input type="date" name="date" value="${ctx.today}" min="${addDays(o.asOf, 1)}" required>`)}${field('Kwota (zł)', '<input name="amount" inputmode="decimal" required>')}</div>
      ${field('Efekt', `<select name="effect">${opts([['term', 'Skróć okres'], ['payment', 'Obniż ratę']], 'term')}</select>`)}<button class="btn small">Dodaj nadpłatę</button></form>
    <h3>Symulator: co da dodatkowa kwota co miesiąc?</h3>
    ${field('Dodatkowo co miesiąc (zł)', `<input id="sim" inputmode="decimal" data-input="simulate" data-id="${id}" value="500">`)}<div id="sim-out">${simulate(ctx, o, 50000)}</div>
    <details><summary>Pełny harmonogram (${sched.rows.length} rat)</summary><div class="scroll"><table><tr><th>Termin</th><th>Rata</th><th>Kapitał</th><th>Odsetki</th><th>Saldo</th></tr>
      ${sched.rows.map(r => `<tr><td>${fmtDate(r.due)}</td><td class="num">${fmt0(r.payment)}</td><td class="num">${fmt0(r.principal)}</td><td class="num">${fmt0(r.interest)}</td><td class="num">${fmt0(r.remaining)}</td></tr>`).join('')}</table></div></details>
    <p class="muted">Harmonogram jest przybliżony (odsetki miesięczne = 1/12 stopy rocznej, stałe oprocentowanie). Wiążący jest harmonogram banku.</p>` : ''}`);
}

function simulate(ctx, o, extra) {
  const a = loanSchedule(o, ctx.state.overpayments), b = loanSchedule(o, ctx.state.overpayments, { extraMonthly: extra });
  if (a.broken) return '<p class="neg">Nie można policzyć – rata nie pokrywa odsetek.</p>';
  return `<p>Spłata o <b class="pos">${a.rows.length - b.rows.length} mies.</b> szybciej (${b.endMonth ? monthName(b.endMonth) : '—'}), oszczędność na odsetkach <b class="pos">${fmt0(a.totalInterest - b.totalInterest)}</b>.</p>`;
}

async function setPayment(ctx, key, status, amount) {
  const old = ctx.state.payments.find(p => p.id === key);
  if (status === 'auto') return ctx.commit({ del: { payments: [key] } });
  await ctx.commit({ put: { payments: [{ ...old, id: key, ...(status ? { status } : {}), ...(amount != null ? { amount } : {}) }] } });
}

export const actions = {
  pay: (ctx, el) => setPayment(ctx, el.dataset.key, el.dataset.status),
  'pay-status': async (ctx, el) => {
    const { key } = el.dataset; let amount, status = el.value;
    if (!status) return;
    if (status === 'amount') { amount = parseAmount(prompt('Kwota tej płatności (zł):') || ''); if (!(amount > 0)) return; status = null; }
    await setPayment(ctx, key, status, amount);
    scheduleSheet(ctx, key.split('|')[0]);
  },
  schedule: (ctx, el) => scheduleSheet(ctx, el.dataset.id),
  simulate: (ctx, el) => { $('#sim-out').innerHTML = simulate(ctx, find(ctx, el.dataset.id), Math.max(0, parseAmount(el.value) || 0)); },
  overpay: async (ctx, form) => {
    const amount = parseAmount(form.amount.value), id = form.dataset.id;
    if (!(amount > 0)) return toast('Podaj kwotę');
    await ctx.commit({ put: { overpayments: [{ id: uid(), obligationId: id, date: form.date.value, amount, effect: form.effect.value }] } });
    scheduleSheet(ctx, id);
  },
  'del-over': async (ctx, el) => { await ctx.commit({ del: { overpayments: [el.dataset.id] } }); scheduleSheet(ctx, el.dataset.ob); },
  'edit-ob': (ctx, el) => {
    const o = find(ctx, el.dataset.id) || { kind: 'mortgage', dueDay: 10, countFrom: monthOf(ctx.today), asOf: ctx.today, installment: 'equal', autoPay: true, interval: 1, categoryId: 'loan' };
    const num = (name, label, value, extra = '') => field(label, `<input name="${name}" inputmode="decimal" value="${value ?? ''}" ${extra}>`);
    sheet(o.id ? 'Edytuj zobowiązanie' : 'Nowe zobowiązanie', `<form data-form="ob" data-id="${o.id || ''}">
      ${field('Rodzaj', `<select name="kind">${opts(Object.entries(KINDS), o.kind)}</select>`)}
      ${field('Nazwa', `<input name="name" value="${esc(o.name)}" required>`)}
      <div class="two">${num('payment', 'Rata / kwota (zł)', groszToInput(o.payment), 'required')}${num('dueDay', 'Dzień płatności', o.dueDay, 'required')}</div>
      <fieldset><legend>Kredyt (pomiń dla rachunków)</legend>
        <div class="two">${num('principal', 'Kwota kredytu (zł)', groszToInput(o.principal))}${num('remaining', 'Pozostały kapitał (zł)', groszToInput(o.remaining))}</div>
        <div class="two">${field('Saldo na dzień', `<input type="date" name="asOf" value="${o.asOf || ctx.today}">`)}${num('rate', 'Oprocentowanie (% rocznie)', o.rate != null ? String(o.rate).replace('.', ',') : '')}</div>
        ${field('Raty', `<select name="installment">${opts([['equal', 'Równe'], ['decreasing', 'Malejące (wpisz najbliższą ratę)']], o.installment)}</select>`)}</fieldset>
      <div class="two">${field('Licz w budżecie od', `<input type="month" name="countFrom" value="${o.countFrom}" required>`)}${field('Co ile', `<select name="interval">${opts([[1, 'co miesiąc'], [2, 'co 2 mies.'], [3, 'co kwartał'], [6, 'co pół roku'], [12, 'co rok']], o.interval)}</select>`)}</div>
      ${field('Kategoria', `<select name="categoryId">${catOpts(ctx.state.categories, o.categoryId, { income: false })}</select>`)}
      ${field('Tekst w opisie przelewu (do wykrycia w imporcie)', `<input name="matchText" value="${esc(o.matchText)}" placeholder="np. numer umowy lub nazwa banku">`)}
      <label class="check"><input type="checkbox" name="autoPay" ${o.autoPay ? 'checked' : ''}> Oznaczaj jako opłacone w dniu płatności (np. zlecenie stałe)</label>
      <button class="btn wide">Zapisz</button></form>
      ${o.id ? `<button class="btn danger ghost" data-action="del-ob" data-id="${o.id}">Usuń zobowiązanie</button>` : ''}`);
  },
  ob: async (ctx, form) => {
    const d = Object.fromEntries(new FormData(form)), amount = v => v.trim() ? parseAmount(v) : 0;
    const o = { ...find(ctx, form.dataset.id), id: form.dataset.id || uid(), kind: d.kind, name: d.name.trim(), payment: amount(d.payment), dueDay: +d.dueDay,
      principal: amount(d.principal), remaining: d.kind === 'bill' ? 0 : amount(d.remaining), asOf: d.asOf || ctx.today, rate: parseFloat((d.rate || '0').replace(',', '.')) || 0,
      installment: d.installment, countFrom: d.countFrom, interval: +d.interval, categoryId: d.categoryId, matchText: d.matchText.trim(), autoPay: !!d.autoPay };
    if (!(o.payment > 0) || !(o.dueDay >= 1 && o.dueDay <= 31) || !/^\d{4}-\d{2}$/.test(o.countFrom)) return toast('Sprawdź ratę, dzień i miesiąc startu');
    closeSheet();
    await ctx.commit({ put: { obligations: [o] } });
  },
  'del-ob': async (ctx, el) => {
    if (!confirm('Usunąć zobowiązanie wraz z historią płatności i nadpłat?')) return;
    const id = el.dataset.id;
    closeSheet();
    await ctx.commit({ del: { obligations: [id], payments: ctx.state.payments.filter(p => p.id.startsWith(`${id}|`)).map(p => p.id), overpayments: ctx.state.overpayments.filter(p => p.obligationId === id).map(p => p.id) },
      put: { transactions: ctx.state.transactions.filter(t => t.obligationId === id).map(t => ({ ...t, obligationId: undefined, obligationMonth: undefined })) } });
  },
  invest: ctx => sheet('Budżet inwestycyjny', `<form data-form="invest-save">${field('Łączny budżet na wykończenie (zł)', `<input name="v" inputmode="decimal" value="${groszToInput(ctx.state.settings.find(s => s.id === 'house')?.investmentBudget)}">`)}<button class="btn wide">Zapisz</button></form>`),
  'invest-save': async (ctx, form) => {
    const v = parseAmount(form.v.value || '0');
    if (v == null || v < 0) return toast('Nieprawidłowa kwota');
    closeSheet();
    await ctx.commit({ put: { settings: [{ id: 'house', investmentBudget: v }] } });
  },
  'edit-house': (ctx, el) => {
    const h = ctx.state.houseItems.find(x => x.id === el.dataset.id) || {};
    sheet(h.id ? 'Pozycja wykończenia' : 'Nowa pozycja', `<form data-form="house" data-id="${h.id || ''}">
      ${field('Nazwa (pokój, etap, wykonawca)', `<input name="name" value="${esc(h.name)}" required>`)}
      <div class="two">${field('Plan (zł)', `<input name="planned" inputmode="decimal" value="${groszToInput(h.planned)}" required>`)}${field('Wydane poza importem (zł)', `<input name="spent" inputmode="decimal" value="${groszToInput(h.spent)}">`)}</div>
      <p class="muted">Kwota poza importem nie wchodzi do wydatków miesięcznych. Transakcje bankowe przypisane do pozycji doliczają się same.</p>
      <button class="btn wide">Zapisz</button></form>${h.id ? `<button class="btn danger ghost" data-action="del-house" data-id="${h.id}">Usuń pozycję</button>` : ''}`);
  },
  house: async (ctx, form) => {
    const planned = parseAmount(form.planned.value), spent = form.spent.value.trim() ? parseAmount(form.spent.value) : 0;
    if (planned == null || spent == null) return toast('Nieprawidłowa kwota');
    closeSheet();
    await ctx.commit({ put: { houseItems: [{ ...ctx.state.houseItems.find(h => h.id === form.dataset.id), id: form.dataset.id || uid(), name: form.elements.name.value.trim(), planned, spent }] } });
  },
  'del-house': async (ctx, el) => {
    if (!confirm('Usunąć pozycję?')) return;
    const id = el.dataset.id;
    closeSheet();
    await ctx.commit({ del: { houseItems: [id] }, put: { transactions: ctx.state.transactions.filter(t => t.houseItemId === id).map(t => ({ ...t, houseItemId: '' })) } });
  },
};
