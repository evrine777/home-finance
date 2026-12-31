import { norm } from './util.js';

// [wzorzec na tekście bez polskich znaków, nazwa sklepu, kategoria, podkategoria, pewność]
const M = [
  ['\\bjmp[ .-]*s[ .-]*a\\b(?:[ .-]*biedronka)?', 'Biedronka', 'food', 'Dyskont', 0.83],
  ['\\btauron', 'Tauron', 'bills', 'Prąd'],
  ['\\bnju(?:[ .-]*mobile)?\\b', 'nju mobile', 'bills', 'Internet i telefon'],
  ['\\blivekid\\b', 'LiveKid', 'child', 'Przedszkole i szkoła'],
  ['\\bdoz(?:\\.pl|\\s+apteka|\\b)', 'DOZ', 'health', 'Apteka'],
  ['\\bmedicus\\b', 'Medicus', 'health', 'Lekarze', 0.6],
  ['\\ballegro[ .-]*pay\\b', 'Allegro Pay', 'shopping', 'Marketplace', 0.45],
  ['\\bpepco(?=\\d|\\b)', 'Pepco', 'shopping', '', 0.6],
  ['\\baction\\b', 'Action', 'shopping', '', 0.6],
  ['\\bzara\\b', 'Zara', 'clothes', ''],
  ...['Reserved', 'H&M', 'CCC', 'Deichmann', 'Sinsay', 'Decathlon', 'HalfPrice'].map(n => ['\\b'+n.toLowerCase().replace('halfprice','half ?price')+'\\b', n, 'clothes', '', 0.8]),
  ['lidl', 'Lidl', 'food', 'Dyskont'], ['biedronka|jeronimo', 'Biedronka', 'food', 'Dyskont'], ['\\baldi\\b', 'Aldi', 'food', 'Dyskont'],
  ['kaufland', 'Kaufland', 'food', 'Supermarket'], ['auchan', 'Auchan', 'food', 'Supermarket'], ['carrefour', 'Carrefour', 'food', 'Supermarket'],
  ['\\bdino\\b', 'Dino', 'food', 'Supermarket'], ['netto\\b', 'Netto', 'food', 'Dyskont'], ['zabka', 'Żabka', 'food', 'Sklep osiedlowy'],
  ['piekarnia|cukiernia', 'Piekarnia', 'food', 'Piekarnia', 0.85],
  ['rossmann', 'Rossmann', 'hygiene', 'Drogeria'], ['\\bhebe\\b', 'Hebe', 'hygiene', 'Drogeria'], ['super-?pharm', 'Super-Pharm', 'hygiene', 'Drogeria', 0.8],
  ['euro[ -]?net|rtv ?euro', 'RTV Euro AGD', 'electronics', 'Elektronika'], ['media ?expert', 'Media Expert', 'electronics', 'Elektronika'], ['media ?markt', 'Media Markt', 'electronics', 'Elektronika'], ['x-?kom', 'x-kom', 'electronics', 'Elektronika'],
  ['castorama', 'Castorama', 'home', 'Materiały'], ['leroy', 'Leroy Merlin', 'home', 'Materiały'], ['\\bobi\\b', 'OBI', 'home', 'Materiały'], ['ikea', 'IKEA', 'home', 'Meble'], ['\\bjysk\\b', 'JYSK', 'home', 'Meble'], ['agata meble|black red white', 'Salon meblowy', 'home', 'Meble'],
  ['orlen', 'Orlen', 'fuel', 'Benzyna'], ['\\bshell\\b', 'Shell', 'fuel', 'Benzyna'], ['\\bbp\\b', 'BP', 'fuel', 'Benzyna'], ['circle ?k', 'Circle K', 'fuel', 'Benzyna'], ['\\bmoya\\b', 'Moya', 'fuel', 'Benzyna'],
  ['\\bsmyk\\b', 'Smyk', 'child', 'Zakupy'], ['przedszkol|zlobek', 'Przedszkole', 'child', 'Przedszkole i szkoła'],
  ['apteka|doz\\.pl', 'Apteka', 'health', 'Apteka'], ['medicover|luxmed|lux med|stomatolog|przychodnia', 'Lekarz', 'health', 'Lekarze'],
  ['mcdonald', "McDonald's", 'eating', 'Fast food'], ['\\bkfc\\b', 'KFC', 'eating', 'Fast food'], ['starbucks|costa coffee', 'Kawiarnia', 'eating', 'Kawiarnie'], ['pyszne|glovo|wolt|uber ?eats', 'Dostawa jedzenia', 'eating', 'Dostawy'], ['restaurac|pizzeria|sushi', 'Restauracja', 'eating', 'Restauracje', 0.85],
  ['netflix', 'Netflix', 'subs', 'Wideo'], ['spotify', 'Spotify', 'subs', 'Muzyka'], ['disney ?plus|disney\\+', 'Disney+', 'subs', 'Wideo'], ['hbo|\\bmax\\.com', 'Max', 'subs', 'Wideo'], ['youtube', 'YouTube', 'subs', 'Wideo'], ['apple\\.com/bill', 'Apple', 'subs', 'Aplikacje', 0.8], ['multisport|fitness|silownia', 'Siłownia', 'subs', 'Sport', 0.8],
  ['pge\\b|enea\\b|energa|e\\.on|stoen', 'Dostawca prądu', 'bills', 'Prąd'], ['pgnig', 'PGNiG', 'bills', 'Gaz'], ['wodociag|mpwik', 'Wodociągi', 'bills', 'Woda'], ['spoldzielnia|wspolnota|czynsz', 'Czynsz', 'bills', 'Czynsz'],
  ['orange', 'Orange', 'bills', 'Internet i telefon'], ['t-mobile', 'T-Mobile', 'bills', 'Internet i telefon'], ['(?<!google )\\bplay\\b|p4 sp', 'Play', 'bills', 'Internet i telefon', 0.75], ['\\bplus\\b.*(abonament|faktura)|polkomtel', 'Plus', 'bills', 'Internet i telefon'], ['\\bpzu\\b|\\bwarta\\b|ergo hestia', 'Ubezpieczyciel', 'bills', 'Ubezpieczenia', 0.75],
  ['pkp|intercity|koleje|\\bztm\\b|jakdojade|mpk\\b', 'Komunikacja', 'transport', 'Komunikacja'], ['parking|parkomat|skycash', 'Parking', 'transport', 'Parking'], ['uber|\\bbolt\\b|freenow', 'Taxi', 'transport', 'Taxi', 0.8],
  ['cinema|multikino|helios', 'Kino', 'leisure', 'Kino i wydarzenia'], ['booking\\.com|airbnb|ryanair|wizz', 'Podróże', 'leisure', 'Wyjazdy'],
  ['\\ballegro(?=\\d|\\b)', 'Allegro', 'shopping', 'Marketplace', 0.5], ['amazon', 'Amazon', 'shopping', 'Marketplace', 0.5], ['aliexpress', 'AliExpress', 'shopping', 'Marketplace', 0.5], ['\\btemu\\b', 'Temu', 'shopping', 'Marketplace', 0.5], ['empik', 'Empik', 'shopping', 'Prezenty', 0.6],
].map(([re, merchant, categoryId, sub, confidence = 0.95]) => ({ re: new RegExp(re), merchant, categoryId, sub, confidence }));

