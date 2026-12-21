// 「グラフ」タブ（iPhone版の ChartsView と同じ内容です）
// ・カテゴリー別の支出割合（円グラフ）
// ・収入・支出・積立・貯金箱の比較（棒グラフ）
// ・支出の推移（折れ線グラフ。すべての支出か、カテゴリー1つ）
// ・貯金箱の残高の推移（折れ線グラフ）

import { h, setChildren, segmented } from '../dom.js';
import { YearMonth, maxYearMonth } from '../yearmonth.js';
import { state, startMonth } from '../state.js';
import { yen } from '../money.js';
import { loadMoneyRecords } from '../records.js';
import { loadSavingRecords } from '../savings.js';
import { loadPiggyBankRecords } from '../piggybank.js';
import { loadAllocations } from '../allocations.js';
import { loadCategories } from '../categories.js';
import {
  monthSummary, yearSummary, countedMonths, moneyCategoryTotals, percentText, piggyBankDeposits,
  piggyBankBalanceSeries, dailyCumulativeExpense, monthlyExpenseSeries, toDate,
} from '../calculator.js';
import { monthSwitcher, yearSwitcher } from '../components.js';
import { pieChart, barChart, lineChart, balanceLineChart } from '../charts.js';

// 画面を移っても、選んでいたものを覚えておきます
let mode = 'month';
let chartMonth = null;
let chartYear = null;
let lineKey = null;   // null なら「すべての支出」

const SERIES = [
  { name: '収入', color: 'income' },
  { name: '支出', color: 'expense' },
  { name: '積立', color: 'saving' },
  { name: '貯金箱', color: 'piggy' },
];

