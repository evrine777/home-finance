import { esc, card, bar, filterBar, period, fmt, fmt0, money, empty } from '../ui.js';
import { trendChart, donut, paceChart } from '../charts.js';
import { linkTotals, filterEntries, summarize, bankFlows, forecast, subscriptions, budgetStatus, categoryChanges } from '../core/finance.js';
import { addMonths, monthOf, monthName, monthShort, daysInMonth, pct } from '../core/util.js';

const plural = n => n === 1 ? 'transakcja wymaga' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'transakcje wymagają' : 'transakcji wymaga';

function delta(cur, prev, goodWhenUp) {
  if (!prev) return '<small class="muted">brak porównania</small>';
  const d = (cur - prev) / Math.abs(prev);
  if (Math.abs(d) < 0.005) return '<small class="muted">bez zmian</small>';
  return `<small class="${(d > 0) === goodWhenUp ? 'pos' : 'neg'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d * 100).toFixed(0)}%</small>`;
}

/** Konkretne podpowiedzi optymalizacji – to, co ma być widać od razu. */
function insights(ctx, entries, month) {
  const out = [], upTo = month === monthOf(ctx.today) ? +ctx.today.slice(8) : 31;
  const budget = budgetStatus(ctx.state, entries, month);
  for (const r of budget.rows.filter(r => r.ratio > 1).sort((a, b) => a.left - b.left).slice(0, 2))
    out.push(['neg', `${r.category.icon} ${r.category.name}: limit przekroczony o ${fmt0(-r.left)}`, r.category.id]);
  for (const c of categoryChanges(entries, month, upTo).filter(c => c.delta > 10000 && !['home', 'loan'].includes(c.categoryId)).slice(0, 2))
    out.push(['warn', `${ctx.cat(c.categoryId).name}: ${fmt0(c.delta)} więcej niż średnio w 3 poprzednich miesiącach`, c.categoryId]);
  const subs = subscriptions(entries, ctx.today), optional = subs.filter(s => s.categoryId === 'subs');
  if (optional.length) out.push(['info', `Abonamenty (${optional.length}) to ${fmt0(optional.reduce((a, s) => a + s.yearly, 0))} rocznie`, null, '#/analizy']);
  for (const s of subs.filter(s => s.categoryId === 'subs' && s.change > 0).slice(0, 2)) out.push(['warn', `${s.merchant} podrożał o ${fmt(s.change)}`, null, '#/analizy']);
  return out.slice(0, 5);
}