/** Czytelna nazwa sprzedawcy z surowego opisu operacji. */
export function cleanMerchant(text) {
  let s = String(text ?? '')
    .split(/ {3,}|\//)[0]
    .replace(/(zakup (przy użyciu|przy uzyciu) karty|płatność kartą|platnosc karta|zakup blik|płatność blik|platnosc blik|przelew (zewnętrzny |zewnetrzny )?(wychodzący|wychodzacy|przychodzący|przychodzacy)|blik|data transakcji:?.*$)/gi, ' ')
    .replace(/\b\d{4}[-.]\d{2}[-.]\d{2}\b/g, ' ')
    .replace(/[*xX]{2,}\d+|\b\d{4,}\b/g, ' ')
    .replace(/\b(sp\.? ?z ?o\.? ?o\.?|s\.a\.|sp\.k\.)/gi, ' ')
    .replace(/[^\p{L}\p{N}&.'+ -]/gu, ' ')
    .replace(/\s+/g, ' ').trim();
  s = s.split(' ').slice(0, 4).join(' ');
  if (!s) return 'Nieznany';
  return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|\s)\p{L}/gu, ch => ch.toUpperCase()) : s;
}

const has = (t, re) => re.test(t);

export const isP2P = text => /\bblik[ -]*p2p|\bprzelew (?:blik )?na (?:numer )?telefon|\bprzelew na tel\b/.test(norm(text));

function detectType(t, amount) {
  if (has(t, /przelew wlasny|na wlasne konto|z wlasnego konta|miedzy (wlasnymi )?rachunkami|przelew wewnetrzny wlasny|na cel oszczedn|konto oszczednosciowe/)) return ['transfer', 0.95];
  if (isP2P(t)) return amount > 0 ? ['pending', 0] : ['expense', 0.3];
  if (amount < 0) {
    if (has(t, /bankomat|wyplata gotowki|wyplata w (bankomacie|kasie)|\batm\b|wyplata blik/)) return ['cash', 0.95];
    if (has(t, /rata (kredytu|pozyczki|leasing)|splata (kredytu|raty|pozyczki)|kredyt hipoteczny|\brata\b.*kredyt|splata kapitalu/)) return ['loan', 0.9];
    return ['expense', 0.95];
  }
  if (has(t, /\bpos\s+(?:zwrot|uznanie zwrotu)|zwrot (?:na karte|z karty)|zwrot blik/)) return ['refund', 0.95];
  if (has(t, /wynagrodzeni|pensja|wyplata za|placa za|\bpayroll\b|lista plac/)) return ['salary', 0.95];
  if (has(t, /zwrot (podatku|nadplaty podatku)|urzad skarbowy|odsetki|kapitalizacja|800 ?\+|swiadczen|premia/)) return ['income', 0.9];
  if (has(t, /zwrot (zakupu|towaru|transakcji|platnosci|za zamowienie)|refund|reklamacj/)) return ['refund', 0.9];
  if (has(t, /zwrot|oddaje|za (obiad|kolacje|pizze|bilety|zakupy|prezent)|skladka|przelew na telefon|blik p2p/)) return ['reimbursement', 0.6];
  if (has(t, /zasilenie|doladowanie konta|wplata (gotowki|wlasna)|wplata we wplatomacie|wplatomat/)) return ['topup', 0.75];
  return ['income', 0.45];
}

/**
 * Klasyfikacja transakcji. Kolejność: reguły użytkownika (100%) -> słownik sklepów -> heurystyki.
 * @param {{description:string, counterparty?:string, amount:number}} tx
 */
export function categorize(tx, rules = []) {
  const source = `${tx.counterparty || ''} ${tx.description || ''}`;
  const t = norm(source);
  let [type, confidence] = detectType(t, tx.amount);
  const p2p = isP2P(t);
  const title = tx.title && norm(tx.title);
  const hit = !p2p && ((title && M.find(m => m.re.test(title))) || M.find(m => m.re.test(t)));
  const useHit = hit && !['transfer', 'salary', 'loan', 'cash', 'topup'].includes(type) && !(type === 'income' && confidence >= 0.7);
  let merchant = useHit ? hit.merchant : cleanMerchant(tx.counterparty || tx.title || tx.description);
  if (p2p) merchant = tx.counterparty ? cleanMerchant(tx.counterparty) : 'BLIK na telefon';
  if (type === 'income' && /\bzus\b/.test(t) && /swiadczen|800 ?\+/.test(t)) merchant = 'ZUS';
  let categoryId = 'other', sub = '';

  if (useHit) {
    ({ categoryId, sub } = hit);
    if (tx.amount > 0) { type = 'refund'; confidence = 0.8; }
    else confidence = hit.confidence;
  } else if (type === 'expense') confidence = 0.3;
  else if (type === 'salary') categoryId = 'salary';
  else if (type === 'income') categoryId = 'income';
  else if (type === 'loan') categoryId = 'loan';
  else if (type === 'cash') { categoryId = 'cash'; merchant = 'Bankomat'; }

  const sorted = [...rules].sort((a, b) => (b.priority || 0) - (a.priority || 0) || b.pattern.length - a.pattern.length);
  const rule = sorted.find(r => {
    const p = norm(r.pattern);
    if (r.scope === 'shop') {
      // Porównuj rozpoznane sklepy, aby reguła Allegro nie obejmowała np. Allegro Pay.
      return !!p && !!tx.demo === !!r.demo && type === 'expense' && tx.amount < 0 && !p2p && norm(merchant) === p;
    }
    if (p2p && r.learned) return false;
    if (r.type && (tx.amount > 0 ? ['expense','loan','cash'].includes(r.type) : ['income','salary','topup','pending','refund','reimbursement'].includes(r.type))) return false;
    if (!p || (r.direction === 'out' && tx.amount > 0) || (r.direction === 'in' && tx.amount < 0)) return false;
    // Krótkie wzorce (np. "bp") tylko jako całe słowo.
    const inText = p.length >= 4 ? t.includes(p) : t.split(/[^a-z0-9]+/).includes(p);
    return inText || norm(merchant) === p;
  });
  if (rule) {
    if (rule.categoryId) categoryId = rule.categoryId;
    sub = rule.sub || '';
    if (rule.merchant) merchant = rule.merchant;
    if (rule.type) type = rule.type;
    else if (tx.amount > 0 && ['income','salary'].includes(rule.categoryId)) type = rule.categoryId;
    else if (rule.categoryId && type === 'income' && !['income', 'salary'].includes(rule.categoryId)) type = 'refund';
    confidence = 1;
  }
  if (type === 'pending') { categoryId = 'other'; confidence = 0; sub = ''; }
  return { type, merchant, categoryId, sub, confidence, needsReview: confidence < 0.7, ruleId: rule?.id };
}
