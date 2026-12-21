// 「ホーム」タブ：月間集計と年間集計
// あわせて「カテゴリー別の集計」と「カードの引き落とし予定」の画面もここにあります。

import { h, icon, setChildren, segmented, infoText } from '../dom.js';
import { YearMonth, maxYearMonth } from '../yearmonth.js';
import { state, startMonth } from '../state.js';
import { loadMoneyRecords } from '../records.js';
import { loadSavingRecords } from '../savings.js';
import { loadPiggyBankRecords } from '../piggybank.js';
import { loadAllocations } from '../allocations.js';
import { loadCategories } from '../categories.js';
import { loadCards } from '../cards.js';
import {
  monthSummary, yearSummary, countedMonths, savingBalance, piggyBankBalance, cardUsage, cardPaymentsIn, cardPayments, cardRuleText,
  moneyCategoryTotals, savingCategoryTotals, percentText, toDate, dayTitle, fullDayTitle,
} from '../calculator.js';
import { yen } from '../money.js';
import { monthSwitcher, yearSwitcher, amountText, dot } from '../components.js';
import { openAllocation } from './allocation.js';

// 画面を移っても、見ていた月を覚えておきます
let mode = 'month';
let homeMonth = null;
let homeYear = null;

export function homeRoute(path) {
  if (path[0] === 'categories') return categoryBreakdownRoute(path[1]);
  if (path[0] === 'cards') return cardPaymentsRoute();

  const container = h('div');
  const draw = () => {
    setChildren(container,
      h('div', { class: 'top-segment' },
        segmented('月間・年間', [{ value: 'month', label: '月間' }, { value: 'year', label: '年間' }], mode, (value) => {
          mode = value;
          // 年間にしたときは、月間で見ていた月の年を出します
          if (mode === 'year' && homeMonth) homeYear = homeMonth.year;
          draw();
        })),
      mode === 'month'
        ? renderMonth()
        : renderYear((ym) => {
          // 年間の一覧で月を押したら、その月の月間画面にします
          homeMonth = ym;
          mode = 'month';
          draw();
          window.scrollTo(0, 0);
        }));
  };
  draw();
  return { title: 'ホーム', view: container };
}

// ホームで使うデータをまとめて読みます
async function loadHomeData() {
  const [moneyRecords, savingRecords, piggyBankRecords, allocations, cards, categories] = await Promise.all([
    loadMoneyRecords(), loadSavingRecords(), loadPiggyBankRecords(), loadAllocations(), loadCards(), loadCategories(),
  ]);
  return { moneyRecords, savingRecords, piggyBankRecords, allocations, cards, categories };
}

// 切り替えられるいちばん先の月（今月か、いちばん新しい記録の月）
function lastMonthOf(data) {
  let last = maxYearMonth(startMonth(), YearMonth.current());
  for (const list of [data.moneyRecords, data.savingRecords, data.piggyBankRecords]) {
    for (const r of list) last = maxYearMonth(last, YearMonth.fromDate(toDate(r.date)));
  }
  return last;
}

// 金額の1行
// color：数字の色（なければ黒）／signColored：プラスは青、マイナスは赤
function amountRow(title, amount, { dotColor = null, color = null, bold = false, signColored = false } = {}) {
  return h('div', { class: 'row' },
    h('div', { class: 'amount-row grow' },
      h('span', { class: bold ? 'name strong' : 'name' }, dotColor ? dot(dotColor) : null, h('span', { text: title })),
      amountText(amount, { color, signColored, className: bold ? '' : 'normal' })));
}

// 名前と、金額ではない文字の1行（「振り分け　まだ確定していません」など）
function textRow(title, text) {
  return h('div', { class: 'row' },
    h('div', { class: 'amount-row grow' },
      h('span', { class: 'name', text: title }),
      h('span', { class: 'muted-text', text })));
}

// 赤い注意の文
function warning(text) {
  return h('div', { class: 'group mt' },
    h('div', { class: 'row warning' }, icon('warning'), h('span', { text })));
}

