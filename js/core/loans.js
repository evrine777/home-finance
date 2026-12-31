import { addMonths, dayIn, monthOf, monthRange, norm, diffDays } from './util.js';

const annuity = (P, r, n) => r ? Math.round(P * r / (1 - (1 + r) ** -n)) : Math.ceil(P / n);
const monthsLeft = (P, r, payment) => r ? Math.ceil(-Math.log(1 - r * P / payment) / Math.log(1 + r) - 1e-9) : Math.ceil(P / payment);

/**
 * Harmonogram od salda `remaining` na dzień `asOf`. Raty równe lub malejące, nadpłaty skracające
 * okres ('term') albo obniżające ratę ('payment'). `extraMonthly` służy do symulacji.
 */
export function loanSchedule(ob, overpayments = [], { extraMonthly = 0 } = {}) {
  let rem = ob.remaining || 0;
  const r = (ob.rate || 0) / 100 / 12;
  let payment = ob.payment || 0;
  const decreasing = ob.installment === 'decreasing';
  let part = payment - Math.round(rem * r);
  const rows = [];
  let month = monthOf(ob.asOf);
  if (dayIn(month, ob.dueDay) <= ob.asOf) month = addMonths(month, 1);
  const ops = overpayments.filter(o => o.obligationId === ob.id && o.date > ob.asOf).sort((a, b) => a.date.localeCompare(b.date));
  let oi = 0, totalInterest = 0, broken = false;
  while (rem > 0 && rows.length < 600) {
    const due = dayIn(month, ob.dueDay);
    let over = 0;
    while (oi < ops.length && ops[oi].date <= due) {
      const amount = Math.min(ops[oi].amount, rem);
      if (ops[oi].effect === 'payment' && amount < rem) {
        if (decreasing && part > 0) part = Math.ceil((rem - amount) / Math.ceil(rem / part));
        else if (!decreasing && payment > rem * r) payment = annuity(rem - amount, r, monthsLeft(rem, r, payment));
      }
      rem -= amount; over += amount; oi++;
    }
    if (rem <= 0) { rows.push({ month, due, payment: 0, interest: 0, principal: 0, over, remaining: 0 }); break; }
    const interest = Math.round(rem * r);
    let principal = decreasing ? part : payment - interest;
    if (principal <= 0) { broken = true; break; }
    principal = Math.min(principal, rem);
    rem -= principal;
    totalInterest += interest;
    const extra = Math.min(extraMonthly, rem);
    rem -= extra;
    rows.push({ month, due, payment: principal + interest, interest, principal, over: over + extra, remaining: rem });
    month = addMonths(month, 1);
  }
  return { rows, totalInterest, broken, endMonth: rows.at(-1)?.month };
}

export function remainingOn(ob, overpayments, date) {
  let rem = ob.remaining || 0;
  for (const row of loanSchedule(ob, overpayments).rows) {
    if (row.due > date) break;
    rem = row.remaining;
  }
  // nadpłaty wykonane po ostatniej racie, a przed `date`
  const last = loanSchedule(ob, overpayments).rows.filter(x => x.due <= date).at(-1)?.due || ob.asOf;
  for (const o of overpayments) if (o.obligationId === ob.id && o.date > last && o.date <= date) rem -= o.amount;
  return Math.max(0, rem);
}

export const isDueMonth = (ob, month) => {
  if (month < ob.countFrom || (ob.endMonth && month > ob.endMonth)) return false;
  const diff = (+month.slice(0, 4) - +ob.countFrom.slice(0, 4)) * 12 + (+month.slice(5) - +ob.countFrom.slice(5));
  return diff % (ob.interval || 1) === 0;
};

/**
 * Dopasowuje zaimportowane operacje do zobowiązań – to chroni przed podwójnym naliczeniem raty.
 * Automatycznie tylko gdy: (tekst dopasowania i kwota ±20%) lub (typ "rata" i kwota ±1%), termin ±10 dni.
 */
export function matchObligations(s) {
  const byTx = new Map(), byKey = new Map();
  const claim = (tx, ob, month) => {
    const key = `${ob.id}|${month}`;
    if (byKey.has(key) || byTx.has(tx.id)) return false;
    byKey.set(key, tx.id); byTx.set(tx.id, { obligationId: ob.id, month, kind: 'installment' });
    return true;
  };
  const out = s.transactions.filter(t => t.amount < 0 && t.type !== 'transfer').sort((a, b) => a.date.localeCompare(b.date));
  for (const t of out) {
    const ob = s.obligations.find(o => o.id === t.obligationId);
    if (ob) claim(t, ob, t.obligationMonth || monthOf(t.date));
  }
  for (const op of s.overpayments) {
    const ob = s.obligations.find(o => o.id === op.obligationId);
    if (!ob) continue;
    const t = out.find(x => !byTx.has(x.id) && x.obligationId !== 'none' && -x.amount === op.amount && Math.abs(diffDays(x.date, op.date)) <= 5 &&
      (x.type === 'loan' || textHit(x, ob) || /nadplat/.test(txText(x))));
    if (t) byTx.set(t.id, { obligationId: ob.id, kind: 'overpayment' });
  }
  for (const ob of s.obligations) {
    for (const t of out) {
      if (t.obligationId || byTx.has(t.id) || !ob.payment) continue;
      const hit = textHit(t, ob);
      const close = Math.abs(-t.amount - ob.payment) / ob.payment <= (hit ? 0.2 : 0.01);
      if (!close || !(hit || t.type === 'loan')) continue;
      const m = monthOf(t.date);
      const month = [addMonths(m, -1), m, addMonths(m, 1)]
        .map(x => ({ x, d: Math.abs(diffDays(t.date, dayIn(x, ob.dueDay))) }))
        .filter(o => o.d <= 10 && !byKey.has(`${ob.id}|${o.x}`)).sort((a, b) => a.d - b.d)[0]?.x;
      if (month) claim(t, ob, month);
    }
  }
  return { byTx, byKey };
}
const txText = t => norm(`${t.counterparty} ${t.description} ${t.merchant}`);
const textHit = (t, ob) => !!ob.matchText && txText(t).includes(norm(ob.matchText));

/** Pozycje harmonogramu zobowiązań w zakresie miesięcy, ze statusem. */
export function obligationPayments(s, fromMonth, toMonth, today, matches = matchObligations(s)) {
  const out = [];
  const overrides = new Map(s.payments.map(p => [p.id, p]));
  for (const ob of s.obligations) {
    const sched = ob.kind !== 'bill' && ob.remaining ? new Map(loanSchedule(ob, s.overpayments).rows.map(r => [r.month, r])) : null;
    const lastMonth = sched && [...sched.keys()].at(-1);
    for (const month of monthRange(fromMonth, toMonth)) {
      const key = `${ob.id}|${month}`;
      const txId = matches.byKey.get(key);
      if (!isDueMonth(ob, month) || (lastMonth && month > lastMonth)) continue;
      const o = overrides.get(key);
      const row = sched?.get(month);
      const due = dayIn(month, ob.dueDay);
      const tx = txId && s.transactions.find(t => t.id === txId);
      const amount = tx ? -tx.amount : o?.amount ?? (row?.payment || ob.payment);
      const status = tx ? 'imported' : o?.status ?? (due <= today ? (ob.autoPay ? 'paid' : due < today ? 'overdue' : 'planned') : 'planned');
      out.push({ key, obligation: ob, month, due, amount, status, txId, principal: row?.principal || 0 });
    }
  }
  return out.sort((a, b) => a.due.localeCompare(b.due));
}
