// 資産の計算をまとめたところ（iPhone版の AssetCalculator.swift と同じきまりです）
//
// 考え方：
// ・資産の金額は、記録した「残高・評価額」を使います。
// ・カードの引き落とし口座（普通預金）は、最後に記録した日より後に「引き落とし済み」にした
//   カードの金額と、定期・臨時の引き落とし（NISAの積立など）の金額を、自動で引きます。
//   （記録した日と同じ日の引き落としは、記録した残高にもう入っているものとします）
// ・月末の金額は、その月の最後の記録を使います。その月に記録がなければ「未記録」（null）です。
// ・総資産の合計では、記録していない月の資産は、前に記録した金額を使います。
// ・積立と貯金箱の残高は、タンス預金として総資産に足します。

import { YearMonth } from './yearmonth.js';
import { toDate, savingBalance, piggyBankBalance, pendingAmount, pendingCardExpenses } from './calculator.js';
import { canBeCardAccount } from './assets.js';
import { transferWithdrawals, transferPending } from './transfers.js';

const FAR_FUTURE = new Date(8640000000000000);

// その資産の記録（新しい順。日付が同じなら、あとで入れたものが上）
export function recordsOf(asset, records) {
  return records
    .filter((r) => r.assetID === asset.id)
    .sort((a, b) => {
      const d = toDate(b.date) - toDate(a.date);
      if (d !== 0) return d;
      return b.createdAt > a.createdAt ? 1 : b.createdAt < a.createdAt ? -1 : 0;
    });
}

// until より前の、いちばん新しい記録
export function latestRecord(asset, records, until) {
  return recordsOf(asset, records).find((r) => toDate(r.date) < until) || null;
}

// この口座から引き落とされた金額（after の日の翌日〜until の前まで）
export function withdrawals(asset, after, until, moneyRecords, cards, transferRecords = []) {
  const transferAmount = transferWithdrawals(asset, after, until, transferRecords);
  const cardIDs = new Set(cards.filter((c) => c.bankAssetID === asset.id).map((c) => c.id));
  if (cardIDs.size === 0) return transferAmount;
  const a = toDate(after);
  const afterDayEnd = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 1);
  return transferAmount + moneyRecords.reduce((total, r) => {
    if (r.kind !== 'expense' || r.paymentMethod !== 'card' || !r.cardID || !cardIDs.has(r.cardID) || !r.withdrawnAt) return total;
    const w = toDate(r.withdrawnAt);
    return w >= afterDayEnd && w < until ? total + r.amount : total;
  }, 0);
}

// until より前の時点の金額（記録がなければ null）
export function assetValue(asset, until, data) {
  const record = latestRecord(asset, data.assetRecords, until);
  if (!record) return null;
  return record.amount - withdrawals(asset, record.date, until, data.moneyRecords, data.cards, data.transferRecords || []);
}

// 今の金額
export function currentValue(asset, data) {
  return assetValue(asset, FAR_FUTURE, data);
}

// その月の月末の金額（その月に記録がなければ null＝未記録）
export function monthValue(asset, yearMonth, data) {
  if (!recordsOf(asset, data.assetRecords).some((r) => yearMonth.contains(toDate(r.date)))) return null;
  return assetValue(asset, yearMonth.next.firstDay, data);
}

// 資産ごとの、毎月の金額と前月からの増減（新しい月が上）
// 最初に記録した月から、今月（または最後に記録した月）までです。
// change が null のときは、前月が未記録なので前月比を出しません。
export function monthRows(asset, data, today = new Date()) {
  const list = recordsOf(asset, data.assetRecords);
  if (list.length === 0) return [];
  const first = YearMonth.fromDate(toDate(list[list.length - 1].date));
  const newest = YearMonth.fromDate(toDate(list[0].date));
  const now = YearMonth.fromDate(today);
  const last = newest.id > now.id ? newest : now;
  const rows = [];
  let previous = null;
  for (let month = first; month.id <= last.id; month = month.next) {
    const amount = monthValue(asset, month, data);
    const change = amount !== null && previous !== null ? amount - previous : null;
    rows.push({ yearMonth: month, amount, change });
    previous = amount;
  }
  return rows.reverse();
}