function renderMonth() {
  const container = h('div', { class: 'adaptive' });

  async function refresh() {
    const data = await loadHomeData();
    const start = startMonth();
    const last = lastMonthOf(data);
    if (!homeMonth) homeMonth = maxYearMonth(start, YearMonth.current());
    if (homeMonth.id < start.id) homeMonth = start;
    if (homeMonth.id > last.id) homeMonth = last;
    const month = homeMonth;

    const summary = monthSummary(month, state.settings, data);

    // 貯金の合計（その月の末の、積立 ＋ 貯金箱）
    const endOfMonth = month.next.firstDay;
    const saving = savingBalance(data.savingRecords, { until: endOfMonth });
    const piggy = piggyBankBalance(data.piggyBankRecords, endOfMonth);

    const openSheet = async () => {
      await openAllocation(month);
      refresh();
    };

    setChildren(container,
      gettingStarted(data, refresh),
      h('div', { class: 'group' },
        h('div', { class: 'row' }, h('div', { class: 'grow' },
          monthSwitcher(month, start, last, (ym) => { homeMonth = ym; refresh(); }))),
        h('div', { class: 'hero' },
          h('div', { class: 'label', text: '残りの使えるお金' }),
          amountText(summary.remaining, { signColored: true })),
        h('div', { class: 'row' },
          h('div', { class: 'grow' },
            h('div', { class: 'amount-row' },
              h('span', { class: 'name', text: '貯金の合計（月末）' }),
              amountText(saving + piggy)),
            h('div', { class: 'subtitle-line' },
              '積立 ', amountText(saving, { color: 'saving', className: 'inline' }),
              ' ＋ 貯金箱 ', amountText(piggy, { color: 'piggy', className: 'inline' }))))),

      summary.isOverAllocated
        ? warning('振り分けた後で記録が変わり、振り分けた金額が余った金額を超えています。「余ったお金を振り分ける」から確定を取り消して、やり直してください。')
        : summary.remaining < 0
          ? warning(`今月は、使えるお金より多く使っています。（${yen(-summary.remaining)} 足りません）`)
          : null,

      h('h2', { class: 'section-title', text: '使えるお金' }),
      h('div', { class: 'group' },
        amountRow('今月の収入', summary.income, { dotColor: 'income', color: 'income' }),
        amountRow('前月からの繰越金', summary.carryIn, { color: 'income' }),
        amountRow('貯金箱からの取り出し', summary.piggyBankWithdrawal, { dotColor: 'piggy', color: 'piggy' }),
        amountRow('積立からの取り出し', summary.savingWithdrawal, { dotColor: 'saving', color: 'saving' }),
        amountRow('今月使えるお金の合計', summary.available, { color: 'income', bold: true })),

      h('h2', { class: 'section-title', text: '使ったお金・貯めたお金' }),
      h('div', { class: 'group' },
        amountRow('今月の支出', summary.expense, { dotColor: 'expense', color: 'expense' }),
        amountRow('今月の積立', summary.savingDeposit, { dotColor: 'saving', color: 'saving' })),

      h('h2', { class: 'section-title', text: '収支' }),
      h('div', { class: 'group' },
        amountRow('収支（収入 − 支出）', summary.balance, { signColored: true }),
        amountRow('積立を引いた残り（収支 − 積立）', summary.balanceAfterSaving, { signColored: true })),
      h('p', { class: 'section-note', text: '繰越金や、貯金箱・積立から取り出したお金は、収入には入りません。' }),

      h('h2', { class: 'section-title', text: '余ったお金' }),
      h('div', { class: 'group' },
        amountRow('余った金額', summary.surplus, { bold: true, signColored: true }),
        summary.isConfirmed
          ? [
            amountRow('翌月へ繰越（確定済み）', summary.allocatedCarryOver, { color: 'income' }),
            amountRow('貯金箱へ（確定済み）', summary.allocatedPiggyBank, { dotColor: 'piggy', color: 'piggy' }),
          ]
          : textRow('振り分け', 'まだ確定していません'),
        amountRow('残りの使えるお金', summary.remaining, { bold: true, signColored: true }),
        h('button', {
          type: 'button', class: 'row row-button',
          text: summary.isConfirmed ? '振り分けを見る・取り消す' : '余ったお金を振り分ける',
          onclick: openSheet,
        })),

      data.cards.length > 0 ? cardSection(month, data) : null,

      h('div', { class: 'group mt' },
        h('a', { class: 'row', href: `#home/categories/${month.year}-${month.month}` },
          h('span', { class: 'row-icon' }, icon('breakdown')),
          h('span', { class: 'grow', text: 'カテゴリー別の集計を見る' }),
          icon('chevron'))),
    );
  }

  refresh();
  return container;
}

