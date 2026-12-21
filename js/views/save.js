// 「貯める」タブ：積立・貯金箱・資産

import { h, icon, setChildren, segmented } from '../dom.js';
import { YearMonth, maxYearMonth } from '../yearmonth.js';
import { state, startMonth } from '../state.js';
import { loadSavingRecords } from '../savings.js';
import { loadCategories } from '../categories.js';
import {
  savingBalance, savingDeposits, savingWithdrawals, savingDepositsInYear, savingBalanceSeries,
  categoryName, toDate, dayTitle, fullDayTitle,
} from '../calculator.js';
import { monthSwitcher, yearSwitcher, amountText, dot, actionBar } from '../components.js';
import { balanceLineChart } from '../charts.js';
import { renderPiggyBank, piggyHistoryRoute } from './piggybank.js';
import { renderAssets, assetDetailRoute } from './assets.js';
import { cardPaymentsRoute } from './cardPayments.js';
import { transfersRoute } from './transfers.js';
import { assetChartsRoute } from './assetCharts.js';
import { openSavingEditor } from './savingEdit.js';

// 画面を移っても、選んでいたものを覚えておきます
let section = 'saving';
let savingMonth = null;
const detailYears = new Map();

export function saveRoute(path) {
  if (path[0] === 'piggy-history') {
    section = 'piggy';
    return piggyHistoryRoute();
  }
  if (path[0] === 'transfers') {
    section = 'assets';
    return transfersRoute();
  }
  if (path[0] === 'asset-charts') {
    section = 'assets';
    return assetChartsRoute();
  }
  if (path[0] === 'cards') {
    section = 'assets';
    return cardPaymentsRoute('#save');
  }
  if (path[0] === 'asset' && path[1]) {
    section = 'assets';
    return assetDetailRoute(path[1]);
  }
  if (path[0] === 'saving' && path[1]) {
    return savingCategoryRoute(path[1]);
  }
  const container = h('div');
  const draw = () => {
    setChildren(container,
      h('div', { class: 'top-segment split' },
        segmented('貯める', [{ value: 'saving', label: '積立' }, { value: 'piggy', label: '貯金箱' }, { value: 'assets', label: '資産' }], section, (value) => {
          section = value;
          draw();
        })),
      section === 'saving' ? renderSavings() : section === 'piggy' ? renderPiggyBank() : renderAssets());
  };
  draw();
  return { title: '貯める', view: container };
}

