// 復元の前の自動バックアップ（このブラウザの中だけに保存します）
// 家計簿のデータとは別の入れ物（kakeibo-auto）に入れて、新しいものを10個まで残します。

const DB_NAME = 'kakeibo-auto';
const STORE = 'backups';
const KEEP = 10;

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { dbPromise = null; reject(request.error); };
  });
  return dbPromise;
}

function run(mode, work) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const store = tx.objectStore(STORE);
    let result;
    const request = work(store);
    if (request) request.onsuccess = () => { result = request.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

// 「2026-12-21_21-30-05」（名前の順に並べると、日時の順になります）
function stamp(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}-${p(date.getMinutes())}-${p(date.getSeconds())}`;
}

// 一覧（新しい順）：[{ id, savedAt, text }]
export async function listAutomaticBackups() {
  const all = (await run('readonly', (store) => store.getAll())) || [];
  return all.sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

// 保存します（11個目より古いものは消します）
export async function saveAutomaticBackup(text, now = new Date()) {
  let id = stamp(now);
  const existing = await listAutomaticBackups();
  // 同じ秒に2回作ったときは、名前の後ろに番号を付けます
  let n = 2;
  while (existing.some((b) => b.id === id)) id = `${stamp(now)}_${n++}`;
  await run('readwrite', (store) => store.put({ id, savedAt: now.toISOString(), text }));
  const old = (await listAutomaticBackups()).slice(KEEP);
  if (old.length > 0) {
    await run('readwrite', (store) => { for (const b of old) store.delete(b.id); });
  }
}

// 前の版の自動バックアップに入っている、資産と定期の引き落とし（やめたもの）を消します。
// カードの引き落とし口座（bankAssetID）も消します。ほかの記録は、そのまま残します。
// 何度呼んでも同じです（消すものがなければ、何も書き換えません）。
const REMOVED_KEYS = ['assets', 'assetRecords', 'recurringTransfers', 'transferRecords'];
export function withoutRemovedData(text) {
  let file;
  try { file = JSON.parse(text); } catch { return text; }
  if (!file || typeof file !== 'object') return text;
  let changed = false;
  for (const key of REMOVED_KEYS) {
    if (key in file) { delete file[key]; changed = true; }
  }
  for (const card of Array.isArray(file.cards) ? file.cards : []) {
    if (card && typeof card === 'object' && 'bankAssetID' in card) { delete card.bankAssetID; changed = true; }
  }
  return changed ? JSON.stringify(file, null, 2) : text;
}

export async function removeOldAssetData() {
  if (!('indexedDB' in window)) return;
  const all = await listAutomaticBackups();
  const changed = all
    .map((b) => ({ ...b, text: withoutRemovedData(b.text) }))
    .filter((b, i) => b.text !== all[i].text);
  if (changed.length > 0) {
    await run('readwrite', (store) => { for (const b of changed) store.put(b); });
  }
}
