// 計算をまとめたところ（iPhone版の BudgetCalculator.swift と同じきまりです）
// どの画面も、ここの計算を使います。

import { YearMonth, BudgetPeriod } from './yearmonth.js';

// 保存してある日付の文字を、日付にします
export function toDate(value) {
  return value instanceof Date ? value : new Date(value);
}

// ---------- カテゴリー ----------

// カテゴリー名（名前を変えていれば新しい名前、見つからなければ記録した時の名前）
export function categoryName(id, savedName, categories) {
  if (id) {
    const category = categories.find((c) => c.id === id);
    if (category) return category.name;
  }
  return savedName ? savedName : '（カテゴリーなし）';
}

// ---------- 年と月 ----------

// その年に集計する月（利用開始年は開始月から）
export function countedMonths(year, settings) {
  return BudgetPeriod.months(year, settings.startYear, settings.startMonth).map((m) => new YearMonth(year, m));
}

// その年月が集計の対象かどうか
export function isCounted(yearMonth, settings) {
  return BudgetPeriod.isCounted(yearMonth, settings.startYear, settings.startMonth);
}

// ---------- 積立 ----------

// 積立や貯金箱の記録1件が残高をいくら増やすか（取り出しはマイナス）
export function signedAmount(record) {
  return record.flow === 'deposit' ? record.amount : -record.amount;
}

// 積立の残高
// categoryID を指定すると、そのカテゴリーだけの残高です。
// until を指定すると、その日時より前の記録だけで計算します（月末の残高などに使います）。
export function savingBalance(records, { categoryID = null, until = null } = {}) {
  return records.reduce((total, record) => {
    if (categoryID && record.categoryID !== categoryID) return total;
    if (until && toDate(record.date) >= until) return total;
    return total + signedAmount(record);
  }, 0);
}

// その月に積み立てた（または取り出した）合計
function flowTotal(records, flow, yearMonth) {
  return records
    .filter((r) => r.flow === flow && yearMonth.contains(toDate(r.date)))
    .reduce((sum, r) => sum + r.amount, 0);
}

// 「元々ある積立」（isOpening）は、残高には足しますが、その月の積立には入れません
export function savingDeposits(records, yearMonth) {
  return flowTotal(records.filter((r) => !r.isOpening), 'deposit', yearMonth);
}

export function savingWithdrawals(records, yearMonth) {
  return flowTotal(records, 'withdrawal', yearMonth);
}

// その年に積み立てた合計（利用開始より前の月は入れません）
export function savingDepositsInYear(records, year, settings) {
  return countedMonths(year, settings).reduce((sum, ym) => sum + savingDeposits(records, ym), 0);
}

// その年の、毎月末の積立残高（折れ線グラフ用）。through より先の月は出しません。
export function savingBalanceSeries(records, year, settings, through, categoryID = null) {
  return countedMonths(year, settings)
    .filter((ym) => ym.id <= through.id)
    .map((ym) => ({ x: ym.month, value: savingBalance(records, { categoryID, until: ym.next.firstDay }) }));
}

// ---------- 貯金箱 ----------

// 貯金箱は「A」と「B」の2つです。box が書かれていない前の記録は、みんな「A」です。
export const PIGGY_BOXES = ['A', 'B'];
export function piggyBoxOf(record) {
  return record.box === 'B' ? 'B' : 'A';
}
export function piggyBoxName(box) {
  return `貯金箱${box}`;
}
// 手入力（収支とは別）の記録か
export function isManualPiggy(record) {
  return record.isManual === true;
}
const inBox = (records, box) => (box ? records.filter((r) => piggyBoxOf(r) === box) : records);

// 貯金箱の残高（until を指定すると、その日時より前の記録だけで計算します）
// box を指定するとその貯金箱だけ、指定しないとAとBの合計です。手入力の記録も入ります。
export function piggyBankBalance(records, until = null, box = null) {
  return inBox(records, box).reduce((total, record) => {
    if (until && toDate(record.date) >= until) return total;
    return total + signedAmount(record);
  }, 0);
}

// その月に入れた合計（振り分けと手入力の両方）
export function piggyBankDeposits(records, yearMonth, box = null) {
  return flowTotal(inBox(records, box), 'deposit', yearMonth);
}

