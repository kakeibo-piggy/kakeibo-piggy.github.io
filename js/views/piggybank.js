// 「貯める」タブの「貯金箱」と、貯金箱のすべての履歴
// いちばん上で、貯金箱Aと貯金箱Bを切り替えます（iPhone版と同じです）。

import { h, icon, setChildren, showAlert, segmented } from '../dom.js';
import { YearMonth, maxYearMonth } from '../yearmonth.js';
import { state, startMonth } from '../state.js';
import { loadPiggyBankRecords } from '../piggybank.js';
import {
  piggyBankBalance, piggyBankDeposits, piggyBankWithdrawals, piggyBankBalanceSeries,
  piggyBoxOf, piggyBoxName, isManualPiggy, PIGGY_BOXES,
  toDate, dayTitle, fullDateText,
} from '../calculator.js';
import { monthSwitcher, amountText, dot, actionBar } from '../components.js';
import { balanceLineChart } from '../charts.js';
import { openPiggyWithdrawEditor, openPiggyManualEditor } from './piggyEdit.js';

// 画面を移っても、見ていた月を覚えておきます
let piggyMonth = null;

// 見ている貯金箱（ブラウザを閉じても覚えておきます）
const BOX_KEY = 'kakeibo.piggyBox';
function savedBox() {
  try { return localStorage.getItem(BOX_KEY) === 'B' ? 'B' : 'A'; } catch { return 'A'; }
}
function saveBox(box) {
  try { localStorage.setItem(BOX_KEY, box); } catch { /* 保存できない設定のブラウザ */ }
}

// 「入れた」「取り出して使った」「手入力で入れた」など
function rowTitle(record) {
  const isDeposit = record.flow === 'deposit';
  if (isManualPiggy(record)) return isDeposit ? '手入力で入れた' : '手入力で取り出した';
  return isDeposit ? '入れた' : '取り出して使った';
}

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
      h('span', { class: 'title block', text: rowTitle(record) }),
      h('span', { class: 'subtitle block', text: dateText + (record.memo ? `　${record.memo}` : '') })),
    amountText(record.amount, { color: isDeposit ? 'piggy' : 'muted', prefix: isDeposit ? '+' : '−' }));
  return onClick
    ? h('button', { type: 'button', class: 'row', onclick: onClick }, inside)
    : h('div', { class: 'row' }, inside);
}

// 名前と金額の1行
function summaryRow(title, amount, dotColor, textColor) {
  return h('div', { class: 'row' },
    h('div', { class: 'amount-row grow' },
      h('span', { class: 'name' }, dotColor ? dot(dotColor) : null, h('span', { text: title })),
      amountText(amount, { color: textColor })));
}