export function chartsRoute() {
  const container = h('div');
  const body = h('div', { class: 'adaptive' });

  async function refresh() {
    const [moneyRecords, savingRecords, piggyBankRecords, allocations, categories] = await Promise.all([
      loadMoneyRecords(), loadSavingRecords(), loadPiggyBankRecords(), loadAllocations(), loadCategories(),
    ]);
    const data = { moneyRecords, savingRecords, piggyBankRecords, allocations };
    const settings = state.settings;
    const start = startMonth();

    // 切り替えられるいちばん先の月（今月か、いちばん新しい収入・支出の記録の月）
    let last = maxYearMonth(start, YearMonth.current());
    for (const r of moneyRecords) last = maxYearMonth(last, YearMonth.fromDate(toDate(r.date)));
    // 貯金箱のグラフは、貯金箱の記録の日付も見ます
    let piggyLast = last;
    for (const r of piggyBankRecords) piggyLast = maxYearMonth(piggyLast, YearMonth.fromDate(toDate(r.date)));

    if (!chartMonth) chartMonth = maxYearMonth(start, YearMonth.current());
    if (chartMonth.id < start.id) chartMonth = start;
    if (chartMonth.id > last.id) chartMonth = last;
    if (!chartYear) chartYear = chartMonth.year;
    chartYear = Math.min(Math.max(chartYear, settings.startYear), last.year);

    const isMonth = mode === 'month';
    const months = isMonth ? [chartMonth] : countedMonths(chartYear, settings);
    const periodTitle = isMonth ? chartMonth.displayName : `${chartYear}年`;

    // 支出カテゴリーの色（カテゴリー管理の並び順で、上から8番目まで）
    const expenseCategories = categories.filter((c) => c.kind === 'expense').sort((a, b) => a.sortOrder - b.sortOrder);
    const colorOf = (key) => {
      const index = expenseCategories.findIndex((c) => c.id === key);
      return index >= 0 && index < 8 ? `cat${index + 1}` : 'other';
    };

    // ---- 円グラフ ----
    const expenseTotals = moneyCategoryTotals(moneyRecords, 'expense', months, categories);
    const colored = [];
    let otherAmount = 0;
    for (const total of expenseTotals.filter((t) => t.amount > 0)) {
      const color = colorOf(total.id);
      if (color === 'other') otherAmount += total.amount;
      else colored.push({ id: total.id, name: total.name, amount: total.amount, color });
    }
    colored.sort((a, b) => Number(a.color.slice(3)) - Number(b.color.slice(3)));
    const slices = otherAmount > 0 ? [...colored, { id: 'other', name: 'その他', amount: otherAmount, color: 'other' }] : colored;

    // ---- 棒グラフ ----
    let groups;
    if (isMonth) {
      const summary = monthSummary(chartMonth, settings, data);
      const values = [summary.income, summary.expense, summary.savingDeposit, piggyBankDeposits(piggyBankRecords, chartMonth)];
      groups = SERIES.map((s, i) => ({ label: s.name, values: [values[i]], seriesIndex: i }));
    } else {
      groups = yearSummary(chartYear, settings, data).months.map((row) => ({
        label: `${row.yearMonth.month}月`,
        values: [row.summary.income, row.summary.expense, row.summary.savingDeposit, piggyBankDeposits(piggyBankRecords, row.yearMonth)],
      }));
    }
    const hasBarData = groups.some((g) => g.values.some((v) => v > 0));

    // ---- 支出の折れ線グラフ ----
    // 選んでいたカテゴリーがこの期間にないときは「すべての支出」にもどします
    if (lineKey && !expenseTotals.some((t) => t.id === lineKey)) lineKey = null;
    const linePoints = isMonth
      ? dailyCumulativeExpense(moneyRecords, chartMonth, lineKey)
      : monthlyExpenseSeries(moneyRecords, chartYear, settings, last, lineKey);
    const lineColor = lineKey ? colorOf(lineKey) : 'expense';
    const unit = isMonth ? '日' : '月';
    const lineTitle = isMonth ? `${periodTitle}の支出の推移（その日までの合計）` : `${periodTitle}の毎月の支出の推移`;

    let categorySelect = null;
    if (expenseTotals.length > 0) {
      categorySelect = h('select', { class: 'field-select chart-select', 'aria-label': 'カテゴリー' },
        h('option', { value: '', text: 'すべての支出', selected: lineKey === null }),
        expenseTotals.map((t) => h('option', { value: t.id, text: t.name, selected: t.id === lineKey })));
      categorySelect.addEventListener('change', () => { lineKey = categorySelect.value || null; refresh(); });
    }

    // ---- 貯金箱の折れ線グラフ（月間のときは、その月がある年） ----
    const piggyYear = isMonth ? chartMonth.year : chartYear;

    const empty = (text) => h('p', { class: 'empty', text });
    const section = (title, ...content) => [
      h('h2', { class: 'section-title', text: title }),
      h('div', { class: 'group' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, content))),
    ];

    setChildren(body,
      h('div', { class: 'group' },
        h('div', { class: 'row' }, h('div', { class: 'grow' },
          isMonth
            ? monthSwitcher(chartMonth, start, last, (ym) => { chartMonth = ym; refresh(); })
            : yearSwitcher(chartYear, settings.startYear, last.year, (y) => { chartYear = y; refresh(); })))),

      section(`${periodTitle}のカテゴリー別の支出割合`,
        slices.length === 0
          ? empty('まだ支出の記録がありません。')
          : pieChart({ slices, title: `${periodTitle}のカテゴリー別の支出割合`, percent: percentText })),

      section(`${periodTitle}の収入・支出・積立・貯金箱の比較`,
        hasBarData
          ? barChart({
            groups, series: SERIES, showValues: isMonth,
            title: `${periodTitle}の収入・支出・積立・貯金箱の比較`,
            axisLabel: (g) => (isMonth ? g.label : g.label.replace('月', '')),
          })
          : empty('まだ記録がありません。')),

      section(lineTitle,
        categorySelect,
        linePoints.some((p) => p.value > 0)
          ? lineChart({
            points: linePoints,
            xDomain: [1, isMonth ? chartMonth.dayCount : 12],
            xTicks: isMonth ? [1, 8, 15, 22, 29].filter((d) => d <= chartMonth.dayCount) : [1, 3, 5, 7, 9, 11],
            xLabel: (x) => `${x}${unit}`,
            color: lineColor,
            title: lineTitle,
            showDots: false,
            height: 220,
            defaultText: `グラフを指でなぞると、その${isMonth ? '日までの合計' : '月の金額'}が出ます。`,
            readout: (p) => `${p.x}${unit}：${yen(p.value)}`,
          })
          : empty('まだ支出の記録がありません。')),

      section(`${piggyYear}年の貯金箱の残高の推移（毎月末）`,
        balanceLineChart(piggyBankBalanceSeries(piggyBankRecords, piggyYear, settings, piggyLast), 'piggy',
          `${piggyYear}年の貯金箱の残高の推移`)),
    );
  }

  const draw = () => {
    setChildren(container,
      h('div', { class: 'top-segment' },
        segmented('月間・年間', [{ value: 'month', label: '月間' }, { value: 'year', label: '年間' }], mode, (value) => {
          mode = value;
          if (mode === 'year' && chartMonth) chartYear = chartMonth.year;
          draw();
        })),
      body);
    refresh();
  };
  draw();
  return { title: 'グラフ', view: container };
}
