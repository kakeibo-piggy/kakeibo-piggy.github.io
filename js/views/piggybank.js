// 「貯める」タブの「貯金箱」と、貯金箱のすべての履歴

import { h, icon, setChildren, showAlert } from '../dom.js';
import { YearMonth, maxYearMonth } from '../yearmonth.js';
import { state, startMonth } from '../state.js';
import { loadPiggyBankRecords } from '../piggybank.js';
import {
  piggyBankBalance, piggyBankDeposits, piggyBankWithdrawals, piggyBankBalanceSeries,
  toDate, dayTitle, fullDateText,
} from '../calculator.js';
import { monthSwitcher, amountText, dot, actionBar } from '../components.js';
import { balanceLineChart } from '../charts.js';
import { openPiggyWithdrawEditor } from './piggyEdit.js';

// 画面を移っても、見ていた月を覚えておきます
let piggyMonth = null;

// 新しい順（日付が同じなら、あとで入れたものが上）
function newestFirst(a, b) {
  const d = toDate(b.date) - toDate(a.date);
  if (d !== 0) return d;
  return b.createdAt > a.createdAt ? 1 : b.createdAt < a.createdAt ? -1 : 0;
}

// 貯金箱の記録の1行
function piggyRow(record, { showsYear = false, onClick = null }) {
  const isDeposit = record.flow === 'deposit';
  const dateText = showsYear ? fullDateText(record.date) : dayTitle(record.date);
  const inside = h('span', { class: 'record-row grow' },
    h('span', { class: `flow-icon ${isDeposit ? 'deposit-piggy' : 'withdrawal'}` },
      icon(isDeposit ? 'down' : 'up')),
    h('span', { class: 'grow' },
      h('span', { class: 'title block', text: isDeposit ? '入れた' : '取り出した' }),
      h('span', { class: 'subtitle block clamp-2', text: dateText + (record.memo ? `　${record.memo}` : '') })),
    amountText(record.amount, { color: isDeposit ? 'piggy' : 'muted', prefix: isDeposit ? '+' : '−' }));
  return onClick
    ? h('button', { type: 'button', class: 'row', onclick: onClick }, inside)
    : h('div', { class: 'row' }, inside);
}

// 名前と金額の1行
function summaryRow(title, amount, dotColor, textColor) {
  return h('div', { class: 'row' },
    h('div', { class: 'amount-row grow' },
      h('span', { class: 'name' }, dot(dotColor), h('span', { text: title })),
      amountText(amount, { color: textColor })));
}

export function renderPiggyBank() {
  const container = h('div', { class: 'adaptive' });

  async function refresh() {
    const records = await loadPiggyBankRecords();
    const start = startMonth();
    let last = maxYearMonth(start, YearMonth.current());
    for (const r of records) last = maxYearMonth(last, YearMonth.fromDate(toDate(r.date)));
    if (!piggyMonth) piggyMonth = maxYearMonth(start, YearMonth.current());
    if (piggyMonth.id < start.id) piggyMonth = start;
    if (piggyMonth.id > last.id) piggyMonth = last;
    const month = piggyMonth;

    const monthRecords = records.filter((r) => month.contains(toDate(r.date))).sort(newestFirst);
    const defaultDate = month.contains(new Date()) ? new Date() : month.firstDay;

    // 取り出しの記録は直せます。入れた記録は、振り分けから取り消します
    const open = async (record) => {
      if (record && record.flow === 'deposit') {
        await showAlert({
          title: '振り分けから入れた記録です',
          message: 'この記録は、余ったお金の振り分けで貯金箱に入れたものです。取り消すときは、ホームで、その月の「振り分けを見る・取り消す」から行ってください。',
        });
        return;
      }
      const changed = await openPiggyWithdrawEditor({ record, defaultDate: record ? record.date : defaultDate, records });
      if (changed) refresh();
    };

    setChildren(container,
      h('div', { class: 'group' },
        h('div', { class: 'hero' },
          h('div', { class: 'label', text: '貯金箱の残高' }),
          amountText(piggyBankBalance(records), { color: 'piggy' }))),
      h('p', { class: 'section-note', text: '貯金箱に入れるときは、ホームの「余ったお金を振り分ける」から行います。' }),

      h('div', { class: 'group mt' },
        h('div', { class: 'row' }, h('div', { class: 'grow' },
          monthSwitcher(month, start, last, (ym) => { piggyMonth = ym; refresh(); }))),
        summaryRow('この月に入れた金額', piggyBankDeposits(records, month), 'piggy', 'piggy'),
        summaryRow('この月に取り出した金額', piggyBankWithdrawals(records, month), 'withdrawal', 'muted')),

      h('h2', { class: 'section-title', text: `${month.year}年の貯金箱の残高の推移` }),
      h('div', { class: 'group' }, h('div', { class: 'row' }, h('div', { class: 'grow' },
        balanceLineChart(piggyBankBalanceSeries(records, month.year, state.settings, last), 'piggy',
          `${month.year}年の貯金箱の残高の推移`)))),

      h('h2', { class: 'section-title', text: `${month.displayName}の履歴` }),
      h('div', { class: 'group' },
        monthRecords.length === 0
          ? h('p', { class: 'empty', text: 'この月の貯金箱の記録はまだありません。' })
          : monthRecords.map((r) => piggyRow(r, { onClick: () => open(r) })),
        h('a', { class: 'row', href: '#save/piggy-history' },
          h('span', { class: 'row-icon' }, icon('history')),
          h('span', { class: 'grow', text: 'すべての履歴を見る' }),
          icon('chevron'))),
      monthRecords.length > 0 ? h('p', { class: 'section-note', text: '取り出した記録を押すと、直したり削除したりできます。' }) : null,

      actionBar(h('button', { type: 'button', class: 'btn btn-primary', text: '取り出す', onclick: () => open(null) })),
    );
  }

  refresh();
  return container;
}

// 貯金箱のすべての履歴（新しい順）
export function piggyHistoryRoute() {
  const container = h('div', { class: 'adaptive' });
  (async () => {
    const records = (await loadPiggyBankRecords()).sort(newestFirst);
    setChildren(container,
      h('div', { class: 'group' },
        h('div', { class: 'row' },
          h('div', { class: 'amount-row grow' },
            h('span', { class: 'name', text: '貯金箱の残高' }),
            amountText(piggyBankBalance(records), { color: 'piggy' })))),
      h('h2', { class: 'section-title', text: '入れた・取り出した履歴' }),
      h('div', { class: 'group' },
        records.length === 0
          ? h('p', { class: 'empty', text: 'まだ記録がありません。' })
          : records.map((r) => piggyRow(r, { showsYear: true }))),
    );
  })();
  return { title: '貯金箱の履歴', back: '#save', view: container };
}
