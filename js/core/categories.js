const c = (id, name, icon, color, fixed, subs) => ({ id, name, icon, color, fixed, subs, kind: 'expense' });
export const DEFAULT_CATEGORIES = [
  c('food', 'Zakupy spożywcze', '🛒', '#10b981', false, ['Dyskont', 'Supermarket', 'Piekarnia', 'Sklep osiedlowy']),
  c('eating', 'Jedzenie na mieście', '🍽️', '#f97316', false, ['Restauracje', 'Fast food', 'Kawiarnie', 'Dostawy']),
  c('hygiene', 'Higiena i kosmetyki', '🧴', '#ec4899', false, ['Drogeria', 'Fryzjer']),
  c('electronics', 'Elektronika i AGD', '🔌', '#6366f1', false, ['Elektronika', 'AGD']),
  c('home', 'Dom i wykończenie', '🛠️', '#a16207', false, ['Materiały', 'Meble', 'Robocizna', 'Dekoracje']),
  c('bills', 'Rachunki i media', '💡', '#eab308', true, ['Prąd', 'Gaz', 'Woda', 'Czynsz', 'Internet i telefon', 'Ubezpieczenia']),
  c('loan', 'Kredyty i zobowiązania', '🏦', '#3b82f6', true, ['Hipoteka', 'Kredyt', 'Leasing']),
  c('fuel', 'Paliwo', '⛽', '#ef4444', false, ['Benzyna', 'Ładowanie']),
  c('transport', 'Transport', '🚌', '#0ea5e9', false, ['Komunikacja', 'Parking', 'Taxi', 'Serwis auta']),
  c('child', 'Dziecko', '🧸', '#f472b6', false, ['Zakupy', 'Przedszkole i szkoła', 'Zajęcia']),
  c('health', 'Zdrowie', '💊', '#14b8a6', false, ['Apteka', 'Lekarze']),
  c('subs', 'Abonamenty', '🔁', '#8b5cf6', true, ['Wideo', 'Muzyka', 'Aplikacje', 'Sport']),
  c('clothes', 'Ubrania i buty', '👕', '#d946ef', false, []),
  c('leisure', 'Rozrywka i podróże', '🎬', '#06b6d4', false, ['Kino i wydarzenia', 'Wyjazdy', 'Hobby']),
  c('shopping', 'Zakupy różne', '📦', '#64748b', false, ['Marketplace', 'Prezenty']),
  c('cash', 'Gotówka', '💵', '#84cc16', false, []),
  c('other', 'Inne / nieprzypisane', '❔', '#94a3b8', false, []),
  { id: 'salary', name: 'Wynagrodzenie', icon: '💼', color: '#059669', fixed: false, subs: [], kind: 'income' },
  { id: 'income', name: 'Pozostałe dochody', icon: '➕', color: '#34d399', fixed: false, subs: [], kind: 'income' },
];

export const TYPES = {
  pending: 'Wpływ do wyjaśnienia', salary: 'Wynagrodzenie', income: 'Pozostały dochód', expense: 'Wydatek', refund: 'Zwrot zakupu',
  reimbursement: 'Zwrot od znajomych/rodziny', transfer: 'Przelew własny', topup: 'Zasilenie konta',
  cash: 'Wypłata gotówki', loan: 'Rata kredytu',
};
