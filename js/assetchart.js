// 資産のグラフの計算（iPhone版の AssetChartCalculator.swift と同じきまりです）
// 金額の考え方は assetcalc.js と同じです（記録していない月は前の記録を使う・タンス預金を足す）。

import { YearMonth } from './yearmonth.js';
import { toDate, savingBalance, piggyBankBalance } from './calculator.js';
import { kindGroup } from './assets.js';
import { assetValue } from './assetcalc.js';

// until より前の時点の内訳
export function assetBreakdown(until, data) {
  const result = { bank: 0, investment: 0, other: 0, tansu: 0, hasAnyRecord: false, hasInvestmentRecord: false };
  for (const asset of data.assets) {
    const amount = assetValue(asset, until, data);
    if (amount === null) continue;
    result.hasAnyRecord = true;
    const group = kindGroup(asset.kind);
    if (group === 'bank') result.bank += amount;
    else if (group === 'investment') {
      result.investment += amount;
      result.hasInvestmentRecord = true;
    } else result.other += amount;
  }
  result.tansu = savingBalance(data.savingRecords, { until }) + piggyBankBalance(data.piggyBankRecords, until);
  result.total = result.bank + result.investment + result.other + result.tansu;
  return result;
}

// その月の月末の内訳
export function monthBreakdown(yearMonth, data) {
  return assetBreakdown(yearMonth.next.firstDay, data);
}

// いちばん古い資産の記録の月（記録がなければ null）
export function firstRecordMonth(assetRecords) {
  let first = null;
  for (const r of assetRecords) {
    const date = toDate(r.date);
    if (!first || date < first) first = date;
  }
  return first ? YearMonth.fromDate(first) : null;
}

function point(index, label, current, previous) {
  return {
    index,
    label,
    total: current.hasAnyRecord ? current.total : null,
    investment: current.hasInvestmentRecord ? current.investment : null,
    change: current.hasAnyRecord && previous.hasAnyRecord ? current.total - previous.total : null,
  };
}

// 月別：その年の1月〜12月
// 今月より先の月と、最初に記録する前の月は、点を打ちません（null）。
export function monthlyAssetPoints(year, data, today = new Date()) {
  const thisMonth = YearMonth.fromDate(today);
  let previous = monthBreakdown(new YearMonth(year, 1).previous, data);
  const points = [];
  for (let month = 1; month <= 12; month += 1) {
    const yearMonth = new YearMonth(year, month);
    if (yearMonth.id > thisMonth.id) {
      points.push({ index: month, label: `${month}月`, total: null, investment: null, change: null });
      continue;
    }
    const current = monthBreakdown(yearMonth, data);
    points.push(point(month, `${month}月`, current, previous));
    previous = current;
  }
  return points;
}

// 年別：最初に記録した年から今年まで（その年の最後の金額。今年は今月末）
export function yearlyAssetPoints(data, today = new Date()) {
  const thisMonth = YearMonth.fromDate(today);
  const first = firstRecordMonth(data.assetRecords);
  if (!first || first.id > thisMonth.id) return [];
  let previous = assetBreakdown(new YearMonth(first.year, 1).firstDay, data);
  const points = [];
  for (let year = first.year; year <= thisMonth.year; year += 1) {
    const end = year === thisMonth.year ? thisMonth : new YearMonth(year, 12);
    const current = monthBreakdown(end, data);
    points.push(point(year, `${year}年`, current, previous));
    previous = current;
  }
  return points;
}
