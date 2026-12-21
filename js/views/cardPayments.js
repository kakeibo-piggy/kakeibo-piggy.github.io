// カードの引き落とし（引き落とし待ち・使える残高・引き落とし済みの記録）
// iPhone版の CardPaymentsView・CardWithdrawalSheet と同じきまりです。

import { h, icon, setChildren, showAlert, openSheet } from '../dom.js';
import { yen } from '../money.js';
import { isoDate, put } from '../db.js';
import { loadMoneyRecords } from '../records.js';
import { loadCards } from '../cards.js';
import { loadCategories } from '../categories.js';
import { loadAssets, loadAssetRecords, canBeCardAccount } from '../assets.js';
import {
  cardExpenses, pendingAmount, scheduledPaymentDate, paymentDate, cardRuleText, cardName, categoryName,
  fullDayTitle, dateInputValue, dateFromInput, isSameDay, toDate,
} from '../calculator.js';
import { accountSummaries, pendingWithoutAccount } from '../assetcalc.js';
import { loadRecurringTransfers, loadTransferRecords, transferItems, transferPending } from '../transfers.js';
import { amountText } from '../components.js';

const minusYen = (value) => (value > 0 ? `−${yen(value)}` : yen(0));

export function cardPaymentsRoute(back = '#home') {
  const container = h('div', { class: 'adaptive' });

  async function refresh() {
    const [moneyRecords, cards, categories, assets, assetRecords, recurringTransfers, transferRecords] = await Promise.all([
      loadMoneyRecords(), loadCards(), loadCategories(), loadAssets(), loadAssetRecords(),
      loadRecurringTransfers(), loadTransferRecords(),
    ]);
    const items = transferItems(recurringTransfers, transferRecords);
    const data = { moneyRecords, cards, assets, assetRecords, transferRecords, transferItems: items };
    const records = cardExpenses(moneyRecords);
    const summaries = accountSummaries(data);
    const withoutAccount = pendingWithoutAccount(data);
    const cardsToShow = cards
      .filter((card) => !card.isArchived || records.some((r) => r.cardID === card.id))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const summaryRow = (title, text, className = '') => h('div', { class: 'row' },
      h('div', { class: 'amount-row grow' },
        h('span', { class: `name ${className}`.trim(), text: title }),
        h('span', { class: `amount ${className}`.trim(), text })));

    const open = async (record) => {
      if (await openWithdrawalSheet({ record, cards, assets, categories })) refresh();
    };

    const recordRow = (record, card) => {
      const done = Boolean(record.withdrawnAt);
      const memo = record.memo ? `　${record.memo}` : '';
      const status = done
        ? `引き落とし済み ${fullDayTitle(record.withdrawnAt)}`
        : `引き落とし予定 ${fullDayTitle(scheduledPaymentDate(record, card))}${record.scheduledPaymentDate ? '（変更）' : ''}`;
      return h('button', { type: 'button', class: 'row', onclick: () => open(record) },
        h('span', { class: 'amount-row grow' },
          h('span', { class: 'name stack' },
            h('span', { class: 'title block clamp-2', text: categoryName(record.categoryID, record.categoryName, categories) + memo }),
            h('span', { class: 'subtitle block', text: `買った日 ${fullDayTitle(record.date)}` }),
            h('span', { class: 'subtitle block' }, done ? icon('check') : null, status)),
          amountText(record.amount, { color: done ? 'muted' : 'expense', className: 'normal' })),
        icon('chevron'));
    };

    const cardSection = (card) => {
      const own = records.filter((r) => r.cardID === card.id);
      const pending = own.filter((r) => !r.withdrawnAt)
        .sort((a, b) => scheduledPaymentDate(a, card) - scheduledPaymentDate(b, card));
      const done = own.filter((r) => r.withdrawnAt)
        .sort((a, b) => toDate(b.withdrawnAt) - toDate(a.withdrawnAt));
      const account = assets.find((a) => a.id === card.bankAssetID && canBeCardAccount(a.kind));
      return [
        h('div', { class: 'section-head' },
          h('span', { class: 'block', text: card.isArchived ? `${card.name}（削除済み）` : card.name }),
          h('span', { class: 'block rule', text: `${cardRuleText(card)}・${account ? `${account.name}から引き落とし` : '引き落とし口座なし'}` })),
        h('div', { class: 'group' },
          own.length === 0 ? h('p', { class: 'empty', text: 'まだ記録がありません。' }) : null,
          pending.length > 0
            ? [h('div', { class: 'row list-label', text: `引き落とし待ち（${yen(pendingAmount(own))}）` }), pending.map((r) => recordRow(r, card))]
            : null,
          done.length > 0
            ? [h('div', { class: 'row list-label', text: '引き落とし済み' }), done.map((r) => recordRow(r, card))]
            : null),
        pending.length > 0
          ? h('p', { class: 'section-note', text: '買い物を押すと、引き落とし予定日を変えたり、「引き落とし済み」にしたりできます。' })
          : null,
      ];
    };

    setChildren(container,
      h('div', { class: 'group' },
        h('div', { class: 'hero' },
          h('div', { class: 'label', text: '引き落とし待ちの合計' }),
          amountText(pendingAmount(moneyRecords) + transferPending(items), { color: 'expense' }))),
      h('p', { class: 'section-note', text: 'カードで買ったお金は、買った日の月の支出に入っています。引き落とされたときに、もう一度支出に入ることはありません。定期の引き落とし（NISAの積立など）は、支出には入りません。' }),

      summaries.map((s) => [
        h('div', { class: 'section-head' }, h('span', { class: 'block', text: s.name })),
        h('div', { class: 'group' },
          summaryRow('通帳残高', s.balance === null ? '未記録' : yen(s.balance), s.balance === null ? 'c-muted' : ''),
          s.pending > 0 || s.transferPending === 0 ? summaryRow('カードの引き落とし待ち', minusYen(s.pending), 'c-expense') : null,
          s.transferPending > 0 ? summaryRow('定期の引き落とし待ち', minusYen(s.transferPending), 'c-expense') : null,
          summaryRow('使える残高', s.usable === null ? '未記録' : yen(s.usable), 'bold')),
        h('p', { class: 'section-note', text: s.balance === null
          ? '通帳残高がまだ記録されていません。「貯める」タブの「資産」で記録してください。'
          : '使える残高 ＝ 通帳残高 − 引き落とし待ち（カード・定期）' }),
      ]),

      withoutAccount > 0
        ? [
          h('div', { class: 'section-head' }, h('span', { class: 'block', text: '引き落とし口座を決めていないカード' })),
          h('div', { class: 'group' }, summaryRow('引き落とし待ち', minusYen(withoutAccount), 'c-expense')),
          h('p', { class: 'section-note', text: '「設定」タブの「カード管理」で、カードごとに引き落とし口座を選べます。' }),
        ]
        : null,

      cardsToShow.length === 0
        ? h('div', { class: 'group mt' },
          h('p', { class: 'empty', text: 'カードがまだありません。「設定」タブの「カード管理」で登録してください。' }))
        : null,
      cardsToShow.map(cardSection),
    );
  }

  refresh();
  return { title: '引き落とし待ち・使える残高', back, view: container };
}

