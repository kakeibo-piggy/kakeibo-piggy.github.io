// 積立の入力と編集の画面（iPhone版の SavingEditView と同じきまりです）

import { h, openSheet, showAlert, segmented, setChildren } from '../dom.js';
import { yen } from '../money.js';
import { startMonth } from '../state.js';
import { isoDate } from '../db.js';
import { saveSavingRecord, deleteSavingRecord, canDeleteSaving, CANNOT_DELETE_SAVING } from '../savings.js';
import { savingBalance, dateInputValue, dateFromInput, isSameDay } from '../calculator.js';
import { amountInput } from './fields.js';

// 開きます。保存・削除したら true を返します。
export function openSavingEditor({ record, flow, defaultDate, categories, records }) {
  const title = record ? '積立の編集' : (flow === 'deposit' ? '積み立てる' : '取り出す');
  return openSheet(title, (body, close) => buildForm(body, close, { record, flow, defaultDate, categories, records }),
    { autofocus: false }).then((result) => result === true);
}

function buildForm(body, close, { record, flow, defaultDate, categories, records }) {
  const start = startMonth();
  const s = {
    flow: record ? record.flow : flow,
    date: dateInputValue(record ? record.date : defaultDate),
    categoryID: record ? record.categoryID : null,
    amountText: record ? String(record.amount) : '',
    memo: record ? record.memo : '',
    // 元々ある積立（家計簿を使う前からあった分）。月の計算には入れません
    isOpening: record ? record.isOpening === true : false,
  };
  // 元々ある積立として入れるか（積み立てるときだけ）
  const opening = () => s.flow === 'deposit' && s.isOpening;

  const amount = () => Number(s.amountText || 0);
  // この記録を除いた、ほかの積立の記録
  const others = records.filter((r) => r.id !== record?.id);
  const balanceWithoutThis = (id) => savingBalance(others, { categoryID: id });

  // 選べるカテゴリー
  // 積み立てる：削除していないカテゴリー
  // 取り出す　：削除していないカテゴリー＋削除したけれど残高があるカテゴリー
  const categoryOptions = () => categories
    .filter((c) => {
      if (c.kind !== 'saving') return false;
      if (c.id === record?.categoryID) return true;
      if (!c.isArchived) return true;
      return s.flow === 'withdrawal' && balanceWithoutThis(c.id) > 0;
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);

  // 残高がマイナスにならないかのチェック。問題があればメッセージを返します
  const balanceProblem = () => {
    if (!s.categoryID || amount() <= 0) return null;
    const effect = s.flow === 'deposit' ? amount() : -amount();
    const available = balanceWithoutThis(s.categoryID);
    if (available + effect < 0) {
      if (s.flow === 'withdrawal') return `残高が足りません。取り出せるのは ${yen(Math.max(available, 0))} までです。`;
      return 'この変更をすると、積立の残高がマイナスになります。';
    }
    if (record?.categoryID && record.categoryID !== s.categoryID && balanceWithoutThis(record.categoryID) < 0) {
      return 'この変更をすると、元のカテゴリーの残高がマイナスになります。';
    }
    return null;
  };

  const chosenDate = () => dateFromInput(s.date);
  // 元々ある積立は、使い始めた月より前の日付でもかまいません
  const isDateOK = () => { const d = chosenDate(); return d !== null && (opening() || d >= start.firstDay); };
  const canSave = () => s.categoryID !== null && categoryOptions().some((c) => c.id === s.categoryID)
    && amount() > 0 && isDateOK() && balanceProblem() === null;

  const form = h('form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); save(); } });
  body.append(form);
  const live = {};

  function rebuild() {
    const focusedID = document.activeElement?.id;
    setChildren(form, sections());
    updateLive();
    if (focusedID) document.getElementById(focusedID)?.focus();
  }

  function sections() {
    const out = [];
    out.push(segmented('積み立てる・取り出す', [{ value: 'deposit', label: '積み立てる' }, { value: 'withdrawal', label: '取り出す' }], s.flow, (value) => {
      s.flow = value;
      if (!categoryOptions().some((c) => c.id === s.categoryID)) s.categoryID = null;
      rebuild();
    }));

    if (s.flow === 'deposit') {
      out.push(h('div', { class: 'form-group' },
        h('p', { class: 'field-label', text: '積立の種類' }),
        segmented('積立の種類', [{ value: 'normal', label: 'ふつうの積立' }, { value: 'opening', label: '元々ある積立' }],
          s.isOpening ? 'opening' : 'normal', (value) => {
            s.isOpening = value === 'opening';
            rebuild();
          }),
        h('p', {
          class: 'section-note',
          text: s.isOpening
            ? '家計簿を使う前から元々あった積立として入れます。積立の残高には足しますが、その月の積立や「残りの使えるお金」には入りません。使い始めた月より前の日付も選べます。'
            : '家計簿を使う前から元々あった積立は、「元々ある積立」を選ぶと、その月の使えるお金を減らさずに入れられます。',
        })));
    }

    const dateInput = h('input', { type: 'date', id: 'saving-date', class: 'field-input', value: s.date, min: opening() ? null : dateInputValue(start.firstDay) });
    dateInput.addEventListener('input', () => { s.date = dateInput.value; updateLive(); });
    live.dateError = h('p', { class: 'error-text', role: 'alert' });
    out.push(h('div', { class: 'form-group' },
      h('label', { class: 'field-label', for: 'saving-date', text: '日付' }), dateInput, live.dateError));

    const options = categoryOptions();
    if (options.length === 0) {
      out.push(h('div', { class: 'form-group' },
        h('p', { class: 'field-label', text: '積立カテゴリー' }),
        h('div', { class: 'group' }, h('p', {
          class: 'empty', text: '積立カテゴリーがまだありません。\n「設定」タブの「カテゴリー管理」で、「積立」のカテゴリーを登録してください。',
        }))));
    } else {
      const select = h('select', { id: 'saving-category', class: 'field-select' },
        h('option', { value: '', text: '選んでください', selected: !s.categoryID }),
        options.map((c) => h('option', {
          value: c.id, selected: c.id === s.categoryID,
          text: `${c.isArchived ? `${c.name}（削除済み）` : c.name}　残高 ${yen(balanceWithoutThis(c.id))}`,
        })));
      select.addEventListener('change', () => { s.categoryID = select.value || null; updateLive(); });
      out.push(h('div', { class: 'form-group' },
        h('label', { class: 'field-label', for: 'saving-category', text: '積立カテゴリー' }), select));
    }

    live.balanceNote = h('p', { class: 'section-note' });
    live.problem = h('p', { class: 'error-text', role: 'alert' });
    out.push(h('div', { class: 'form-group' },
      h('label', { class: 'field-label', for: 'saving-amount', text: s.flow === 'deposit' ? '積み立てる金額' : '取り出す金額' }),
      amountInput('saving-amount', s.amountText, (text) => { s.amountText = text; updateLive(); }),
      live.balanceNote,
      live.problem,
      s.flow === 'withdrawal'
        ? h('p', { class: 'section-note', text: '取り出したお金は、その月に使えるお金に加わります（収入には入りません）。' })
        : null));

    const memo = h('textarea', {
      id: 'saving-memo', class: 'field-input', rows: 1, maxlength: 200,
      placeholder: opening() ? '例：使う前から貯めていた分' : s.flow === 'deposit' ? '例：毎月の積立' : '例：旅行代に使う',
    });
    memo.value = s.memo;
    memo.addEventListener('input', () => { s.memo = memo.value; });
    out.push(h('div', { class: 'form-group' }, h('label', { class: 'field-label', for: 'saving-memo', text: 'メモ' }), memo));

    live.saveButton = h('button', { type: 'submit', class: 'btn btn-primary btn-wide mt', text: '保存' });
    live.saveNote = h('p', { class: 'section-note' });
    out.push(live.saveButton, live.saveNote);

    if (record) {
      out.push(h('button', { type: 'button', class: 'btn btn-danger btn-wide mt', text: 'この記録を削除', onclick: confirmDelete }));
    }
    return out;
  }

  function updateLive() {
    live.dateError.textContent = isDateOK() ? ''
      : chosenDate() === null ? '日付を選んでください。'
      : `${start.displayName}（使い始めた月）より前の日付は、「元々ある積立」のときだけ選べます。`;
    live.balanceNote.textContent = s.categoryID ? `このカテゴリーの残高：${yen(balanceWithoutThis(s.categoryID))}` : '';
    const problem = balanceProblem();
    live.problem.textContent = problem || '';
    const ok = canSave();
    live.saveButton.disabled = !ok;
    let note = '';
    if (!ok && problem === null) note = isDateOK() ? 'カテゴリーと金額を入力すると、保存できます。' : '日付を直すと、保存できます。';
    live.saveNote.textContent = note;
  }

  async function save() {
    if (!canSave()) return;
    const category = categoryOptions().find((c) => c.id === s.categoryID);
    const picked = chosenDate();
    const date = record && isSameDay(record.date, picked) ? record.date : isoDate(picked);
    try {
      await saveSavingRecord(record, {
        date,
        flow: s.flow,
        amount: amount(),
        categoryID: s.categoryID,
        categoryName: category?.name ?? record?.categoryName ?? '',
        memo: s.memo,
        isOpening: opening(),
      });
      close(true);
    } catch (error) {
      await showAlert({ title: '保存できませんでした', message: String(error.message || error) });
    }
  }

  async function confirmDelete() {
    if (!canDeleteSaving(record, records)) {
      await showAlert(CANNOT_DELETE_SAVING);
      return;
    }
    const ok = await showAlert({
      title: 'この記録を削除しますか？',
      message: '削除した記録は元にもどせません。',
      buttons: [{ label: 'キャンセル', value: false }, { label: '削除', value: true, style: 'danger' }],
    });
    if (!ok) return;
    await deleteSavingRecord(record);
    close(true);
  }

  rebuild();
}