// 積立カテゴリー（削除していないもの＋削除したけれど残高があるもの）
function savingCategories(categories, records) {
  return categories
    .filter((c) => c.kind === 'saving' && (!c.isArchived || savingBalance(records, { categoryID: c.id }) !== 0))
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

// 切り替えられるいちばん先の月（今月か、いちばん新しい記録の月）
function lastMonthOf(records) {
  let last = maxYearMonth(startMonth(), YearMonth.current());
  for (const r of records) last = maxYearMonth(last, YearMonth.fromDate(toDate(r.date)));
  return last;
}

// 新しい順（日付が同じなら、あとで入れたものが上）
function newestFirst(a, b) {
  const d = toDate(b.date) - toDate(a.date);
  if (d !== 0) return d;
  return b.createdAt > a.createdAt ? 1 : b.createdAt < a.createdAt ? -1 : 0;
}

// 名前と金額の1行
function summaryRow(title, amount, dotColor, textColor) {
  return h('div', { class: 'row' },
    h('div', { class: 'amount-row grow' },
      h('span', { class: 'name' }, dot(dotColor), h('span', { text: title })),
      amountText(amount, { color: textColor })));
}

// 積立の記録の1行
export function savingRow(record, name, { showsYear = false, onClick }) {
  const isDeposit = record.flow === 'deposit';
  const dateText = showsYear ? fullDayTitle(record.date) : dayTitle(record.date);
  return h('button', { type: 'button', class: 'row', onclick: onClick },
    h('span', { class: 'record-row grow' },
      h('span', { class: `flow-icon ${isDeposit ? 'deposit-saving' : 'withdrawal'}` },
        icon(isDeposit ? 'down' : 'up', isDeposit ? '積み立て' : '取り出し')),
      h('span', { class: 'grow' },
        h('span', { class: 'title block', text: name }),
        h('span', { class: 'subtitle block clamp-2', text: dateText + (record.memo ? `　${record.memo}` : '') })),
      amountText(record.amount, { color: isDeposit ? 'saving' : 'muted', prefix: isDeposit ? '+' : '−' })));
}

function renderSavings() {
  const container = h('div');

  async function refresh() {
    const [records, categories] = await Promise.all([loadSavingRecords(), loadCategories()]);
    const start = startMonth();
    const last = lastMonthOf(records);
    if (!savingMonth) savingMonth = maxYearMonth(start, YearMonth.current());
    if (savingMonth.id < start.id) savingMonth = start;
    if (savingMonth.id > last.id) savingMonth = last;
    const month = savingMonth;

    const cats = savingCategories(categories, records);
    const monthRecords = records.filter((r) => month.contains(toDate(r.date))).sort(newestFirst);
    const defaultDate = month.contains(new Date()) ? new Date() : month.firstDay;

    const open = async (record, flow) => {
      const changed = await openSavingEditor({ record, flow, defaultDate: record ? record.date : defaultDate, categories, records });
      if (changed) refresh();
    };

    setChildren(container,
      h('div', { class: 'group' },
        h('div', { class: 'hero' },
          h('div', { class: 'label', text: '積立の残高' }),
          amountText(savingBalance(records), { color: 'saving' }))),

      h('div', { class: 'group mt adaptive' },
        h('div', { class: 'row' }, h('div', { class: 'grow' },
          monthSwitcher(month, start, last, (ym) => { savingMonth = ym; refresh(); }))),
        summaryRow('この月の積立', savingDeposits(records, month), 'saving', 'saving'),
        summaryRow('この月の取り出し', savingWithdrawals(records, month), 'withdrawal', 'muted'),
        summaryRow(`${month.year}年の積立合計`, savingDepositsInYear(records, month.year, state.settings), 'saving', 'saving')),

      h('h2', { class: 'section-title', text: `${month.year}年の積立残高の推移` }),
      h('div', { class: 'group' }, h('div', { class: 'row' }, h('div', { class: 'grow' },
        balanceLineChart(savingBalanceSeries(records, month.year, state.settings, last), 'saving',
          `${month.year}年の積立残高の推移`)))),

      h('h2', { class: 'section-title', text: 'カテゴリー別の残高' }),
      h('div', { class: 'group adaptive' },
        cats.length === 0
          ? h('p', { class: 'empty', text: '積立カテゴリーがまだありません。\n「設定」タブの「カテゴリー管理」で、「積立」のカテゴリーを登録してください。' })
          : cats.map((c) => h('a', { class: 'row', href: `#save/saving/${c.id}` },
            h('span', { class: 'amount-row grow' },
              h('span', { class: 'name title', text: c.isArchived ? `${c.name}（削除済み）` : c.name }),
              amountText(savingBalance(records, { categoryID: c.id }), { color: 'saving', className: 'normal' })),
            icon('chevron')))),
      cats.length > 0 ? h('p', { class: 'section-note', text: '押すと、履歴とグラフを見られます。' }) : null,

      h('h2', { class: 'section-title', text: `${month.displayName}の記録` }),
      h('div', { class: 'group adaptive' },
        monthRecords.length === 0
          ? h('p', { class: 'empty', text: 'この月の積立の記録はまだありません。' })
          : monthRecords.map((r) => savingRow(r, categoryName(r.categoryID, r.categoryName, categories), {
            onClick: () => open(r, r.flow),
          }))),
      monthRecords.length > 0 ? h('p', { class: 'section-note', text: '記録を押すと、直したり削除したりできます。' }) : null,

      actionBar(
        h('button', { type: 'button', class: 'btn btn-primary', onclick: () => open(null, 'deposit') }, icon('plus'), '積み立てる'),
        h('button', { type: 'button', class: 'btn btn-secondary', text: '取り出す', onclick: () => open(null, 'withdrawal') }),
      ),
    );
  }

  refresh();
  return container;
}

// 積立カテゴリー1つぶんの、残高・グラフ・履歴
function savingCategoryRoute(categoryID) {
  const container = h('div');
  const page = { title: '積立', back: '#save', view: container };

  async function refresh() {
    const [records, categories] = await Promise.all([loadSavingRecords(), loadCategories()]);
    const category = categories.find((c) => c.id === categoryID);
    if (!category) {
      setChildren(container, h('p', { class: 'empty', text: 'このカテゴリーは見つかりませんでした。' }));
      return;
    }
    document.querySelector('.topbar h1')?.replaceChildren(category.name);
    document.title = `${category.name} - 家計簿`;

    const last = lastMonthOf(records);
    let year = detailYears.get(categoryID) ?? Math.min(maxYearMonth(startMonth(), YearMonth.current()).year, last.year);
    year = Math.min(Math.max(year, state.settings.startYear), last.year);
    const own = records.filter((r) => r.categoryID === categoryID).sort(newestFirst);

    const open = async (record) => {
      const changed = await openSavingEditor({ record, flow: record.flow, defaultDate: record.date, categories, records });
      if (changed) refresh();
    };

    setChildren(container,
      h('div', { class: 'group' },
        h('div', { class: 'hero' },
          h('div', { class: 'label', text: '残高' }),
          amountText(savingBalance(records, { categoryID }), { color: 'saving' }))),

      h('div', { class: 'group mt' },
        h('div', { class: 'row' }, h('div', { class: 'grow' },
          yearSwitcher(year, state.settings.startYear, last.year, (y) => { detailYears.set(categoryID, y); refresh(); }))),
        h('div', { class: 'row' }, h('div', { class: 'grow' },
          balanceLineChart(savingBalanceSeries(records, year, state.settings, last, categoryID), 'saving',
            `${year}年の${category.name}の残高の推移`)))),

      h('h2', { class: 'section-title', text: '履歴（積み立て・取り出し）' }),
      h('div', { class: 'group adaptive' },
        own.length === 0
          ? h('p', { class: 'empty', text: 'まだ記録がありません。' })
          : own.map((r) => savingRow(r, category.name, { showsYear: true, onClick: () => open(r) }))),
    );
  }

  refresh();
  return page;
}