// until より前の時点の合計
// 記録していない月の資産は、前に記録した金額を使います。
export function assetTotal(until, data) {
  const result = { assets: 0, tansuSaving: 0, tansuPiggy: 0, hasAnyRecord: false };
  for (const asset of data.assets) {
    const amount = assetValue(asset, until, data);
    if (amount !== null) {
      result.assets += amount;
      result.hasAnyRecord = true;
    }
  }
  result.tansuSaving = savingBalance(data.savingRecords, { until });
  result.tansuPiggy = piggyBankBalance(data.piggyBankRecords, until);
  result.total = result.assets + result.tansuSaving + result.tansuPiggy;
  return result;
}

export function currentTotal(data) {
  return assetTotal(FAR_FUTURE, data);
}

// その月の月末の合計
export function monthTotal(yearMonth, data) {
  return assetTotal(yearMonth.next.firstDay, data);
}

// 前月からの総資産の増減（前月末に資産の記録が1つもなければ null）
export function totalChange(yearMonth, data) {
  const previous = monthTotal(yearMonth.previous, data);
  if (!previous.hasAnyRecord) return null;
  return monthTotal(yearMonth, data).total - previous.total;
}

// その資産が、その月に記録されていないか（合計で前の記録を使っているか）
export function usesPreviousRecord(asset, yearMonth, records) {
  const list = recordsOf(asset, records);
  if (!list.some((r) => toDate(r.date) < yearMonth.next.firstDay)) return false;
  return !list.some((r) => yearMonth.contains(toDate(r.date)));
}

// +20,000円 / −10,000円 / ±0円
export function signedYenText(value, yen) {
  if (value > 0) return `+${yen(value)}`;
  if (value < 0) return `−${yen(-value)}`;
  return '±0円';
}

// ---------- カードの引き落とし待ちと、使える残高 ----------

// その口座から引き落とされるカード（asset が null なら、引き落とし口座を決めていないカード）
export function cardIDsFor(asset, cards, assets) {
  const accountIDs = new Set(assets.filter((a) => canBeCardAccount(a.kind)).map((a) => a.id));
  return new Set(cards.filter((card) => {
    if (asset) return card.bankAssetID === asset.id;
    return !card.bankAssetID || !accountIDs.has(card.bankAssetID);
  }).map((c) => c.id));
}

// 口座ごとの「通帳残高・引き落とし待ち・使える残高」（使える残高 ＝ 通帳残高 − 引き落とし待ち）
export function accountSummaries(data) {
  return data.assets.filter((a) => canBeCardAccount(a.kind)).flatMap((asset) => {
    const ids = cardIDsFor(asset, data.cards, data.assets);
    const items = data.transferItems || [];
    if (ids.size === 0 && !items.some((i) => i.bankAssetID === asset.id)) return [];
    const balance = currentValue(asset, data);
    const pending = ids.size === 0 ? 0 : pendingAmount(data.moneyRecords, ids);
    const tPending = transferPending(items, asset.id);
    const totalPending = pending + tPending;
    return [{ id: asset.id, name: asset.name, balance, pending, transferPending: tPending, totalPending,
      usable: balance === null ? null : balance - totalPending }];
  });
}

// 引き落とし口座を決めていないカードの、引き落とし待ち（カードが見つからない記録も入れます）
export function pendingWithoutAccount(data) {
  const known = new Set(data.cards.map((c) => c.id));
  const ids = cardIDsFor(null, data.cards, data.assets);
  return pendingCardExpenses(data.moneyRecords)
    .reduce((total, r) => (ids.has(r.cardID) || !known.has(r.cardID) ? total + r.amount : total), 0);
}
