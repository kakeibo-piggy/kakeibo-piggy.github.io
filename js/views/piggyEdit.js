// 貯金箱から取り出す（入力と編集の画面）。iPhone版の PiggyBankWithdrawView と同じきまりです。

import { h, openSheet, showAlert, setChildren } from '../dom.js';
import { yen } from '../money.js';
import { startMonth } from '../state.js';
import { isoDate } from '../db.js';
import { savePiggyWithdrawal, deletePiggyRecord } from '../piggybank.js';
import { piggyBankBalance, dateInputValue, dateFromInput, isSameDay } from '../calculator.js';
import { amountInput } from './fields.js';

// 開きます。保存・削除したら true を返します。
export function openPiggyWithdrawEditor({ record, defaultDate, records }) {
  return openSheet(record ? '取り出しの編集' : '貯金箱から取り出す',
    (body, close) => buildForm(body, close, { record, defaultDate, records }),
    { autofocus: false }).then((result) => result === true);
}

function buildForm(body, close, { record, defaultDate, records }) {
  const start = startMonth();
  const s = {
    date: dateInputValue(record ? record.date : defaultDate),
    amountText: record ? String(record.amount) : '',
    memo: record ? record.memo : '',
  };
  const amount = () => Number(s.amountText || 0);

  // この記録を除いた貯金箱の残高（＝取り出せる金額）
  const availableBalance = piggyBankBalance(records.filter((r) => r.id !== record?.id));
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
      h('p', { class: 'section-note', text: `貯金箱の残高：${yen(availableBalance)}` }),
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
      await savePiggyWithdrawal(record, { date, amount: amount(), memo: s.memo });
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
