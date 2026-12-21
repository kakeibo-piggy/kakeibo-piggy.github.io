// 収入・支出の記録の読み書き
// 記録の形は、iPhone版のバックアップと同じです。
// {
//   id, date, kind: 'income' | 'expense', amount,
//   lines: [{ id, amount, priceTypeRaw, taxRate }],   // 支出の明細（収入は空っぽ）
//   categoryID, categoryName, memo,
//   paymentMethod: 'cash' | 'card', cardID, cardName,
//   createdAt, updatedAt
// }

import { getAll, put, remove, newID, isoDate } from './db.js';

export async function loadMoneyRecords() {
  return getAll('moneyRecords');
}

// 保存します（新しい記録なら番号と作った日を付けます）
export async function saveMoneyRecord(existing, fields) {
  const now = isoDate();
  const record = existing
    ? { ...existing, ...fields, updatedAt: now }
    : { id: newID(), ...fields, createdAt: now, updatedAt: now };
  // undefined にした項目は、消します（引き落とし予定日・引き落とされた日など）
  for (const key of Object.keys(record)) if (record[key] === undefined) delete record[key];
  await put('moneyRecords', record);
  return record;
}

export async function deleteMoneyRecord(record) {
  await remove('moneyRecords', record.id);
}
