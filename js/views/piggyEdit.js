// 貯金箱から取り出して使う（入力と編集の画面）。iPhone版の PiggyBankWithdrawView と同じきまりです。
// 貯金箱の手入力（収支とは別に、入れる・取り出す）の画面。iPhone版の PiggyBankManualView と同じきまりです。

import { h, openSheet, showAlert, setChildren, segmented } from '../dom.js';
import { yen } from '../money.js';
import { startMonth } from '../state.js';
import { isoDate } from '../db.js';
import { savePiggyWithdrawal, savePiggyManual, deletePiggyRecord } from '../piggybank.js';
import { piggyBankBalance, piggyBoxName, dateInputValue, dateFromInput, isSameDay } from '../calculator.js';
import { amountInput } from './fields.js';

// 開きます。保存・削除したら true を返します。
// box：どの貯金箱から取り出すか（'A' か 'B'）
export function openPiggyWithdrawEditor({ record, defaultDate, records, box }) {
  return openSheet(record ? '取り出しの編集' : `${piggyBoxName(box)}から取り出して使う`,
    (body, close) => buildForm(body, close, { record, defaultDate, records, box }),
    { autofocus: false }).then((result) => result === true);
}

function buildForm(body, close, { record, defaultDate, records, box }) {
  const start = startMonth();
  const s = {
    date: dateInputValue(record ? record.date : defaultDate),
    amountText: record ? String(record.amount) : '',
    memo: record ? record.memo : '',
  };
  const amount = () => Number(s.amountText || 0);

  // この記録を除いた、この貯金箱の残高（＝取り出せる金額）
  const availableBalance = piggyBankBalance(records.filter((r) => r.id !== record?.id), null, box);
  const isOverBalance = () => amount() > availableBalance;
  const chosenDate = () => dateFromInput(s.date);
  const isDateOK = () => { const d = chosenDate(); return d !== null && d >= start.firstDay; };
  const canSave = () => amount() > 0 && !isOverBalance() && isDateOK();

  const live = {};
  const form = h('form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); save(); } });

  const dateInput = h('input', { type: 'date', id: 'piggy-date', class: 'field-input', value: s.date, min: dateInputValue(start.firstDay) });
  dateInput.addEventListener('input', () => { s.date = dateInput.value; updateLive(); });
  live.dateError = h('p', { class: 'error-text', role: 'alert' });

  live.problem = h('p', { class: 'error-text', role: 'alert' });

  const memo = h('textarea', { id: 'piggy-memo', class: 'field-input', rows: 1, maxlength: 200, placeholder: '例：家電の買い替えに使う' });
  memo.value = s.memo;
  memo.addEventListener('input', () => { s.memo = memo.value; });

  live.saveButton = h('button', { type: 'submit', class: 'btn btn-primary btn-wide mt', text: '保存' });
  live.saveNote = h('p', { class: 'section-note' });

  setChildren(form,
    h('div', { class: 'form-group' },
      h('label', { class: 'field-label', for: 'piggy-date', text: '日付' }), dateInput, live.dateError),
    h('div', { class: 'form-group' },
      h('label', { class: 'field-label', for: 'piggy-amount', text: '取り出す金額' }),
      amountInput('piggy-amount', s.amountText, (text) => { s.amountText = text; updateLive(); }),
      h('p', { class: 'section-note', text: `${piggyBoxName(box)}の残高：${yen(availableBalance)}` }),
      live.problem,
      h('p', { class: 'section-note', text: '取り出したお金は、その月に使えるお金に加わります（収入には入りません）。' })),
    h('div', { class: 'form-group' },
      h('label', { class: 'field-label', for: 'piggy-memo', text: 'メモ' }), memo),
    live.saveButton,
    live.saveNote,
    record ? h('button', { type: 'button', class: 'btn btn-danger btn-wide mt', text: 'この記録を削除', onclick: confirmDelete }) : null,
  );
  body.append(form);

  function updateLive() {
    live.dateError.textContent = isDateOK() ? '' : `${start.displayName}（使い始めた月）より前の日付は選べません。`;
    live.problem.textContent = isOverBalance()
      ? `残高が足りません。取り出せるのは ${yen(Math.max(availableBalance, 0))} までです。` : '';
    live.saveButton.disabled = !canSave();
    live.saveNote.textContent = amount() === 0 ? '金額を入力すると、保存できます。' : '';
  }

  async function save() {
    if (!canSave()) return;
    const picked = chosenDate();
    // 日にちを変えていなければ、元の時刻のままにします
    const date = record && isSameDay(record.date, picked) ? record.date : isoDate(picked);
    try {
      await savePiggyWithdrawal(record, { date, amount: amount(), memo: s.memo, box });
      close(true);
    } catch (error) {
      await showAlert({ title: '保存できませんでした', message: String(error.message || error) });
    }
  }

  async function confirmDelete() {
    const ok = await showAlert({
      title: 'この記録を削除しますか？',
      message: '削除した記録は元にもどせません。',
      buttons: [{ label: 'キャンセル', value: false }, { label: '削除', value: true, style: 'danger' }],
    });
    if (!ok) return;
    await deletePiggyRecord(record);
    close(true);
  }

  updateLive();
}

// ---------- 手入力（収支とは別） ----------

// 開きます。保存・削除したら true を返します。
export function openPiggyManualEditor({ record, defaultDate, records, box }) {
  return openSheet(record ? '手入力の編集' : `${piggyBoxName(box)}の手入力`,
    (body, close) => buildManualForm(body, close, { record, defaultDate, records, box }),
    { autofocus: false }).then((result) => result === true);
}

function buildManualForm(body, close, { record, defaultDate, records, box }) {
  const start = startMonth();
  const name = piggyBoxName(box);
  const s = {
    flow: record ? record.flow : 'deposit',
    date: dateInputValue(record ? record.date : defaultDate),
    amountText: record ? String(record.amount) : '',
    memo: record ? record.memo : '',
  };
  const amount = () => Number(s.amountText || 0);

  // この記録を除いた、この貯金箱の残高
  const otherBalance = piggyBankBalance(records.filter((r) => r.id !== record?.id), null, box);
  const balanceAfter = () => (s.flow === 'deposit' ? otherBalance + amount() : otherBalance - amount());
  const isOverBalance = () => balanceAfter() < 0;
  const chosenDate = () => dateFromInput(s.date);
  const isDateOK = () => { const d = chosenDate(); return d !== null && d >= start.firstDay; };
  const canSave = () => amount() > 0 && !isOverBalance() && isDateOK();

  const live = {};
  const form = h('form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); save(); } });

  live.flowHolder = h('div');
  live.amountLabel = h('label', { class: 'field-label', for: 'piggy-manual-amount' });

  const dateInput = h('input', { type: 'date', id: 'piggy-manual-date', class: 'field-input', value: s.date, min: dateInputValue(start.firstDay) });
  dateInput.addEventListener('input', () => { s.date = dateInput.value; updateLive(); });
  live.dateError = h('p', { class: 'error-text', role: 'alert' });
  live.problem = h('p', { class: 'error-text', role: 'alert' });

  const memo = h('textarea', { id: 'piggy-manual-memo', class: 'field-input', rows: 1, maxlength: 200 });
  memo.value = s.memo;
  memo.addEventListener('input', () => { s.memo = memo.value; });

  live.saveButton = h('button', { type: 'submit', class: 'btn btn-primary btn-wide mt', text: '保存' });
  live.saveNote = h('p', { class: 'section-note' });

  setChildren(form,
    h('div', { class: 'form-group' },
      live.flowHolder,
      h('p', { class: 'section-note', text: '手入力の記録は、家計簿の収入・支出・その月に使えるお金には入りません（収支とは別です）。' })),
    h('div', { class: 'form-group' },
      h('label', { class: 'field-label', for: 'piggy-manual-date', text: '日付' }), dateInput, live.dateError),
    h('div', { class: 'form-group' },
      live.amountLabel,
      amountInput('piggy-manual-amount', s.amountText, (text) => { s.amountText = text; updateLive(); }),
      h('p', { class: 'section-note', text: `${name}の残高：${yen(otherBalance)}` }),
      live.problem),
    h('div', { class: 'form-group' },
      h('label', { class: 'field-label', for: 'piggy-manual-memo', text: 'メモ' }), memo),
    live.saveButton,
    live.saveNote,
    record ? h('button', { type: 'button', class: 'btn btn-danger btn-wide mt', text: 'この記録を削除', onclick: confirmDelete }) : null,
  );
  body.append(form);

  function drawFlow() {
    setChildren(live.flowHolder, segmented('入れる・取り出す',
      [{ value: 'deposit', label: '入れる' }, { value: 'withdrawal', label: '取り出す' }], s.flow, (value) => {
        s.flow = value;
        drawFlow();
        updateLive();
      }));
  }

  function updateLive() {
    live.amountLabel.textContent = s.flow === 'deposit' ? '入れる金額' : '取り出す金額';
    memo.placeholder = s.flow === 'deposit' ? '例：お年玉、小銭' : '例：旅行で使う';
    live.dateError.textContent = isDateOK() ? '' : `${start.displayName}（使い始めた月）より前の日付は選べません。`;
    if (!isOverBalance()) live.problem.textContent = '';
    else if (s.flow === 'withdrawal') live.problem.textContent = `残高が足りません。取り出せるのは ${yen(Math.max(otherBalance, 0))} までです。`;
    else live.problem.textContent = `この金額にすると、${name}の残高がマイナスになります。`;
    live.saveButton.disabled = !canSave();
    live.saveNote.textContent = amount() === 0 ? '金額を入力すると、保存できます。' : '';
  }

  async function save() {
    if (!canSave()) return;
    const picked = chosenDate();
    const date = record && isSameDay(record.date, picked) ? record.date : isoDate(picked);
    try {
      await savePiggyManual(record, { date, flow: s.flow, amount: amount(), memo: s.memo, box });
      close(true);
    } catch (error) {
      await showAlert({ title: '保存できませんでした', message: String(error.message || error) });
    }
  }

  async function confirmDelete() {
    // 入れた記録を消して、残高がマイナスになるときは消せません
    if (otherBalance < 0) {
      await showAlert({
        title: '削除できません',
        message: `この記録を消すと、${name}の残高がマイナスになります。先に、取り出した記録を直してください。`,
      });
      return;
    }
    const ok = await showAlert({
      title: 'この記録を削除しますか？',
      message: '削除した記録は元にもどせません。',
      buttons: [{ label: 'キャンセル', value: false }, { label: '削除', value: true, style: 'danger' }],
    });
    if (!ok) return;
    await deletePiggyRecord(record);
    close(true);
  }

  drawFlow();
  updateLive();
}
