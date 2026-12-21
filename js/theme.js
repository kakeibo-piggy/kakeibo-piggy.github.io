// 画面の背景の色（「設定」→「背景の色」で選びます）
// 変わるのは画面の地の色だけです。白い四角は白のままにします。
// 暗い画面（ダークモード）のときは、いつもの暗い色のままにします（css/style.css で決めています）。
// 選んだ色は、この端末のブラウザの中だけに覚えておきます（バックアップには入れません）。

const KEY = 'kakeibo.backgroundTheme';

// iPhone版と同じ並び・同じ色
export const BACKGROUND_THEMES = [
  { id: 'standard', name: '標準', color: '#f2f2f7' },
  { id: 'white', name: '白', color: '#ffffff' },
  { id: 'kinari', name: '生成り', color: '#f6f1e4' },
  { id: 'green', name: '淡い緑', color: '#e7f3e4' },
  { id: 'blue', name: '淡い青', color: '#e4eef9' },
  { id: 'pink', name: '淡いピンク', color: '#fbe8ee' },
  { id: 'orange', name: '淡いオレンジ', color: '#fceedd' },
];

export function currentBackgroundTheme() {
  let id = null;
  try { id = localStorage.getItem(KEY); } catch { /* 保存できない設定のブラウザ */ }
  return BACKGROUND_THEMES.find((t) => t.id === id) || BACKGROUND_THEMES[0];
}

// 画面に色を付けます（<html data-bg="kinari"> のようにして、css で色を変えます）
export function applyBackgroundTheme() {
  const theme = currentBackgroundTheme();
  if (theme.id === 'standard') delete document.documentElement.dataset.bg;
  else document.documentElement.dataset.bg = theme.id;
  // ブラウザの上の帯の色も合わせます（明るい画面のときだけ）
  const meta = document.querySelector('meta[name="theme-color"][media="(prefers-color-scheme: light)"]');
  if (meta) meta.setAttribute('content', theme.color);
}

export function setBackgroundTheme(id) {
  try { localStorage.setItem(KEY, id); } catch { /* 保存できない設定のブラウザ */ }
  applyBackgroundTheme();
}
