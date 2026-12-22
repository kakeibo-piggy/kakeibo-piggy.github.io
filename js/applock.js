// アプリの鍵（「設定」→「アプリの鍵」で暗証番号を決めます）
// ・開くときと、5分以上ほかの画面に移ってから戻ったときに、暗証番号を聞きます。
// ・暗証番号は、そのままの形では保存しません。元にもどせない形（ハッシュ）に変えて、この端末のブラウザの中だけに保存します。
// ・5回まちがえると、30秒待たないと次の番号を入れられません。
// ・鍵の設定はこの端末だけのもので、バックアップには入れません。
// 注意：データそのものを暗号にするわけではありません（開いても見られないようにする鍵です）。

const KEY = 'kakeibo.appLock';
const FAIL_KEY = 'kakeibo.appLockFail';
const ITERATIONS = 150000;
export const MIN_DIGITS = 4;
export const MAX_DIGITS = 8;
export const LOCK_AFTER_MS = 5 * 60 * 1000;   // 5分
const MAX_TRIES = 5;
const WAIT_MS = 30 * 1000;                    // 30秒

function read(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
function write(key, value) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, JSON.stringify(value));
}

const toBase64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function hashOf(pin, salt, iterations) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, 256);
  return toBase64(bits);
}

// 暗証番号に使える文字だけにします（全角の数字は半角に。先頭の0も残します）
export function pinDigits(text) {
  return String(text)
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[^0-9]/g, '')
    .slice(0, MAX_DIGITS);
}

export function isValidPin(pin) {
  return /^[0-9]+$/.test(pin) && pin.length >= MIN_DIGITS && pin.length <= MAX_DIGITS;
}

// このブラウザで鍵を使えるか（https か、このパソコンの中で開いたときだけ使えます）
export function lockSupported() {
  return Boolean(window.crypto && crypto.subtle && window.isSecureContext);
}

export function isLockEnabled() {
  const saved = read(KEY);
  return Boolean(saved && saved.hash && saved.salt);
}

export async function setPin(pin) {
  if (!isValidPin(pin)) throw new Error('暗証番号は4〜8けたの数字です。');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await hashOf(pin, salt, ITERATIONS);
  write(KEY, { version: 1, salt: toBase64(salt), iterations: ITERATIONS, hash });
  write(FAIL_KEY, null);
}

export function removeLock() {
  write(KEY, null);
  write(FAIL_KEY, null);
}

// あと何ミリ秒待てば番号を入れられるか（0なら入れられます）
export function waitTime(now = Date.now()) {
  const fail = read(FAIL_KEY);
  if (!fail || !fail.until) return 0;
  return Math.max(0, fail.until - now);
}

// 暗証番号を確かめます：{ ok: true } / { ok: false, wait: ミリ秒, left: あと何回 }
export async function checkPin(pin) {
  const saved = read(KEY);
  if (!saved) return { ok: true };
  const wait = waitTime();
  if (wait > 0) return { ok: false, wait, left: 0 };
  const hash = await hashOf(pin, fromBase64(saved.salt), saved.iterations || ITERATIONS);
  if (hash === saved.hash) {
    write(FAIL_KEY, null);
    return { ok: true };
  }
  const fail = read(FAIL_KEY) || { count: 0 };
  fail.count = (fail.count || 0) + 1;
  if (fail.count >= MAX_TRIES) {
    write(FAIL_KEY, { count: 0, until: Date.now() + WAIT_MS });
    return { ok: false, wait: WAIT_MS, left: 0 };
  }
  write(FAIL_KEY, { count: fail.count });
  return { ok: false, wait: 0, left: MAX_TRIES - fail.count };
}
