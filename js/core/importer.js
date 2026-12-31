import { parseDate, parseAmount, norm, uid, diffDays } from './util.js';
import { categorize } from './categorize.js';

import { isAccountNumber, columnName } from './csv.js';

const tidy = v => String(v ?? '').trim().replace(/^'+|'+$/g, '').replace(/\s+/g,' ').trim();
const missing = v => /^[-–]*$/.test(v);
const textField = v => missing(tidy(v)) ? '' : tidy(v);
const safeAmount = v => {
  const clean = tidy(v);
  if (/[.,]\s*[.,]|[.,]\d{0,2}[.,]\d{1,2}$/.test(clean)) return null;
  const amount = parseAmount(clean);
  return Number.isSafeInteger(amount) ? amount : null;
};

export function buildRows(rows, headerIndex, map) {
  const header = rows[headerIndex] || [];
  const privateCols = new Set(header.flatMap((h, i) => isAccountNumber(h) ? [i] : []));
  const bookedCol = header.findIndex(h => columnName(h).startsWith('data ksiegowania'));
  const operationCol = header.findIndex(h => columnName(h).startsWith('data operacji'));
  const headerCurrency = /\b(PLN|EUR|USD|GBP|CHF|CZK|SEK|NOK|DKK)\b/i.exec(header[map.amount] || '')?.[1];
  const out = [], errors = [];
  rows.slice(headerIndex + 1).forEach((r, i) => {
    const line = headerIndex + 2 + i;
    const get = k => map[k] >= 0 && !privateCols.has(map[k]) ? tidy(r[map[k]]) : '';
    const bookingDate = parseDate(tidy(r[bookedCol]));
    const operationDate = parseDate(tidy(r[operationCol]));
    const fallback = map.date === operationCol && missing(get('date')) && !!bookingDate;
    const date = fallback ? bookingDate : parseDate(get('date'));
    const currency = [headerCurrency, get('currency'), ...['amount','debit','credit'].map(k => get(k).match(/\b[A-Z]{3}\b/i)?.[0])]
      .filter(Boolean).find(v => !/^(?:PLN|zł|zl)$/i.test(v));
    let amount = null;
    if (map.amount >= 0) amount = safeAmount(get('amount'));
    else {
      const debit = safeAmount(get('debit')), credit = safeAmount(get('credit'));
      if (debit && !credit) amount = -Math.abs(debit);
      else if (!debit && credit != null) amount = Math.abs(credit);
    }
    const reason = !date ? 'brak poprawnej daty' : currency ? 'waluta inna niż PLN lub nieznana' : amount == null ? 'brak poprawnej kwoty' : amount === 0 ? 'kwota zerowa' :
      r.slice(header.length).some(v => v.trim()) ? 'nadmiarowe pola, sprawdź separator' : null;
    if (reason) return errors.push({line, reason, text: textField(get('description')).slice(0, 60)});
    const raw = {};
    r.forEach((v, idx) => {
      if (!privateCols.has(idx) && header[idx]) raw[header[idx]] = v;
    });
    const kind = textField(get('description')), title = textField(get('title'));
    const description = [kind, title && norm(title) !== norm(kind) ? title : ''].filter(Boolean).join(' · ');
    out.push({
      line, date, bookingDate, operationDate, dateFallback: fallback, amount, raw, title, bankId: textField(get('bankId')),
      description, counterparty: textField(get('counterparty')), accountName: textField(get('account')),
      balance: map.balance >= 0 ? safeAmount(get('balance')) : null,
    });
  });
  return { rows: out, errors };
}

export function previewTotals(rows) {
  let inflow = 0, outflow = 0, plus = 0, minus = 0, from = '', to = '';
  for (const { date, amount } of rows) {
    if (amount > 0) { inflow += amount; plus++; } else { outflow -= amount; minus++; }
    if (!from || date < from) from = date;
    if (!to || date > to) to = date;
  }
  return { inflow, outflow, plus, minus, from, to, change: inflow - outflow };
}

export const fingerprint = (accountId, r) => [accountId, r.date, r.amount, norm(`${r.counterparty || ''} ${r.description || ''}`)].join('|');

// Odczyt wcześniejszej wersji bez zmiany zapisanych transakcji i reguł użytkownika.
function oldKey(t) {
  if (t.title !== undefined || !t.original?.raw) return t.fingerprint;
  const original = t.original;
  const title = textField(Object.entries(original.raw).find(([key]) => columnName(key).startsWith('tytul'))?.[1]);
  if (!title || norm(title) === norm(original.description)) return t.fingerprint;
  return fingerprint(t.accountId, { ...original, counterparty: textField(original.counterparty),
    description: [textField(original.description),title].filter(Boolean).join(' · ') });
}

export function dedupe(rows, existing) {
  const byKey = new Map(), byId = new Map(), used = new Set();
  const idKey = r => JSON.stringify([r.accountId, r.bankId]);
  for (const t of existing) {
    if (t.bankId) byId.set(idKey(t),t);
    if (!t.fingerprint) continue;
    const key = oldKey(t);
    if (!byKey.has(key)) byKey.set(key,[]);
    byKey.get(key).push(t);
  }
  const fresh = [], duplicates = [], seenIds = new Set();
  for (const r of rows) {
    const fp = fingerprint(r.accountId, r);
    const match = r.bankId && byId.get(idKey(r)) || byKey.get(fp)?.find(t => !used.has(t) &&
      !(r.bankId && t.bankId && r.bankId !== t.bankId) &&
      !(r.balance != null && t.balance != null && r.balance !== t.balance) &&
      !(r.bookingDate && t.bookingDate && r.bookingDate !== t.bookingDate));
    if (match || (r.bankId && seenIds.has(idKey(r)))) {
      if (match) used.add(match);
      duplicates.push(r);
    } else fresh.push({ ...r, fingerprint: fp });
    if (r.bankId) seenIds.add(idKey(r));
  }
  const near = new Map();
  for (const t of existing) if (!used.has(t)) {
    const key = t.accountId + '|' + t.amount;
    if (!near.has(key)) near.set(key, []);
    near.get(key).push(t);
  }
  for (const r of fresh) r.suspicious = !!near.get(r.accountId+'|'+r.amount)?.some(t =>
    !(r.bankId && t.bankId && r.bankId !== t.bankId) && Math.abs(diffDays(t.date, r.date)) <= 1);
  return { fresh, duplicates };
}

export function toTransaction(r, { importId, rules }) {
  const c = categorize(r, rules);
  return {
    id: uid(), accountId: r.accountId, date: r.date, amount: r.amount,
    description: r.description, counterparty: r.counterparty, balance: r.balance,
    title: r.title || '', bookingDate: r.bookingDate, operationDate: r.operationDate, bankId: r.bankId,
    // Niezmienny zapis oryginału – korekty użytkownika nigdy go nie nadpisują.
    original: { title: r.title, date: r.date, amount: r.amount, description: r.description, counterparty: r.counterparty, raw: r.raw },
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
  const free = txs.filter(t => !t.transferPairId && !t.userEdited && t.type !== 'pending' && !/blik[ -]*p2p|przelew na telefon/.test(norm(t.description)));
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
