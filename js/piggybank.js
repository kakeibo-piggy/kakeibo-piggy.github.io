// 貯金箱の記録の読み書き（形は iPhone版のバックアップと同じです）
// { id, date, flow: 'deposit' | 'withdrawal', amount, memo, allocationYear?, allocationMonth?, createdAt, updatedAt }
// 入れる記録（deposit）は「余ったお金の振り分け」でだけ作ります。そのときだけ allocationYear・allocationMonth が付きます。
// この画面で作るのは、取り出す記録（withdrawal）だけです。

import { getAll, put, remove, newID, isoDate } from './db.js';

export async function loadPiggyBankRecords() {
  return getAll('piggyBankRecords');
}

// 取り出しの記録を保存します（新しい記録なら番号と作った日を付けます）
export async function savePiggyWithdrawal(existing, fields) {
  const now = isoDate();
  const record = existing
    ? { ...existing, ...fields, updatedAt: now }
    : { id: newID(), ...fields, flow: 'withdrawal', createdAt: now, updatedAt: now };
  await put('piggyBankRecords', record);
  return record;
}

export async function deletePiggyRecord(record) {
  await remove('piggyBankRecords', record.id);
}
