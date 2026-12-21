// いくつかの画面で使う部品

import { h, icon } from './dom.js';
import { yen } from './money.js';

// 「◀ 2027年6月 ▶」の月の切り替え
// minimum より前、maximum より先には行けません。
export function monthSwitcher(yearMonth, minimum, maximum, onChange) {
  return h('div', { class: 'month-switcher' },
    h('button', {
      type: 'button', class: 'round-button', 'aria-label': '前の月',
      disabled: yearMonth.id <= minimum.id,
      onclick: () => onChange(yearMonth.previous),
    }, icon('back')),
    h('div', { class: 'title', 'aria-live': 'polite', 'aria-label': yearMonth.displayName },
      h('span', { text: `${yearMonth.year}年` }),
      h('span', { text: `${yearMonth.month}月` })),
    h('button', {
      type: 'button', class: 'round-button', 'aria-label': '次の月',
      disabled: yearMonth.id >= maximum.id,
      onclick: () => onChange(yearMonth.next),
    }, icon('chevron')),
  );
}

// 「2027年」の年の切り替え
export function yearSwitcher(year, minimum, maximum, onChange) {
  return h('div', { class: 'month-switcher' },
    h('button', {
      type: 'button', class: 'round-button', 'aria-label': '前の年',
      disabled: year <= minimum, onclick: () => onChange(year - 1),
    }, icon('back')),
    h('div', { class: 'title', 'aria-live': 'polite', text: `${year}年` }),
    h('button', {
      type: 'button', class: 'round-button', 'aria-label': '次の年',
      disabled: year >= maximum, onclick: () => onChange(year + 1),
    }, icon('chevron')),
  );
}

// 金額の数字（色の名前：income・expense・saving・piggy・muted。signColored ならプラス青・マイナス赤）
export function amountText(value, { color = null, signColored = false, prefix = '', className = '' } = {}) {
  let colorClass = color ? `c-${color}` : '';
  if (signColored) colorClass = value < 0 ? 'c-expense' : 'c-income';
  return h('span', { class: `amount ${colorClass} ${className}`.trim(), text: prefix + yen(value) });
}

// 色の小さな丸（income・expense・saving・piggy）
export function dot(color) {
  return h('span', { class: `dot ${color}`, 'aria-hidden': 'true' });
}

// 画面の下に固定するボタンの帯
// 文字が大きくてボタンが2段になったときも、画面の最後の行がボタンにかくれないように、
// 下のすき間（spacer）の高さをボタンの帯と同じにします。
export function actionBar(...buttons) {
  const spacer = h('div', { class: 'action-spacer' });
  const bar = h('div', { class: 'action-bar' }, h('div', { class: 'inner' }, buttons));
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => {
      if (bar.offsetHeight > 0) spacer.style.height = `${bar.offsetHeight + 8}px`;
    }).observe(bar);
  }
  return [spacer, bar];
}
