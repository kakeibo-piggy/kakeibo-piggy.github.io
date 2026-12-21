// カード管理の画面

import { h, icon, infoText, showAlert, openSheet, segmented, setChildren } from '../dom.js';
import { trimName } from '../categories.js';
import {
  CARD_DAYS, loadCards, activeCards, isCardNameTaken, addCard, updateCard, archiveCard, saveCardOrder,
} from '../cards.js';
import { dayLabel, cardRuleText } from '../calculator.js';
import { loadAssets, canBeCardAccount } from '../assets.js';

export function renderCardManagement() {
  const container = h('div');
  let isReordering = false;
  let accounts = [];

  async function refresh() {
    const [all, assets] = await Promise.all([loadCards(), loadAssets()]);
    accounts = assets.filter((a) => canBeCardAccount(a.kind));
    const list = activeCards(all);
    const accountText = (card) => {
      const account = accounts.find((a) => a.id === card.bankAssetID);
      return account ? `${account.name}から引き落とし` : null;
    };

    const rows = list.length === 0
      ? [h('p', { class: 'empty', text: 'まだカードがありません。\n下の「＋カード追加」から登録してください。' })]
      : list.map((card, index) => (isReordering
        ? h('div', { class: 'row' },
          h('span', { class: 'grow title', text: card.name }),
          h('div', { class: 'move-buttons' },
            h('button', {
              type: 'button', class: 'icon-button', text: '↑', disabled: index === 0, 'aria-label': `${card.name}を上へ`,
              onclick: () => move(list, index, -1),
            }),
            h('button', {
              type: 'button', class: 'icon-button', text: '↓', disabled: index === list.length - 1, 'aria-label': `${card.name}を下へ`,
              onclick: () => move(list, index, 1),
            }),
          ))
        : h('button', { type: 'button', class: 'row', onclick: () => openEdit(all, card) },
          h('span', { class: 'row-icon' }, icon('card')),
          h('span', { class: 'grow' },
            h('span', { class: 'title block', text: card.name }),
            h('span', { class: 'subtitle block', text: cardRuleText(card) }),
            accountText(card) ? h('span', { class: 'subtitle block', text: accountText(card) }) : null),
          icon('chevron'))));

    setChildren(container, h('div', { class: 'group' },
        h('div', { class: 'row' },
          infoText('カード番号や口座番号は登録しません。名前と、締め日・引き落とし日、引き落とし口座の名前だけを登録します。', 'lock')),
        h('div', { class: 'row' },
          infoText('カードを削除しても、過去の記録や集計結果は保持されます。')),
      ),
      h('div', { class: 'toolbar-row' },
        list.length > 1
          ? h('button', {
            type: 'button', class: isReordering ? 'text-button bold' : 'text-button',
            text: isReordering ? '完了' : '並べ替え',
            onclick: () => { isReordering = !isReordering; refresh(); },
          })
          : null),
      h('h2', { class: 'section-title', text: 'カード' }),
      h('div', { class: 'group' }, rows),
      list.length > 0 && !isReordering
        ? h('p', { class: 'section-note', text: '押すと、名前や日にちの変更と削除ができます。' })
        : null,
      h('button', { type: 'button', class: 'btn btn-primary btn-wide mt', onclick: () => openAdd(all) },
        icon('plus'), 'カード追加'),);
  }

  async function move(list, index, step) {
    const newList = [...list];
    const [item] = newList.splice(index, 1);
    newList.splice(index + step, 0, item);
    await saveCardOrder(newList);
    await refresh();
    const buttons = container.querySelectorAll('.move-buttons')[index + step]?.querySelectorAll('button');
    if (buttons) (step < 0 ? buttons[0] : buttons[1])?.focus();
  }

  async function openAdd(all) {
    const input = await cardSheet({
      title: 'カード追加',
      buttonTitle: '登録',
      initial: { name: '', closingDay: 15, paymentMonthOffset: 1, paymentDay: 27, bankAssetID: null },
      isTaken: (name) => isCardNameTaken(all, name),
      accounts,
    });
    if (input === undefined) return;
    await addCard(all, input);
    refresh();
  }

  async function openEdit(all, card) {
    const result = await cardSheet({
      title: 'カードの変更',
      buttonTitle: '保存',
      initial: card,
      isTaken: (name) => isCardNameTaken(all, name, card.id),
      canDelete: true,
      accounts,
    });
    if (result === undefined) return;
    if (result === DELETE) {
      const ok = await showAlert({
        title: 'このカードを削除しますか？',
        message: '過去の記録は削除されません。',
        buttons: [{ label: 'キャンセル', value: false }, { label: '削除', value: true, style: 'danger' }],
      });
      if (ok) {
        await archiveCard(card);
        refresh();
      }
      return;
    }
    await updateCard(card, result);
    refresh();
  }

  refresh();
  return container;
}