// その月に取り出した合計
// includesManual が false のときは、手入力（収支とは別）の取り出しを入れません（使えるお金の計算で使います）
export function piggyBankWithdrawals(records, yearMonth, { box = null, includesManual = true } = {}) {
  const list = inBox(records, box).filter((r) => includesManual || !isManualPiggy(r));
  return flowTotal(list, 'withdrawal', yearMonth);
}

// その年の、毎月末の貯金箱の残高（折れ線グラフ用）。through より先の月は出しません。
export function piggyBankBalanceSeries(records, year, settings, through, box = null) {
  return countedMonths(year, settings)
    .filter((ym) => ym.id <= through.id)
    .map((ym) => ({ x: ym.month, value: piggyBankBalance(records, ym.next.firstDay, box) }));
}

// ---------- 金額の短い表示 ----------

// 「15000」→「1.5万」のような短い表示（グラフの目もりに使います）
export function shortYen(value) {
  if (Math.abs(value) >= 10000) {
    let text = (value / 10000).toFixed(1);
    if (text.endsWith('.0')) text = text.slice(0, -2);
    return `${text}万`;
  }
  return String(value);
}

// ---------- 収入・支出 ----------

// その月の収入（または支出）の合計
export function moneyTotal(records, kind, yearMonth) {
  return records
    .filter((r) => r.kind === kind && yearMonth.contains(toDate(r.date)))
    .reduce((sum, r) => sum + r.amount, 0);
}

// ---------- 消費税 ----------

// 明細から税込の合計を計算します。
// 税抜の明細は、レシートと同じように「税率ごとに合計してから」税額を計算し、1円未満は切り捨てます。
// lines: [{ amount, priceTypeRaw: 'taxIncluded' | 'taxExcluded', taxRate: 10 | 8 | 0 }]
export function totalIncludingTax(lines) {
  let total = 0;
  const excludedByRate = new Map();
  for (const line of lines) {
    if (line.priceTypeRaw === 'taxExcluded') {
      excludedByRate.set(line.taxRate, (excludedByRate.get(line.taxRate) || 0) + line.amount);
    } else {
      total += line.amount;
    }
  }
  for (const [rate, subtotal] of excludedByRate) {
    total += subtotal + Math.floor(subtotal * rate / 100);
  }
  return total;
}

// 税率ごとの小計と消費税（税抜のときの説明に使います。税率の高い順）
export function taxBreakdown(lines) {
  const subtotals = new Map();
  for (const line of lines) {
    if (line.amount > 0) subtotals.set(line.taxRate, (subtotals.get(line.taxRate) || 0) + line.amount);
  }
  return [...subtotals.keys()].sort((a, b) => b - a).map((rate) => {
    const subtotal = subtotals.get(rate);
    return { rate, subtotal, tax: Math.floor(subtotal * rate / 100) };
  });
}

// ---------- カード ----------

// 「15日」「末日」のような日にちの表示（31 は末日）
export function dayLabel(day) {
  return day >= 31 ? '末日' : `${day}日`;
}

// 「15日締め・翌月27日払い」
export function cardRuleText(card) {
  return `${dayLabel(card.closingDay)}締め・${card.paymentMonthOffset >= 2 ? '翌々月' : '翌月'}${dayLabel(card.paymentDay)}払い`;
}

// その月に実際にある日にち（31＝末日。2月なら28日か29日になります）
export function actualDay(day, yearMonth) {
  return Math.min(Math.max(day, 1), yearMonth.dayCount);
}

// カードで買った日から、引き落とし日を計算します
// 例：15日締め・翌月27日払い → 12月10日に買ったら1月27日、12月20日に買ったら2月27日
export function paymentDate(purchaseDate, card) {
  const date = toDate(purchaseDate);
  const purchaseMonth = YearMonth.fromDate(date);
  const purchaseDay = date.getDate();

  // 締め日を過ぎていたら、次の月の締めになります
  const closingMonth = purchaseDay <= actualDay(card.closingDay, purchaseMonth) ? purchaseMonth : purchaseMonth.next;

  let paymentMonth = closingMonth;
  for (let i = 0; i < Math.max(card.paymentMonthOffset, 1); i++) paymentMonth = paymentMonth.next;
  return new Date(paymentMonth.year, paymentMonth.month - 1, actualDay(card.paymentDay, paymentMonth));
}

