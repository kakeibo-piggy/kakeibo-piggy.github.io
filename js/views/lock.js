// アプリの鍵の画面（鍵がかかっているときの画面と、「設定」→「アプリの鍵」の画面）

import { h, icon, showAlert, openSheet, infoText, setChildren } from '../dom.js';
import {
  isLockEnabled, lockSupported, setPin, removeLock, checkPin, waitTime, pinDigits, isValidPin,
  MIN_DIGITS, MAX_DIGITS, LOCK_AFTER_MS,
} from '../applock.js';
import { eraseEverything } from '../db.js';

// 暗証番号の入力欄（数字だけ。見えないように「●」で出します）
function pinInput(id, onInput) {
  const input = h('input', {
    type: 'password', id, class: 'field-input pin-input', inputmode: 'numeric', autocomplete: 'off',
    maxlength: String(MAX_DIGITS), 'aria-describedby': `${id}-note`,
  });
  input.addEventListener('input', () => {
    if (input.dataset.composing === 'true') return;
    const cleaned = pinDigits(input.value);
    if (cleaned !== input.value) input.value = cleaned;
    onInput(cleaned);
  });
  input.addEventListener('compositionstart', () => { input.dataset.composing = 'true'; });
  input.addEventListener('compositionend', () => {
    input.dataset.composing = 'false';
    setTimeout(() => { input.value = pinDigits(input.value); onInput(input.value); }, 50);
  });
  return input;
}

