// データの保存場所（ブラウザの中の IndexedDB）
// データはこの端末のブラウザの中だけに保存します。外には送りません。
//
// 保存するデータの形は、iPhone版のバックアップファイルと同じにしています。
// （日付は「2027-06-15T03:00:00Z」のような文字で保存します）
//
// 将来データの形を変えるときは DB_VERSION を上げて、
// upgrade の中で古いデータを新しい形に直します。
// （バージョン4だけは、やめた資産のデータを安全のために消しています）

const DB_NAME = 'kakeibo';
const DB_VERSION = 4;

// 記録を入れる入れ物の名前
export const STORES = ['categories', 'cards', 'moneyRecords', 'savingRecords', 'piggyBankRecords', 'allocations'];
// 前の版にあった資産と定期の引き落とし。安全のため、やめて、データも消しました（バージョン4）
const REMOVED_STORES = ['assets', 'assetRecords', 'recurringTransfers', 'transferRecords'];
const SETTINGS = 'settings';

let dbPromise = null;

// 保存場所を開きます（1回だけ開いて、あとは使い回します）
export function openDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('このブラウザでは、データを保存できません。'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = request.result;
      // バージョン1：最初の形
      if (event.oldVersion < 1) {
        db.createObjectStore(SETTINGS, { keyPath: 'key' });
        for (const name of ['categories', 'cards', 'moneyRecords', 'savingRecords', 'piggyBankRecords', 'allocations']) {
          db.createObjectStore(name, { keyPath: 'id' });
        }
      }
      // バージョン2：資産と、資産の記録を追加（今までのデータはそのまま残ります）
      if (event.oldVersion < 2) {
        db.createObjectStore('assets', { keyPath: 'id' });
        db.createObjectStore('assetRecords', { keyPath: 'id' });
      }
      // バージョン3：定期の引き落とし（NISAの積立など）を追加（今までのデータはそのまま残ります）
      if (event.oldVersion < 3) {
        db.createObjectStore('recurringTransfers', { keyPath: 'id' });
        db.createObjectStore('transferRecords', { keyPath: 'id' });
      }
      // バージョン4：資産と定期の引き落とし（バージョン2・3で足したもの）をやめて、入っていたデータを消します。
      // カードに付けていた引き落とし口座（bankAssetID）も消します。ほかの記録はそのまま残ります。
      if (event.oldVersion < 4) {
        for (const name of REMOVED_STORES) {
          if (db.objectStoreNames.contains(name)) db.deleteObjectStore(name);
        }
        if (event.oldVersion >= 1) {
          const cards = request.transaction.objectStore('cards');
          cards.openCursor().onsuccess = (e) => {
            const cursor = e.target.result;
            if (!cursor) return;
            if ('bankAssetID' in cursor.value) {
              const { bankAssetID, ...rest } = cursor.value;
              cursor.update(rest);
            }
            cursor.continue();
          };
        }
      }
      // 将来：if (event.oldVersion < 5) { ... } のように足していきます
    };

    request.onsuccess = () => {
      const db = request.result;
      // 別のタブで新しい版が開かれたときは、こちらを閉じます
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error('データの保存場所を開けませんでした。'));
    request.onblocked = () => reject(new Error('ほかのタブで家計簿が開いています。ほかのタブを閉じてから、もう一度開いてください。'));
  });
  return dbPromise;
}

// 1回の読み書きをまとめて行います（途中で失敗したら、全部なかったことになります）
async function run(storeNames, mode, work) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('保存できませんでした。'));
    const value = work(tx);
    if (value && typeof value.then === 'function') {
      value.then((v) => { result = v; }, (e) => { tx.abort(); reject(e); });
    } else if (value instanceof IDBRequest) {
      value.onsuccess = () => { result = value.result; };
    } else {
      result = value;
    }
  });
}

// ---------- 利用開始年月 ----------

export async function getSettings() {
  const value = await run([SETTINGS], 'readonly', (tx) => tx.objectStore(SETTINGS).get('main'));
  if (!value) return null;
  const { key, ...settings } = value;
  return settings;
}

export async function saveSettings(settings) {
  await run([SETTINGS], 'readwrite', (tx) => tx.objectStore(SETTINGS).put({ key: 'main', ...settings }));
}

// ---------- 記録 ----------

export async function getAll(storeName) {
  return run([storeName], 'readonly', (tx) => tx.objectStore(storeName).getAll());
}

export async function put(storeName, item) {
  await run([storeName], 'readwrite', (tx) => tx.objectStore(storeName).put(item));
}

export async function putMany(storeName, items) {
  await run([storeName], 'readwrite', (tx) => {
    const store = tx.objectStore(storeName);
    for (const item of items) store.put(item);
  });
}

export async function remove(storeName, id) {
  await run([storeName], 'readwrite', (tx) => tx.objectStore(storeName).delete(id));
}

// いくつかの入れ物を、まとめて書き換えます（途中で失敗したら、全部元のまま）
// changes: { storeName: { put: [...], remove: [id, ...] } }
export async function applyChanges(changes) {
  const names = Object.keys(changes);
  if (names.length === 0) return;
  await run(names, 'readwrite', (tx) => {
    for (const name of names) {
      const store = tx.objectStore(name);
      for (const id of changes[name].remove || []) store.delete(id);
      for (const item of changes[name].put || []) store.put(item);
    }
  });
}

// すべてのデータを読みます（バックアップ用）
export async function loadEverything() {
  const db = await openDatabase();
  const names = [SETTINGS, ...STORES];
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, 'readonly');
    const result = {};
    const settingsRequest = tx.objectStore(SETTINGS).get('main');
    settingsRequest.onsuccess = () => {
      if (settingsRequest.result) {
        const { key, ...settings } = settingsRequest.result;
        result.settings = settings;
      } else {
        result.settings = null;
      }
    };
    for (const name of STORES) {
      const request = tx.objectStore(name).getAll();
      request.onsuccess = () => { result[name] = request.result; };
    }
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
  });
}

// すべてのデータを入れ替えます（復元用）。途中で失敗したら、全部元のままです。
export async function replaceEverything(data) {
  const names = [SETTINGS, ...STORES];
  await run(names, 'readwrite', (tx) => {
    tx.objectStore(SETTINGS).clear();
    tx.objectStore(SETTINGS).put({ key: 'main', ...data.settings });
    for (const name of STORES) {
      const store = tx.objectStore(name);
      store.clear();
      for (const item of data[name] || []) store.put(item);
    }
  });
}

// すべてのデータを消します（アプリの鍵の暗証番号を忘れたとき用）
export async function eraseEverything() {
  const names = [SETTINGS, ...STORES];
  await run(names, 'readwrite', (tx) => {
    for (const name of names) tx.objectStore(name).clear();
  });
}

// ブラウザに「このデータを勝手に消さないで」とお願いします
// （iPhoneでは、ホーム画面に追加して使うと消されにくくなります）
export async function requestPersistentStorage() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch (e) {
    // 使えないブラウザでは何もしません
  }
  return false;
}

// ---------- 小さな道具 ----------

// 新しい記録の番号（iPhone版と同じ形の UUID）
export function newID() {
  if (crypto.randomUUID) return crypto.randomUUID().toUpperCase();
  // randomUUID が使えない古いブラウザ用
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`.toUpperCase();
}

// 日付を保存用の文字にします（iPhone版のバックアップと同じ形。1秒より細かい数字は付けません）
export function isoDate(date = new Date()) {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}
