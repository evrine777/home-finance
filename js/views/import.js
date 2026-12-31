import { esc, field, opts, sheet, closeSheet, toast, fmt, $ } from '../ui.js';
import { readTable, guessMapping, isMBank, isAccountNumber } from '../core/csv.js';
import { buildRows, dedupe, toTransaction, pairTransfers, openingBalances, previewTotals } from '../core/importer.js';
import { TYPES } from '../core/categories.js';
import { uid, fmtDate, norm } from '../core/util.js';

let job = null;
const COLUMNS = [['date', 'Data *'], ['amount', 'Kwota (ze znakiem) *'], ['debit', 'lub: Obciążenia'], ['credit', 'lub: Uznania'], ['description', 'Opis operacji'], ['title', 'Tytuł / sklep'], ['counterparty', 'Nadawca / odbiorca'], ['account', 'Rachunek (gdy kilka w pliku)'], ['balance', 'Saldo po operacji'], ['currency', 'Waluta'], ['bankId', 'Identyfikator operacji']];
const signature = header => header.map(norm).join('|');

function start(ctx) {
  job = null;
  const accounts = ctx.state.accounts.filter(a => !a.demo);
  sheet('Import historii', `<p>Wybierz oryginalny plik CSV z mBanku lub innego banku. Dane są odczytywane lokalnie. Sprawdzisz je przed zapisem.</p>
    ${field('Rachunek', `<select id="imp-account" data-change="import-account">${opts([...accounts.map(a => [a.id, a.name]), ['new', '+ Nowy rachunek']], accounts[0]?.id || 'new')}</select>`)}
    <div id="imp-new" ${accounts.length ? 'hidden' : ''}>${field('Nazwa nowego rachunku', '<input id="imp-name" value="mBank">')}</div>
    ${field('Plik', '<input type="file" id="imp-file" accept=".csv,.txt,text/csv" data-change="import-file">')}
    ${ctx.state.accounts.some(a=>a.demo) ? '<p class="import-note">Dane demo są włączone. Przed importem własnych operacji usuń demo w Ustawieniach, aby nie mieszać wyników.</p>' : ''}
    <small class="muted">CSV w PLN · do 20 MB</small>`);
}

function load(ctx, overrides = {}) {
  const t = readTable(job.buffer, job.options);
  const headerIndex = overrides.headerIndex ?? t.headerIndex;
  const header = t.rows[headerIndex] || [];
  const saved = ctx.state.settings.find(s => s.id === 'mappings')?.profiles?.[signature(header)];
  const mb = isMBank(header);
  const known = saved && Object.hasOwn(saved, 'title') ? saved : null;
  if (!t.rows.length) return toast('Plik jest pusty');
  Object.assign(job, { mb, rows: t.rows, encoding: t.encoding, delimiter: t.delimiter, headerIndex, map: overrides.map || known || guessMapping(header), remembered: !!known });
  if (mb && overrides.auto && job.map.amount >= 0 && job.map.date >= 0 && job.map.title >= 0) return preview(ctx);
  mapping(ctx);
}

