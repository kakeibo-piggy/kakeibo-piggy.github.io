// 収入・支出の入力と編集の画面（iPhone版の RecordEditView と同じきまりです）

import { h, icon, openSheet, showAlert, segmented, setChildren } from '../dom.js';
import { parseYen, yen } from '../money.js';
import { onNumberInput, halfWidthNote } from './fields.js';
import { startMonth } from '../state.js';
import { newID, isoDate } from '../db.js';
import { activeCards } from '../cards.js';
import { saveMoneyRecord, deleteMoneyRecord } from '../records.js';
import {
  totalIncludingTax, taxBreakdown, paymentDate, cardRuleText, fullDateText,
  dateInputValue, dateFromInput, isSameDay,
} from '../calculator.js';

// 入力画面を開きます。保存・削除したら true を返します。
// record：編集する記録（新しく入力するときは null）
export function openRecordEditor({ record, defaultDate, categories, cards }) {
  const title = record ? '記録の編集' : '記録する';
  // 開いたときに日付の入力が勝手に開かないように、最初の入力欄には自動で入りません
  return openSheet(title, (body, close) => buildForm(body, close, { record, defaultDate, categories, cards }), { autofocus: false })
    .then((result) => result === true);
}

let lineKey = 0;
const newLine = (amountText = '', taxRate = 10) => ({ key: ++lineKey, amountText, taxRate });

