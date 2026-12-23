// 「設定」タブ

import { h, icon, infoText, segmented } from '../dom.js';
import { renderCategoryManagement } from './categories.js';
import { renderBackup } from './backup.js';
import { renderCardManagement } from './cards.js';
import { renderLockSettings } from './lock.js';
import { TEXT_SIZES, currentTextSize, setTextSize } from '../textsize.js';
import { BACKGROUND_THEMES, currentBackgroundTheme, setBackgroundTheme } from '../theme.js';

// path：アドレスの「#settings/categories」の「categories」の部分
export function settingsRoute(path) {
  switch (path[0]) {
    case 'categories':
      return { title: 'カテゴリー管理', back: '#settings', view: renderCategoryManagement() };
    case 'cards':
      return { title: 'カード管理', back: '#settings', view: renderCardManagement() };
    case 'lock':
      return { title: 'アプリの鍵', back: '#settings', view: renderLockSettings() };
    case 'background':
      return { title: '背景の色', back: '#settings', view: renderBackgroundThemes() };
    case 'backup':
      return { title: 'バックアップと復元', back: '#settings', view: renderBackup() };
    default:
      return { title: '設定', view: renderSettings() };
  }
}

function linkRow(href, iconName, title) {
  return h('a', { class: 'row', href },
    h('span', { class: 'row-icon' }, icon(iconName)),
    h('span', { class: 'grow title', text: title }),
    icon('chevron'));
}

// 「文字の大きさ」の切り替え（選ぶと、すぐに変わります）
function textSizeSection() {
  const box = h('div');
  const draw = () => {
    box.replaceChildren(segmented('文字の大きさ', TEXT_SIZES.map((s) => ({ value: s.id, label: s.name })), currentTextSize().id, (id) => {
      setTextSize(id);
      draw();
    }));
  };
  draw();
  return [
    h('h2', { class: 'section-title', text: '文字の大きさ' }),
    h('div', { class: 'group' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, box))),
    h('p', { class: 'section-note', text: '家計簿の中だけの文字の大きさです。選ぶと、すぐに変わります。スマホやパソコンの文字の大きさの設定とは関係ありません。' }),
  ];
}

function renderSettings() {
  return h('div', {},
    textSizeSection(),
    h('div', { class: 'group' },
      linkRow('#settings/categories', 'folder', 'カテゴリー管理'),
      linkRow('#settings/cards', 'card', 'カード管理'),
    ),
    h('div', { class: 'group mt' },
      linkRow('#settings/backup', 'drive', 'バックアップと復元'),
    ),
    h('div', { class: 'group mt' },
      linkRow('#settings/lock', 'lock', 'アプリの鍵'),
      linkRow('#settings/background', 'palette', '背景の色'),
    ),
    h('h2', { class: 'section-title', text: 'このアプリについて' }),
    h('div', { class: 'group' },
      h('div', { class: 'row' },
        infoText('家計簿のデータは、この端末のブラウザの中だけに保存されます。外部には送信しません。', 'lock')),
      h('a', { class: 'row', href: 'privacy.html' },
        h('span', { class: 'grow', text: 'プライバシーポリシー' }),
        icon('chevron')),
    ),
  );
}

// 「背景の色」を選ぶ画面
function renderBackgroundThemes() {
  const list = h('div', { class: 'group' });
  const draw = () => {
    const selected = currentBackgroundTheme().id;
    list.replaceChildren(...BACKGROUND_THEMES.map((theme) => h('button', {
      type: 'button',
      class: 'row theme-row',
      'aria-pressed': String(theme.id === selected),
      onclick: () => { setBackgroundTheme(theme.id); draw(); },
    },
    h('span', { class: `theme-swatch theme-swatch-${theme.id}`, 'aria-hidden': 'true' }),
    h('span', { class: 'grow title', text: theme.name }),
    theme.id === selected ? icon('check', '選択中') : null)));
  };
  draw();
  return h('div', {},
    list,
    h('p', { class: 'section-note', text: '選ぶと、すぐに画面の色が変わります。記録や金額がのっている白い四角は、白のままです。暗い画面（ダークモード）のときは、いつもの暗い色になります。' }),
  );
}
