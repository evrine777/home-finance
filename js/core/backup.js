// Kopia zapasowa: JSON wszystkich magazynów, opcjonalnie szyfrowany hasłem (AES-GCM + PBKDF2).
const STORES = ['accounts', 'transactions', 'refundLinks', 'categories', 'rules', 'budgets', 'obligations', 'payments', 'overpayments', 'houseItems', 'imports', 'settings'];
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function key(password, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function createBackup(state, password) {
  const data = Object.fromEntries(STORES.map(s => [s, state[s] || []]));
  const plain = { app: 'home-finance', version: 1, createdAt: new Date().toISOString(), data };
  if (!password) return JSON.stringify(plain);
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(password, salt), new TextEncoder().encode(JSON.stringify(plain)));
  return JSON.stringify({ app: 'home-finance', encrypted: true, salt: b64(salt), iv: b64(iv), payload: b64(new Uint8Array(cipher)) });
}

export async function readBackup(text, password) {
  let obj;
  try { obj = JSON.parse(text); } catch { throw new Error('To nie jest plik kopii Home Finance.'); }
  if (obj?.app !== 'home-finance') throw new Error('To nie jest plik kopii Home Finance.');
  if (obj.encrypted) {
    if (!password) throw new Error('Kopia jest zaszyfrowana – podaj hasło.');
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(obj.iv) }, await key(password, unb64(obj.salt)), unb64(obj.payload));
      obj = JSON.parse(new TextDecoder().decode(plain));
    } catch { throw new Error('Błędne hasło lub uszkodzony plik.'); }
  }
  if (obj.version !== 1) throw new Error('Nieobsługiwana wersja kopii.');
  const data = {};
  for (const s of STORES) {
    const list = obj.data?.[s];
    if (!Array.isArray(list) || list.some(r => !r || typeof r.id !== 'string')) throw new Error(`Uszkodzona kopia (${s}).`);
    data[s] = list;
  }
  return data;
}