// お昼12時の日付の文字（時刻のずれで前の日や次の日にならないように）
const noonText = (inputValue) => isoDate(dateFromInput(inputValue));

// 買い物1件の「引き落とし予定日」と「引き落とし済み」。変えたら true を返します。
function openWithdrawalSheet({ record, cards, assets, categories }) {
  const card = cards.find((c) => c.id === record.cardID);
  return openSheet('カードの引き落とし', (body, close) => {
    const isWithdrawn = Boolean(record.withdrawnAt);
    const ruleDate = card ? paymentDate(record.date, card) : null;
    const scheduled = card ? scheduledPaymentDate(record, card) : toDate(record.date);
    const account = card ? assets.find((a) => a.id === card.bankAssetID && canBeCardAccount(a.kind)) : null;
    const today = new Date();

    const infoRow = (title, value) => h('div', { class: 'row' },
      h('div', { class: 'amount-row grow' },
        h('span', { class: 'info-name muted-text', text: title }),
        h('span', { class: 'info-value', text: value })));

    const info = h('div', { class: 'group' },
      infoRow('カテゴリー', categoryName(record.categoryID, record.categoryName, categories)),
      infoRow('金額', yen(record.amount)),
      infoRow('買った日', fullDayTitle(record.date)),
      infoRow('カード', cardName(record.cardID, record.cardName, cards)),
      record.memo ? infoRow('メモ', record.memo) : null);

    const save = async (changes) => {
      try {
        await put('moneyRecords', { ...changes, updatedAt: isoDate() });
        close(true);
      } catch (error) {
        await showAlert({ title: '保存できませんでした', message: String(error.message || error) });
      }
    };

    const withdrawnInput = h('input', {
      type: 'date', id: 'withdrawn-date', class: 'field-input',
      value: dateInputValue(isWithdrawn ? record.withdrawnAt : (scheduled <= today ? scheduled : today)),
    });

    if (isWithdrawn) {
      body.append(
        h('h3', { class: 'field-label', text: '買い物' }), info,
        h('p', { class: 'field-label mt' }, icon('check'), ' 引き落とし済み'),
        h('label', { class: 'field-label', for: 'withdrawn-date', text: '引き落とされた日' }),
        withdrawnInput,
        h('button', {
          type: 'button', class: 'btn btn-secondary btn-wide mt', text: '日付を保存',
          onclick: () => {
            if (!dateFromInput(withdrawnInput.value) || !record.withdrawnAt) return;
            save({ ...record, withdrawnAt: noonText(withdrawnInput.value) });
          },
        }),
        h('p', { class: 'section-note', text: '同じ買い物を2回「引き落とし済み」にすることはありません。まちがえたときは、下のボタンで取り消せます。' }),
        h('button', {
          type: 'button', class: 'btn btn-danger btn-wide mt', text: '引き落とし済みを取り消す',
          onclick: async () => {
            const ok = await showAlert({
              title: '引き落とし済みを取り消しますか？',
              message: 'この買い物は「引き落とし待ち」にもどります。口座の残高からも引かなくなります。',
              buttons: [{ label: 'キャンセル', value: false }, { label: '取り消す', value: true, style: 'danger' }],
            });
            if (!ok) return;
            const { withdrawnAt, ...rest } = record;
            save(rest);
          },
        }),
      );
      return;
    }

    const scheduledInput = h('input', { type: 'date', id: 'scheduled-date', class: 'field-input', value: dateInputValue(scheduled) });
    const resetButton = h('button', {
      type: 'button', class: 'text-button',
      text: ruleDate ? `カードのルールの日（${fullDayTitle(ruleDate)}）にもどす` : '',
      onclick: () => { scheduledInput.value = dateInputValue(ruleDate); updateLive(); },
    });
    scheduledInput.addEventListener('input', () => updateLive());

    // 予定日をカードのルールから変えていれば、その日を保存します
    const withSchedule = () => {
      const picked = dateFromInput(scheduledInput.value);
      const { scheduledPaymentDate: _, ...rest } = record;
      if (!picked || !ruleDate || isSameDay(picked, ruleDate)) return rest;
      return { ...rest, scheduledPaymentDate: noonText(scheduledInput.value) };
    };

    function updateLive() {
      const picked = dateFromInput(scheduledInput.value);
      resetButton.hidden = !ruleDate || !picked || isSameDay(picked, ruleDate);
    }

    body.append(
      h('h3', { class: 'field-label', text: '買い物' }), info,

      h('label', { class: 'field-label mt', for: 'scheduled-date', text: '引き落とし予定日' }),
      scheduledInput,
      h('div', { class: 'toolbar-row' }, resetButton),
      card ? h('p', { class: 'section-note', text: `カードのルール：${cardRuleText(card)}。土日や祝日でずれるときは、ここで日付を変えられます。` }) : null,
      h('button', {
        type: 'button', class: 'btn btn-secondary btn-wide mt', text: '予定日を保存',
        onclick: () => { if (dateFromInput(scheduledInput.value)) save(withSchedule()); },
      }),

      h('label', { class: 'field-label mt', for: 'withdrawn-date', text: '引き落とされた日' }),
      withdrawnInput,
      h('button', {
        type: 'button', class: 'btn btn-primary btn-wide mt', text: '引き落とし済みにする',
        onclick: () => {
          if (record.withdrawnAt || !dateFromInput(withdrawnInput.value)) return;   // 2回処理しないようにします
          save({ ...withSchedule(), withdrawnAt: noonText(withdrawnInput.value) });
        },
      }),
      h('p', { class: 'section-note', text: account
        ? `通帳で引き落としを確かめてから押してください。「${account.name}」の残高から、この金額を自動で引きます。`
        : '通帳で引き落としを確かめてから押してください。このカードは引き落とし口座を決めていないので、口座の残高は変わりません。' }),
    );
    updateLive();
  }, { autofocus: false }).then((result) => result === true);
}
