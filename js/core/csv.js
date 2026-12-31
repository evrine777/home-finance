import { norm, parseDate, parseAmount } from './util.js';

export function decode(buffer, encoding = 'auto') {
  const b = new Uint8Array(buffer);
  if (encoding === 'auto') {
    if (b[0] === 0xff && b[1] === 0xfe) encoding = 'utf-16le';
    else if (b[0] === 0xfe && b[1] === 0xff) encoding = 'utf-16be';
    else {
      try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(b), encoding: 'utf-8' }; }
      catch { encoding = 'windows-1250'; }
    }
  }
  return { text: new TextDecoder(encoding).decode(b), encoding };
}

export function parseCSV(text, delimiter) {
  const rows = [];
  let row = [], field = '', quoted = false;
  const push = () => { row.push(field.trim()); field = ''; };
  const end = () => { push(); if (row.some(x => x !== '')) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += ch;
    } else if (ch === '"' && field.trim() === '') { quoted = true; field = ''; }
    else if (ch === delimiter) push();
    else if (ch === '\n') end();
    else if (ch !== '\r') field += ch;
  }
  if (field !== '' || row.length) end();
  return rows;
}

export function detectDelimiter(text) {
  const sample = text.slice(0, 131072).split('\n').slice(0, 160).join('\n');
  let best = ';', score = -1;
  for (const d of [';', '\t', ',', '|']) {
    const counts = {};
    for (const r of parseCSV(sample, d)) if (r.length > 1) {
      if (isHeader(r)) return d;
      counts[r.length] = (counts[r.length] || 0) + 1;
    }
    const s = Math.max(0, ...Object.entries(counts).map(([len, n]) => n * Math.min(+len, 8)));
    if (s > score) { best = d; score = s; }
  }
  return best;
}

/** Wiersz nagłówka = ostatni wiersz tekstowy przed pierwszym wierszem z datą i kwotą. */
export function detectHeader(rows) {
  // Nagłówek bankowy może wystąpić po podsumowaniu z datami i kwotami.
  const explicit = rows.findIndex(isHeader);
  if (explicit >= 0) return explicit;
  const isData = r => r.some(x => parseDate(x)) && r.some(x => /[.,]\d{2}/.test(x) && parseAmount(x.replace(/[A-Z]{3}$/, '')) != null);
  const first = rows.findIndex(isData);
  if (first <= 0) return 0;
  for (let i = first - 1; i >= 0; i--) if (rows[i].filter(Boolean).length >= 2) return i;
  return 0;
}

export const columnName = v => norm(v).replace(/^[#\s']+/, '').trim();
export const isAccountNumber = v => /^(?:(?:numer|nr)\.?\s*(?:konta|rachunku|karty)|iban|(?:konto|rachunek) (?:nadawcy|odbiorcy|kontrahenta)|account number)/.test(columnName(v));

function isHeader(row) {
  if (row.length < 2) return false;
  const h = row.map(columnName);
  return h.some(x => /^data(?:\s|$)/.test(x)) &&
    h.some(x => /^(kwota|obciazeni|uznani|amount)/.test(x)) &&
    h.some(x => /^(opis|tytul|nadawca|odbiorca|szczegoly|kontrahent)/.test(x));
}

const HINTS = {
  date: [/^data (operacji|transakcji)/, /^data ksiegowania/, /^data/],
  amount: [/^kwota(?:$| \(| \[| pln)/, /^kwota (operacji|transakcji)/, /^amount/, /^kwota(?! (obcia|uzna))/],
  debit: [/obciazeni|wydatki|debet/],
  credit: [/uznani|wplywy|kredyt$/],
  description: [/^opis operacji/, /opis/, /szczegoly/, /tytul/],
  title: [/^tytul/],
  counterparty: [/nadawca|odbiorca|kontrahent/],
  account: [/^(nazwa )?(rachunek|konto)$/, /^(rachunek|konto) (wlasne|wlasny|klienta)$/],
  balance: [/saldo po/, /saldo/],
  currency: [/^waluta(?:$| operacji| rachunku)/, /^currency$/],
  bankId: [/^(?:identyfikator|id|numer referencyjny|nr referencyjny) (?:operacji|transakcji)$/, /^transaction id$/],
};

export function guessMapping(header) {
  const h = header.map(columnName);
  const out = {}, used = new Set();
  for (const [key, res] of Object.entries(HINTS)) {
    out[key] = -1;
    for (const re of res) {
      const i = h.findIndex((x, idx) => !used.has(idx) && !isAccountNumber(x) && re.test(x));
      if (i >= 0) { out[key] = i; used.add(i); break; }
    }
  }
  if (out.amount >= 0) out.debit = out.credit = -1;
  return out;
}

export function isMBank(header) {
  const h = header.map(columnName);
  return ['data ksiegowania','data operacji','opis operacji','tytul','kwota'].every(k => h.some(x => x.startsWith(k)));
}

export function readTable(buffer, { encoding = 'auto', delimiter = 'auto' } = {}) {
  const d = decode(buffer, encoding);
  const text = d.text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const del = delimiter === 'auto' ? detectDelimiter(text) : delimiter;
  const rows = parseCSV(text, del);
  return { rows, encoding: d.encoding, delimiter: del, headerIndex: detectHeader(rows) };
}
