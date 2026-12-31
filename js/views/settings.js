import { esc, card, field, opts, catOpts, sheet, closeSheet, toast, fmt, empty, $ } from '../ui.js';
import { accountBalance } from '../core/finance.js';
import { createBackup, readBackup } from '../core/backup.js';
import { demoData } from '../core/demo.js';
import { categorize } from '../core/categorize.js';
import { shopTargets } from '../core/shops.js';
import { TYPES } from '../core/categories.js';
import { STORES, write } from '../db.js';
import { uid, parseAmount, groszToInput } from '../core/util.js';

export function render(ctx) {
  const { state } = ctx;
  const meta = state.settings.find(s => s.id === 'main') || {};
  const list = (items, render) => items.length ? `<ul class="list">${items.map(render).join('')}</ul>` : empty('Brak.');
  const hasDemo = STORES.some(s => state[s].some(r => r.demo));
  return `<div class="columns2"><div>
  ${card('Wygląd i obliczenia', `${field('Motyw', `<select data-change="theme">${opts([['auto', 'Jak system'], ['light', 'Jasny'], ['dark', 'Ciemny']], meta.theme || 'auto')}</select>`)}
    <label class="check"><input type="checkbox" data-change="count-cash" ${meta.countCash !== false ? 'checked' : ''}> Licz wypłaty gotówki jako wydatek</label>`)}
  ${card('Rachunki', list(state.accounts, a => `<li><button class="row" data-action="edit-account" data-id="${a.id}"><span class="grow">${esc(a.name)}<small class="muted">${a.unknownOpening ? 'zmiana salda' : 'saldo'}: ${fmt(accountBalance(state, a))}</small></span><span class="muted">›</span></button></li>`), '<button class="btn small" data-action="edit-account">+ Dodaj</button>')}
  ${card('Kopia zapasowa', `<p class="muted">Dane są tylko w tej przeglądarce. Rób kopię regularnie.${meta.lastBackup ? ` Ostatnia: ${new Date(meta.lastBackup).toLocaleDateString('pl-PL')}.` : ' Jeszcze nie zrobiono żadnej.'}</p>
    ${field('Hasło (zalecane; bez hasła plik jest czytelny dla każdego)', '<input type="password" id="backup-pass" autocomplete="new-password">')}
    <button class="btn" data-action="export">Eksportuj kopię</button>
    ${field('Przywróć z pliku (zastępuje obecne dane)', '<input type="file" accept=".json,application/json" data-change="restore">')}
    <small class="muted">Przy przywracaniu zaszyfrowanej kopii wpisz hasło w polu powyżej. Zapomnianego hasła nie da się odzyskać.</small>`)}
  ${card('Dane demonstracyjne', `<p class="muted">${hasDemo ? 'Dane demo są załadowane. Usunięcie nie rusza Twoich danych.' : 'Przykładowe transakcje, budżety i kredyt do przetestowania funkcji.'}</p>
    <button class="btn ${hasDemo ? 'danger' : ''}" data-action="${hasDemo ? 'clear-demo' : 'load-demo'}">${hasDemo ? 'Usuń dane demo' : 'Załaduj dane demo'}</button>
    <button class="btn danger ghost" data-action="wipe">Usuń wszystkie dane</button>`)}
  </div><div>
  ${card('Kategorie', list(state.categories, c => `<li><button class="row" data-action="edit-category" data-id="${esc(c.id)}"><span>${c.icon}</span><span class="grow">${esc(c.name)}<small class="muted">${esc(c.subs.join(', '))}</small></span><small class="muted">${c.kind === 'income' ? 'dochód' : c.fixed ? 'stały' : 'zmienny'}</small></button></li>`), '<button class="btn small" data-action="edit-category">+ Dodaj</button>')}
  ${card('Reguły automatyzacji', list(state.rules, r => `<li><button class="row" data-action="edit-rule" data-id="${r.id}"><span class="grow">„${esc(r.pattern)}” → ${esc(ctx.cat(r.categoryId).name)}<small class="muted">${r.scope === 'shop' ? 'Zakupy w tym sklepie' + (r.demo ? ' (demo)' : '') : esc(r.merchant || '') + (r.learned ? ' · zapamiętana korekta' : '')}</small></span><span class="muted">›</span></button></li>`), '<button class="btn small" data-action="edit-rule">+ Dodaj</button>')}
  ${card('Historia importów', list([...state.imports].sort((a, b) => b.date.localeCompare(a.date)), i => `<li class="row"><span class="grow">${esc(i.fileName)}<small class="muted">${new Date(i.date).toLocaleString('pl-PL')} · dodano ${i.added}, duplikaty ${i.duplicates}, błędy ${i.errors}</small></span><button class="btn small ghost" data-action="undo-import" data-id="${i.id}">Cofnij</button></li>`), '<button class="btn small" data-action="import">Importuj</button>')}
  ${card('Instalacja i prywatność', `<p><b>iPhone:</b> otwórz stronę w Safari → Udostępnij → „Do ekranu początkowego”. Potem używaj tylko ikony: ma ona własną pamięć, osobną od karty Safari.</p>
    <p class="muted">Aplikacja nie wysyła danych nigdzie – polityka bezpieczeństwa strony blokuje połączenia z obcymi serwerami.</p>`)}
  </div></div>`;
}