function buildForm(body, close, { record, defaultDate, categories, cards }) {
  const start = startMonth();
  const startDate = start.firstDay;

  // ---------- 入力の中身 ----------
  const s = {
    kind: record ? record.kind : 'expense',
    date: dateInputValue(record ? record.date : defaultDate),
    categoryID: record ? record.categoryID : null,
    memo: record ? record.memo : '',
    incomeText: '',
    priceType: 'taxIncluded',
    lines: [newLine()],
    paidText: '',
    paidEdited: false,
    paymentMethod: record && record.paymentMethod === 'card' ? 'card' : 'cash',
    cardID: record ? record.cardID : null,
  };

  if (record) {
    if (record.kind === 'income') {
      s.incomeText = String(record.amount);
    } else {
      s.priceType = record.lines?.[0]?.priceTypeRaw === 'taxExcluded' ? 'taxExcluded' : 'taxIncluded';
      // 税抜の明細は保存した税率（「消費税なし」は0）のまま、税込の明細は10％を選んだ形にしておきます
      const inputs = (record.lines || []).map((line) => newLine(
        String(line.amount), s.priceType === 'taxExcluded' ? line.taxRate : 10));
      const edited = record.amount !== totalIncludingTax(record.lines || []);
      s.lines = inputs.length > 0 ? inputs : [newLine(String(record.amount))];
      s.paidText = edited ? String(record.amount) : '';
      s.paidEdited = edited && inputs.length > 0;
    }
  }

  // ---------- 計算 ----------

  // 選べるカテゴリー（削除していないもの。編集中の記録が削除済みカテゴリーなら、それも出します）
  const categoryOptions = () => categories
    .filter((c) => c.kind === s.kind && (!c.isArchived || c.id === record?.categoryID))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  // 選べるカード（削除していないもの。編集中の記録が削除済みカードなら、それも出します）
  const cardOptions = () => [
    ...activeCards(cards),
    ...cards.filter((c) => c.isArchived && c.id === record?.cardID),
  ];

  // 明細を保存する形にしたもの（0円の行は入れません）
  const receiptLines = () => s.lines
    .map((line) => ({ amount: parseYen(line.amountText), taxRate: line.taxRate }))
    .filter((line) => line.amount > 0)
    .map((line) => ({
      id: newID(),
      amount: line.amount,
      priceTypeRaw: s.priceType,
      taxRate: s.priceType === 'taxExcluded' ? line.taxRate : 0,
    }));

  const calculated = () => totalIncludingTax(receiptLines());

  const finalAmount = () => {
    if (s.kind === 'income') return parseYen(s.incomeText);
    return s.paidEdited ? parseYen(s.paidText) : calculated();
  };

  const chosenDate = () => dateFromInput(s.date);
  const isDateOK = () => {
    const d = chosenDate();
    return d !== null && d >= startDate;
  };

  const isCardChosen = () => s.kind === 'income' || s.paymentMethod === 'cash'
    || cardOptions().some((c) => c.id === s.cardID);

  const canSave = () => s.categoryID !== null && categoryOptions().some((c) => c.id === s.categoryID)
    && finalAmount() > 0 && isDateOK() && isCardChosen();

  // ---------- 画面 ----------
  const form = h('form', { novalidate: true, onsubmit: (event) => { event.preventDefault(); save(); } });
  body.append(form);

  // 入力中に変わる部分（作り直さずに、中身だけ書き換えます）
  const live = {};

  function rebuild() {
    const focusedID = document.activeElement?.id;
    setChildren(form, sections());
    updateLive();
    if (focusedID) document.getElementById(focusedID)?.focus();
  }

  function sections() {
    const out = [];

    // 収入・支出
    out.push(segmented('収入・支出', [{ value: 'income', label: '収入' }, { value: 'expense', label: '支出' }], s.kind, (value) => {
      s.kind = value;
      // 種類を変えたら、合わないカテゴリーの選択を外します
      if (!categoryOptions().some((c) => c.id === s.categoryID)) s.categoryID = null;
      rebuild();
    }));

    // 日付
    const dateInput = h('input', {
      type: 'date', id: 'record-date', class: 'field-input', value: s.date, min: dateInputValue(startDate), required: true,
    });
    dateInput.addEventListener('input', () => { s.date = dateInput.value; updateLive(); });
    live.dateError = h('p', { class: 'error-text', role: 'alert' });
    out.push(h('div', { class: 'form-group' },
      h('label', { class: 'field-label', for: 'record-date', text: '日付' }), dateInput, live.dateError));

    // カテゴリー
    const options = categoryOptions();
    const kindName = s.kind === 'income' ? '収入' : '支出';
    if (options.length === 0) {
      out.push(h('div', { class: 'form-group' },
        h('p', { class: 'field-label', text: 'カテゴリー' }),
        h('div', { class: 'group' }, h('p', {
          class: 'empty',
          text: `${kindName}のカテゴリーがまだありません。\n「設定」タブの「カテゴリー管理」で登録してください。`,
        }))));
    } else {
      const select = h('select', { id: 'record-category', class: 'field-select' },
        h('option', { value: '', text: '選んでください', selected: !s.categoryID }),
        options.map((c) => h('option', {
          value: c.id, selected: c.id === s.categoryID, text: c.isArchived ? `${c.name}（削除済み）` : c.name,
        })));
      select.addEventListener('change', () => { s.categoryID = select.value || null; updateLive(); });
      out.push(h('div', { class: 'form-group' },
        h('label', { class: 'field-label', for: 'record-category', text: 'カテゴリー' }), select));
    }

    if (s.kind === 'income') {
      // 収入の金額
      out.push(h('div', { class: 'form-group' },
        h('label', { class: 'field-label', for: 'record-income', text: '金額' }),
        amountField('record-income', s.incomeText, (text) => { s.incomeText = text; }),
        halfWidthNote()));
    } else {
      out.push(paymentSection());
      out.push(linesSection());
      out.push(paidSection());
    }

    // メモ
    const memo = h('textarea', {
      id: 'record-memo', class: 'field-input', rows: 1, placeholder: '例：スーパーで買い物', maxlength: 200,
    });
    memo.value = s.memo;
    memo.addEventListener('input', () => { s.memo = memo.value; });
    out.push(h('div', { class: 'form-group' },
      h('label', { class: 'field-label', for: 'record-memo', text: 'メモ' }), memo));

    // 保存
    live.saveButton = h('button', { type: 'submit', class: 'btn btn-primary btn-wide mt', text: '保存' });
    live.saveNote = h('p', { class: 'section-note' });
    out.push(live.saveButton, live.saveNote);

    if (record) {
      out.push(h('button', {
        type: 'button', class: 'btn btn-danger btn-wide mt', text: 'この記録を削除', onclick: confirmDelete,
      }));
    }
    return out;
  }

  // 金額の入力欄（数字だけ入ります）
  function amountField(id, value, onInput, { big = false, label = null } = {}) {
    const input = h('input', {
      type: 'text', id, inputmode: 'numeric', autocomplete: 'off', placeholder: '0', value,
    });
    onNumberInput(input, (cleaned) => {
      onInput(cleaned);
      updateLive();
    });
    return h('div', { class: big ? 'amount-field big' : 'amount-field' },
      label ? h('span', { class: 'line-label', text: label }) : null,
      input,
      h('span', { class: 'unit', text: '円' }));
  }

  // 支払い方法
  function paymentSection() {
    const parts = [
      h('p', { class: 'field-label', text: '支払い方法' }),
      segmented('支払い方法', [{ value: 'cash', label: '現金' }, { value: 'card', label: 'カード' }], s.paymentMethod, (value) => {
        s.paymentMethod = value;
        rebuild();
      }),
    ];
    live.cardNote = h('p', { class: 'section-note pre-line' });
    if (s.paymentMethod === 'card') {
      const options = cardOptions();
      if (options.length === 0) {
        parts.push(h('div', { class: 'group mt' }, h('p', {
          class: 'empty', text: 'カードがまだありません。\n「設定」タブの「カード管理」で登録してください。',
        })));
      } else {
        const select = h('select', { id: 'record-card', class: 'field-select mt', 'aria-label': 'カード' },
          h('option', { value: '', text: '選んでください', selected: !s.cardID }),
          options.map((c) => h('option', {
            value: c.id, selected: c.id === s.cardID, text: c.isArchived ? `${c.name}（削除済み）` : c.name,
          })));
        select.addEventListener('change', () => { s.cardID = select.value || null; updateLive(); });
        parts.push(select);
      }
      parts.push(live.cardNote);
    }
    return h('div', { class: 'form-group' }, parts);
  }

  // 金額（税込・税抜と明細）
  function linesSection() {
    const parts = [
      h('p', { class: 'field-label', text: '金額' }),
      segmented('入力する金額', [{ value: 'taxIncluded', label: '税込' }, { value: 'taxExcluded', label: '税抜' }], s.priceType, (value) => {
        s.priceType = value;
        rebuild();
      }),
    ];
    s.lines.forEach((line, index) => {
      const field = amountField(`record-line-${line.key}`, line.amountText, (text) => { line.amountText = text; }, {
        label: s.lines.length > 1 ? `明細${index + 1}` : null,
      });
      const block = h('div', { class: 'line-block' },
        h('div', { class: 'line-head' },
          field,
          s.lines.length > 1
            ? h('button', {
              type: 'button', class: 'small-danger', text: '削除', 'aria-label': `明細${index + 1}を削除`,
              onclick: () => { s.lines.splice(index, 1); rebuild(); },
            })
            : null),
        s.priceType === 'taxExcluded'
          ? segmented(`明細${index + 1}の税率`, [
            { value: 10, label: '10％' }, { value: 8, label: '8％' }, { value: 0, label: '消費税なし' },
          ], line.taxRate, (value) => { line.taxRate = value; rebuild(); })
          : null);
      parts.push(block);
    });
    parts.push(h('button', {
      type: 'button', class: 'link-button',
      onclick: () => {
        s.lines.push(newLine('', s.lines[s.lines.length - 1]?.taxRate ?? 10));
        rebuild();
        const last = s.lines[s.lines.length - 1];
        document.getElementById(`record-line-${last.key}`)?.focus();
      },
    }, icon('plus'), '明細を追加（税率の違う商品があるとき）'));
    parts.push(halfWidthNote());
    live.breakdown = h('div', { class: 'section-note' });
    parts.push(live.breakdown);
    return h('div', { class: 'form-group' }, parts);
  }

  // 実際に支払った金額
  function paidSection() {
    const input = h('input', {
      type: 'text', id: 'record-paid', inputmode: 'numeric', autocomplete: 'off', placeholder: '0',
    });
    onNumberInput(input, (cleaned) => {
      s.paidText = cleaned;
      s.paidEdited = true;
      updateLive();
    });
    live.paidInput = input;
    live.paidReset = h('div');
    return h('div', { class: 'form-group' },
      h('label', { class: 'field-label', for: 'record-paid', text: '実際に支払った金額' }),
      h('div', { class: 'amount-field big' }, input, h('span', { class: 'unit', text: '円' })),
      live.paidReset,
      h('p', { class: 'section-note', text: 'レシートと金額が違うときは、ここを直してください。集計にはこの金額を使います。' }));
  }

  // 入力中に変わる部分を書き換えます
  function updateLive() {
    // 日付
    if (live.dateError) {
      live.dateError.textContent = isDateOK() ? '' : `${start.displayName}（使い始めた月）より前の日付は選べません。`;
    }

    if (s.kind === 'expense') {
      const calc = calculated();

      // 実際に支払った金額（手で直していなければ、計算した金額を出します）
      if (live.paidInput && document.activeElement !== live.paidInput) {
        live.paidInput.value = s.paidEdited ? s.paidText : (calc > 0 ? String(calc) : '');
      }
      if (live.paidReset) {
        setChildren(live.paidReset);
        if (s.paidEdited && parseYen(s.paidText) !== calc) {
          live.paidReset.append(
            h('p', { class: 'section-note', text: `計算した金額：${yen(calc)}` }),
            h('button', {
              type: 'button', class: 'link-button', text: '計算した金額にもどす',
              onclick: () => { s.paidEdited = false; s.paidText = ''; updateLive(); },
            }));
        }
      }

      // 税率ごとの内訳
      if (live.breakdown) {
        setChildren(live.breakdown);
        if (s.priceType === 'taxExcluded') {
          const lines = s.lines.map((l) => ({ amount: parseYen(l.amountText), taxRate: l.taxRate }));
          for (const item of taxBreakdown(lines)) {
            const name = item.rate === 0 ? '消費税なし' : `${item.rate}％対象`;
            live.breakdown.append(h('div', { text: `${name}：${yen(item.subtotal)}　消費税 ${yen(item.tax)}` }));
          }
        }
      }

      // 引き落とし予定（引き落とし済みのときは、その日）
      if (live.cardNote) {
        const card = cardOptions().find((c) => c.id === s.cardID);
        const d = chosenDate();
        let text = '';
        if (card && d) {
          if (keepsPaymentStatus() && record.withdrawnAt) {
            text = `引き落とし済み：${fullDateText(record.withdrawnAt)}\n支出は、買った日の月に入ります。`;
          } else if (keepsPaymentStatus() && record.scheduledPaymentDate) {
            text = `引き落とし予定：${fullDateText(record.scheduledPaymentDate)}（日付を変更しています）\n支出は、買った日の月に入ります。`;
          } else {
            text = `引き落とし予定：${fullDateText(paymentDate(d, card))}（${cardRuleText(card)}）\n支出は、買った日の月に入ります。`;
          }
        }
        live.cardNote.textContent = text;
      }
    }

    // 保存ボタン
    if (live.saveButton) {
      const ok = canSave();
      live.saveButton.disabled = !ok;
      let note = '';
      if (!ok) {
        if (!isDateOK()) note = '日付を直すと、保存できます。';
        else if (!isCardChosen()) note = 'カードを選ぶと、保存できます。';
        else note = 'カテゴリーと金額を入力すると、保存できます。';
      }
      live.saveNote.textContent = note;
    }
  }

  // 支払い方法・カード・買った日を変えていないか（変えたときは、引き落とし予定日をカードのルールにもどします）
  function keepsPaymentStatus() {
    if (!record) return false;
    const d = chosenDate();
    return s.kind === 'expense' && s.paymentMethod === 'card' && record.paymentMethod === 'card'
      && record.cardID === s.cardID && d !== null && isSameDay(record.date, d);
  }

  async function save() {
    if (!canSave()) return;
    const category = categoryOptions().find((c) => c.id === s.categoryID);
    const card = cardOptions().find((c) => c.id === s.cardID);
    const useCard = s.kind === 'expense' && s.paymentMethod === 'card' && card;

    // 日にちを変えていなければ、元の時刻のままにします
    const picked = chosenDate();
    const date = record && isSameDay(record.date, picked) ? record.date : isoDate(picked);

    try {
      await saveMoneyRecord(record, {
        date,
        kind: s.kind,
        amount: finalAmount(),
        lines: s.kind === 'expense' ? receiptLines() : [],
        categoryID: s.categoryID,
        categoryName: category?.name ?? record?.categoryName ?? '',
        memo: s.memo,
        paymentMethod: useCard ? 'card' : 'cash',
        cardID: useCard ? card.id : null,
        cardName: useCard ? card.name : '',
        // カードや買った日を変えたときは、手で変えた引き落とし予定日を消します。
        // カード払いでなくなったときは、引き落とし済みの日付も消します。
        ...(record && !keepsPaymentStatus() ? { scheduledPaymentDate: undefined } : {}),
        ...(record && !useCard ? { withdrawnAt: undefined } : {}),
      });
      close(true);
    } catch (error) {
      await showAlert({ title: '保存できませんでした', message: String(error.message || error) });
    }
  }

  async function confirmDelete() {
    const ok = await showAlert({
      title: 'この記録を削除しますか？',
      message: record.withdrawnAt
        ? '削除した記録は元にもどせません。この買い物は引き落とし済みです。削除すると、口座の残高の計算からも外れます。'
        : '削除した記録は元にもどせません。',
      buttons: [{ label: 'キャンセル', value: false }, { label: '削除', value: true, style: 'danger' }],
    });
    if (!ok) return;
    await deleteMoneyRecord(record);
    close(true);
  }

  rebuild();
}
