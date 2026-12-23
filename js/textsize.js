// 家計簿の中だけの文字の大きさ（「設定」→「文字の大きさ」で選びます）
// 端末の「文字の大きさ」の設定とはつながりません。ここで選んだ大きさになります（最初は「中」）。
// 選んだ大きさは、この端末のブラウザの中だけに覚えておきます（バックアップには入れません）。

const KEY = 'kakeibo.textSize';

// iPhone版と同じく、ふつうの文字が 15・17・21 の大きさになります
export const TEXT_SIZES = [
  { id: 'small', name: '小' },
  { id: 'medium', name: '中' },
  { id: 'large', name: '大' },
];

export function currentTextSize() {
  let id = null;
  try { id = localStorage.getItem(KEY); } catch { /* 保存できない設定のブラウザ */ }
  return TEXT_SIZES.find((s) => s.id === id) || TEXT_SIZES[1];
}

// 画面に付けます（<html data-text-size="large"> のようにして、css で大きさを決めます）
export function applyTextSize() {
  document.documentElement.dataset.textSize = currentTextSize().id;
}

export function setTextSize(id) {
  try { localStorage.setItem(KEY, id); } catch { /* 保存できない設定のブラウザ */ }
  applyTextSize();
}