// 待つ時間を「4分30秒」のような文字にします
function waitText(ms) {
  const seconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${rest}秒`;
  return rest === 0 ? `${minutes}分` : `${minutes}分${rest}秒`;
}

function failText(result) {
  if (result.wait > 0) return `5回まちがえました。あと${waitText(result.wait)}たってから、もう一度入れてください。`;
  return `暗証番号がちがいます。あと${result.left}回まちがえると、5分待つことになります。`;
}

// ---------- 鍵がかかっているときの画面 ----------

let lockDialog = null;
let hiddenAt = null;

export function isShowingLock() {
  return lockDialog !== null;
}

// 鍵の画面を出します。開けられたら消えます。
export function showLockScreen() {
  if (lockDialog || !isLockEnabled()) return;
  document.documentElement.classList.add('is-locked');
  let pin = '';
  const message = h('p', { class: 'error-text', role: 'alert' });
  const input = pinInput('lock-pin', (value) => { pin = value; message.textContent = ''; });
  const openButton = h('button', { type: 'submit', class: 'btn btn-primary btn-wide', text: '開ける' });

  const tryOpen = async () => {
    if (!pin) { message.textContent = '暗証番号を入れてください。'; return; }
    openButton.disabled = true;
    const result = await checkPin(pin);
    openButton.disabled = false;
    if (result.ok) {
      lockDialog.close();
      lockDialog.remove();
      lockDialog = null;
      document.documentElement.classList.remove('is-locked');
      return;
    }
    input.value = '';
    pin = '';
    message.textContent = failText(result);
    input.focus();
  };

  lockDialog = h('dialog', { class: 'lock-screen', 'aria-labelledby': 'lock-title' },
    h('form', { class: 'lock-body', novalidate: true, onsubmit: (e) => { e.preventDefault(); tryOpen(); } },
      h('div', { class: 'lock-icon', 'aria-hidden': 'true' }, icon('lock')),
      h('h2', { id: 'lock-title', text: '家計簿には鍵がかかっています' }),
      h('label', { class: 'field-label', for: 'lock-pin', text: '暗証番号' }),
      input,
      h('p', { class: 'section-note', id: 'lock-pin-note', text: '「設定」の「アプリの鍵」で決めた暗証番号を入れてください。' }),
      message,
      openButton,
      h('button', { type: 'button', class: 'text-button forgot-button', text: '暗証番号を忘れたとき', onclick: () => forgotPin() }),
    ));
  lockDialog.addEventListener('cancel', (event) => event.preventDefault());
  document.body.append(lockDialog);
  lockDialog.showModal();
  input.focus();
  const wait = waitTime();
  if (wait > 0) message.textContent = failText({ wait });
}

// 暗証番号を忘れたとき：データを全部消して、最初からにするしかありません
async function forgotPin() {
  const first = await showAlert({
    title: '暗証番号を忘れたとき',
    message: '暗証番号がわからないときは、家計簿のデータをすべて消して、最初から始めるしかありません。バックアップのファイルがあれば、あとで「設定」→「バックアップと復元」から元にもどせます。',
    buttons: [
      { label: 'やめる', value: false, style: 'bold' },
      { label: 'データを消して最初から', value: true, style: 'danger' },
    ],
  });
  if (!first) return;
  const second = await showAlert({
    title: '本当に消しますか？',
    message: 'この端末の家計簿のデータが、すべて消えます。消したデータは元にもどせません。',
    buttons: [
      { label: 'やめる', value: false, style: 'bold' },
      { label: 'すべて消す', value: true, style: 'danger' },
    ],
  });
  if (!second) return;
  await eraseEverything();
  removeLock();
  for (const key of ['kakeibo.lastBackupDate', 'kakeibo.gettingStartedClosed']) localStorage.removeItem(key);
  location.replace(location.pathname);
}

// 5分以上ほかの画面に移ってから戻ったら、鍵をかけます。
// ほかの画面に移っている間は、金額が映らないように中身を隠します。
export function watchVisibility() {
  document.addEventListener('visibilitychange', () => {
    if (!isLockEnabled()) return;
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      document.documentElement.classList.add('is-hidden');
    } else {
      document.documentElement.classList.remove('is-hidden');
      if (hiddenAt !== null && Date.now() - hiddenAt >= LOCK_AFTER_MS) showLockScreen();
      hiddenAt = null;
    }
  });
}

// ---------- 「設定」→「アプリの鍵」の画面 ----------

export function renderLockSettings() {
  const container = h('div');

  const draw = () => {
    if (!lockSupported()) {
      setChildren(container,
        h('div', { class: 'group' }, h('div', { class: 'row' },
          infoText('このブラウザ（またはこの開き方）では、アプリの鍵を使えません。https://kakeibo-piggy.github.io/ から開いてください。'))));
      return;
    }
    const enabled = isLockEnabled();
    setChildren(container,
      h('div', { class: 'group' },
        h('div', { class: 'row' },
          h('span', { class: 'row-icon' }, icon('lock')),
          h('span', { class: 'grow title', text: 'アプリの鍵' }),
          h('span', { class: enabled ? 'lock-status' : 'muted-text', text: enabled ? 'オン' : 'オフ' }))),
      h('p', { class: 'section-note', text: `オンにすると、家計簿を開くときと、${LOCK_AFTER_MS / 60000}分以上ほかの画面に移ってから戻ったときに、暗証番号を聞きます。` }),

      enabled
        ? [
          h('button', { type: 'button', class: 'btn btn-secondary btn-wide mt', text: '暗証番号を変える', onclick: () => changePin() }),
          h('button', { type: 'button', class: 'btn btn-danger btn-wide mt', text: '鍵をはずす', onclick: () => turnOff() }),
        ]
        : h('button', { type: 'button', class: 'btn btn-primary btn-wide mt', text: '暗証番号を決めて鍵をかける', onclick: () => turnOn() }),

      h('h2', { class: 'section-title', text: '気をつけること' }),
      h('div', { class: 'group' },
        h('div', { class: 'row' }, infoText('暗証番号を忘れると、家計簿のデータをすべて消して、最初からにするしかありません。鍵をかける前と、そのあとも、こまめにバックアップを作ってください。', 'warning')),
        h('div', { class: 'row' }, infoText('暗証番号は、元にもどせない形に変えて、この端末のブラウザの中だけに保存します。外には送りません。', 'lock')),
        h('div', { class: 'row' }, infoText('この鍵は、家計簿を開いても見られないようにするものです。データそのものを暗号にするわけではありません。スマホやパソコンの画面ロックと一緒に使ってください。'))),
    );
  };

  // 新しい暗証番号を決める入力画面（current：今の番号も聞くか）
  const pinSheet = (title, { askCurrent }) => openSheet(title, (body, close) => {
    const st = { current: '', pin: '', again: '' };
    const error = h('p', { class: 'error-text', role: 'alert' });
    const saveButton = h('button', { type: 'submit', class: 'btn btn-primary btn-wide mt', text: '決める', disabled: true });
    const update = () => {
      saveButton.disabled = !(isValidPin(st.pin) && st.pin === st.again && (!askCurrent || st.current));
      error.textContent = st.again && st.again.length >= st.pin.length && st.pin !== st.again ? '2つの暗証番号がちがいます。' : '';
    };
    const field = (label, id, key, note) => h('div', { class: 'form-group' },
      h('label', { class: 'field-label', for: id, text: label }),
      pinInput(id, (v) => { st[key] = v; update(); }),
      note ? h('p', { class: 'section-note', id: `${id}-note`, text: note }) : null);
    body.append(h('form', {
      novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        if (saveButton.disabled) return;
        saveButton.disabled = true;
        if (askCurrent) {
          const result = await checkPin(st.current);
          if (!result.ok) { error.textContent = failText(result); saveButton.disabled = false; return; }
        }
        await setPin(st.pin);
        close(true);
      },
    },
    askCurrent ? field('今の暗証番号', 'pin-current', 'current', null) : null,
    field('新しい暗証番号', 'pin-new', 'pin', `${MIN_DIGITS}〜${MAX_DIGITS}けたの数字です。ほかの人にわかりにくい番号にしてください。`),
    field('もう一度（確かめのため）', 'pin-again', 'again', null),
    h('p', { class: 'section-note', text: '暗証番号を忘れると、データをすべて消すしかありません。忘れない番号にして、バックアップも作っておいてください。' }),
    error,
    saveButton));
  });

  const turnOn = async () => {
    if (await pinSheet('アプリの鍵をかける', { askCurrent: false })) {
      draw();
      await showAlert({ title: '鍵をかけました', message: '次に家計簿を開くときから、暗証番号を聞きます。' });
    }
  };
  const changePin = async () => {
    if (await pinSheet('暗証番号を変える', { askCurrent: true })) {
      draw();
      await showAlert({ title: '暗証番号を変えました', message: '次からは、新しい暗証番号で開いてください。' });
    }
  };
  const turnOff = async () => {
    const done = await openSheet('鍵をはずす', (body, close) => {
      let pin = '';
      const error = h('p', { class: 'error-text', role: 'alert' });
      body.append(h('form', {
        novalidate: true,
        onsubmit: async (e) => {
          e.preventDefault();
          const result = await checkPin(pin);
          if (!result.ok) { error.textContent = failText(result); return; }
          removeLock();
          close(true);
        },
      },
      h('div', { class: 'form-group' },
        h('label', { class: 'field-label', for: 'pin-off', text: '今の暗証番号' }),
        pinInput('pin-off', (v) => { pin = v; error.textContent = ''; }),
        h('p', { class: 'section-note', id: 'pin-off-note', text: '鍵をはずすと、開くときに暗証番号を聞かなくなります。' })),
      error,
      h('button', { type: 'submit', class: 'btn btn-danger btn-wide mt', text: '鍵をはずす' })));
    });
    if (done) {
      draw();
      await showAlert({ title: '鍵をはずしました', message: '開くときに、暗証番号を聞かなくなりました。' });
    }
  };

  draw();
  return container;
}
