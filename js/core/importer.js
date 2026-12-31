import { parseDate, parseAmount, norm, uid, diffDays } from './util.js';
import { categorize } from './categorize.js';

/** Zamienia wiersze pliku na rekordy wg mapowania kolumn; błędne wiersze raportuje, nie gubi po cichu. */
export function buildRows(rows, headerIndex, map) {
  const header = rows[headerIndex] || [];
  const out = [], errors = [];
  rows.slice(headerIndex + 1).forEach((r, i) => {
    const line = headerIndex + 2 + i;
    const get = k => map[k] >= 0 ? (r[map[k]] ?? '') : '';
    const date = parseDate(get('date'));
    const currency = String(get('amount') || get('debit') || get('credit')).match(/\b(EUR|USD|GBP|CHF|CZK|SEK|NOK|DKK)\b/i)?.[1];
    let amount = null;
    if (map.amount >= 0) amount = parseAmount(get('amount'));
    else {
      const debit = parseAmount(get('debit')), credit = parseAmount(get('credit'));
      if (debit) amount = -Math.abs(debit);
      else if (credit != null) amount = Math.abs(credit);
    }
    const reason = !date ? 'brak poprawnej daty' : currency ? `waluta ${currency} (obsługiwane tylko PLN)` : amount == null ? 'brak poprawnej kwoty' : amount === 0 ? 'kwota zerowa' : null;
    if (reason) return errors.push({ line, reason, text: r.join(' | ').slice(0, 120) });
    const raw = {};
    r.forEach((v, idx) => { raw[header[idx] || `kolumna ${idx + 1}`] = v; });
    out.push({
      line, date, amount, raw,
      description: String(get('description')).replace(/\s+/g, ' ').trim(),
      counterparty: String(get('counterparty')).replace(/\s+/g, ' ').trim(),
      accountName: String(get('account')).trim(),
      balance: map.balance >= 0 ? parseAmount(String(get('balance')).replace(/[A-Z]{3}$/, '')) : null,
    });
  });
  return { rows: out, errors };
}

export const fingerprint = (accountId, r) => [accountId, r.date, r.amount, norm(`${r.counterparty} ${r.description}`)].join('|');

/**
 * Import przyrostowy. Duplikaty liczone ilościowo: jeśli w bazie są 2 identyczne operacje,
 * a w pliku 3, dodawana jest tylko 1. Dzięki temu dwie takie same kawy jednego dnia nie znikają.
 */
export function dedupe(rows, existing) {
  const counts = new Map();
  for (const t of existing) if (t.fingerprint) counts.set(t.fingerprint, (counts.get(t.fingerprint) || 0) + 1);
  const unmatched = new Map(counts);
  const fresh = [], duplicates = [];
  for (const r of rows) {
    const fp = fingerprint(r.accountId, r);
    if (unmatched.get(fp) > 0) { unmatched.set(fp, unmatched.get(fp) - 1); duplicates.push(r); }
    else fresh.push({ ...r, fingerprint: fp });
  }
  // Ten sam rachunek, kwota i data ±1 dzień, ale inny opis: do decyzji użytkownika.
  const left = existing.filter(t => unmatched.get(t.fingerprint) > 0);
  for (const r of fresh) r.suspicious = left.some(t => t.accountId === r.accountId && t.amount === r.amount && Math.abs(diffDays(t.date, r.date)) <= 1);
  return { fresh, duplicates };
}

export function toTransaction(r, { importId, rules }) {
  const c = categorize(r, rules);
  return {
    id: uid(), accountId: r.accountId, date: r.date, amount: r.amount,
    description: r.description, counterparty: r.counterparty, balance: r.balance,
    // Niezmienny zapis oryginału – korekty użytkownika nigdy go nie nadpisują.
    original: { date: r.date, amount: r.amount, description: r.description, counterparty: r.counterparty, raw: r.raw },
    fingerprint: r.fingerprint || fingerprint(r.accountId, r), importId,
    type: c.type, merchant: c.merchant, categoryId: c.categoryId, sub: c.sub,
    confidence: c.confidence, needsReview: c.needsReview,
    comment: '', tags: [], splits: [],
  };
}

/** Łączy przelewy między własnymi rachunkami (przeciwne kwoty, ≤2 dni, przynajmniej jedna strona wygląda na przelew). */
export function pairTransfers(txs) {
  const changed = [];
  const hint = t => t.type === 'transfer' || /przelew (wlasny|wewnetrzny|na konto|z konta)|oszczedn/.test(norm(`${t.description} ${t.counterparty}`));
  const free = txs.filter(t => !t.transferPairId && !t.userEdited);
  for (const a of free.filter(t => t.amount < 0)) {
    const b = free.find(t => !t.transferPairId && t.accountId !== a.accountId && !!t.demo === !!a.demo && t.amount === -a.amount &&
      Math.abs(diffDays(t.date, a.date)) <= 2 && (hint(a) || hint(t)));
    if (!b) continue;
    for (const [x, y] of [[a, b], [b, a]]) Object.assign(x, { transferPairId: y.id, type: 'transfer', categoryId: 'other', sub: '', needsReview: false, confidence: 0.95 });
    changed.push(a, b);
  }
  return changed;
}

/**
 * Saldo początkowe z kolumny "saldo po operacji". Dla nowego rachunku wyliczamy je z najstarszego wiersza,
 * a gdy później dojdzie starsza historia, cofamy je o dograne kwoty.
 */
export function openingBalances(accounts, existing, added) {
  const out = [];
  for (const a of accounts) {
    const mine = added.filter(t => t.accountId === a.id);
    if (!mine.length) continue;
    const before = existing.filter(t => t.accountId === a.id);
    if (!before.length && !a.openingBalance) {
      const newestFirst = mine[0].date > mine.at(-1).date;
      const oldest = newestFirst ? mine.at(-1) : mine[0];
      if (oldest.balance != null) out.push({ ...a, openingBalance: oldest.balance - oldest.amount, autoOpening: true });
    } else if (a.autoOpening && before.length) {
      const first = before.map(t => t.date).sort()[0];
      const older = mine.filter(t => t.date < first).reduce((s, t) => s + t.amount, 0);
      if (older) out.push({ ...a, openingBalance: a.openingBalance - older });
    }
  }
  return out;
}