const DELETE = Symbol('delete');

// カードの名前と日にちを入力する画面（追加と変更で共通）
function cardSheet({ title, buttonTitle, initial, isTaken, canDelete = false, accounts = [] }) {
  return openSheet(title, (body, close) => {
    const input = {
      name: initial.name,
      closingDay: initial.closingDay,
      paymentMonthOffset: initial.paymentMonthOffset,
      paymentDay: initial.paymentDay,
      bankAssetID: accounts.some((a) => a.id === initial.bankAssetID) ? initial.bankAssetID : null,
    };

    // 引き落とし口座（資産の「普通預金」から選びます）
    let accountField;
    if (accounts.length === 0) {
      accountField = h('p', { class: 'section-note', text: '口座がまだありません。「貯める」タブの「資産」で、普通預金を登録すると選べます。' });
    } else {
      const select = h('select', { id: 'card-account', class: 'field-select' },
        h('option', { value: '', selected: !input.bankAssetID, text: '決めない' }),
        accounts.map((a) => h('option', { value: a.id, selected: a.id === input.bankAssetID, text: a.name })));
      select.addEventListener('change', () => { input.bankAssetID = select.value || null; });
      accountField = select;
    }

    const nameInput = h('input', {
      type: 'text', class: 'field-input', id: 'card-name', placeholder: '例：〇〇カード',
      value: input.name, autocomplete: 'off', maxlength: 40,
    });
    const error = h('p', { class: 'error-text', role: 'alert' });
    const rule = h('p', { class: 'rule-text' });
    const saveButton = h('button', { type: 'submit', class: 'btn btn-primary btn-wide mt', text: buttonTitle });

    const daySelect = (id, value, onChange) => {
      const select = h('select', { id, class: 'field-select' },
        CARD_DAYS.map((day) => h('option', { value: day, selected: day === value, text: dayLabel(day) })));
      select.addEventListener('change', () => onChange(Number(select.value)));
      return select;
    };

    const monthHolder = h('div');
    const drawMonth = () => {
      setChildren(monthHolder, segmented('引き落としの月',
        [{ value: 1, label: '翌月' }, { value: 2, label: '翌々月' }],
        input.paymentMonthOffset,
        (value) => { input.paymentMonthOffset = value; drawMonth(); check(); }));
    };

    const check = () => {
      const name = trimName(nameInput.value);
      let message = '';
      if (name !== '' && name !== initial.name && isTaken(name)) message = '同じ名前のカードがすでにあります。';
      error.textContent = message;
      saveButton.disabled = name === '' || message !== '';
      rule.textContent = cardRuleText(input);
    };
    nameInput.addEventListener('input', check);

    drawMonth();
    body.append(h('form', {
      onsubmit: (event) => {
        event.preventDefault();
        check();
        if (saveButton.disabled) return;
        close({ ...input, name: trimName(nameInput.value) });
      },
    },
    h('label', { class: 'field-label', for: 'card-name', text: 'カードの名前' }),
    nameInput,
    error,
    h('p', { class: 'section-note', text: 'カード番号は入力しないでください。名前だけで大丈夫です。' }),

    h('label', { class: 'field-label mt', for: 'card-closing', text: '締め日' }),
    daySelect('card-closing', input.closingDay, (v) => { input.closingDay = v; check(); }),

    h('p', { class: 'field-label mt', text: '引き落とし日' }),
    monthHolder,
    h('label', { class: 'visually-hidden', for: 'card-payment', text: '引き落とし日' }),
    daySelect('card-payment', input.paymentDay, (v) => { input.paymentDay = v; check(); }),
    h('p', { class: 'section-note', text: 'カードの明細やWebサイトで確かめて選んでください。土日・祝日でずれる場合は考えずに、決まった日にちを選びます。' }),

    h('label', { class: 'field-label mt', for: 'card-account', text: '引き落とし口座' }),
    accountField,
    h('p', { class: 'section-note', text: '口座番号は入力しません。「引き落とし済み」にしたとき、この口座の残高から自動で引きます。' }),

    rule,
    saveButton,
    canDelete
      ? h('button', { type: 'button', class: 'btn btn-danger btn-wide mt', text: 'このカードを削除', onclick: () => close(DELETE) })
      : null));
    check();
  });
}
