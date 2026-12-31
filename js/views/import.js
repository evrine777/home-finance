import { esc, field, opts, sheet, closeSheet, toast, fmt, $, $$ } from '../ui.js';
import { readTable, guessMapping } from '../core/csv.js';
import { buildRows, dedupe, toTransaction, pairTransfers, openingBalances } from '../core/importer.js';
import { uid, fmtDate, norm } from '../core/util.js';

let job = null;
const COLUMNS = [['date', 'Data *'], ['amount', 'Kwota (ze znakiem) *'], ['debit', 'lub: Obciążenia'], ['credit', 'lub: Uznania'], ['description', 'Opis / tytuł *'], ['counterparty', 'Nadawca / odbiorca'], ['account', 'Rachunek (gdy kilka w pliku)'], ['balance', 'Saldo po operacji']];
const signature = header => header.map(norm).join('|');

function start(ctx) {
  job = null;
  sheet('Import historii', `<p>Wybierz plik CSV wyeksportowany z historii operacji. Plik jest czytany tylko na tym urządzeniu.</p>
    ${field('Rachunek', `<select id="imp-account">${opts([...ctx.state.accounts.map(a => [a.id, a.name]), ['new', '+ Nowy rachunek']], ctx.state.accounts.find(a => !a.demo)?.id || 'new')}</select>`)}
    ${field('Nazwa nowego rachunku', '<input id="imp-name" value="mBank">')}
    ${field('Plik', '<input type="file" id="imp-file" accept=".csv,.txt,text/csv" data-change="import-file">')}
    <p class="muted">XLSX nie jest jeszcze obsługiwany – wybierz eksport CSV.</p>`);
}

function load(ctx, overrides = {}) {
  const t = readTable(job.buffer, job.options);
  const headerIndex = overrides.headerIndex ?? t.headerIndex;
  const header = t.rows[headerIndex] || [];
  const saved = ctx.state.settings.find(s => s.id === 'mappings')?.profiles?.[signature(header)];
  Object.assign(job, { rows: t.rows, encoding: t.encoding, delimiter: t.delimiter, headerIndex, map: overrides.map || saved || guessMapping(header), remembered: !!saved });
  mapping(ctx);
}

function mapping(ctx) {
  const header = job.rows[job.headerIndex] || [];
  const cols = [[-1, '— brak —'], ...header.map((h, i) => [i, h || `kolumna ${i + 1}`])];
  sheet('Mapowanie kolumn', `<p class="muted">${job.remembered ? 'Rozpoznano zapamiętany układ kolumn.' : 'Sprawdź, czy kolumny są przypisane poprawnie.'}</p>
    <div class="two">${field('Kodowanie', `<select data-change="import-option" data-k="encoding">${opts([['auto', `Auto (${job.encoding})`], ['utf-8', 'UTF-8'], ['windows-1250', 'Windows-1250'], ['iso-8859-2', 'ISO-8859-2']], job.options.encoding)}</select>`)}
    ${field('Separator', `<select data-change="import-option" data-k="delimiter">${opts([['auto', `Auto (${job.delimiter === '\t' ? 'tab' : job.delimiter})`], [';', ';'], [',', ','], ['\t', 'tabulator'], ['|', '|']], job.options.delimiter)}</select>`)}</div>
    ${field('Wiersz z nagłówkami', `<select data-change="import-header">${opts(job.rows.slice(0, 80).map((r, i) => [i, `${i + 1}: ${r.filter(Boolean).join(' | ').slice(0, 60)}`]), job.headerIndex)}</select>`)}
    ${COLUMNS.map(([k, l]) => field(l, `<select data-change="import-map" data-k="${k}">${opts(cols, job.map[k])}</select>`)).join('')}
    <h3>Pierwsze wiersze</h3><div class="scroll"><table><tr>${header.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${job.rows.slice(job.headerIndex + 1, job.headerIndex + 4).map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>
    <button class="btn wide" data-action="import-preview">Dalej: podgląd</button>`);
}

