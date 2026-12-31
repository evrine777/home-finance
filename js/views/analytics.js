import { esc, card, bar, filterBar, period, fmt, fmt0, opts, empty } from '../ui.js';
import { columns } from '../charts.js';
import { filterEntries, summarize, subscriptions, categoryChanges } from '../core/finance.js';
import { addMonths, monthOf, monthName, monthShort, pct, fmtDate } from '../core/util.js';

export function render(ctx) {
  const { today, filters: f } = ctx, p = period(f, today);
  const all = filterEntries(ctx.ledger, { ...f, from: '', to: '' }).filter(e => e.date <= today);
  if (!all.length) return `${filterBar(ctx)}<div class="card">${empty('Brak danych do analizy.')}</div>`;
  const month = p.month || (p.to && p.to < today ? monthOf(p.to) : monthOf(today));
  const months = Array.from({ length: 12 }, (_, i) => addMonths(month, -i));
  const monthly = months.map(m => ({ m, s: summarize(all.filter(e => e.month === m)) })).filter(x => x.s.income || x.s.expense);
  const table = (head, rows) => `<div class="scroll"><table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows}</table></div>`;
  const row = (label, s) => `<tr><td>${esc(label)}</td><td class="num">${fmt0(s.income)}</td><td class="num">${fmt0(s.expense)}</td><td class="num ${s.surplus >= 0 ? 'pos' : 'neg'}">${fmt0(s.surplus)}</td><td class="num">${pct(s.savingsRate)}</td></tr>`;
  const head = ['Okres', 'Dochody', 'Wydatki', 'Bilans', 'Oszcz.'];
  const years = [...new Set(all.map(e => e.month.slice(0, 4)))].sort().reverse();

  const trendCat = f.trendCat || 'food';
  const series = [...months].reverse().map(m => ({ label: monthName(m), short: monthShort(m), value: Math.max(0, summarize(all.filter(e => e.month === m)).byCategory[trendCat] || 0) }));

  const upTo = month === monthOf(today) ? +today.slice(8) : 31;
  const changes = categoryChanges(all, month, upTo).filter(c => c.delta).slice(0, 7);

  const range = summarize(filterEntries(all, { from: p.from, to: p.to }));
  const cats = Object.entries(range.byCategory).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const shops = Object.entries(range.byMerchant).filter(([, v]) => v.total > 0).sort((a, b) => b[1].total - a[1].total).slice(0, 20);
  const subs = subscriptions(all, today);

  return `${filterBar(ctx)}<div class="columns2"><div>
  ${card(`Największe zmiany · ${monthName(month)}`, changes.length ? `<ul class="list">${changes.map(c => `<li><button class="row" data-action="drill" data-category="${esc(c.categoryId)}"><span class="grow">${ctx.cat(c.categoryId).icon} ${esc(ctx.cat(c.categoryId).name)}<small class="muted">${fmt0(c.current)} vs średnio ${fmt0(c.average)}</small></span><b class="num ${c.delta > 0 ? 'neg' : 'pos'}">${c.delta > 0 ? '+' : ''}${fmt0(c.delta)}</b></button></li>`).join('')}</ul>
    ${upTo < 31 ? `<small class="muted">Porównane są dni 1–${upTo} każdego miesiąca.</small>` : ''}` : empty('Potrzeba co najmniej dwóch miesięcy danych.'))}
  ${card('Porównanie miesięczne', table(head, monthly.map(x => row(`${monthShort(x.m)} ${x.m.slice(2, 4)}`, x.s)).join('')))}
  ${card('Porównanie roczne', table(head, years.map(y => row(y, summarize(all.filter(e => e.month.startsWith(y))))).join('')))}
  ${card('Trend kategorii', `<select data-change="trend-cat">${opts(ctx.state.categories.filter(c => c.kind === 'expense').map(c => [c.id, `${c.icon} ${c.name}`]), trendCat)}</select>${columns(series)}`)}
  </div><div>
  ${card(`Abonamenty i płatności cykliczne`, subs.length ? `<p><b class="big num info">${fmt0(subs.reduce((a, s) => a + s.amount, 0))}</b> <span class="muted">miesięcznie · ${fmt0(subs.reduce((a, s) => a + s.yearly, 0))} rocznie</span></p>
    <ul class="list">${subs.map(s => `<li><button class="row" data-action="drill" data-merchant="${esc(s.merchant)}"><span class="grow">${esc(s.merchant)}<small class="muted">ostatnio ${fmtDate(s.lastDate)}${s.change ? ` · <span class="${s.change > 0 ? 'neg' : 'pos'}">${s.change > 0 ? '+' : ''}${fmt(s.change)}</span>` : ''}</small></span><b class="num">${fmt(s.amount)}</b></button></li>`).join('')}</ul>` : empty('Wykrywane po 3 miesiącach regularnych płatności.'))}
  ${card(`Struktura · ${p.label}`, cats.length ? `<ul class="mini">${cats.map(([id, v]) => `<li><div class="between"><span>${ctx.cat(id).icon} ${esc(ctx.cat(id).name)}</span><span class="num">${fmt0(v)} · ${pct(v / range.expense)}</span></div>${bar(v / cats[0][1] * 0.79, ctx.cat(id).color)}</li>`).join('')}</ul>` : empty('Brak wydatków.'))}
  ${card(`Sklepy · ${p.label}`, shops.length ? table(['Sklep', 'Razem', 'Liczba', 'Średnio'], shops.map(([n, v]) => `<tr><td><button class="link" data-action="drill" data-merchant="${esc(n)}">${esc(n)}</button></td><td class="num">${fmt0(v.total)}</td><td class="num">${v.count}</td><td class="num">${fmt0(v.total / Math.max(1, v.count))}</td></tr>`).join('')) : empty('Brak danych.'))}
  </div></div>`;
}

export const actions = { 'trend-cat': (ctx, el) => { ctx.filters.trendCat = el.value; ctx.refresh(); } };
