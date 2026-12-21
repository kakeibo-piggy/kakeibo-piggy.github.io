// 「設定」タブ

import { h, icon, infoText } from '../dom.js';
import { renderCategoryManagement } from './categories.js';
import { renderBackup } from './backup.js';
import { renderCardManagement } from './cards.js';

// path：アドレスの「#settings/categories」の「categories」の部分
export function settingsRoute(path) {
  switch (path[0]) {
    case 'categories':
      return { title: 'カテゴリー管理', back: '#settings', view: renderCategoryManagement() };
    case 'cards':
      return { title: 'カード管理', back: '#settings', view: renderCardManagement() };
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

function renderSettings() {
  return h('div', {},
    h('div', { class: 'group' },
      linkRow('#settings/categories', 'folder', 'カテゴリー管理'),
      linkRow('#settings/cards', 'card', 'カード管理'),
    ),
    h('div', { class: 'group mt' },
      linkRow('#settings/backup', 'drive', 'バックアップと復元'),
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