function mapping(ctx) {
  const header = job.rows[job.headerIndex] || [];
  const cols = [[-1, 'Brak'], ...header.map((h, i) => [i, h || `kolumna ${i + 1}`]).filter(([,h])=>!isAccountNumber(h))];
  sheet('Mapowanie kolumn', `<p class="muted">${job.remembered ? 'Rozpoznano zapamiętany układ kolumn.' : 'Sprawdź, czy kolumny są przypisane poprawnie.'}</p>
    <div class="two">${field('Kodowanie', `<select data-change="import-option" data-k="encoding">${opts([['auto', `Auto (${job.encoding})`], ['utf-8', 'UTF-8'], ['windows-1250', 'Windows-1250'], ['iso-8859-2', 'ISO-8859-2']], job.options.encoding)}</select>`)}
    ${field('Separator', `<select data-change="import-option" data-k="delimiter">${opts([['auto', `Auto (${job.delimiter === '\t' ? 'tab' : job.delimiter})`], [';', ';'], [',', ','], ['\t', 'tabulator'], ['|', '|']], job.options.delimiter)}</select>`)}</div>
    ${field('Wiersz z nagłówkami', `<select data-change="import-header">${opts(job.rows.slice(0, Math.max(80,job.headerIndex + 1)).map((r, i) => [i, `${i + 1}: ${r.filter(v => /^(#?data|#?kwota|#?opis|#?tytuł|#?saldo)/i.test(v)).join(' | ').slice(0, 60) || 'wiersz danych'}`]), job.headerIndex)}</select>`)}
    ${COLUMNS.map(([k, l]) => field(l, `<select data-change="import-map" data-k="${k}">${opts(cols, job.map[k])}</select>`)).join('')}
    <h3>Pierwsze wiersze</h3><div class="scroll"><table><tr>${header.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${job.rows.slice(job.headerIndex + 1, job.headerIndex + 4).map(r => `<tr>${r.map((c,i) => `<td>${isAccountNumber(header[i]) ? 'pominięto' : esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>
    <button class="btn wide" data-action="import-preview">Dalej: podgląd</button>`);
}

function preview(ctx) {
  const m = job.map;
  if (m.date < 0 || (m.description < 0 && m.title < 0 && m.counterparty < 0) || (m.amount < 0 && m.debit < 0 && m.credit < 0)) return toast('Przypisz datę, kwotę i opis');
  const indices = Object.values(m).filter(i => i >= 0);
  if (new Set(indices).size !== indices.length) return toast('Użyj każdej kolumny tylko raz');
  if (m.amount >= 0 && (m.debit >= 0 || m.credit >= 0)) return toast('Wybierz kwotę ze znakiem albo dwie osobne kolumny');
  const { rows, errors } = buildRows(job.rows, job.headerIndex, m);
  const newAccounts = [];
  const accountFor = name => {
    if (!name) return job.account;
    const found = [job.account, ...ctx.state.accounts, ...newAccounts].find(a => !a.demo && norm(a.name) === norm(name));
    if (found) return found;
    const a = { id: uid(), name, openingBalance: 0 };
    newAccounts.push(a);
    return a;
  };
  rows.forEach(r => { r.accountId = accountFor(r.accountName).id; });
  const { fresh, duplicates } = dedupe(rows, ctx.state.transactions);
  const candidates = [...fresh, ...duplicates.map(r => ({ ...r, duplicate: true }))];
  const items = candidates.map(r => toTransaction(r, { importId: null, rules: ctx.state.rules }));
  const selected = candidates.map(r => !r.duplicate && !r.suspicious);
  const suspect = fresh.filter(r => r.suspicious).length;
  Object.assign(job, { fresh, items, candidates, duplicates, errors, newAccounts, selected, rowsRead: rows, page: 0,
    order: candidates.map((r,i) => i).sort((a,b) => Number(!!candidates[b].suspicious) - Number(!!candidates[a].suspicious)) });
  const sum = previewTotals(rows);
  const header = job.rows[job.headerIndex];
  const fallback = rows.filter(r=>r.dateFallback).length;
  const desc = job.mb ? 'mBank CSV' : 'CSV';
  const dateLabel = header[m.date]?.replace(/^#/, '') || 'Data';
  sheet('Podgląd importu', `<div class="imp-top"><div><b>${desc} · ${esc(m.account < 0 ? job.account.name : 'Wiele kont')}</b><small>${esc(dateLabel)}${rows.length ? ' · ' + fmtDate(sum.from) + ' – ' + fmtDate(sum.to) : ''}</small></div>
    <button class="btn small ghost" data-action="import-back">Kolumny</button></div>
    <div class="imp-stats"><div class="between"><b>Odczytano ${rows.length} operacji</b><small>PLN</small></div>
      <div class="between"><span>Wpływy (${sum.plus})</span><b class="num pos">${fmt(sum.inflow)}</b></div>
      <div class="between"><span>Obciążenia (${sum.minus})</span><b class="num">${fmt(-sum.outflow || 0)}</b></div>
      <div class="between imp-net"><span>Zmiana salda</span><b class="num">${fmt(sum.change)}</b></div></div>
    <div class="imp-counts"><span>Nowe <b>${fresh.length}</b></span><span>Duplikaty <b>${duplicates.length}</b></span><span class="${errors.length ? 'neg' : ''}">Błędne wiersze <b>${errors.length}</b></span></div>
    ${job.mb ? '<p class="muted imp-hint">Sklep rozpoznaję z tytułu, opisu i odbiorcy. Pomijam numer konta kontrahenta.</p>' : ''}
    ${fallback ? `<p class="import-note">Brak daty operacji w ${fallback} wierszach. Użyto daty księgowania.</p>` : ''}
    ${errors.length ? `<details class="import-note"><summary>Pominięte wiersze (${errors.length})</summary>${errors.slice(0,100).map(e => `<p>Wiersz ${e.line} · ${esc(e.reason)} · ${esc(e.text)}</p>`).join('')}</details>` : ''}
    ${duplicates.length || suspect ? `<p class="import-note">Odznaczono ${duplicates.length} duplikatów i ${suspect} podobnych operacji. Sprawdź je poniżej. Jeśli to osobne zakupy, zaznacz je ręcznie.</p>` : ''}
    ${job.accountIsNew && m.balance < 0 ? '<p class="muted imp-hint">Plik nie zawiera salda. Jeśli chcesz widzieć stan konta, uzupełnij saldo początkowe w Ustawieniach.</p>' : ''}
    ${items.some(t=>t.type==='pending') ? '<p class="import-note">Wpływy BLIK na telefon wymagają wyjaśnienia po imporcie. Do tego czasu są poza wynikiem budżetu.</p>' : ''}
    <div id="imp-choices"></div>
    <div class="imp-bottom"><div id="imp-selected" aria-live="polite"></div><button class="btn" data-action="import-commit" disabled>Importuj</button></div>`);
  drawPage(ctx);
}

const PAGE = 50;
function drawPage(ctx) {
  const { candidates, items, order, selected, page } = job;
  const pages = Math.ceil(order.length/PAGE);
  const controls = pages > 1 ? `<div class="between"><button class="btn small ghost" data-action="import-page" data-d="-1" ${page ? '' : 'disabled'}>Wstecz</button><small>${page+1} / ${pages}</small><button class="btn small ghost" data-action="import-page" data-d="1" ${page+1<pages ? '' : 'disabled'}>Dalej</button></div>` : '';
  const row = i => {
    const t = items[i], r = candidates[i];
    const label = t.type === 'expense' ? ctx.cat(t.categoryId).name : TYPES[t.type];
    const flag = r.duplicate ? 'Duplikat' : r.suspicious ? 'Podobna operacja' : t.needsReview && t.type !== 'pending' ? 'Do sprawdzenia' : '';
    return `<label class="check line imp-row${r.suspicious ? ' suspicious' : ''}"><input type="checkbox" data-change="import-select" data-i="${i}" ${selected[i] ? 'checked' : ''}><span class="grow">${esc(t.merchant)}<small class="muted">${fmtDate(t.date)} · ${esc(label)}</small>${flag ? `<small class="info">${flag}</small>` : ''}</span><b class="num ${t.amount>0?'pos':''}">${fmt(t.amount)}</b></label>`;
  };
  $('#imp-choices').innerHTML = order.slice(page*PAGE,(page+1)*PAGE).map(row).join('') + controls;
  updateSelection();
}
function updateSelection() {
  const chosen = job.items.filter((_,i) => job.selected[i]);
  const s = previewTotals(chosen);
  $('#imp-selected').innerHTML = `<b>Wybrano ${chosen.length} · ${fmt(s.change)}</b><small>Do weryfikacji po zapisie ${chosen.filter(t=>t.needsReview).length}</small>`;
  $('[data-action="import-commit"]').disabled = !chosen.length;
}

async function commit(ctx) {
  if (job.busy) return;
  const importId = uid();
  const added = job.items.filter((_,i) => job.selected[i]).map(t => ({ ...t, importId }));
  if (!added.length) return toast('Nic nie zaznaczono');
  if (job.errors.length && !confirm(`Błędne wiersze zostaną pominięte (${job.errors.length}). Zapisać wybrane operacje (${added.length})?`)) return;
  if (job.candidates.some((r,i) => r.duplicate && job.selected[i]) && !confirm('Wybrano także rozpoznane duplikaty. Zapisać je ponownie?')) return;
  job.busy = true;
  const currentJob = job;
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
  for (const a of accounts) if (!a.autoOpening && !ctx.state.accounts.some(old => old.id === a.id)) a.unknownOpening = true;
  const profiles = { ...ctx.state.settings.find(s => s.id === 'mappings')?.profiles, [signature(job.rows[job.headerIndex])]: job.map };
  const record = { id: importId, date: new Date().toISOString(), fileName: job.fileName, total: job.items.length + job.errors.length, added: added.length, duplicates: job.candidates.filter((r,i) => r.duplicate && !job.selected[i]).length, totals: previewTotals(added), errors: job.errors.length };
  closeSheet();
  await ctx.commit({ put: { accounts, transactions: [...changed.values()], imports: [record], settings: [{ id: 'mappings', profiles }] } });
  const last = added.map(t => t.date).sort().at(-1);
  Object.assign(ctx.filters, { mode: 'month', month: last.slice(0, 7), category: '', account: '', merchant: '', skipHome: false, q: '', show: '' });
  if (job === currentJob) job = null;
  ctx.refresh();
  toast(`Zaimportowano ${added.length}, pominięto duplikaty: ${record.duplicates}`);
}

export const actions = {
  import: start,
  'import-account': (ctx,el) => { $('#imp-new').hidden = el.value !== 'new'; },
  'import-select': (ctx,el) => { job.selected[+el.dataset.i] = el.checked; updateSelection(); },
  'import-page': (ctx,el) => { job.page += +el.dataset.d; drawPage(ctx); $('#imp-choices').scrollIntoView({block:'start'}); },
  'import-file': async (ctx, el) => {
    const file = el.files[0];
    if (!file) return;
    if (/\.(xlsx?|ods|pdf)$/i.test(file.name)) return toast('Ten format nie jest obsługiwany – wybierz CSV');
    if (file.size > 20e6) return toast('Plik jest za duży (limit 20 MB)');
    const id = $('#imp-account').value;
    const account = id === 'new' ? { id: uid(), name: $('#imp-name').value.trim() || 'Rachunek', openingBalance: 0 } : ctx.state.accounts.find(a => a.id === id);
    if (id === 'new' && ctx.state.accounts.some(a=>!a.demo && norm(a.name)===norm(account.name))) {
      el.value = ''; return toast('Wybierz istniejący rachunek lub podaj inną nazwę');
    }
    job = { buffer: await file.arrayBuffer(), fileName: file.name, account, accountIsNew: id === 'new', options: { encoding: 'auto', delimiter: 'auto' } };
    el.value = '';
    load(ctx, {auto:true});
  },
  'import-option': (ctx, el) => { job.options[el.dataset.k] = el.value; load(ctx); },
  'import-header': (ctx, el) => load(ctx, { headerIndex: +el.value }),
  'import-map': (ctx, el) => { job.map[el.dataset.k] = +el.value; },
  'import-preview': preview,
  'import-back': mapping,
  'import-commit': commit,
};