// ---------- はじめにやること ----------
// 3つとも終わると、自動で消えます。「閉じる」で途中で消すこともできます。

const GETTING_STARTED_CLOSED_KEY = 'kakeibo.gettingStartedClosed';

function gettingStarted(data, refresh) {
  if (localStorage.getItem(GETTING_STARTED_CLOSED_KEY) === 'true') return null;
  const active = data.categories.filter((c) => !c.isArchived);
  const steps = [
    {
      // ① 収入と支出のカテゴリーを、1つずつ以上登録した
      done: active.some((c) => c.kind === 'income') && active.some((c) => c.kind === 'expense'),
      title: 'カテゴリーを登録する',
      hint: '「設定」タブ →「カテゴリー管理」で、収入と支出のカテゴリーを1つずつ以上登録します。',
    },
    {
      // ② 収入か支出を、1つ以上記録した
      done: data.moneyRecords.length > 0,
      title: '収入・支出を記録する',
      hint: '「記録」タブ →「＋ 記録する」で、収入や支出を入力します。',
    },
    {
      // ③ 余ったお金の振り分けを、1回確定した
      done: data.allocations.some((a) => a.isConfirmed),
      title: '余ったお金を振り分ける',
      hint: '月の終わりに、このホームの下にある「余ったお金を振り分ける」で、繰越と貯金箱に分けます。',
    },
  ];
  if (steps.every((step) => step.done)) return null;

  return [
    h('div', { class: 'group getting-started' },
      h('div', { class: 'row' }, h('div', { class: 'grow' },
        h('div', { class: 'gs-head' }, icon('flag'), h('span', { text: 'はじめにやること' })),
        h('ol', { class: 'gs-steps' },
          steps.map((step, i) => h('li', { class: step.done ? 'done' : '' },
            h('span', { class: 'gs-mark' }, icon(step.done ? 'check' : 'circle', step.done ? '終わりました' : 'まだです')),
            h('span', { class: 'grow' },
              h('span', { class: 'block gs-title', text: `${i + 1}. ${step.title}` }),
              step.done ? null : h('span', { class: 'block small-text', text: step.hint }))))),
        h('div', { class: 'gs-close' },
          h('button', {
            type: 'button', class: 'text-button', text: '閉じる',
            onclick: () => { localStorage.setItem(GETTING_STARTED_CLOSED_KEY, 'true'); refresh(); },
          }))))),
    h('p', { class: 'section-note', text: '3つとも終わると、このお知らせは自動で消えます。' }),
    h('div', { class: 'mt' }),
  ];
}

// ---------- 年間 ----------

