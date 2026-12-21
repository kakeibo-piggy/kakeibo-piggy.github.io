// 「記録」タブ：月ごとの収入・支出の一覧

import { h, icon, setChildren } from '../dom.js';
import { YearMonth, maxYearMonth } from '../yearmonth.js';
import { startMonth } from '../state.js';
import { loadMoneyRecords } from '../records.js';
import { loadCategories } from '../categories.js';
import { loadCards } from '../cards.js';
import { categoryName, cardName, moneyTotal, toDate, dayTitle, dateInputValue } from '../calculator.js';
import { monthSwitcher, amountText, dot, actionBar } from '../components.js';
import { openRecordEditor } from './recordEdit.js';

// 画面を移っても、見ていた月を覚えておきます
let selectedMonth = null;

export function recordsRoute() {
  return { title: '記録', view: renderRecords() };
}

function renderRecords() {
  const container = h('div');

  async function refresh() {
    const [records, categories, cards] = await Promise.all([loadMoneyRecords(), loadCategories(), loadCards()]);
    const start = startMonth();

    // 切り替えられるいちばん先の月（今月か、いちばん新しい記録の月）
    let last = maxYearMonth(start, YearMonth.current());
    for (const record of records) last = maxYearMonth(last, YearMonth.fromDate(toDate(record.date)));

    if (!selectedMonth) selectedMonth = maxYearMonth(start, YearMonth.current());
    if (selectedMonth.id < start.id) selectedMonth = start;
    if (selectedMonth.id > last.id) selectedMonth = last;
    const month = selectedMonth;

    const monthRecords = records.filter((r) => month.contains(toDate(r.date)));

    // 日付ごとにまとめます（新しい日が上。同じ日の中は、あとで入れたものが上）
    const groups = new Map();
    for (const record of monthRecords) {
      const key = dateInputValue(record.date);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(record);
    }
    const days = [...groups.keys()].sort().reverse().map((key) => ({
      key,
      records: groups.get(key).sort((a, b) => (b.createdAt > a.createdAt ? 1 : b.createdAt < a.createdAt ? -1 : 0)),
    }));

    const open = async (record) => {
      // 新しく入力するときの最初の日付（今月なら今日、ほかの月ならその月の1日）
      const defaultDate = month.contains(new Date()) ? new Date() : month.firstDay;
      const changed = await openRecordEditor({ record, defaultDate, categories, cards });
      if (changed) refresh();
    };

    const row = (record) => {
      const isCard = record.kind === 'expense' && record.paymentMethod === 'card';
      return h('button', { type: 'button', class: 'row', onclick: () => open(record) },
        h('span', { class: 'record-row grow' },
          dot(record.kind === 'income' ? 'income' : 'expense'),
          h('span', { class: 'grow' },
            h('span', { class: 'title block', text: categoryName(record.categoryID, record.categoryName, categories) }),
            isCard
              ? h('span', { class: 'card-label' }, icon('card'),
                h('span', { class: 'clamp-2', text: cardName(record.cardID, record.cardName, cards) }))
              : null,
            record.memo ? h('span', { class: 'subtitle block clamp-2', text: record.memo }) : null),
          amountText(record.amount, {
            color: record.kind === 'income' ? 'income' : 'expense',
            prefix: record.kind === 'income' ? '+' : '−',
          })));
    };

    setChildren(container, monthSwitcher(month, start, last, (ym) => { selectedMonth = ym; refresh(); }),
      h('div', { class: 'totals' },
        totalCard('収入', moneyTotal(monthRecords, 'income', month), 'income'),
        totalCard('支出', moneyTotal(monthRecords, 'expense', month), 'expense')),
      days.length === 0
        ? h('div', { class: 'group mt' },
          h('p', { class: 'empty', text: 'この月の記録はまだありません。\n下の「＋ 記録する」から入力してください。' }))
        : days.map((day) => [
          h('h2', { class: 'section-title', text: dayTitle(day.records[0].date) }),
          h('div', { class: 'group adaptive' }, day.records.map(row)),
        ]),
      days.length > 0 ? h('p', { class: 'section-note', text: '記録を押すと、直したり削除したりできます。' }) : null,
      actionBar(h('button', { type: 'button', class: 'btn btn-primary', onclick: () => open(null) },
        icon('plus'), '記録する')),);
  }

  refresh();
  return container;
}

function totalCard(title, amount, color) {
  return h('div', { class: `total-card ${color}` },
    h('div', { class: 'label' }, dot(color), h('span', { text: title })),
    h('div', { class: 'value' }, amountText(amount, { color })));
}
