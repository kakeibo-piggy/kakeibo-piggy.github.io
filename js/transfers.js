// 定期の引き落とし（NISAの積立など）と、引き落とし1回ぶんの記録（iPhone版と同じ形です）
// 定期：{ id, name, amount, bankAssetID?, targetAssetID?, intervalMonths, firstDate, sortOrder, isArchived, createdAt }
// 記録：{ id, recurringID?, name, amount, bankAssetID?, targetAssetID?, occurrenceDate?, scheduledDate, withdrawnAt?, isSkipped, memo, createdAt, updatedAt }
// 支出には入れません。行く先（NISAなど）の評価額も、自動では増やしません。

import { getAll, put, remove, newID, isoDate } from './db.js';
import { YearMonth } from './yearmonth.js';
import { toDate, isSameDay } from './calculator.js';

export async function loadRecurringTransfers() {
  return (await getAll('recurringTransfers')).sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function loadTransferRecords() {
  return getAll('transferRecords');
}

// 値がないもの（null・undefined）は、項目ごと消します
function clean(item) {
  for (const key of Object.keys(item)) if (item[key] === null || item[key] === undefined) delete item[key];
  return item;
}

export async function saveRecurringTransfer(existing, fields, all) {
  const item = existing
    ? { ...existing, ...fields }
    : { id: newID(), ...fields, sortOrder: all.reduce((m, t) => Math.max(m, t.sortOrder), -1) + 1, isArchived: false, createdAt: isoDate() };
  await put('recurringTransfers', clean(item));
}

// 削除（本当には消さず「削除済み」にします。引き落とし済みにした記録は残ります）
export async function archiveRecurringTransfer(transfer) {
  await put('recurringTransfers', { ...transfer, isArchived: true });
}

export async function saveTransferRecord(existing, fields) {
  const now = isoDate();
  const item = existing
    ? { ...existing, ...fields, updatedAt: now }
    : { id: newID(), isSkipped: false, memo: '', ...fields, createdAt: now, updatedAt: now };
  await put('transferRecords', clean(item));
}

export async function deleteTransferRecord(record) {
  await remove('transferRecords', record.id);
}

// ---------- 計算（iPhone版の TransferCalculator と同じきまりです） ----------

export const INTERVALS = [1, 2, 3, 6, 12];
export const intervalText = (months) => (months <= 1 ? '毎月' : `${months}か月ごと`);

// 最初の日から months か月進めた日（31日などは、その月の最後の日にします。お昼12時）
export function addMonths(first, months) {
  const f = toDate(first);
  let month = YearMonth.fromDate(f);
  for (let i = 0; i < months; i++) month = month.next;
  return new Date(month.year, month.month - 1, Math.min(f.getDate(), month.dayCount), 12);
}

// 今日までの回と、次の1回の日付
export function occurrenceDates(transfer, today = new Date()) {
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const step = Math.max(transfer.intervalMonths, 1);
  const dates = [];
  for (let i = 0; i < 1200; i++) {
    const date = addMonths(transfer.firstDate, i * step);
    dates.push(date);
    if (date >= todayStart) break;
  }
  return dates;
}

function itemFromRecord(r) {
  return {
    id: r.id, recurringID: r.recurringID || null, recordID: r.id, occurrenceDate: r.occurrenceDate || null,
    name: r.name, amount: r.amount, bankAssetID: r.bankAssetID || null, targetAssetID: r.targetAssetID || null,
    scheduledDate: toDate(r.scheduledDate), withdrawnAt: r.withdrawnAt || null,
    status: r.withdrawnAt ? 'withdrawn' : r.isSkipped ? 'skipped' : 'pending', memo: r.memo || '',
  };
}

// すべての引き落とし（定期の回＋臨時）。予定日の早い順
export function transferItems(transfers, records, today = new Date()) {
  const result = [];
  const used = new Set();
  for (const t of transfers) {
    if (t.isArchived) continue;
    for (const date of occurrenceDates(t, today)) {
      const record = records.find((r) => r.recurringID === t.id && r.occurrenceDate && isSameDay(r.occurrenceDate, date));
      if (record) {
        used.add(record.id);
        result.push(itemFromRecord(record));
      } else {
        result.push({
          id: `${t.id}-${date.getTime()}`, recurringID: t.id, recordID: null, occurrenceDate: isoDate(date),
          name: t.name, amount: t.amount, bankAssetID: t.bankAssetID || null, targetAssetID: t.targetAssetID || null,
          scheduledDate: date, withdrawnAt: null, status: 'pending', memo: '',
        });
      }
    }
  }
  for (const r of records) if (!used.has(r.id)) result.push(itemFromRecord(r));
  return result.sort((a, b) => (a.scheduledDate - b.scheduledDate) || a.name.localeCompare(b.name, 'ja'));
}

// 引き落とし待ちの合計（bankAssetID を指定すると、その口座だけ）
export function transferPending(items, bankAssetID = null) {
  return items.reduce((t, i) => (i.status !== 'pending' || (bankAssetID && i.bankAssetID !== bankAssetID) ? t : t + i.amount), 0);
}

// その口座から、after の日の翌日〜until の前までに引き落とされた金額
export function transferWithdrawals(asset, after, until, records) {
  const a = toDate(after);
  const afterDayEnd = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 1);
  return records.reduce((total, r) => {
    if (r.bankAssetID !== asset.id || !r.withdrawnAt) return total;
    const w = toDate(r.withdrawnAt);
    return w >= afterDayEnd && w < until ? total + r.amount : total;
  }, 0);
}