const saveMain = (ctx, patch) => ctx.commit({ put: { settings: [{ ...ctx.state.settings.find(s => s.id === 'main'), id: 'main', ...patch }] } });

export const actions = {
  theme: (ctx, el) => saveMain(ctx, { theme: el.value }),
  'count-cash': (ctx, el) => saveMain(ctx, { countCash: el.checked }),
  'edit-account': (ctx, el) => {
    const a = ctx.state.accounts.find(x => x.id === el.dataset.id) || {};
    sheet(a.id ? 'Rachunek' : 'Nowy rachunek', `<form data-form="account" data-id="${a.id || ''}">${field('Nazwa', `<input name="name" value="${esc(a.name)}" required>`)}
      ${field('Saldo początkowe (przed pierwszą operacją, zł)', `<input name="opening" inputmode="decimal" value="${groszToInput(a.openingBalance || 0)}">`)}<button class="btn wide">Zapisz</button></form>
      ${a.id && !ctx.state.transactions.some(t => t.accountId === a.id) ? `<button class="btn danger ghost" data-action="del-account" data-id="${a.id}">Usuń rachunek</button>` : ''}`);
  },
  account: async (ctx, form) => {
    const openingBalance = parseAmount(form.opening.value || '0');
    if (openingBalance == null) return toast('Nieprawidłowe saldo');
    closeSheet();
    await ctx.commit({ put: { accounts: [{ ...ctx.state.accounts.find(a => a.id === form.dataset.id), id: form.dataset.id || uid(), name: form.elements.name.value.trim(), openingBalance, unknownOpening: false, autoOpening: false }] } });
  },
  'del-account': async (ctx, el) => { closeSheet(); await ctx.commit({ del: { accounts: [el.dataset.id] } }); },
  'edit-category': (ctx, el) => {
    const c = ctx.state.categories.find(x => x.id === el.dataset.id) || { icon: '🏷️', color: '#0891b2', subs: [], kind: 'expense' };
    sheet(c.id ? 'Kategoria' : 'Nowa kategoria', `<form data-form="category" data-id="${esc(c.id || '')}">${field('Nazwa', `<input name="name" value="${esc(c.name)}" required>`)}
      <div class="two">${field('Ikona (emoji)', `<input name="icon" value="${esc(c.icon)}" maxlength="4">`)}${field('Kolor', `<input type="color" name="color" value="${esc(c.color)}">`)}</div>
      ${field('Podkategorie (po przecinku)', `<input name="subs" value="${esc(c.subs.join(', '))}">`)}
      <label class="check"><input type="checkbox" name="fixed" ${c.fixed ? 'checked' : ''}> Koszt stały</label><button class="btn wide">Zapisz</button></form>`);
  },
  category: async (ctx, form) => {
    const old = ctx.state.categories.find(c => c.id === form.dataset.id);
    const d = Object.fromEntries(new FormData(form));
    closeSheet();
    await ctx.commit({ put: { categories: [{ kind: 'expense', ...old, id: old?.id || uid(), custom: old ? old.custom : true, name: d.name.trim(), icon: esc(d.icon.trim() || '🏷️'), color: d.color, fixed: !!d.fixed, subs: d.subs.split(',').map(x => x.trim()).filter(Boolean) }] } });
  },
  'edit-rule': (ctx, el) => {
    const r = ctx.state.rules.find(x => x.id === el.dataset.id) || {};
    const shop = r.scope === 'shop';
    sheet(shop ? 'Kategoria sklepu' : 'Reguła', `<form data-form="rule" data-id="${r.id || ''}">${field(shop ? 'Rozpoznany sklep' : 'Gdy opis lub odbiorca zawiera', `<input name="pattern" value="${esc(r.pattern)}" ${shop ? 'readonly' : 'required minlength="2"'}>`)}
      ${field('Kategoria', `<select name="categoryId" data-change="detail-cat">${catOpts(ctx.state.categories, r.categoryId || 'other', {income:!shop})}</select>`)}
      ${field('Podkategoria', `<input name="sub" value="${esc(r.sub)}">`)}${field('Nazwa sklepu (opcjonalnie)', `<input name="merchant" value="${esc(r.merchant)}">`)}
      ${shop ? '<small class="muted">Tylko zakupy. Usunięcie reguły zatrzyma automatyczne przypisywanie przy kolejnych importach.</small>' : field('Rodzaj operacji', `<select name="type">${opts([['', 'Automatycznie'], ...Object.entries(TYPES).filter(([id]) => id !== 'pending')], r.type)}</select>`)}
      <label class="check"><input type="checkbox" name="apply" checked> Zastosuj też do istniejących (bez ręcznie poprawionych)</label><button class="btn wide">Zapisz</button></form>
      ${r.id ? `<button class="btn danger ghost" data-action="del-rule" data-id="${r.id}">Usuń regułę</button>` : ''}`);
  },
  rule: async (ctx, form) => {
    const d = Object.fromEntries(new FormData(form)), old = ctx.state.rules.find(r => r.id === form.dataset.id);
    const rule = { ...old, id: old?.id || uid(), pattern: d.pattern.trim(), categoryId: d.categoryId, sub: d.sub.trim(), merchant: d.merchant.trim(), type: d.type, priority: old?.priority ?? 20 };
    const updated = d.apply && rule.scope === 'shop' ? shopTargets(ctx.state.transactions, rule) : [];
    if (d.apply && rule.scope !== 'shop') for (const t of ctx.state.transactions) {
      if (t.userEdited || t.transferPairId || t.splits?.length) continue;
      const c = categorize({ title: t.title, description: t.original?.description || t.description, counterparty: t.original?.counterparty || t.counterparty, amount: t.amount }, [rule]);
      if (c.ruleId === rule.id) updated.push({ ...t, type: c.type, categoryId: c.categoryId, sub: c.sub, merchant: c.merchant, confidence: c.confidence, needsReview: c.needsReview });
    }
    closeSheet();
    await ctx.commit({ put: { rules: [rule], transactions: updated } });
    toast(`Zapisano, zaktualizowano: ${updated.length}`);
  },
  'del-rule': async (ctx, el) => { closeSheet(); await ctx.commit({ del: { rules: [el.dataset.id] } }); },
  'undo-import': async (ctx, el) => {
    const ids = new Set(ctx.state.transactions.filter(t => t.importId === el.dataset.id).map(t => t.id));
    if (!confirm(`Cofnąć import i usunąć ${ids.size} transakcji (wraz z ich korektami)?`)) return;
    await ctx.commit({
      del: { imports: [el.dataset.id], transactions: [...ids], refundLinks: ctx.state.refundLinks.filter(l => ids.has(l.expenseId) || ids.has(l.refundId)).map(l => l.id) },
      put: { transactions: ctx.state.transactions.filter(t => !ids.has(t.id) && ids.has(t.transferPairId)).map(t => ({ ...t, transferPairId: undefined, needsReview: true })) },
    });
  },
  export: async ctx => {
    const password = $('#backup-pass').value;
    if (!password && !confirm('Zapisać kopię bez szyfrowania? Każdy z dostępem do pliku przeczyta Twoje finanse.')) return;
    const text = await createBackup(ctx.state, password);
    const name = `home-finance-${ctx.today}.json`;
    const file = new File([text], name, { type: 'application/json' });
    // Na iPhonie (tryb aplikacji) arkusz udostępniania jest pewniejszy niż pobieranie.
    if (/iP(hone|ad)/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch { return; }
    } else {
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
    await saveMain(ctx, { lastBackup: new Date().toISOString() });
  },
  restore: async (ctx, el) => {
    const file = el.files[0];
    if (!file) return;
    try {
      const data = await readBackup(await file.text(), $('#backup-pass').value);
      if (!confirm(`Zastąpić obecne dane kopią (${data.transactions.length} transakcji)?`)) return;
      await write({ put: data, replace: true });
      await ctx.reload();
      toast('Przywrócono kopię');
    } catch (e) { toast(e.message); } finally { el.value = ''; }
  },
  'load-demo': async ctx => {
    const demo = demoData(ctx.today), put = {};
    // Nie nadpisujemy limitów ani ustawień użytkownika.
    for (const [store, records] of Object.entries(demo)) put[store] = records.filter(r => !ctx.state[store].some(x => x.id === r.id));
    await ctx.commit({ put });
    toast('Załadowano dane demo');
  },
  'clear-demo': async ctx => {
    if (!confirm('Usunąć wszystkie dane demonstracyjne?')) return;
    const { state } = ctx, del = {}, put = {};
    for (const s of STORES) del[s] = state[s].filter(r => r.demo).map(r => r.id);
    const gone = new Set(del.transactions);
    del.refundLinks = state.refundLinks.filter(l => l.demo || gone.has(l.expenseId) || gone.has(l.refundId)).map(l => l.id);
    const obs = new Set(del.obligations);
    del.payments = state.payments.filter(p => obs.has(p.id.split('|')[0])).map(p => p.id);
    del.overpayments = state.overpayments.filter(o => obs.has(o.obligationId)).map(o => o.id);
    // Rachunek demo z Twoimi operacjami zostaje jako zwykły rachunek.
    const keep = state.accounts.filter(a => a.demo && state.transactions.some(t => t.accountId === a.id && !gone.has(t.id)));
    del.accounts = del.accounts.filter(id => !keep.some(a => a.id === id));
    put.accounts = keep.map(a => ({ ...a, demo: false, name: a.name.replace(' (demo)', ''), openingBalance: 0 }));
    put.transactions = state.transactions.filter(t => !gone.has(t.id) && (gone.has(t.transferPairId) || obs.has(t.obligationId) || del.houseItems.includes(t.houseItemId)))
      .map(t => ({ ...t, transferPairId: gone.has(t.transferPairId) ? undefined : t.transferPairId, obligationId: obs.has(t.obligationId) ? undefined : t.obligationId, houseItemId: del.houseItems.includes(t.houseItemId) ? '' : t.houseItemId }));
    await ctx.commit({ del, put });
    toast('Usunięto dane demo');
  },
  wipe: async ctx => {
    if (prompt('Tej operacji nie można cofnąć. Wpisz USUŃ, aby skasować wszystkie dane.') !== 'USUŃ') return;
    await write({ replace: true });
    await ctx.reload();
    toast('Dane usunięte');
  },
};
