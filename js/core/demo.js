import { addMonths, monthOf, dayIn, addDays, uid } from './util.js';
import { toTransaction, pairTransfers } from './importer.js';

/** Deterministyczne dane demonstracyjne; wszystkie rekordy mają demo: true. */
export function demoData(today) {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const between = (a, b) => Math.round((a + rnd() * (b - a)) * 100);
  const D = x => ({ ...x, demo: true });
  const now = monthOf(today), first = addMonths(now, -7);
  const main = D({ id: 'demo-main', name: 'mBank – konto wspólne (demo)', openingBalance: 850000 });
  const save = D({ id: 'demo-save', name: 'mBank – oszczędności (demo)', openingBalance: 2500000 });
  const txs = [];
  const add = (date, amount, description, counterparty = '', account = main, extra = {}) => {
    if (date > today) return null;
    const row = { accountId: account.id, date, amount, description, counterparty, raw: { Opis: description, Demo: 'tak' }, balance: null };
    const t = D({ ...toTransaction(row, { rules: [] }), ...extra });
    txs.push(t);
    return t;
  };
  const card = 'ZAKUP PRZY UŻYCIU KARTY';

  for (let i = 0; i < 8; i++) {
    const m = addMonths(first, i), on = d => dayIn(m, d);
    add(on(1), 920000, 'Wynagrodzenie', 'FIRMA ALFA SP. Z O.O.');
    add(on(10), 710000, 'Wypłata za miesiąc', 'BETA S.A.');
    if (i % 3 === 1) add(on(15), between(300, 900), 'Premia kwartalna', 'FIRMA ALFA SP. Z O.O.');
    [2, 6, 9, 13, 17, 21, 24, 27].forEach((d, k) => add(on(d), -between(70, 290), card, ['LIDL WARSZAWA', 'BIEDRONKA 1234', 'LIDL WARSZAWA', 'ALDI', 'AUCHAN', 'BIEDRONKA 1234', 'LIDL WARSZAWA', 'ZABKA Z5521'][k]));
    add(on(4), -between(60, 190), card, 'ROSSMANN 221');
    add(on(18), -between(40, 120), card, i % 2 ? 'HEBE GALERIA' : 'ROSSMANN 221');
    add(on(5), -between(220, 380), card, 'ORLEN STACJA 4411');
    add(on(19), -between(200, 340), card, i % 2 ? 'SHELL 0021' : 'ORLEN STACJA 4411');
    add(on(8), -between(50, 160), card, 'MCDONALDS');
    add(on(14), -between(120, 320), card, 'PIZZERIA ROMA');
    add(on(22), -between(30, 90), card, 'PYSZNE.PL');
    add(on(12), -between(80, 260), card, 'SMYK');
    add(on(16), -between(100, 450), card, i % 2 ? 'CASTORAMA' : 'LEROY MERLIN');
    add(on(3), -6700, 'Płatność kartą', 'NETFLIX.COM');
    add(on(7), i < 5 ? -2999 : -3799, 'Płatność kartą', 'SPOTIFY');
    add(on(11), -14900, 'Płatność kartą', 'MULTISPORT');
    add(on(9), -78000, 'Czynsz i opłaty', 'WSPOLNOTA MIESZKANIOWA');
    add(on(12), -between(180, 290), 'Faktura za energię', 'PGE OBROT');
    add(on(14), -8900, 'Abonament', 'ORANGE POLSKA');
    add(on(15), -124000, 'Rata leasingu samochodu', 'LEASING AUTO SA');
    add(on(20), -20000, 'Wypłata w bankomacie', 'BANKOMAT EURONET');
    add(on(11), -150000, 'Przelew własny na oszczędności', 'Jan Demo', main);
    add(on(11), 150000, 'Przelew własny z konta wspólnego', 'Jan Demo', save);
  }

  const m = addMonths(now, -1), on = d => dayIn(m, d);
  // Pełny zwrot: 200 zł wydane i 200 zł oddane BLIKiem = 0 zł kosztu.
  const dinner = add(on(13), -20000, card, 'RESTAURACJA STARY MLYN');
  const back = add(on(14), 20000, 'BLIK przelew na telefon – za kolację', 'Anna Demo');
  // Częściowy zwrot.
  const tv = add(on(6), -249900, card, 'MEDIA EXPERT');
  const part = add(on(20), 49900, 'Zwrot towaru – reklamacja', 'MEDIA EXPERT');
  const links = [];
  if (dinner && back) links.push(D({ id: uid(), expenseId: dinner.id, refundId: back.id, amount: 20000 }));
  if (tv && part) links.push(D({ id: uid(), expenseId: tv.id, refundId: part.id, amount: 49900 }));
  [back, part].forEach(t => t && Object.assign(t, { needsReview: false }));

  // Transakcje do ręcznej weryfikacji.
  add(addDays(today, -2), -12990, 'Zakup BLIK', 'ALLEGRO');
  add(addDays(today, -3), -8600, card, 'PH KOWALSKI MAREK');
  add(addDays(today, -4), 15000, 'BLIK przelew na telefon', 'Piotr Demo');
  const split = add(addDays(today, -5), -42000, card, 'AUCHAN');
  if (split) split.splits = [{ categoryId: 'food', sub: 'Supermarket', amount: 27000 }, { categoryId: 'child', sub: 'Zakupy', amount: 9000 }, { categoryId: 'hygiene', sub: 'Drogeria', amount: 6000 }];

  const houseItems = [
    D({ id: 'demo-kitchen', name: 'Kuchnia na wymiar', planned: 3200000, spent: 1600000 }),
    D({ id: 'demo-bath', name: 'Łazienka', planned: 2400000, spent: 2150000 }),
    D({ id: 'demo-floor', name: 'Podłogi i drzwi', planned: 1800000, spent: 0 }),
  ];
  const floor = add(on(23), -640000, 'Zamówienie podłogi', 'PODLOGI PREMIUM', main, { categoryId: 'home', sub: 'Materiały', needsReview: false, confidence: 1, houseItemId: 'demo-floor' });
  if (floor) floor.houseItemId = 'demo-floor';
  pairTransfers(txs);

  const obligations = [
    D({ id: 'demo-mortgage', kind: 'mortgage', name: 'Kredyt hipoteczny (inny bank)', principal: 52000000, remaining: 48650000, asOf: dayIn(first, 1), rate: 7.1, payment: 356000, installment: 'equal', dueDay: 5, countFrom: first, interval: 1, autoPay: true, categoryId: 'loan', sub: 'Hipoteka', matchText: 'kredyt hipoteczny' }),
    D({ id: 'demo-lease', kind: 'loan', name: 'Leasing samochodu', principal: 9000000, remaining: 4200000, asOf: dayIn(first, 1), rate: 8.5, payment: 124000, installment: 'equal', dueDay: 15, countFrom: first, interval: 1, autoPay: true, categoryId: 'loan', sub: 'Leasing', matchText: 'leasing auto' }),
    D({ id: 'demo-insurance', kind: 'bill', name: 'Ubezpieczenie domu', payment: 42000, dueDay: 28, countFrom: addMonths(now, -3), interval: 3, autoPay: false, categoryId: 'bills', sub: 'Ubezpieczenia', matchText: '' }),
  ];
  const budgets = Object.entries({ food: 220000, eating: 60000, hygiene: 30000, fuel: 60000, child: 30000, home: 100000, subs: 30000, bills: 130000, loan: 490000, electronics: 50000, cash: 20000 })
    .map(([categoryId, limit]) => D({ id: categoryId, categoryId, month: null, limit }));

  return {
    accounts: [main, save], transactions: txs, refundLinks: links, obligations, budgets, houseItems,
    overpayments: [D({ id: 'demo-over', obligationId: 'demo-mortgage', date: dayIn(addMonths(now, -2), 6), amount: 1000000, effect: 'term' })],
    payments: [], rules: [],
    settings: [D({ id: 'house', investmentBudget: 9000000 })],
  };
}