// 買い物1件の引き落とし予定日（手で変えていればその日、変えていなければカードのルールで決めます）
export function scheduledPaymentDate(record, card) {
  if (record.scheduledPaymentDate) {
    const d = toDate(record.scheduledPaymentDate);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  return paymentDate(record.date, card);
}

// カードで払った支出の記録
export function cardExpenses(records) {
  return records.filter((r) => r.kind === 'expense' && r.paymentMethod === 'card' && r.cardID);
}

// まだ引き落とされていない（引き落とし待ちの）カードの支出
export function pendingCardExpenses(records) {
  return cardExpenses(records).filter((r) => !r.withdrawnAt);
}

// 引き落とし待ちの合計（cardIDs を指定すると、そのカードだけ）
export function pendingAmount(records, cardIDs = null) {
  return pendingCardExpenses(records).reduce((total, r) => (cardIDs && !cardIDs.has(r.cardID) ? total : total + r.amount), 0);
}

// カード名（名前を変えていれば新しい名前）
export function cardName(id, savedName, cards) {
  if (id) {
    const card = cards.find((c) => c.id === id);
    if (card) return card.name;
  }
  return savedName ? savedName : '（カード）';
}

// すべての引き落とし（予定と過去）。カードと引き落とし日ごとにまとめます（日付の早い順）
export function cardPayments(records, cards) {
  const payments = new Map();
  for (const record of cardExpenses(records)) {
    const card = cards.find((c) => c.id === record.cardID);
    if (!card) continue;
    const date = scheduledPaymentDate(record, card);
    const key = `${card.id}-${date.getTime()}`;
    const payment = payments.get(key) || { id: key, cardID: card.id, cardName: card.name, date, amount: 0, recordCount: 0, pendingAmount: 0 };
    payment.amount += record.amount;
    payment.recordCount += 1;
    if (!record.withdrawnAt) payment.pendingAmount += record.amount;
    payments.set(key, payment);
  }
  return [...payments.values()].sort((a, b) => (a.date - b.date) || a.cardName.localeCompare(b.cardName, 'ja'));
}

// その月に引き落とされる予定（表示するだけ。支出は買った月にもう入っています）
export function cardPaymentsIn(records, cards, yearMonth) {
  return cardPayments(records, cards).filter((p) => yearMonth.contains(p.date));
}

// その月にカードで買った合計（カードごと。カード管理の並び順）
export function cardUsage(records, cards, yearMonth) {
  const totals = new Map();
  for (const record of cardExpenses(records)) {
    if (yearMonth.contains(toDate(record.date))) {
      totals.set(record.cardID, (totals.get(record.cardID) || 0) + record.amount);
    }
  }
  return [...totals.entries()].map(([id, amount]) => {
    const card = cards.find((c) => c.id === id);
    const savedName = records.find((r) => r.cardID === id)?.cardName || '';
    return { id, name: cardName(id, savedName, cards), amount, sortOrder: card ? card.sortOrder : Number.MAX_SAFE_INTEGER };
  }).sort((a, b) => (a.sortOrder - b.sortOrder) || a.name.localeCompare(b.name, 'ja'));
}

// ---------- 日付の表示 ----------

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

// 「6月15日（日）」
export function dayTitle(date) {
  const d = toDate(date);
  return `${d.getMonth() + 1}月${d.getDate()}日（${WEEKDAYS[d.getDay()]}）`;
}

// 「2027年6月15日」
export function fullDateText(date) {
  const d = toDate(date);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

// 「2027年6月15日（日）」
export function fullDayTitle(date) {
  const d = toDate(date);
  return `${d.getFullYear()}年${dayTitle(d)}`;
}

// 日付の入力欄の形「2027-06-15」
export function dateInputValue(date) {
  const d = toDate(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 日付の入力欄の「2027-06-15」から、その日のお昼12時の日付を作ります
// （お昼にしておくと、時刻の計算で前の日や次の日にずれる心配がありません）
export function dateFromInput(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
}

// 同じ日かどうか
export function isSameDay(a, b) {
  const x = toDate(a);
  const y = toDate(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

// ---------- 振り分け（繰越・貯金箱） ----------

// その月の振り分け
export function allocationFor(yearMonth, allocations) {
  return allocations.find((a) => a.year === yearMonth.year && a.month === yearMonth.month) || null;
}

// その月に「翌月へ繰り越す」と確定した金額（確定していなければ 0）
export function confirmedCarryOver(yearMonth, allocations) {
  const allocation = allocationFor(yearMonth, allocations);
  return allocation && allocation.isConfirmed ? allocation.carryOverAmount : 0;
}

// ---------- 月間集計 ----------

// 月間集計の結果（iPhone版の MonthSummary と同じ計算です）
export class MonthSummary {
  constructor() {
    this.income = 0;              // 今月の収入
    this.carryIn = 0;             // 前月からの繰越金
    this.piggyBankWithdrawal = 0; // 貯金箱からの取り出し
    this.savingWithdrawal = 0;    // 積立からの取り出し
    this.expense = 0;             // 今月の支出
    this.savingDeposit = 0;       // 今月の積立
    this.isConfirmed = false;     // 振り分けを確定したか
    this.allocatedCarryOver = 0;  // 確定した翌月への繰越金額
    this.allocatedPiggyBank = 0;  // 確定した貯金箱に入れる金額
  }

  // 今月使えるお金の合計 ＝ 収入 ＋ 繰越金 ＋ 貯金箱からの取り出し ＋ 積立からの取り出し
  get available() { return this.income + this.carryIn + this.piggyBankWithdrawal + this.savingWithdrawal; }

  // 収支 ＝ 収入 − 支出
  get balance() { return this.income - this.expense; }

  // 積立を引いた残り ＝ 収支 − 積立
  get balanceAfterSaving() { return this.balance - this.savingDeposit; }

  // 余った金額 ＝ 使えるお金の合計 − 支出 − 積立
  get surplus() { return this.available - this.expense - this.savingDeposit; }

  // 確定した振り分けの合計
  get allocatedTotal() { return this.allocatedCarryOver + this.allocatedPiggyBank; }

  // 残りの使えるお金 ＝ 使えるお金の合計 − 支出 − 積立 − 確定済みの振り分け
  get remaining() { return this.surplus - this.allocatedTotal; }

  // 確定したあとで記録が変わり、振り分けが余った金額を超えているか
  get isOverAllocated() { return this.isConfirmed && this.allocatedTotal > 0 && this.allocatedTotal > this.surplus; }
}

// その月の集計
// data：{ moneyRecords, savingRecords, piggyBankRecords, allocations }
export function monthSummary(yearMonth, settings, data) {
  const summary = new MonthSummary();
  if (!isCounted(yearMonth, settings)) return summary;

  summary.income = moneyTotal(data.moneyRecords, 'income', yearMonth);
  summary.expense = moneyTotal(data.moneyRecords, 'expense', yearMonth);

  // 前月からの繰越金（12月 → 翌年1月も同じ計算です。利用開始月には繰越金はありません）
  const previous = yearMonth.previous;
  if (isCounted(previous, settings)) {
    summary.carryIn = confirmedCarryOver(previous, data.allocations);
  }

  // 手入力（収支とは別）の取り出しは、使えるお金に入れません
  summary.piggyBankWithdrawal = piggyBankWithdrawals(data.piggyBankRecords, yearMonth, { includesManual: false });
  summary.savingWithdrawal = savingWithdrawals(data.savingRecords, yearMonth);
  summary.savingDeposit = savingDeposits(data.savingRecords, yearMonth);

  const allocation = allocationFor(yearMonth, data.allocations);
  if (allocation && allocation.isConfirmed) {
    summary.isConfirmed = true;
    summary.allocatedCarryOver = allocation.carryOverAmount;
    summary.allocatedPiggyBank = allocation.piggyBankAmount + (allocation.piggyBankAmountB || 0);
  }
  return summary;
}

// ---------- 年間集計 ----------

// その年の集計（月間集計を1か月ずつ足して出すので、月間と年間の数字が必ず一致します）
export function yearSummary(year, settings, data) {
  const months = countedMonths(year, settings).map((ym) => ({ yearMonth: ym, summary: monthSummary(ym, settings, data) }));
  const sum = (key) => months.reduce((total, m) => total + m.summary[key], 0);
  const endOfYear = new YearMonth(year + 1, 1).firstDay;
  const result = {
    year,
    months,
    income: sum('income'),
    expense: sum('expense'),
    savingDeposit: sum('savingDeposit'),
    savingWithdrawal: sum('savingWithdrawal'),
    piggyBankWithdrawal: sum('piggyBankWithdrawal'),
    piggyBankDeposit: countedMonths(year, settings).reduce((t, ym) => t + piggyBankDeposits(data.piggyBankRecords, ym), 0),
    // 貯金箱から取り出した合計（AとB、手入力も入れます）
    piggyBankWithdrawalAll: countedMonths(year, settings).reduce((t, ym) => t + piggyBankWithdrawals(data.piggyBankRecords, ym), 0),
    savingBalanceAtEnd: savingBalance(data.savingRecords, { until: endOfYear }),
    piggyBankBalanceAtEnd: piggyBankBalance(data.piggyBankRecords, endOfYear),
  };
  result.balance = result.income - result.expense;
  result.balanceAfterSaving = result.balance - result.savingDeposit;
  result.totalSavingsAtEnd = result.savingBalanceAtEnd + result.piggyBankBalanceAtEnd;
  return result;
}

// ---------- カテゴリー別 ----------

// カテゴリーを見分けるための文字（グラフの色やカテゴリー選択でも同じものを使います）
export function categoryKey(id, savedName) {
  return id ? id : `name:${savedName}`;
}

function groupByCategory(items, categories) {
  const totals = new Map();
  for (const item of items) {
    const key = categoryKey(item.categoryID, item.categoryName);
    const total = totals.get(key) || { id: key, name: categoryName(item.categoryID, item.categoryName, categories), amount: 0 };
    total.amount += item.amount;
    totals.set(key, total);
  }
  // 多い順（同じ金額なら名前の順）
  return [...totals.values()].sort((a, b) => (b.amount - a.amount) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

const inMonths = (date, months) => months.some((ym) => ym.contains(toDate(date)));

// 収入（または支出）のカテゴリー別の合計（多い順）
export function moneyCategoryTotals(records, kind, months, categories) {
  return groupByCategory(records.filter((r) => r.kind === kind && inMonths(r.date, months)), categories);
}

// 積立のカテゴリー別の合計（積み立てた金額。多い順）
export function savingCategoryTotals(records, months, categories) {
  return groupByCategory(records.filter((r) => r.flow === 'deposit' && !r.isOpening && inMonths(r.date, months)), categories);
}

// 「96％」（合計の中の割合。四捨五入）
export function percentText(amount, total) {
  if (total <= 0) return '';
  return `${Math.round((amount / total) * 100)}％`;
}

// ---------- グラフ ----------

// 支出の記録が、指定したカテゴリーのものかどうか（key が null なら、すべての支出）
function isExpenseMatching(record, key) {
  if (record.kind !== 'expense') return false;
  if (key === null) return true;
  return categoryKey(record.categoryID, record.categoryName) === key;
}

// その月の、日ごとの支出の累計（折れ線グラフ用）。今月なら今日まで、それ以外の月は月末までです。
export function dailyCumulativeExpense(records, yearMonth, key = null, today = new Date()) {
  const days = yearMonth.dayCount;
  const lastDay = yearMonth.contains(today) ? today.getDate() : days;
  const perDay = new Array(days + 1).fill(0);
  for (const r of records) {
    const d = toDate(r.date);
    if (yearMonth.contains(d) && isExpenseMatching(r, key)) perDay[d.getDate()] += r.amount;
  }
  let running = 0;
  const points = [];
  for (let day = 1; day <= Math.max(lastDay, 1); day++) {
    running += perDay[day];
    points.push({ x: day, value: running });
  }
  return points;
}

// その年の、毎月の支出額（折れ線グラフ用）。through より先の月は出しません。
export function monthlyExpenseSeries(records, year, settings, through, key = null) {
  return countedMonths(year, settings)
    .filter((ym) => ym.id <= through.id)
    .map((ym) => ({
      x: ym.month,
      value: records.filter((r) => ym.contains(toDate(r.date)) && isExpenseMatching(r, key)).reduce((t, r) => t + r.amount, 0),
    }));
}
