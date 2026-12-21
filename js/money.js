// 金額の表示と、入力された文字の整理（iPhone版の Money.swift と同じきまりです）

const formatter = new Intl.NumberFormat('ja-JP');

// 1234 → 「1,234円」
export function yen(value) {
  return formatter.format(value) + '円';
}

// 入力された文字から、数字だけを残します（全角の数字は半角にします）
// 長すぎる金額にならないように、9けた（9億円台）までにします。
export function digitsOnly(text, maxLength = 9) {
  const halfWidth = String(text).replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  const digits = halfWidth.replace(/[^0-9]/g, '');
  // 先頭の 0 を取ります（「0」だけのときは残します）
  let trimmed = digits.replace(/^0+/, '');
  if (trimmed === '' && digits !== '') trimmed = '0';
  return trimmed.slice(0, maxLength);
}

// 「1234」→ 1234（空っぽなら 0）
export function parseYen(text) {
  const digits = digitsOnly(text);
  return digits === '' ? 0 : parseInt(digits, 10);
}
