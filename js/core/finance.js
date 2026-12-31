import { monthOf, addMonths, daysInMonth, allocate, dayIn, diffDays } from './util.js';
import { matchObligations, obligationPayments } from './loans.js';

const REFUND = new Set(['refund', 'reimbursement']);

export function linkTotals(links) {
  const byExpense = new Map(), byRefund = new Map();
  for (const l of links) {
    byExpense.set(l.expenseId, (byExpense.get(l.expenseId) || 0) + l.amount);
    byRefund.set(l.refundId, (byRefund.get(l.refundId) || 0) + l.amount);
  }
  return { byExpense, byRefund };
}

/** Maksymalna kwota, jaką można jeszcze powiązać między wydatkiem a wpływem. */
export function linkable(s, expense, refund) {
  if (!expense || !refund || expense.amount >= 0 || refund.amount <= 0 || expense.type === 'transfer') return 0;
  const { byExpense, byRefund } = linkTotals(s.refundLinks);
  return Math.max(0, Math.min(-expense.amount - (byExpense.get(expense.id) || 0), refund.amount - (byRefund.get(refund.id) || 0)));
}

/**
 * Księga gospodarstwa: jedyne źródło prawdy dla wszystkich wskaźników.
 * kind: income | expense (ujemna kwota = zwrot nierozliczony) | debt (nadpłata)
 */
export function buildLedger(s, today) {
  const cats = new Map(s.categories.map(c => [c.id, c]));
  const matches = matchObligations(s);
  const { byExpense, byRefund } = linkTotals(s.refundLinks);
  const countCash = s.settings?.countCash !== false;
  const entries = [];
  const push = (t, kind, amount, categoryId, sub, extra = {}) => entries.push({
    date: t.date, month: monthOf(t.date), kind, amount, categoryId, sub, merchant: t.merchant,
    accountId: t.accountId, txId: t.id, fixed: !!cats.get(categoryId)?.fixed, ...extra,
  });
  const parts = (t, net) => {
    if (!t.splits?.length) return [{ categoryId: t.categoryId, sub: t.sub, amount: net }];
    return allocate(net, t.splits.map(p => p.amount)).map((amount, i) => ({ ...t.splits[i], amount }));
  };

  for (const t of s.transactions) {
    const m = matches.byTx.get(t.id);
    if (m) {
      const ob = s.obligations.find(o => o.id === m.obligationId);
      const net = -t.amount - (byExpense.get(t.id) || 0);
      if (m.kind === 'overpayment') push(t, 'debt', net, 'loan', '', { merchant: ob.name });
      else push(t, 'expense', net, ob.categoryId || 'loan', ob.sub || '', { fixed: true, merchant: ob.name, obligationId: ob.id });
      continue;
    }
    if (['pending', 'transfer', 'topup'].includes(t.type)) continue;
    if (t.amount > 0) {
      if (t.type === 'salary' || t.type === 'income') {
        const amount = t.amount - (byRefund.get(t.id) || 0);
        if (amount) push(t, 'income', amount, t.type === 'salary' ? 'salary' : 'income', '');
      } else if (REFUND.has(t.type)) {
        const rest = t.amount - (byRefund.get(t.id) || 0);
        if (rest) for (const p of parts(t, rest)) push(t, 'expense', -p.amount, p.categoryId, p.sub, { unlinkedRefund: true });
      }
      continue;
    }
    if (t.type === 'cash' && !countCash && !t.splits?.length) continue;
    const net = -t.amount - (byExpense.get(t.id) || 0);
    if (!net) continue;
    for (const p of parts(t, net)) push(t, 'expense', p.amount, p.categoryId, p.sub, { houseItemId: t.houseItemId });
  }

  // Zobowiązania z niezaimportowanych rachunków: wchodzą do budżetu domu, nie do salda rachunku.
  const starts = s.obligations.map(o => o.countFrom).sort();
  if (starts.length) {
    for (const p of obligationPayments(s, starts[0], monthOf(today), today, matches)) {
      if (p.status !== 'paid') continue;
      const ob = p.obligation;
      entries.push({ date: p.due, month: p.month, kind: 'expense', amount: p.amount, categoryId: ob.categoryId || 'loan', sub: ob.sub || '',
        merchant: ob.name, accountId: null, txId: null, fixed: true, manual: true, obligationId: ob.id });
    }
  }
  return entries;
}

export function filterEntries(entries, f = {}) {
  return entries.filter(e =>
    (!f.from || e.date >= f.from) && (!f.to || e.date <= f.to) &&
    (!f.account || e.accountId === f.account) && (!f.category || e.categoryId === f.category) &&
    (!f.merchant || e.merchant === f.merchant) && (!f.skipHome || e.categoryId !== 'home'));
}

export function summarize(entries) {
  const r = { income: 0, salary: 0, expense: 0, fixed: 0, variable: 0, overpaid: 0, byCategory: {}, byMerchant: {} };
  const counted = new Set();
  for (const e of entries) {
    if (e.kind === 'income') { r.income += e.amount; if (e.categoryId === 'salary') r.salary += e.amount; }
    else if (e.kind === 'debt') r.overpaid += e.amount;
    else {
      r.expense += e.amount;
      r[e.fixed ? 'fixed' : 'variable'] += e.amount;
      r.byCategory[e.categoryId] = (r.byCategory[e.categoryId] || 0) + e.amount;
      if (!Object.hasOwn(r.byMerchant, e.merchant)) Object.defineProperty(r.byMerchant, e.merchant, {value: { total: 0, count: 0 }, enumerable: true});
      const m = r.byMerchant[e.merchant];
      m.total += e.amount;
      if (e.amount > 0 && (!e.txId || !counted.has(e.txId))) { m.count++; if (e.txId) counted.add(e.txId); }
    }
  }
  r.surplus = r.income - r.expense;
  r.savingsRate = r.income > 0 ? r.surplus / r.income : null;
  return r;
}

