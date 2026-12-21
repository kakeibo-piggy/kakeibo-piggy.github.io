// 定期の引き落とし（NISAの積立など）と、臨時の引き落とし（iPhone版の TransfersView と同じです）

import { h, icon, setChildren, showAlert, openSheet, infoText } from '../dom.js';
import { yen } from '../money.js';
import { isoDate } from '../db.js';
import { loadAssets, canBeCardAccount, isBankKind } from '../assets.js';
import {
  INTERVALS, intervalText, occurrenceDates, transferItems, transferPending,
  loadRecurringTransfers, loadTransferRecords, saveRecurringTransfer, archiveRecurringTransfer,
  saveTransferRecord, deleteTransferRecord,
} from '../transfers.js';
import { fullDayTitle, dateInputValue, dateFromInput } from '../calculator.js';
import { amountText } from '../components.js';
import { amountInput } from './fields.js';

const noonText = (value) => isoDate(dateFromInput(value));

export function transfersRoute() {
  const container = h('div', { class: 'adaptive' });

  async function refresh() {
    const [transfers, records, assets] = await Promise.all([loadRecurringTransfers(), loadTransferRecords(), loadAssets()]);
    const items = transferItems(transfers, records);
    const pending = items.filter((i) => i.status === 'pending');
    const history = items.filter((i) => i.status !== 'pending').reverse();
    const active = transfers.filter((t) => !t.isArchived);
    const accountName = (id) => assets.find((a) => a.id === id)?.name || '口座なし';
    const todayStart = new Date(new Date().setHours(0, 0, 0, 0));

    const itemRow = (item) => {
      let status;
      if (item.status === 'pending') {
        status = `引き落とし予定 ${fullDayTitle(item.scheduledDate)}${item.scheduledDate < todayStart ? '（まだ済みにしていません）' : ''}`;
      } else if (item.status === 'withdrawn') {
        status = `引き落とし済み ${fullDayTitle(item.withdrawnAt)}`;
      } else {
        status = `この回はなし（${fullDayTitle(item.scheduledDate)}）`;
      }
      return h('button', {
        type: 'button', class: 'row',
        onclick: async () => { if (await openItemSheet(item, records, assets)) refresh(); },
      },
      h('span', { class: 'amount-row grow' },
        h('span', { class: 'name stack' },
          h('span', { class: 'title block clamp-2', text: item.name + (item.recurringID ? '' : '（臨時）') }),
          h('span', { class: 'subtitle block', text: `${accountName(item.bankAssetID)}から` }),
          h('span', { class: 'subtitle block' }, item.status === 'withdrawn' ? icon('check') : null, status)),
        h('span', {
          class: `amount normal ${item.status === 'pending' ? '' : 'c-muted'} ${item.status === 'skipped' ? 'strike' : ''}`.trim(),
          text: yen(item.amount),
        })),
      icon('chevron'));
    };

    const transferRow = (t) => {
      const next = occurrenceDates(t).at(-1);
      return h('button', {
        type: 'button', class: 'row',
        onclick: async () => { if (await openTransferSheet(t, transfers, assets)) refresh(); },
      },
      h('span', { class: 'amount-row grow' },
        h('span', { class: 'name stack' },
          h('span', { class: 'title block', text: t.name }),
          h('span', { class: 'subtitle block', text: `${intervalText(t.intervalMonths)}・${accountName(t.bankAssetID)}から` }),
          next ? h('span', { class: 'subtitle block', text: `次の予定 ${fullDayTitle(next)}` }) : null),
        amountText(t.amount, { className: 'normal' })),
      icon('chevron'));
    };

    setChildren(container,
      h('div', { class: 'group' },
        h('div', { class: 'row' }, infoText('口座から証券会社などへ引き落とされるお金です。支出には入りません。')),
        h('div', { class: 'row' }, infoText('引き落とし待ちの金額は、口座の「使える残高」から先に引いて表示します。NISAなどの評価額は自動では増えないので、今までどおり記録してください。'))),

      h('h2', { class: 'section-title', text: `引き落とし待ち（${yen(transferPending(items))}）` }),
      h('div', { class: 'group' },
        pending.length === 0 ? h('p', { class: 'empty', text: '引き落とし待ちはありません。' }) : pending.map(itemRow)),
      pending.length > 0
        ? h('p', { class: 'section-note', text: '押すと、この回の金額や日付を変えたり、「引き落とし済み」にしたりできます。' })
        : null,

      h('h2', { class: 'section-title', text: '定期の引き落とし' }),
      h('div', { class: 'group' },
        active.length === 0
          ? h('p', { class: 'empty', text: 'まだありません。下の「＋定期の引き落としを追加」から登録してください。' })
          : active.map(transferRow)),
      active.length > 0 ? h('p', { class: 'section-note', text: '押すと、金額や日にちを変更・削除できます。' }) : null,

      h('button', {
        type: 'button', class: 'btn btn-primary btn-wide mt',
        onclick: async () => { if (await openTransferSheet(null, transfers, assets)) refresh(); },
      }, icon('plus'), '定期の引き落としを追加'),
      h('button', {
        type: 'button', class: 'btn btn-secondary btn-wide mt',
        onclick: async () => { if (await openTemporarySheet(assets)) refresh(); },
      }, icon('plus'), '臨時の引き落としを追加'),
      h('p', { class: 'section-note', text: '臨時の引き落としは、決まっていない金額を1回だけ引き落とすときに使います。' }),

      history.length > 0
        ? [h('h2', { class: 'section-title', text: '引き落とし済み・なしにした回' }), h('div', { class: 'group' }, history.map(itemRow))]
        : null,
    );
  }

  refresh();
  return { title: '定期の引き落とし', back: '#save', view: container };
}