export function renderPiggyBank() {
  const container = h('div', { class: 'adaptive' });

  async function refresh() {
    const allRecords = await loadPiggyBankRecords();
    const box = savedBox();
    const name = piggyBoxName(box);
    const records = allRecords.filter((r) => piggyBoxOf(r) === box);
    const start = startMonth();
    let last = maxYearMonth(start, YearMonth.current());
    for (const r of records) last = maxYearMonth(last, YearMonth.fromDate(toDate(r.date)));
    if (!piggyMonth) piggyMonth = maxYearMonth(start, YearMonth.current());
    if (piggyMonth.id < start.id) piggyMonth = start;
    if (piggyMonth.id > last.id) piggyMonth = last;
    const month = piggyMonth;

    const monthRecords = records.filter((r) => month.contains(toDate(r.date))).sort(newestFirst);
    const defaultDate = month.contains(new Date()) ? new Date() : month.firstDay;

    // 手入力と取り出しの記録は直せます。振り分けで入れた記録は、振り分けから取り消します
    const openManual = async (record) => {
      const changed = await openPiggyManualEditor({
        record, defaultDate: record ? record.date : defaultDate, records: allRecords, box: record ? piggyBoxOf(record) : box,
      });
      if (changed) refresh();
    };
    const open = async (record) => {
      if (record && isManualPiggy(record)) {
        await openManual(record);
        return;
      }
      if (record && record.flow === 'deposit') {
        await showAlert({
          title: '振り分けから入れた記録です',
          message: 'この記録は、余ったお金の振り分けで貯金箱に入れたものです。取り消すときは、ホームで、その月の「振り分けた金額を見る（やり直しもできます）」から行ってください。',
        });
        return;
      }
      const changed = await openPiggyWithdrawEditor({
        record, defaultDate: record ? record.date : defaultDate, records: allRecords, box: record ? piggyBoxOf(record) : box,
      });
      if (changed) refresh();
    };

    setChildren(container,
      h('div', { class: 'piggy-box-switch' },
        segmented('見る貯金箱', PIGGY_BOXES.map((b) => ({ value: b, label: piggyBoxName(b) })), box, (value) => {
          saveBox(value);
          refresh();
        })),
      h('div', { class: 'group' },
        h('div', { class: 'hero' },
          h('div', { class: 'label', text: `${name}の残高` }),
          amountText(piggyBankBalance(records), { color: 'piggy' })),
        summaryRow('AとBの合計', piggyBankBalance(allRecords), null, 'piggy')),
      h('p', { class: 'section-note', text: '余ったお金は、ホームの「余ったお金を振り分ける」で入れます。小銭やお祝いなど、収支とは別のお金は「手入力」で入れたり取り出したりできます。' }),

      h('div', { class: 'group mt' },
        h('div', { class: 'row' }, h('div', { class: 'grow' },
          monthSwitcher(month, start, last, (ym) => { piggyMonth = ym; refresh(); }))),
        summaryRow('この月に入れた金額', piggyBankDeposits(records, month), 'piggy', 'piggy'),
        summaryRow('この月に取り出した金額', piggyBankWithdrawals(records, month), 'withdrawal', 'muted')),

      h('h2', { class: 'section-title', text: `${month.year}年の${name}の残高の推移` }),
      h('div', { class: 'group' }, h('div', { class: 'row' }, h('div', { class: 'grow' },
        balanceLineChart(piggyBankBalanceSeries(records, month.year, state.settings, last), 'piggy',
          `${month.year}年の${name}の残高の推移`)))),

      h('h2', { class: 'section-title', text: `${month.displayName}の${name}の履歴` }),
      h('div', { class: 'group' },
        monthRecords.length === 0
          ? h('p', { class: 'empty', text: `この月の${name}の記録はまだありません。` })
          : monthRecords.map((r) => piggyRow(r, { onClick: () => open(r) })),
        h('a', { class: 'row', href: `#save/piggy-history/${box}` },
          h('span', { class: 'row-icon' }, icon('history')),
          h('span', { class: 'grow', text: `${name}のすべての履歴を見る` }),
          icon('chevron'))),
      monthRecords.length > 0 ? h('p', { class: 'section-note', text: '手入力と取り出した記録を押すと、直したり削除したりできます。' }) : null,

      actionBar(
        h('button', { type: 'button', class: 'btn btn-secondary', text: '手入力', onclick: () => openManual(null) }),
        h('button', { type: 'button', class: 'btn btn-primary', text: '取り出して使う', onclick: () => open(null) })),
    );
  }

  refresh();
  return container;
}

// 貯金箱（AかB）のすべての履歴（新しい順）
export function piggyHistoryRoute(boxText) {
  const box = boxText === 'B' ? 'B' : 'A';
  const name = piggyBoxName(box);
  const container = h('div', { class: 'adaptive' });
  (async () => {
    const records = (await loadPiggyBankRecords()).filter((r) => piggyBoxOf(r) === box).sort(newestFirst);
    setChildren(container,
      h('div', { class: 'group' },
        h('div', { class: 'row' },
          h('div', { class: 'amount-row grow' },
            h('span', { class: 'name', text: `${name}の残高` }),
            amountText(piggyBankBalance(records), { color: 'piggy' })))),
      h('h2', { class: 'section-title', text: '入れた・取り出した履歴' }),
      h('div', { class: 'group' },
        records.length === 0
          ? h('p', { class: 'empty', text: 'まだ記録がありません。' })
          : records.map((r) => piggyRow(r, { showsYear: true }))),
    );
  })();
  return { title: `${name}の履歴`, back: '#save', view: container };
}