/** Przepływy brutto na rachunkach (bez korekt) – do porównania z wydatkami netto. */
export function bankFlows(s, f = {}) {
  let inflow = 0, outflow = 0;
  for (const t of s.transactions) {
    if ((f.from && t.date < f.from) || (f.to && t.date > f.to) || (f.account && t.accountId !== f.account)) continue;
    if (t.amount > 0) inflow += t.amount; else outflow -= t.amount;
  }
  return { inflow, outflow };
}

export function accountBalance(s, account) {
  const list = s.transactions.filter(t => t.accountId === account.id);
  return (account.openingBalance || 0) + list.reduce((a, t) => a + t.amount, 0);
}

/**
 * Prognoza do końca bieżącego miesiąca: wydane + nadchodzące zobowiązania i abonamenty
 * + dzienne tempo wydatków zmiennych (mieszanka bieżącego i średniej z 3 poprzednich miesięcy).
 * Pojedyncze wydatki > 1500 zł i wykończenie domu nie są ekstrapolowane.
 */
export function forecast(s, entries, today) {
  const month = monthOf(today), days = daysInMonth(month), day = +today.slice(8);
  const spent = summarize(entries.filter(e => e.month === month && e.date <= today)).expense;
  const regular = e => e.kind === 'expense' && !e.fixed && e.categoryId !== 'home' && e.amount < 150000;
  const current = entries.filter(e => regular(e) && e.month === month && e.date <= today).reduce((a, e) => a + e.amount, 0);
  const prev = [1, 2, 3].map(n => addMonths(month, -n))
    .map(m => entries.filter(e => regular(e) && e.month === m)).filter(x => x.length);
  const histDaily = prev.length ? prev.flat().reduce((a, e) => a + e.amount, 0) / prev.length / 30.4 : current / day;
  const w = day / days;
  const variable = Math.max(0, Math.round((w * current / day + (1 - w) * histDaily) * (days - day)));
  const upcoming = obligationPayments(s, month, month, today)
    .filter(p => p.status === 'planned' || p.status === 'overdue' || (p.status === 'paid' && p.due > today))
    .reduce((a, p) => a + p.amount, 0);
  const subs = subscriptions(entries, today).filter(x => x.lastDate.slice(0, 7) === addMonths(month, -1) && dayIn(month, +x.lastDate.slice(8)) > today)
    .reduce((a, x) => a + x.amount, 0);
  return { spent, variable, upcoming: upcoming + subs, total: spent + variable + upcoming + subs };
}

/** Cykliczne płatności: ≥3 kolejne miesiące, raz w miesiącu, kwota stabilna (±15%). */
export function subscriptions(entries, today) {
  const groups = new Map();
  for (const e of entries) {
    if (e.kind !== 'expense' || e.amount <= 0 || e.obligationId || e.categoryId === 'loan' || e.categoryId === 'cash' || e.date > today) continue;
    (groups.get(e.merchant) || groups.set(e.merchant, []).get(e.merchant)).push(e);
  }
  const out = [];
  for (const [merchant, list] of groups) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    const months = new Set(list.map(e => e.month));
    if (months.size < 3 || list.length > months.size * 1.2) continue;
    const amounts = list.slice(-6).map(e => e.amount);
    const median = [...amounts].sort((a, b) => a - b)[amounts.length >> 1];
    const last = list.at(-1);
    if (amounts.filter(a => Math.abs(a - median) <= median * 0.15).length < amounts.length * 0.8) continue;
    if (diffDays(today, last.date) > 45) continue;
    const before = list.at(-2)?.amount;
    out.push({ merchant, amount: last.amount, yearly: last.amount * 12, lastDate: last.date, change: before ? last.amount - before : 0, categoryId: last.categoryId });
  }
  return out.sort((a, b) => b.amount - a.amount);
}

export function budgetStatus(s, entries, month) {
  const spent = summarize(entries.filter(e => e.month === month)).byCategory;
  const rows = s.categories.filter(c => c.kind === 'expense').map(c => {
    const b = s.budgets.find(x => x.categoryId === c.id && x.month === month) || s.budgets.find(x => x.categoryId === c.id && !x.month);
    const used = Math.max(0, spent[c.id] || 0);
    const limit = b?.limit || 0;
    return { category: c, limit, used, left: limit - used, ratio: limit ? used / limit : null, override: !!b?.month };
  });
  const limited = rows.filter(r => r.limit);
  const limit = limited.reduce((a, r) => a + r.limit, 0), used = limited.reduce((a, r) => a + r.used, 0);
  const unbudgeted = rows.filter(r => !r.limit).reduce((a, r) => a + r.used, 0);
  return { rows, limit, used, unbudgeted, ratio: limit ? used / limit : null };
}

/** Kategorie odbiegające od średniej z 3 poprzednich miesięcy (tylko dni 1..upTo dla miesiąca w toku). */
export function categoryChanges(entries, month, upTo = 31) {
  const part = m => summarize(entries.filter(e => e.month === m && +e.date.slice(8) <= upTo));
  const cur = part(month).byCategory;
  const prev = [1, 2, 3].map(n => part(addMonths(month, -n))).filter(x => x.expense);
  if (!prev.length) return [];
  const ids = new Set([...Object.keys(cur), ...prev.flatMap(p => Object.keys(p.byCategory))]);
  return [...ids].map(id => {
    const avg = Math.round(prev.reduce((a, p) => a + (p.byCategory[id] || 0), 0) / prev.length);
    return { categoryId: id, current: cur[id] || 0, average: avg, delta: (cur[id] || 0) - avg };
  }).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}
