// カテゴリー管理の画面（収入・支出・積立）

import { h, icon, infoText, showAlert, openSheet, segmented, setChildren } from '../dom.js';
import {
  CATEGORY_KINDS, kindLabel, loadCategories, activeCategories, trimName, isNameTaken,
  addCategory, renameCategory, archiveCategory, saveOrder,
} from '../categories.js';

// 画面を移っても、選んでいた種類を覚えておきます
let selectedKind = 'income';

export function renderCategoryManagement() {
  const container = h('div');
  let isReordering = false;

  async function refresh() {
    const all = await loadCategories();
    const list = activeCategories(all, selectedKind);

    const rows = list.length === 0
      ? [h('p', { class: 'empty', text: 'まだカテゴリーがありません。\n下の「＋カテゴリー追加」から登録してください。' })]
      : list.map((category, index) => (isReordering
        ? h('div', { class: 'row' },
          h('span', { class: 'grow title', text: category.name }),
          h('div', { class: 'move-buttons' },
            h('button', {
              type: 'button', class: 'icon-button', text: '↑', disabled: index === 0,
              'aria-label': `${category.name}を上へ`,
              onclick: async () => { await move(list, index, -1); },
            }),
            h('button', {
              type: 'button', class: 'icon-button', text: '↓', disabled: index === list.length - 1,
              'aria-label': `${category.name}を下へ`,
              onclick: async () => { await move(list, index, 1); },
            }),
          ),
        )
        : h('button', {
          type: 'button', class: 'row',
          onclick: () => openRename(all, category),
        },
        h('span', { class: 'grow title', text: category.name }),
        icon('chevron'))));

    const notes = [];
    if (list.length > 0 && !isReordering) notes.push('押すと、名前の変更と削除ができます。');
    if (selectedKind === 'expense') {
      notes.push('グラフでは、上から8番目までのカテゴリーにそれぞれちがう色が付きます。9番目より下は、灰色の「その他」にまとめて表示されます。色を付けたいカテゴリーは、「並べ替え」で上に動かしてください。');
    }

    setChildren(container, segmented('種類', CATEGORY_KINDS, selectedKind, (value) => {
        selectedKind = value;
        isReordering = false;
        refresh();
      }),
      h('div', { class: 'group mt' },
        h('div', { class: 'row' },
          infoText('カテゴリーを削除しても、過去の収入・支出・積立の記録や集計結果は保持されます。')),
      ),
      h('div', { class: 'toolbar-row' },
        list.length > 1
          ? h('button', {
            type: 'button',
            class: isReordering ? 'text-button bold' : 'text-button',
            text: isReordering ? '完了' : '並べ替え',
            onclick: () => { isReordering = !isReordering; refresh(); },
          })
          : null,
      ),
      h('h2', { class: 'section-title', text: `${kindLabel(selectedKind)}のカテゴリー` }),
      h('div', { class: 'group' }, rows),
      notes.map((note) => h('p', { class: 'section-note', text: note })),
      h('button', {
        type: 'button', class: 'btn btn-primary btn-wide mt',
        onclick: () => openAdd(all),
      }, icon('plus'), 'カテゴリー追加'),);
  }

  async function move(list, index, step) {
    const newList = [...list];
    const [item] = newList.splice(index, 1);
    newList.splice(index + step, 0, item);
    await saveOrder(newList);
    await refresh();
    // 押したボタンのあたりに、もう一度フォーカスを置きます（続けて動かしやすいように）
    const buttons = container.querySelectorAll('.move-buttons')[index + step]?.querySelectorAll('button');
    if (buttons) (step < 0 ? buttons[0] : buttons[1])?.focus();
  }

  async function openAdd(all) {
    const kind = selectedKind;
    const name = await nameSheet({
      title: `${kindLabel(kind)}のカテゴリー追加`,
      buttonTitle: '登録',
      placeholder: CATEGORY_KINDS.find((k) => k.value === kind).placeholder,
      initialName: '',
      isTaken: (n) => isNameTaken(all, n, kind),
    });
    if (name === undefined) return;
    await addCategory(all, name, kind);
    refresh();
  }

  async function openRename(all, category) {
    const result = await nameSheet({
      title: '名前の変更',
      buttonTitle: '保存',
      placeholder: CATEGORY_KINDS.find((k) => k.value === category.kind).placeholder,
      initialName: category.name,
      isTaken: (n) => isNameTaken(all, n, category.kind, category.id),
      canDelete: true,
    });
    if (result === undefined) return;
    if (result === DELETE) {
      const ok = await showAlert({
        title: 'このカテゴリーを削除しますか？',
        message: '過去の記録は削除されません。',
        buttons: [
          { label: 'キャンセル', value: false },
          { label: '削除', value: true, style: 'danger' },
        ],
      });
      if (ok) {
        await archiveCategory(category);
        refresh();
      }
      return;
    }
    await renameCategory(category, result);
    refresh();
  }

  refresh();
  return container;
}

const DELETE = Symbol('delete');

// カテゴリーの名前を入力する画面（追加と名前の変更で共通）
// 名前を返します。キャンセルなら undefined、削除を押したら DELETE を返します。
function nameSheet({ title, buttonTitle, placeholder, initialName, isTaken, canDelete = false }) {
  return openSheet(title, (body, close) => {
    const input = h('input', {
      type: 'text', class: 'field-input', id: 'category-name',
      placeholder, value: initialName, autocomplete: 'off', enterkeyhint: 'done', maxlength: 40,
    });
    const error = h('p', { class: 'error-text', role: 'alert' });
    const saveButton = h('button', { type: 'submit', class: 'btn btn-primary btn-wide mt', text: buttonTitle });

    const check = () => {
      const name = trimName(input.value);
      let message = '';
      if (name !== '' && name !== initialName && isTaken(name)) {
        message = '同じ名前のカテゴリーがすでにあります。';
      }
      error.textContent = message;
      saveButton.disabled = name === '' || message !== '';
    };
    input.addEventListener('input', check);

    const form = h('form', {
      onsubmit: (event) => {
        event.preventDefault();
        check();
        if (saveButton.disabled) return;
        close(trimName(input.value));
      },
    },
    h('label', { class: 'field-label', for: 'category-name', text: 'カテゴリー名' }),
    input,
    error,
    saveButton,
    canDelete
      ? h('button', { type: 'button', class: 'btn btn-danger btn-wide mt', text: 'このカテゴリーを削除', onclick: () => close(DELETE) })
      : null);

    body.append(form);
    check();
  });
}
