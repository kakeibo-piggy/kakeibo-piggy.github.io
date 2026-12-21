// 余ったお金の振り分け（翌月への繰越・貯金箱）の読み書き
// 形は iPhone版のバックアップと同じです。
// { id, year, month, carryOverAmount, piggyBankAmount, isConfirmed, confirmedAt?, createdAt, updatedAt }

import { getAll, applyChanges, newID, isoDate } from './db.js';
import { allocationFor, piggyBankBalance } from './calculator.js';

export async function loadAllocations() {
  return getAll('allocations');
}

// その振り分けで貯金箱に入れた記録
export function linkedPiggyBankRecords(yearMonth, piggyBankRecords) {
  return piggyBankRecords.filter((r) => r.flow === 'deposit'
    && r.allocationYear === yearMonth.year && r.allocationMonth === yearMonth.month);
}

// 確定します（振り分けの記録と、貯金箱に入れる記録を、いっしょに保存します）
export async function confirmAllocation(yearMonth, allocations, carryOver, piggyBank) {
  const now = isoDate();
  const existing = allocationFor(yearMonth, allocations);
  const allocation = existing
    ? { ...existing }
    : { id: newID(), year: yearMonth.year, month: yearMonth.month, createdAt: now };
  allocation.carryOverAmount = carryOver;
  allocation.piggyBankAmount = piggyBank;
  allocation.isConfirmed = true;
  allocation.confirmedAt = now;
  allocation.updatedAt = now;

  const changes = { allocations: { put: [allocation] } };
  if (piggyBank > 0) {
    // その月の最後の日（お昼の12時）の記録にします
    const lastDay = new Date(yearMonth.year, yearMonth.month, 0, 12);
    changes.piggyBankRecords = {
      put: [{
        id: newID(),
        date: isoDate(lastDay),
        flow: 'deposit',
        amount: piggyBank,
        memo: `${yearMonth.displayName}の余ったお金`,
        allocationYear: yearMonth.year,
        allocationMonth: yearMonth.month,
        createdAt: now,
        updatedAt: now,
      }],
    };
  }
  await applyChanges(changes);
}

// 取り消せない理由（取り消せるなら null）
export function undoProblem(yearMonth, allocations, piggyBankRecords) {
  const next = allocationFor(yearMonth.next, allocations);
  if (next && next.isConfirmed) {
    return `翌月（${yearMonth.next.displayName}）の振り分けがすでに確定しています。先に翌月の振り分けを取り消してください。`;
  }
  const linkedTotal = linkedPiggyBankRecords(yearMonth, piggyBankRecords).reduce((t, r) => t + r.amount, 0);
  if (piggyBankBalance(piggyBankRecords) - linkedTotal < 0) {
    return '貯金箱からすでにお金を取り出しているため、取り消すと貯金箱の残高がマイナスになります。';
  }
  return null;
}

// 取り消します（貯金箱に入れた記録を消して、確定していない状態にもどします）
// 入力した金額は残しておきます（もう一度確定するときに使えるように）
export async function undoAllocation(yearMonth, allocations, piggyBankRecords) {
  const existing = allocationFor(yearMonth, allocations);
  if (!existing) return;
  const allocation = { ...existing, isConfirmed: false, updatedAt: isoDate() };
  delete allocation.confirmedAt;
  await applyChanges({
    allocations: { put: [allocation] },
    piggyBankRecords: { remove: linkedPiggyBankRecords(yearMonth, piggyBankRecords).map((r) => r.id) },
  });
}
