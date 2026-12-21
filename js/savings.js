// 積立の記録の読み書き（形は iPhone版のバックアップと同じです）
// { id, date, flow: 'deposit' | 'withdrawal', amount, categoryID, categoryName, memo, createdAt, updatedAt }

import { getAll, put, remove, newID, isoDate } from './db.js';
import { savingBalance } from './calculator.js';

export async function loadSavingRecords() {
  return getAll('savingRecords');
}

export async function saveSavingRecord(existing, fields) {
  const now = isoDate();
  const record = existing
    ? { ...existing, ...fields, updatedAt: now }
    : { id: newID(), ...fields, createdAt: now, updatedAt: now };
  await put('savingRecords', record);
  return record;
}

export async function deleteSavingRecord(record) {
  await remove('savingRecords', record.id);
}

// 削除してよいか（削除すると、そのカテゴリーの残高がマイナスになるなら、だめ）
export function canDeleteSaving(record, records) {
  if (!record.categoryID) return true;
  const others = records.filter((r) => r.id !== record.id);
  return savingBalance(others, { categoryID: record.categoryID }) >= 0;
}

export const CANNOT_DELETE_SAVING = {
  title: '削除できません',
  message: 'この記録を削除すると、積立の残高がマイナスになります。先に取り出しの記録を直してください。',
};
