// 貯金箱の記録の読み書き（形は iPhone版のバックアップと同じです）
// { id, date, flow: 'deposit' | 'withdrawal', amount, memo, allocationYear?, allocationMonth?, box?, isManual?, createdAt, updatedAt }
// ・box：どの貯金箱か（'A' か 'B'）。書かれていない前の記録は、みんな「A」です。
// ・isManual：手入力（収支とは別）の記録なら true。家計簿の収入・支出・使えるお金には入りません。
// ・振り分けで入れた記録にだけ、allocationYear・allocationMonth が付きます。

import { getAll, put, remove, newID, isoDate } from './db.js';

export async function loadPiggyBankRecords() {
  return getAll('piggyBankRecords');
}

// 取り出して使う記録を保存します（新しい記録なら番号と作った日を付けます）
// fields：{ date, amount, memo, box }
export async function savePiggyWithdrawal(existing, fields) {
  const now = isoDate();
  const record = existing
    ? { ...existing, ...fields, updatedAt: now }
    : { id: newID(), ...fields, flow: 'withdrawal', isManual: false, createdAt: now, updatedAt: now };
  await put('piggyBankRecords', record);
  return record;
}

// 手入力（収支とは別）の記録を保存します
// fields：{ date, flow, amount, memo, box }
export async function savePiggyManual(existing, fields) {
  const now = isoDate();
  const record = existing
    ? { ...existing, ...fields, isManual: true, updatedAt: now }
    : { id: newID(), ...fields, isManual: true, createdAt: now, updatedAt: now };
  await put('piggyBankRecords', record);
  return record;
}

export async function deletePiggyRecord(record) {
  await remove('piggyBankRecords', record.id);
}