function renderYear(onSelectMonth) {
  const container = h('div', { class: 'adaptive' });

  async function refresh() {
    const data = await loadHomeData();
    const maxYear = lastMonthOf(data).year;
    if (!homeYear) homeYear = maxYearMonth(startMonth(), YearMonth.current()).year;
    homeYear = Math.min(Math.max(homeYear, state.settings.startYear), maxYear);
    const year = homeYear;
    const summary = yearSummary(year, state.settings, data);
    const first = summary.months[0];
    const last = summary.months[summary.months.length - 1];

    const smallAmount = (label, amount, color) => h('span', { class: 'small-amount' },
      dot(color), h('span', { text: label }), amountText(amount, { color, className: 'inline' }));

    setChildren(container,
      h('div', { class: 'group' },
        h('div', { class: 'row' }, h('div', { class: 'grow' },
          yearSwitcher(year, state.settings.startYear, maxYear, (y) => { homeYear = y; refresh(); }))),
        first
          ? h('div', { class: 'row center-note', text: `集計する月：${first.yearMonth.month}月〜${last.yearMonth.month}月` })
          : null),

      h('h2', { class: 'section-title', text: `${year}年の集計` }),
      h('div', { class: 'group' },
        amountRow('年間の収入', summary.income, { dotColor: 'income', color: 'income' }),
        amountRow('年間の支出', summary.expense, { dotColor: 'expense', color: 'expense' }),
        amountRow('年間の積立', summary.savingDeposit, { dotColor: 'saving', color: 'saving' }),
        amountRow('収支（収入 − 支出）', summary.balance, { bold: true, signColored: true }),
        amountRow('積立を引いた残り（収支 − 積立）', summary.balanceAfterSaving, { bold: true, signColored: true })),
      h('p', { class: 'section-note', text: '年間の収入は、実際に入った収入だけの合計です。繰越金や、貯金箱・積立から取り出したお金は入りません。' }),

      h('h2', { class: 'section-title', text: '参考' }),
      h('div', { class: 'group' },
        amountRow('積立から取り出した合計', summary.savingWithdrawal, { dotColor: 'saving', color: 'saving' }),
        amountRow('貯金箱に入れた合計', summary.piggyBankDeposit, { dotColor: 'piggy', color: 'piggy' }),
        amountRow('貯金箱から取り出した合計', summary.piggyBankWithdrawal, { dotColor: 'piggy', color: 'piggy' }),
        amountRow('年末の積立残高', summary.savingBalanceAtEnd, { dotColor: 'saving', color: 'saving' }),
        amountRow('年末の貯金箱の残高', summary.piggyBankBalanceAtEnd, { dotColor: 'piggy', color: 'piggy' }),
        amountRow('年末の貯金の合計（積立＋貯金箱）', summary.totalSavingsAtEnd, { bold: true })),

      h('h2', { class: 'section-title', text: '月ごとの一覧' }),
      h('div', { class: 'group' },
        summary.months.map((row) => h('button', { type: 'button', class: 'row', onclick: () => onSelectMonth(row.yearMonth) },
          h('span', { class: 'grow' },
            h('span', { class: 'amount-row' },
              h('span', { class: 'name strong month-name', text: `${row.yearMonth.month}月` }),
              amountText(row.summary.balance, { signColored: true, prefix: '収支 ', className: 'normal' })),
            h('span', { class: 'small-amounts' },
              smallAmount('収入', row.summary.income, 'income'),
              smallAmount('支出', row.summary.expense, 'expense'),
              smallAmount('積立', row.summary.savingDeposit, 'saving'))),
          icon('chevron')))),
      h('p', { class: 'section-note', text: '月を押すと、その月の「月間」の画面を見られます。' }),

      h('div', { class: 'group mt' },
        h('a', { class: 'row', href: `#home/categories/${year}` },
          h('span', { class: 'row-icon' }, icon('breakdown')),
          h('span', { class: 'grow', text: 'カテゴリー別の集計を見る' }),
          icon('chevron'))),
    );
  }

  refresh();
  return container;
}

// カード（その月の利用額と、その月の引き落とし予定）
function cardSection(month, data) {
  const usage = cardUsage(data.moneyRecords, data.cards, month);
  const usageTotal = usage.reduce((t, item) => t + item.amount, 0);
  const payments = cardPaymentsIn(data.moneyRecords, data.cards, month);

  return [
    h('h2', { class: 'section-title', text: 'カード' }),
    h('div', { class: 'group' },
      amountRow('この月のカード利用額', usageTotal, { color: 'expense', bold: true }),
      usage.map((item) => h('div', { class: 'row small-row' },
        h('div', { class: 'amount-row grow' },
          h('span', { class: 'name muted-text' }, icon('card'), h('span', { text: item.name })),
          amountText(item.amount, { color: 'expense', className: 'normal' })))),
      payments.length === 0
        ? textRow('この月の引き落とし予定', 'ありません')
        : [
          h('div', { class: 'row', text: 'この月の引き落とし予定' }),
          payments.map((p) => h('div', { class: 'row' },
            h('div', { class: 'amount-row grow' },
              h('span', { class: 'name' },
                h('span', {},
                  h('span', { class: 'block', text: p.cardName }),
                  h('span', { class: 'subtitle block', text: `${dayTitle(p.date)}引き落とし` }))),
              amountText(p.amount, { color: 'expense', className: 'normal' })))),
        ],
      h('a', { class: 'row', href: '#home/cards' },
        h('span', { class: 'row-icon' }, icon('calendar')),
        h('span', { class: 'grow', text: 'カードの引き落とし予定を見る' }),
        icon('chevron'))),
    h('p', { class: 'section-note', text: '引き落とし予定は表示するだけです。カードで買ったお金は、買った日の月の支出に入っています。' }),
  ];
}

// ---------- カテゴリー別の集計 ----------
// 「2026-12」なら その月、「2026」なら その年（年間の画面から使います）

