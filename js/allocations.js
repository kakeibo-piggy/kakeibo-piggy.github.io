// 余ったお金の振り分け（翌月への繰越・貯金箱）の読み書き
// 形は iPhone版のバックアップと同じです。
// { id, year, month, carryOverAmount, piggyBankAmount, piggyBankAmountB?, isConfirmed, confirmedAt?, createdAt, updatedAt }
// piggyBankAmount は貯金箱Aに、piggyBankAmountB は貯金箱Bに入れる金額です（B がない前の記録は 0 円）。

import { getAll, applyChanges, newID, isoDate } from './db.js';
import { allocationFor, piggyBankBalance, isManualPiggy, piggyBoxOf, piggyBoxName, PIGGY_BOXES } from './calculator.js';

export async function loadAllocations() {
  return getAll('allocations');
}

// その振り分けで貯金箱に入れた記録
export function linkedPiggyBankRecords(yearMonth, piggyBankRecords) {
  return piggyBankRecords.filter((r) => r.flow === 'deposit' && !isManualPiggy(r)
    && r.allocationYear === yearMonth.year && r.allocationMonth === yearMonth.month);
}

// 確定します（振り分けの記録と、貯金箱に入れる記録を、いっしょに保存します）
// piggyBank：貯金箱Aに入れる金額、piggyBankB：貯金箱Bに入れる金額
export async function confirmAllocation(yearMonth, allocations, carryOver, piggyBank, piggyBankB = 0) {
  const now = isoDate();
  const existing = allocationFor(yearMonth, allocations);
  const allocation = existing
    ? { ...existing }
    : { id: newID(), year: yearMonth.year, month: yearMonth.month, createdAt: now };
  allocation.carryOverAmount = carryOver;
  allocation.piggyBankAmount = piggyBank;
  allocation.piggyBankAmountB = piggyBankB;
  allocation.isConfirmed = true;
  allocation.confirmedAt = now;
  allocation.updatedAt = now;

  const changes = { allocations: { put: [allocation] } };
  // その月の最後の日（お昼の12時）の記録にします
  const lastDay = new Date(yearMonth.year, yearMonth.month, 0, 12);
  const deposits = [['A', piggyBank], ['B', piggyBankB]]
    .filter(([, amount]) => amount > 0)
    .map(([box, amount]) => ({
      id: newID(),
      date: isoDate(lastDay),
      flow: 'deposit',
      amount,
      memo: `${yearMonth.displayName}の余ったお金`,
      allocationYear: yearMonth.year,
      allocationMonth: yearMonth.month,
      box,
      isManual: false,
      createdAt: now,
      updatedAt: now,
    }));
  if (deposits.length > 0) changes.piggyBankRecords = { put: deposits };
  await applyChanges(changes);
}

// 取り消せない理由（取り消せるなら null）
export function undoProblem(yearMonth, allocations, piggyBankRecords) {
  const next = allocationFor(yearMonth.next, allocations);
  if (next && next.isConfirmed) {
    return `翌月（${yearMonth.next.displayName}）の振り分けがすでに確定しています。先に翌月の振り分けを取り消してください。`;
  }
  // AとBのそれぞれで、取り消しても残高がマイナスにならないか確かめます
  const linked = linkedPiggyBankRecords(yearMonth, piggyBankRecords);
  for (const box of PIGGY_BOXES) {
    const linkedTotal = linked.filter((r) => piggyBoxOf(r) === box).reduce((t, r) => t + r.amount, 0);
    if (piggyBankBalance(piggyBankRecords, null, box) - linkedTotal < 0) {
      const name = piggyBoxName(box);
      return `${name}からすでにお金を取り出しているため、取り消すと${name}の残高がマイナスになります。`;
    }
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