// ---------- 入力の部品 ----------

function field(label, id, control, note = null) {
  return h('div', { class: 'form-group' },
    h('label', { class: 'field-label', for: id, text: label }), control,
    note ? h('p', { class: 'section-note', text: note }) : null);
}

function accountFields(assets, state) {
  const accounts = assets.filter((a) => canBeCardAccount(a.kind));
  const targets = assets.filter((a) => !isBankKind(a.kind));
  const bank = accounts.length === 0
    ? h('p', { class: 'section-note', text: '口座がまだありません。「資産」で、普通預金を登録すると選べます。' })
    : h('select', { id: 'tr-bank', class: 'field-select' },
      h('option', { value: '', selected: !state.bankAssetID, text: '選んでください' }),
      accounts.map((a) => h('option', { value: a.id, selected: a.id === state.bankAssetID, text: a.name })));
  const target = h('select', { id: 'tr-target', class: 'field-select' },
    h('option', { value: '', selected: !state.targetAssetID, text: '決めない' }),
    targets.map((a) => h('option', { value: a.id, selected: a.id === state.targetAssetID, text: a.name })));
  if (bank.tagName === 'SELECT') bank.addEventListener('change', () => { state.bankAssetID = bank.value || null; state.onChange(); });
  target.addEventListener('change', () => { state.targetAssetID = target.value || null; });
  return [
    field('引き落とされる口座', 'tr-bank', bank),
    field('行く先（NISAなど）', 'tr-target', target, '行く先の評価額は自動では増えません。月末に証券会社の画面を見て、記録してください。'),
  ];
}

// ---------- 定期の引き落としの登録・変更 ----------

function openTransferSheet(transfer, all, assets) {
  return openSheet(transfer ? '定期の引き落としの変更' : '定期の引き落としを追加', (body, close) => {
    const st = {
      name: transfer ? transfer.name : 'NISAの積立',
      amountText: transfer ? String(transfer.amount) : '',
      bankAssetID: transfer?.bankAssetID || null,
      targetAssetID: transfer?.targetAssetID || null,
      intervalMonths: transfer ? transfer.intervalMonths : 1,
      firstDate: dateInputValue(transfer ? transfer.firstDate : new Date()),
      onChange: () => update(),
    };
    const nameInput = h('input', { type: 'text', id: 'tr-name', class: 'field-input', value: st.name, maxlength: 40, autocomplete: 'off' });
    nameInput.addEventListener('input', () => { st.name = nameInput.value; update(); });
    const interval = h('select', { id: 'tr-interval', class: 'field-select' },
      INTERVALS.map((m) => h('option', { value: m, selected: m === st.intervalMonths, text: intervalText(m) })));
    const dateInput = h('input', { type: 'date', id: 'tr-first', class: 'field-input', value: st.firstDate });
    const dateNote = h('p', { class: 'section-note' });
    interval.addEventListener('change', () => { st.intervalMonths = Number(interval.value); update(); });
    dateInput.addEventListener('input', () => { st.firstDate = dateInput.value; update(); });
    const saveButton = h('button', { type: 'submit', class: 'btn btn-primary btn-wide mt', text: transfer ? '保存' : '登録' });
    const saveNote = h('p', { class: 'section-note' });

    const canSave = () => st.name.trim() !== '' && Number(st.amountText || 0) > 0 && st.bankAssetID && dateFromInput(st.firstDate);
    function update() {
      saveButton.disabled = !canSave();
      saveNote.textContent = canSave() ? '' : '名前・金額・引き落とされる口座を入れると、保存できます。';
      dateNote.textContent = `この日から、${intervalText(st.intervalMonths)}に同じ日にちで引き落とします。31日などがない月は、その月の最後の日になります。`;
    }

    body.append(h('form', {
      novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        if (!canSave()) return;
        await saveRecurringTransfer(transfer, {
          name: st.name.trim(), amount: Number(st.amountText), bankAssetID: st.bankAssetID, targetAssetID: st.targetAssetID,
          intervalMonths: st.intervalMonths, firstDate: noonText(st.firstDate),
        }, all);
        close(true);
      },
    },
    field('名前', 'tr-name', nameInput),
    field('毎回の金額', 'tr-amount', amountInput('tr-amount', st.amountText, (t) => { st.amountText = t; update(); })),
    accountFields(assets, st),
    field('何か月ごと', 'tr-interval', interval),
    h('div', { class: 'form-group' },
      h('label', { class: 'field-label', for: 'tr-first', text: transfer ? '基準の引き落とし日' : '最初の引き落とし日' }), dateInput, dateNote),
    saveButton, saveNote,
    transfer ? h('button', {
      type: 'button', class: 'btn btn-danger btn-wide mt', text: 'この定期の引き落としを削除',
      onclick: async () => {
        const ok = await showAlert({
          title: 'この定期の引き落としを削除しますか？',
          message: 'これからの予定は出なくなります。引き落とし済みにした記録は残ります。',
          buttons: [{ label: 'キャンセル', value: false }, { label: '削除', value: true, style: 'danger' }],
        });
        if (!ok) return;
        await archiveRecurringTransfer(transfer);
        close(true);
      },
    }) : null));
    update();
  }, { autofocus: false }).then((r) => r === true);
}

