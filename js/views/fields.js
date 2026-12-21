// 入力画面で使う部品

import { h } from '../dom.js';
import { digitsOnly } from '../money.js';

// 金額の入力欄：入った文字を数字だけにします。
// 日本語入力で「変換中」のときは何もせず、文字が確定してから直します（文字が重ならないように）。
export function onNumberInput(input, onChange, maxLength = 9) {
  let composing = false;
  const apply = () => {
    const cleaned = digitsOnly(input.value, maxLength);
    if (cleaned !== input.value) input.value = cleaned;
    onChange(cleaned);
  };
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; apply(); });
  input.addEventListener('input', (event) => {
    if (composing || event.isComposing) return;
    apply();
  });
}

// 「［　　　0］円」の金額の入力欄
export function amountInput(id, value, onChange, { big = false, label = null, maxLength = 9 } = {}) {
  const input = h('input', { type: 'text', id, inputmode: 'numeric', autocomplete: 'off', placeholder: '0', value });
  onNumberInput(input, onChange, maxLength);
  return h('div', { class: big ? 'amount-field big' : 'amount-field' },
    label ? h('span', { class: 'line-label', text: label }) : null,
    input,
    h('span', { class: 'unit', text: '円' }));
}