function preview(ctx) {
  const m = job.map;
  if (m.date < 0 || m.description < 0 || (m.amount < 0 && m.debit < 0 && m.credit < 0)) return toast('Przypisz datę, kwotę i opis');
  const { rows, errors } = buildRows(job.rows, job.headerIndex, m);
  const newAccounts = [];
  const accountFor = name => {
    if (!name) return job.account;
    const found = [...ctx.state.accounts, ...newAccounts].find(a => norm(a.name) === norm(name));
    if (found) return found;
    const a = { id: uid(), name, openingBalance: 0 };
    newAccounts.push(a);
    return a;
  };
  rows.forEach(r => { r.accountId = accountFor(r.accountName).id; });
  const { fresh, duplicates } = dedupe(rows, ctx.state.transactions);
  const items = fresh.map(r => toTransaction(r, { importId: null, rules: ctx.state.rules }));
  Object.assign(job, { fresh, items, duplicates, errors, newAccounts });
  const review = items.filter(t => t.needsReview).length, suspicious = fresh.filter(r => r.suspicious).length;
  const shown = fresh.map((r, i) => [r, items[i], i]).sort((a, b) => !!b[0].suspicious - !!a[0].suspicious).slice(0, 300);
  sheet('Podgląd importu', `
    <div class="grid4"><div class="kpi"><small>Nowe</small><b class="pos">${fresh.length}</b></div><div class="kpi"><small>Duplikaty</small><b class="muted">${duplicates.length}</b></div><div class="kpi"><small>Do weryfikacji</small><b class="info">${review}</b></div><div class="kpi"><small>Błędne wiersze</small><b class="${errors.length ? 'neg' : 'muted'}">${errors.length}</b></div></div>
    ${suspicious ? `<div class="banner warn">${suspicious} podobnych do już zapisanych (ta sama kwota i data ±1 dzień, inny opis). <button class="link" data-action="import-skip-suspicious">Odznacz je</button></div>` : ''}
    ${errors.length ? `<details><summary>Pominięte wiersze</summary>${errors.slice(0, 100).map(e => `<p class="muted">Wiersz ${e.line}: ${esc(e.reason)} — ${esc(e.text)}</p>`).join('')}</details>` : ''}
    ${shown.map(([r, t, i]) => `<label class="check line${r.suspicious ? ' suspicious' : ''}"><input type="checkbox" data-i="${i}" checked><span class="grow">${esc(t.merchant)}<small class="muted">${fmtDate(t.date)} · ${esc(ctx.cat(t.categoryId).name)}${r.suspicious ? ' · możliwy duplikat' : ''}</small></span><b class="num ${t.amount > 0 ? 'pos' : ''}">${fmt(t.amount)}</b></label>`).join('')}
    ${fresh.length > 300 ? `<p class="muted">Pokazano 300 z ${fresh.length}; pozostałe też zostaną zaimportowane.</p>` : ''}
    <div class="actions"><button class="btn ghost" data-action="import-back">Wstecz</button><button class="btn" data-action="import-commit" ${fresh.length ? '' : 'disabled'}>Importuj</button></div>`);
}

async function commit(ctx) {
  const off = new Set($$('#sheet input[data-i]').filter(x => !x.checked).map(x => +x.dataset.i));
  const importId = uid();
  const added = job.items.filter((_, i) => !off.has(i)).map(t => ({ ...t, importId }));
  if (!added.length) return toast('Nic nie zaznaczono');
  const used = new Set(added.map(t => t.accountId));
  const accounts = [...job.newAccounts, ...(job.accountIsNew ? [job.account] : [])].filter(a => used.has(a.id));
  const byId = new Map([...ctx.state.accounts, ...accounts].map(a => [a.id, a]));
  for (const a of openingBalances([...byId.values()], ctx.state.transactions, added)) {
    const i = accounts.findIndex(x => x.id === a.id);
    if (i >= 0) accounts[i] = a; else accounts.push(a);
  }
  const all = [...ctx.state.transactions.map(t => ({ ...t })), ...added];
  const paired = pairTransfers(all);
  const changed = new Map([...added, ...paired].map(t => [t.id, t]));
  const profiles = { ...ctx.state.settings.find(s => s.id === 'mappings')?.profiles, [signature(job.rows[job.headerIndex])]: job.map };
  const record = { id: importId, date: new Date().toISOString(), fileName: job.fileName, total: job.items.length + job.duplicates.length + job.errors.length, added: added.length, duplicates: job.duplicates.length, errors: job.errors.length };
  closeSheet();
  await ctx.commit({ put: { accounts, transactions: [...changed.values()], imports: [record], settings: [{ id: 'mappings', profiles }] } });
  const last = added.map(t => t.date).sort().at(-1);
  ctx.filters.month = last.slice(0, 7);
  ctx.refresh();
  toast(`Zaimportowano ${added.length}, pominięto duplikaty: ${job.duplicates.length}`);
}

export const actions = {
  import: start,
  'import-file': async (ctx, el) => {
    const file = el.files[0];
    if (!file) return;
    if (/\.(xlsx?|ods|pdf)$/i.test(file.name)) return toast('Ten format nie jest obsługiwany – wybierz CSV');
    if (file.size > 20e6) return toast('Plik jest za duży (limit 20 MB)');
    const id = $('#imp-account').value;
    const account = id === 'new' ? { id: uid(), name: $('#imp-name').value.trim() || 'Rachunek', openingBalance: 0 } : ctx.state.accounts.find(a => a.id === id);
    job = { buffer: await file.arrayBuffer(), fileName: file.name, account, accountIsNew: id === 'new', options: { encoding: 'auto', delimiter: 'auto' } };
    load(ctx);
    if (!job.rows.length) toast('Plik jest pusty');
  },
  'import-option': (ctx, el) => { job.options[el.dataset.k] = el.value; load(ctx); },
  'import-header': (ctx, el) => load(ctx, { headerIndex: +el.value }),
  'import-map': (ctx, el) => { job.map[el.dataset.k] = +el.value; },
  'import-preview': preview,
  'import-back': mapping,
  'import-skip-suspicious': () => job.fresh.forEach((r, i) => { const box = $(`#sheet input[data-i="${i}"]`); if (r.suspicious && box) box.checked = false; }),
  'import-commit': commit,
};