// ---------- 臨時の引き落とし ----------

function openTemporarySheet(assets) {
  return openSheet('臨時の引き落とし', (body, close) => {
    const st = { name: 'NISA（臨時）', amountText: '', bankAssetID: null, targetAssetID: null, date: dateInputValue(new Date()), memo: '', onChange: () => update() };
    const nameInput = h('input', { type: 'text', id: 'tt-name', class: 'field-input', value: st.name, maxlength: 40, autocomplete: 'off' });
    nameInput.addEventListener('input', () => { st.name = nameInput.value; update(); });
    const dateInput = h('input', { type: 'date', id: 'tt-date', class: 'field-input', value: st.date });
    dateInput.addEventListener('input', () => { st.date = dateInput.value; update(); });
    const memo = h('textarea', { id: 'tt-memo', class: 'field-input', rows: 1, maxlength: 200, placeholder: '例：ボーナスから追加' });
    memo.addEventListener('input', () => { st.memo = memo.value; });
    const saveButton = h('button', { type: 'submit', class: 'btn btn-primary btn-wide mt', text: '追加' });
    const canSave = () => st.name.trim() !== '' && Number(st.amountText || 0) > 0 && st.bankAssetID && dateFromInput(st.date);
    function update() { saveButton.disabled = !canSave(); }

    body.append(h('form', {
      novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        if (!canSave()) return;
        await saveTransferRecord(null, {
          name: st.name.trim(), amount: Number(st.amountText), bankAssetID: st.bankAssetID, targetAssetID: st.targetAssetID,
          scheduledDate: noonText(st.date), memo: st.memo,
        });
        close(true);
      },
    },
    field('名前', 'tt-name', nameInput),
    field('金額', 'tt-amount', amountInput('tt-amount', st.amountText, (t) => { st.amountText = t; update(); })),
    accountFields(assets, st),
    field('引き落とし予定日', 'tt-date', dateInput),
    field('メモ', 'tt-memo', memo),
    saveButton,
    h('p', { class: 'section-note', text: '追加すると「引き落とし待ち」に入ります。引き落とされたら「引き落とし済み」にしてください。' })));
    update();
  }, { autofocus: false }).then((r) => r === true);
}

// ---------- 引き落とし1回ぶん ----------

