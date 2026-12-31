// Kwoty trzymamy zawsze w groszach (liczby całkowite) – bez błędów zmiennoprzecinkowych.
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function norm(s) {
  return String(s ?? '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
}

/** "1 234,56 PLN", "-1.234,56", "1,234.56", "(12,00)" -> grosze; null gdy nie da się odczytać. */
export function parseAmount(input) {
  if (typeof input === 'number') return Number.isFinite(input) ? Math.round(input * 100) : null;
  let s = String(input ?? '').replace(/[\s\u00a0\u202f']/g, '').replace(/\u2212/g, '-');
  if (!s) return null;
  s = s.replace(/(PLN|zł|zl)$/i, '').replace(/^(PLN)/i, '');
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
  if (s.endsWith('-')) { negative = true; s = s.slice(0, -1); }
  if (s.startsWith('-')) { negative = true; s = s.slice(1); } else if (s.startsWith('+')) s = s.slice(1);
  if (!/^\d[\d.,]*$|^[.,]\d+$/.test(s)) return null;
  const lastComma = s.lastIndexOf(','), lastDot = s.lastIndexOf('.');
  let dec = Math.max(lastComma, lastDot);
  if (dec >= 0) {
    const sep = s[dec];
    const tail = s.length - dec - 1;
    const repeated = s.indexOf(sep) !== dec;
    if (repeated || (tail === 3 && (lastComma < 0 || lastDot < 0) && sep === '.')) dec = -1; // separator tysięcy
  }
  const int = (dec >= 0 ? s.slice(0, dec) : s).replace(/[.,]/g, '') || '0';
  const frac = dec >= 0 ? s.slice(dec + 1) : '';
  if (frac.length > 2 && !/^0*$/.test(frac.slice(2))) return null;
  const v = Number(int) * 100 + Number((frac + '00').slice(0, 2));
  return negative ? -v : v;
}

const pad = n => String(n).padStart(2, '0');

/** Daty PL i ISO -> "YYYY-MM-DD" lub null. */
export function parseDate(input) {
  const s = String(input ?? '').trim();
  let y, m, d, x;
  if ((x = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T].*)?$/))) [, y, m, d] = x;
  else if ((x = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})(?:[ T].*)?$/))) [, d, m, y] = x;
  else return null;
  y = +y; m = +m; d = +d;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > daysInMonth(`${y}-${pad(m)}`)) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

export const monthOf = d => d.slice(0, 7);
export const daysInMonth = ym => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();
export function addMonths(ym, n) {
  const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}
export function monthRange(from, to) {
  const out = [];
  for (let m = from; m <= to && out.length < 1200; m = addMonths(m, 1)) out.push(m);
  return out;
}
export const dayIn = (ym, day) => `${ym}-${pad(Math.min(Math.max(1, day | 0), daysInMonth(ym)))}`;
export const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5);
export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const zl = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN', useGrouping: 'always' });
const zl0 = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN', maximumFractionDigits: 0, useGrouping: 'always' });
export const fmt = g => zl.format((g || 0) / 100);
export const fmt0 = g => zl0.format(Math.round((g || 0) / 100) || 0);
export const pct = x => x == null || !Number.isFinite(x) ? '—' : `${(x * 100).toFixed(0)}%`;
export const MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
export const monthName = ym => `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
export const monthShort = ym => MONTHS[+ym.slice(5, 7) - 1].slice(0, 3);
export const fmtDate = d => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
export const groszToInput = g => g == null ? '' : (g / 100).toFixed(2).replace('.', ',');

/** Proporcjonalny podział kwoty w groszach; suma części zawsze równa całości. */
export function allocate(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map((_, i) => i ? 0 : total);
  let used = 0;
  return weights.map((w, i) => {
    const part = i === weights.length - 1 ? total - used : Math.round(total * w / sum);
    used += part;
    return part;
  });
}