function categoryBreakdownRoute(key = '') {
  const [year, month] = key.split('-').map(Number);
  let title;
  let months;
  if (year && month) {
    const ym = new YearMonth(year, month);
    title = ym.displayName;
    months = [ym];
  } else if (year) {
    title = `${year}年`;
    months = countedMonths(year, state.settings);
  } else {
    const ym = homeMonth || YearMonth.current();
    title = ym.displayName;
    months = [ym];
  }

  const container = h('div', { class: 'adaptive' });
  (async () => {
    const [moneyRecords, savingRecords, categories] = await Promise.all([loadMoneyRecords(), loadSavingRecords(), loadCategories()]);
    setChildren(container,
      h('div', { class: 'group' }, h('div', { class: 'row' },
        infoText('％は、収入・支出・積立それぞれの合計の中で、そのカテゴリーがしめる割合です。'))),
      breakdownSection('収入', moneyCategoryTotals(moneyRecords, 'income', months, categories), 'income'),
      breakdownSection('支出', moneyCategoryTotals(moneyRecords, 'expense', months, categories), 'expense'),
      breakdownSection('積立', savingCategoryTotals(savingRecords, months, categories), 'saving'),
    );
  })();
  return { title: `${title}のカテゴリー別`, back: '#home', view: container };
}

function breakdownSection(title, totals, color) {
  const sum = totals.reduce((t, item) => t + item.amount, 0);
  return [
    h('div', { class: 'section-head amount-row' },
      h('span', { class: 'name' }, dot(color), h('span', { text: title })),
      h('span', { class: 'sum' }, '合計 ', amountText(sum, { color, className: 'inline' }))),
    h('div', { class: 'group' },
      totals.length === 0
        ? h('p', { class: 'empty', text: '記録がありません。' })
        : totals.map((item) => h('div', { class: 'row' },
          h('div', { class: 'amount-row grow' },
            h('span', { class: 'name title', text: item.name }),
            h('span', { class: 'amount-with-percent' },
              amountText(item.amount, { color, className: 'normal' }),
              h('span', { class: 'percent', text: percentText(item.amount, sum) })))))),
  ];
}

// ---------- カードの引き落とし予定 ----------

function cardPaymentsRoute() {
  const container = h('div', { class: 'adaptive' });
  (async () => {
    const [moneyRecords, cards] = await Promise.all([loadMoneyRecords(), loadCards()]);
    const payments = cardPayments(moneyRecords, cards);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    // 削除していないカード＋削除したけれど記録があるカード
    const cardsToShow = cards
      .filter((card) => !card.isArchived || payments.some((p) => p.cardID === card.id))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const paymentRow = (p, muted) => h('div', { class: muted ? 'row muted-row' : 'row' },
      h('div', { class: 'amount-row grow' },
        h('span', { class: 'name' },
          h('span', {},
            h('span', { class: 'title block', text: fullDayTitle(p.date) }),
            h('span', { class: 'subtitle block', text: `${p.recordCount}件の買い物` }))),
        amountText(p.amount, { color: muted ? 'muted' : 'expense', className: 'normal' })));

    setChildren(container,
      h('div', { class: 'group' }, h('div', { class: 'row' },
        infoText('引き落とし予定は、表示するだけです。お金は、買った日の月の支出に入っています。'))),
      cardsToShow.length === 0
        ? h('div', { class: 'group mt' },
          h('p', { class: 'empty', text: 'カードがまだありません。「設定」タブの「カード管理」で登録してください。' }))
        : null,
      cardsToShow.map((card) => {
        const list = payments.filter((p) => p.cardID === card.id);
        const upcoming = list.filter((p) => p.date >= today);
        const past = list.filter((p) => p.date < today).reverse();
        return [
          h('div', { class: 'section-head' },
            h('span', { class: 'block', text: card.isArchived ? `${card.name}（削除済み）` : card.name }),
            h('span', { class: 'block rule', text: cardRuleText(card) })),
          h('div', { class: 'group' },
            list.length === 0 ? h('p', { class: 'empty', text: 'まだ記録がありません。' }) : null,
            upcoming.length > 0
              ? [h('div', { class: 'row list-label', text: 'これからの引き落とし予定' }), upcoming.map((p) => paymentRow(p, false))]
              : null,
            past.length > 0
              ? [h('div', { class: 'row list-label', text: '過去の引き落とし' }), past.map((p) => paymentRow(p, true))]
              : null),
        ];
      }),
    );
  })();
  return { title: 'カードの引き落とし予定', back: '#home', view: container };
}
