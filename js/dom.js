// 画面の部品を作るための小さな道具

// 部品を作ります。
// h('div', { class: 'row', onclick: fn }, '文字', h('span', ...))
// 文字はいつも「ただの文字」として入れるので、カテゴリー名などに記号が入っていても安全です。
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') {
      el.className = value;
    } else if (key === 'text') {
      el.textContent = value;
    } else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'dataset') {
      Object.assign(el.dataset, value);
    } else if (value === true) {
      el.setAttribute(key, '');
    } else {
      el.setAttribute(key, String(value));
    }
  }
  appendChildren(el, children);
  return el;
}

// 中身を入れ替えます（まとめた部品や、null が入っていても大丈夫です）
export function setChildren(el, ...children) {
  el.replaceChildren();
  appendChildren(el, children);
  return el;
}

function appendChildren(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

// ---------- 絵（アイコン） ----------
// アプリの中に書いてある絵だけを使います（外からは読み込みません）

const ICONS = {
  home: '<path d="M3 11 12 3.5 21 11"/><path d="M5 9.5V20h5v-6h4v6h5V9.5"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2"/><circle cx="4.5" cy="12" r="1.2"/><circle cx="4.5" cy="18" r="1.2"/>',
  save: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M8 7V4.5h8V7"/><circle cx="12" cy="13.5" r="2.5"/>',
  chart: '<path d="M11 3.5a8.5 8.5 0 1 0 9.5 9.5H11z"/><path d="M14 2.5a7.5 7.5 0 0 1 7.5 7.5H14z"/>',
  settings: '<path d="M4 6h10M18 6h2M4 12h3M11 12h9M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.5" r="0.6"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5A2.5 2.5 0 0 1 4 20.5z"/>',
  tools: '<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3z"/><path d="M5 5l4 4"/><path d="M3.5 3.5 5 5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 9.5h19M6 15h4"/>',
  drive: '<rect x="3" y="13" width="18" height="7" rx="2"/><path d="M5 13l2.5-8h9L19 13"/><circle cx="16.5" cy="16.5" r="0.8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  down: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v8.5M8.5 12.5 12 16l3.5-3.5"/>',
  up: '<circle cx="12" cy="12" r="9"/><path d="M12 16.5V8M8.5 11.5 12 8l3.5 3.5"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4.5V9h4.5"/><path d="M12 7.5V12l3 2"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4.5 15.5V19a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-3.5"/>',
  restore: '<path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4.5V9h4.5"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4.5h12l-2.5 4 2.5 4H5"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/>',
  circle: '<circle cx="12" cy="12" r="9"/>',
  warning: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.2" r="0.6"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.3-1-1.6-1-2.8 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  breakdown: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M10 9h7M10 12h7M10 15h7"/><circle cx="7" cy="9" r="0.6"/><circle cx="7" cy="12" r="0.6"/><circle cx="7" cy="15" r="0.6"/>',
};

export function icon(name, label) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', `icon icon-${name}`);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.9');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  svg.innerHTML = ICONS[name] || '';
  return svg;
}

// 「ⓘ 説明の文」の部品
export function infoText(text, iconName = 'info') {
  return h('div', { class: 'info' }, icon(iconName), h('span', { text }));
}

// ---------- 確認メッセージ ----------
// ボタンを押すまで消えません（画面の外を押しても、Escキーでも消えません）。
// 押したボタンの value を返します。
//
// showAlert({
//   title: '確認',
//   message: '〜してよろしいですか？',
//   buttons: [
//     { label: 'キャンセル', value: false },
//     { label: '削除', value: true, style: 'danger' },
//   ],
// })
export function showAlert({ title, message, buttons = [{ label: 'OK', value: true, style: 'bold' }] }) {
  return new Promise((resolve) => {
    const titleID = 'alert-title-' + Math.random().toString(36).slice(2);
    const dialog = h('dialog', { class: 'alert', 'aria-labelledby': titleID },
      h('div', { class: 'alert-body' },
        h('h2', { id: titleID, text: title }),
        message ? h('p', { text: message }) : null,
      ),
      h('div', { class: 'alert-buttons' },
        buttons.map((button) => h('button', {
          type: 'button',
          class: button.style || '',
          text: button.label,
          onclick: () => {
            dialog.close();
            dialog.remove();
            resolve(button.value);
          },
        })),
      ),
    );
    // Escキーで閉じないようにします
    dialog.addEventListener('cancel', (event) => event.preventDefault());
    document.body.append(dialog);
    dialog.showModal();
  });
}

// ---------- 入力画面（下から出てくる画面） ----------
// 左上の「キャンセル」か、中のボタンで閉じます（画面の外を押しても、Escキーでも閉じません）。
// build(body, close) の中で、入力欄などを body に入れます。close(value) で閉じます。
// 閉じたときの value を返します（キャンセルのときは undefined）。
export function openSheet(title, build, { autofocus = true, closeLabel = 'キャンセル' } = {}) {
  return new Promise((resolve) => {
    const titleID = 'sheet-title-' + Math.random().toString(36).slice(2);
    const body = h('div', { class: 'sheet-body' });
    let closed = false;
    const close = (value) => {
      if (closed) return;
      closed = true;
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    const dialog = h('dialog', { class: 'sheet', 'aria-labelledby': titleID },
      h('div', { class: 'sheet-header' },
        h('button', { type: 'button', class: 'text-button left', text: closeLabel, onclick: () => close(undefined) }),
        h('h2', { id: titleID, text: title }),
        h('span'),
      ),
      body,
    );
    dialog.addEventListener('cancel', (event) => event.preventDefault());
    document.body.append(dialog);
    build(body, close);
    dialog.showModal();
    // 最初の入力欄に、すぐ文字を入れられるようにします
    const first = autofocus ? body.querySelector('input, select, textarea') : null;
    if (first) first.focus();
  });
}

// ---------- 切り替えボタン ----------
// options: [{ value: 'income', label: '収入' }, ...]
export function segmented(label, options, selected, onChange) {
  const buttons = options.map((option) => h('button', {
    type: 'button',
    role: 'radio',
    'aria-checked': option.value === selected ? 'true' : 'false',
    text: option.label,
    onclick: () => {
      if (option.value !== selected) onChange(option.value);
    },
  }));
  return h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label }, buttons);
}
