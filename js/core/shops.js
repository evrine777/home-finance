import { categorize, isP2P } from './categorize.js';
import { norm, uid } from './util.js';

// Zbiorcze nazwy i operatorzy płatności mogą dotyczyć zupełnie różnych sklepów.
const general = new Set([
  'nieznany', 'bankomat', 'blik', 'blik na telefon', 'przelew', 'zakup', 'platnosc', 'karta',
  'apteka', 'piekarnia', 'salon meblowy', 'lekarz', 'marketplace', 'ubezpieczyciel', 'silownia',
  'restauracja', 'kawiarnia', 'dostawa jedzenia', 'przedszkole', 'kino', 'komunikacja', 'parking',
  'dostawca pradu', 'wodociagi', 'czynsz', 'taxi', 'podroze', 'payu', 'paypal', 'przelewy24', 'paypro'
]);

export function originalPurchase(t) {
  const o = t.original || t;
  const title = o.title ?? t.title ?? Object.entries(o.raw || {}).find(([k]) => /^#?tytul$/i.test(norm(k)))?.[1];
  return { title, description: o.description || t.description, counterparty: o.counterparty || t.counterparty,
    amount: t.amount, demo: !!t.demo };
}

export function purchaseStore(t) {
  if (t.type !== 'expense' || !(t.amount < 0) || t.splits?.length || t.transferPairId ||
      (t.obligationId && t.obligationId !== 'none')) return '';
  const source = originalPurchase(t);
  if (isP2P(`${source.description || ''} ${source.counterparty || ''} ${source.title || ''}`)) return '';
  const detected = categorize(source);
  const key = norm(detected.merchant);
  if (detected.type !== 'expense' || general.has(key) || !/[a-z].*[a-z]/.test(key) ||
      /^(przelew|platnosc|zakup|wyplata|oplata|transakcja|zasilenie|gotowka|karta|bankomat|pos|blik|payu|paypal|przelewy24|paypro)\b/.test(key)) return '';
  return detected.merchant;
}

export function shopTargets(transactions, rule, skipId) {
  const result = [];
  const key = norm(rule.pattern);
  for (const t of transactions) {
    if (t.id === skipId || !!t.demo !== !!rule.demo || (t.userEdited && !t.shopRuleId)) continue;
    if (!key || norm(purchaseStore(t)) !== key) continue;
    result.push({ ...t, merchant: rule.merchant || rule.pattern, categoryId: rule.categoryId, sub: rule.sub || '',
      shopRuleId: rule.id, confidence: 1, needsReview: false });
  }
  return result;
}

// Jeden zapis dla wybranej pozycji, pozostałych zakupów i reguły przyszłych importów.
export function shopChange(state, t) {
  if (['income','salary'].includes(t.categoryId)) return null;
  const pattern = purchaseStore(t);
  if (!pattern) return null;
  const previous = state.rules.find(r => r.learned && r.direction === 'out' && !!r.demo === !!t.demo &&
    norm(r.pattern) === norm(pattern) && (!r.type || r.type === 'expense'));
  const rule = { id: previous?.id || uid(), scope: 'shop', learned: true, direction: 'out', pattern,
    merchant: t.merchant && t.merchant !== 'Nieznany' ? t.merchant : pattern, categoryId: t.categoryId, sub: t.sub || '', priority: 30, demo: !!t.demo };
  const source = { ...t, merchant: rule.merchant, shopRuleId: rule.id, confidence: 1, needsReview: false };
  const transactions = [source, ...shopTargets(state.transactions, rule, t.id)];
  const ids = new Set(transactions.map(o => o.id));
  const before = state.transactions.filter(o => ids.has(o.id));
  const undo = { put: { transactions: before, rules: previous ? [previous] : [] },
    del: { rules: previous ? [] : [rule.id], transactions: before.some(o => o.id === t.id) ? [] : [t.id] } };
  return { put: { transactions, rules: [rule] }, undo };
}
