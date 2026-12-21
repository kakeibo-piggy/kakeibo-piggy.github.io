// 年月の計算をまとめたところ（iPhone版の YearMonth.swift と同じきまりです）
// 日付は、この端末の時刻（日本なら日本時間）で考えます。

export class YearMonth {
  constructor(year, month) {
    this.year = year;
    this.month = month; // 1〜12
  }

  // 日付から年月を作ります
  static fromDate(date) {
    return new YearMonth(date.getFullYear(), date.getMonth() + 1);
  }

  // 今月
  static current() {
    return YearMonth.fromDate(new Date());
  }

  // くらべるための番号（2027年6月 → 202706）
  get id() {
    return this.year * 100 + this.month;
  }

  // 次の月（12月の次は翌年1月）
  get next() {
    return this.month === 12 ? new YearMonth(this.year + 1, 1) : new YearMonth(this.year, this.month + 1);
  }

  // 前の月（1月の前は前年12月）
  get previous() {
    return this.month === 1 ? new YearMonth(this.year - 1, 12) : new YearMonth(this.year, this.month - 1);
  }

  // その月の1日 0時0分
  get firstDay() {
    return new Date(this.year, this.month - 1, 1, 0, 0, 0, 0);
  }

  // その月の最後の日（何日まであるか）
  get dayCount() {
    return new Date(this.year, this.month, 0).getDate();
  }

  // その月に入る日付かどうか
  contains(date) {
    return date >= this.firstDay && date < this.next.firstDay;
  }

  equals(other) {
    return other != null && this.id === other.id;
  }

  // 「2027年6月」という表示
  get displayName() {
    return `${this.year}年${this.month}月`;
  }
}

// 大きいほうの年月
export function maxYearMonth(a, b) {
  return a.id >= b.id ? a : b;
}

// 利用開始年月と、集計する年・月の計算（iPhone版の BudgetPeriod と同じです）
export const BudgetPeriod = {
  // 選べる年の一覧（利用開始年〜今年）。年数の上限はありません。
  availableYears(startYear, today = new Date()) {
    const lastYear = Math.max(startYear, today.getFullYear());
    const years = [];
    for (let y = startYear; y <= lastYear; y++) years.push(y);
    return years;
  },

  // その年に集計する月の一覧
  // 利用開始年は「開始月〜12月」、次の年からは「1月〜12月」です。
  months(year, startYear, startMonth) {
    if (year < startYear) return [];
    const first = year === startYear ? startMonth : 1;
    const months = [];
    for (let m = first; m <= 12; m++) months.push(m);
    return months;
  },

  // その年月が集計の対象かどうか（利用開始より前の月は対象外）
  isCounted(yearMonth, startYear, startMonth) {
    return yearMonth.id >= startYear * 100 + startMonth;
  },
};