function openItemSheet(item, records, assets) {
  const record = records.find((r) => r.id === item.recordID) || null;
  const accountName = assets.find((a) => a.id === item.bankAssetID)?.name || '口座なし';
  return openSheet('引き落とし', (body, close) => {
    const infoRow = (title, value) => h('div', { class: 'row' },
      h('div', { class: 'amount-row grow' },
        h('span', { class: 'info-name muted-text', text: title }), h('span', { class: 'info-value', text: value })));
    body.append(h('div', { class: 'group' },
      infoRow('名前', item.name + (item.recurringID ? '' : '（臨時）')),
      infoRow('口座', accountName),
      item.memo ? infoRow('メモ', item.memo) : null));

    // 記録があればそれを直し、なければ作ります（定期の回は、変えたときだけ記録を作ります）
    const save = async (fields) => {
      const base = record || {
        recurringID: item.recurringID, name: item.name, amount: item.amount, bankAssetID: item.bankAssetID,
        targetAssetID: item.targetAssetID, occurrenceDate: item.occurrenceDate, scheduledDate: isoDate(item.scheduledDate),
      };
      try {
        await saveTransferRecord(record, { ...base, ...fields });
        close(true);
      } catch (error) {
        await showAlert({ title: '保存できませんでした', message: String(error.message || error) });
      }
    };

    const withdrawnInput = h('input', {
      type: 'date', id: 'ti-withdrawn', class: 'field-input',
      value: dateInputValue(item.withdrawnAt || (item.scheduledDate <= new Date() ? item.scheduledDate : new Date())),
    });

    if (item.status === 'withdrawn') {
      body.append(
        h('p', { class: 'field-label mt' }, icon('check'), ` 引き落とし済み（${yen(item.amount)}）`),
        field('引き落とされた日', 'ti-withdrawn', withdrawnInput),
        h('button', {
          type: 'button', class: 'btn btn-secondary btn-wide mt', text: '日付を保存',
          onclick: () => { if (dateFromInput(withdrawnInput.value)) save({ withdrawnAt: noonText(withdrawnInput.value) }); },
        }),
        h('button', {
          type: 'button', class: 'btn btn-danger btn-wide mt', text: '引き落とし済みを取り消す',
          onclick: async () => {
            const ok = await showAlert({
              title: '引き落とし済みを取り消しますか？',
              message: '「引き落とし待ち」にもどります。口座の残高からも引かなくなります。',
              buttons: [{ label: 'キャンセル', value: false }, { label: '取り消す', value: true, style: 'danger' }],
            });
            if (ok) save({ withdrawnAt: null });
          },
        }));
      return;
    }

    if (item.status === 'skipped') {
      body.append(
        h('p', { class: 'section-note mt', text: 'この回は「なし」にしています。' }),
        h('button', { type: 'button', class: 'btn btn-secondary btn-wide mt', text: '「引き落とし待ち」にもどす', onclick: () => save({ isSkipped: false }) }));
      return;
    }

    let amountTextValue = String(item.amount);
    const scheduledInput = h('input', { type: 'date', id: 'ti-scheduled', class: 'field-input', value: dateInputValue(item.scheduledDate) });
    const ok = () => Number(amountTextValue || 0) > 0 && dateFromInput(scheduledInput.value);

    body.append(
      field(item.recurringID ? 'この回の金額' : '金額', 'ti-amount',
        amountInput('ti-amount', amountTextValue, (t) => { amountTextValue = t; }),
        item.recurringID ? 'ここで変えるのは、この回だけです。毎回の金額を変えるときは、定期の引き落としの設定を変えてください。' : null),
      field('引き落とし予定日', 'ti-scheduled', scheduledInput),
      h('button', {
        type: 'button', class: 'btn btn-secondary btn-wide mt', text: '金額・予定日を保存',
        onclick: () => { if (ok()) save({ amount: Number(amountTextValue), scheduledDate: noonText(scheduledInput.value) }); },
      }),
      field('引き落とされた日', 'ti-withdrawn', withdrawnInput),
      h('button', {
        type: 'button', class: 'btn btn-primary btn-wide mt', text: '引き落とし済みにする',
        onclick: () => {
          if (!ok() || !dateFromInput(withdrawnInput.value) || record?.withdrawnAt) return;   // 2回処理しないようにします
          save({ amount: Number(amountTextValue), scheduledDate: noonText(scheduledInput.value), isSkipped: false, withdrawnAt: noonText(withdrawnInput.value) });
        },
      }),
      h('p', { class: 'section-note', text: `通帳で引き落としを確かめてから押してください。「${accountName}」の残高から、この金額を自動で引きます。支出には入りません。` }),
      item.recurringID
        ? h('button', { type: 'button', class: 'btn btn-secondary btn-wide mt', text: 'この回はなし（引き落とされなかった）', onclick: () => save({ isSkipped: true }) })
        : h('button', {
          type: 'button', class: 'btn btn-danger btn-wide mt', text: 'この臨時の引き落としを削除',
          onclick: async () => {
            const yes = await showAlert({
              title: 'この臨時の引き落としを削除しますか？', message: '削除したものは元にもどせません。',
              buttons: [{ label: 'キャンセル', value: false }, { label: '削除', value: true, style: 'danger' }],
            });
            if (yes && record) { await deleteTransferRecord(record); close(true); }
          },
        }),
    );
  }, { autofocus: false }).then((r) => r === true);
}