export function render(ctx) {
  const { state, today, filters: f } = ctx;
  if (!state.transactions.length && !state.obligations.length) return `<div class="welcome card">
    <h2>Zacznij od danych</h2><p>Zaimportuj historię operacji z banku albo obejrzyj aplikację na danych przykładowych.</p>
    <p class="muted">Na iPhonie najpierw dodaj aplikację do ekranu początkowego (Ustawienia → Instalacja), bo ma ona osobną pamięć niż Safari.</p>
    <button class="btn" data-action="import">Importuj plik CSV</button> <button class="btn ghost" data-action="load-demo">Załaduj dane demo</button></div>`;

  const p = period(f, today);
  const all = filterEntries(ctx.ledger, { ...f, from: '', to: '' }).filter(e => e.date <= today);
  const cur = summarize(filterEntries(all, { from: p.from, to: p.to }));
  const prev = p.prev ? summarize(filterEntries(all, p.prev)) : {};
  const month = p.month || (p.to && p.to < today ? monthOf(p.to) : monthOf(today));
  const review = state.transactions.filter(t => t.needsReview).length;

  const base = Math.max(cur.income, cur.expense, 1);
  const seg = (v, cls, label) => v > 0 ? `<i class="${cls}" style="width:${v / base * 100}%" title="${esc(label)}"></i>` : '';
  const hero = `<section class="hero card">
    <div class="hero-top"><div><small>${cur.surplus >= 0 ? 'Nadwyżka' : 'Deficyt'} · ${esc(p.label)}</small>
      <b class="big num ${cur.surplus >= 0 ? 'pos' : 'neg'}">${fmt(cur.surplus)}</b></div>
      <div class="rate"><b>${pct(cur.savingsRate)}</b><small>stopa oszczędności</small></div></div>
    <div class="flow">${seg(cur.fixed, 'fixed', 'Koszty stałe')}${seg(cur.variable, 'variable', 'Koszty zmienne')}${seg(cur.surplus, 'saved', 'Nadwyżka')}</div>
    <div class="legend"><span><i class="fixed"></i>Stałe ${fmt0(cur.fixed)}</span><span><i class="variable"></i>Zmienne ${fmt0(cur.variable)}</span><span><i class="saved"></i>Zostaje ${fmt0(Math.max(0, cur.surplus))}</span></div>
    ${p.prev ? `<small class="muted">Porównanie: ${esc(p.prevLabel)}. Bilans wtedy: ${fmt0(prev.surplus)}.</small>` : ''}
  </section>`;

  const kpi = (label, value, prevValue, up) => `<div class="card kpi"><small>${label}</small><b class="num">${fmt0(value)}</b>${delta(value, prevValue, up)}</div>`;
  const kpis = `<div class="grid4">${kpi('Dochody', cur.income, prev.income, true)}${kpi('Wydatki', cur.expense, prev.expense, false)}${kpi('Koszty stałe', cur.fixed, prev.fixed, false)}${kpi('Koszty zmienne', cur.variable, prev.variable, false)}</div>`;

  const tips = insights(ctx, all, month);
  const optimise = card('Gdzie zoptymalizować', tips.length ? `<ul class="list">${tips.map(([tone, text, cat, href]) =>
    `<li><button class="row" ${cat ? `data-action="drill" data-category="${esc(cat)}"` : `data-action="go" data-href="${href}"`}><i class="dot ${tone}"></i><span class="grow">${esc(text)}</span><span class="muted">›</span></button></li>`).join('')}</ul>` : empty('Na razie nic nie odstaje od normy i budżetu.'));

  const assigned = linkTotals(state.refundLinks).byRefund;
  const pending = state.transactions.filter(t => t.type === 'pending' && (!p.from || t.date >= p.from) && (!p.to || t.date <= p.to) && (!f.account || t.accountId === f.account))
    .reduce((a,t) => a + t.amount - (assigned.get(t.id) || 0), 0);
  const reviewBanner = pending > 0 ? `<button class="banner" data-action="go-review"><div>Wpływy do wyjaśnienia w okresie <b>${fmt(pending)}</b><small style="display:block">Poza wynikiem budżetu do czasu rozliczenia</small></div><span>Sprawdź ›</span></button>` : review ? `<button class="banner" data-action="go-review"><b>${review}</b> ${plural(review)} weryfikacji <span>Sprawdź ›</span></button>` : '';

  const budget = budgetStatus(state, all, month);
  const budgetCard = card(`Budżet · ${monthName(month)}`, budget.limit ? `
    <div class="between"><span>${money(budget.used)} z ${money(budget.limit)}</span><b class="${budget.ratio > 1 ? 'neg' : ''}">${pct(budget.ratio)}</b></div>${bar(budget.ratio)}
    <ul class="mini">${budget.rows.filter(r => r.limit).sort((a, b) => b.ratio - a.ratio).slice(0, 4).map(r => `<li><div class="between"><span>${r.category.icon} ${esc(r.category.name)}</span><small class="${r.ratio > 1 ? 'neg' : 'muted'}">${fmt0(r.used)} / ${fmt0(r.limit)}</small></div>${bar(r.ratio)}</li>`).join('')}</ul>
    ${budget.unbudgeted ? `<small class="muted">Poza limitami: ${fmt(budget.unbudgeted)}</small>` : ''}` : empty('Nie ustawiono limitów.'), '<a href="#/budzet">Edytuj</a>');

  const nowMonth = monthOf(today);
  const live = filterEntries(ctx.ledger, { ...f, from: '', to: '' });
  const cumulative = (m, upTo) => { let s = 0; return Array.from({ length: upTo }, (_, i) => (s += live.filter(e => e.month === m && e.kind === 'expense' && +e.date.slice(8) === i + 1).reduce((a, e) => a + e.amount, 0))); };
  const fc = forecast(state, live, today);
  const fcCard = card('Prognoza do końca miesiąca', f.account || f.category || f.merchant ? empty('Prognoza działa dla całego gospodarstwa. Wyczyść filtry rachunku, kategorii i sklepu.') : `
    <b class="big num info">${fmt0(fc.total)}</b>
    <small class="muted">wydane ${fmt0(fc.spent)} + zobowiązania i abonamenty ${fmt0(fc.upcoming)} + bieżące zakupy ok. ${fmt0(fc.variable)}</small>
    ${paceChart({ current: cumulative(nowMonth, +today.slice(8)), previous: cumulative(addMonths(nowMonth, -1), daysInMonth(addMonths(nowMonth, -1))), forecast: fc.total, days: daysInMonth(nowMonth) })}`);

  const months = Array.from({ length: 8 }, (_, i) => addMonths(month, i - 7));
  const trend = card('Trend 8 miesięcy', trendChart(months.map(m => { const s = summarize(all.filter(e => e.month === m)); return { income: s.income, expense: s.expense, label: monthName(m), short: monthShort(m) }; })));

  const cats = Object.entries(cur.byCategory).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const structure = card('Struktura wydatków', donut(cats.map(([id, value]) => ({ id, value, label: ctx.cat(id).name, color: ctx.cat(id).color }))));

  const shops = Object.entries(cur.byMerchant).filter(([, v]) => v.total > 0).sort((a, b) => b[1].total - a[1].total).slice(0, 7);
  const ranking = card('Ranking sklepów i odbiorców', shops.length ? `<ol class="rank">${shops.map(([name, v]) => `<li><button data-action="drill" data-merchant="${esc(name)}"><div class="between"><span>${esc(name)} <small class="muted">×${v.count}</small></span><b class="num">${fmt0(v.total)}</b></div>${bar(v.total / shops[0][1].total * 0.79)}</button></li>`).join('')}</ol>` : empty('Brak danych.'));

  const flows = bankFlows(state, { ...f, from: p.from, to: p.to });
  const gross = card('Bank brutto a gospodarstwo netto', `<table><tr><th></th><th>Rachunki</th><th>Gospodarstwo</th></tr>
    <tr><td>Wpływy / dochody</td><td class="num">${fmt0(flows.inflow)}</td><td class="num">${fmt0(cur.income)}</td></tr>
    <tr><td>Obciążenia / wydatki</td><td class="num">${fmt0(flows.outflow)}</td><td class="num">${fmt0(cur.expense)}</td></tr></table>
    <small class="muted">Netto pomija przelewy własne i zasilenia, odejmuje zwroty, dolicza ręczne zobowiązania.${cur.overpaid ? ` Nadpłaty kredytu (${fmt0(cur.overpaid)}) nie są liczone jako wydatek.` : ''}</small>`);

  return `${filterBar(ctx)}${hero}${reviewBanner}${kpis}<div class="columns2"><div>${optimise}${budgetCard}${fcCard}</div><div>${trend}${structure}${ranking}${gross}</div></div>`;
}
