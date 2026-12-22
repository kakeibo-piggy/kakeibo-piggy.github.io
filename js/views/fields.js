// 入力画面で使う部品

import { h } from '../dom.js';
import { digitsOnly } from '../money.js';

// 金額の入力欄：入った文字を数字だけにします。
// 日本語入力で「変換中」のときは何もせず、文字が確定してから直します（文字が重ならないように）。
// 全角で入れたときは、日本語入力の確定がすっかり終わってから（少し待ってから）半角の数字に直します。
// 確定の途中で直すと、日本語入力が同じ数字をもう一度入れて、けたが増えてしまうことがあるためです。
export function onNumberInput(input, onChange, maxLength = 9) {
  let composing = false;
  let timer = null;
  const apply = () => {
    if (composing) return;
    const cleaned = digitsOnly(input.value, maxLength);
    if (cleaned !== input.value) {
      input.value = cleaned;
      // 文字を直したあとは、カーソルを最後に置きます
      if (document.activeElement === input) input.setSelectionRange(cleaned.length, cleaned.length);
    }
    onChange(cleaned);
  };
  const applyLater = () => {
    clearTimeout(timer);
    timer = setTimeout(apply, 50);
  };
  input.addEventListener('compositionstart', () => { composing = true; clearTimeout(timer); });
  input.addEventListener('compositionend', () => { composing = false; applyLater(); });
  input.addEventListener('input', (event) => {
    if (composing || event.isComposing) return;
    // 全角の文字がまじっているときは、少し待ってから直します
    if (/[^0-9]/.test(input.value)) applyLater();
    else apply();
  });
  // 欄からほかへ移ったときにも、もう一度整えます
  input.addEventListener('blur', () => { clearTimeout(timer); composing = false; apply(); });
}

// 金額の欄の下に出す説明
export const HALF_WIDTH_NOTE = '金額は半角の数字で入れてください（キーボードの「英数」キーで半角になります）。';
export function halfWidthNote() {
  return h('p', { class: 'section-note half-width-note', text: HALF_WIDTH_NOTE });
}

// 「［　　　0］円」の金額の入力欄
// note：欄の下に「金額は半角の数字で…」の説明を出すか（同じ画面に何回も出ないように、消せるようにしています）
export function amountInput(id, value, onChange, { big = false, label = null, maxLength = 9, note = true } = {}) {
  const input = h('input', { type: 'text', id, inputmode: 'numeric', autocomplete: 'off', placeholder: '0', value });
  onNumberInput(input, onChange, maxLength);
  const field = h('div', { class: big ? 'amount-field big' : 'amount-field' },
    label ? h('span', { class: 'line-label', text: label }) : null,
    input,
    h('span', { class: 'unit', text: '円' }));
  return note ? h('div', {}, field, halfWidthNote()) : field;
}
