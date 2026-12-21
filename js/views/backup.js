// 「バックアップと復元」の画面（iPhone版の BackupView と同じきまりです）

import { h, icon, setChildren, showAlert } from '../dom.js';
import { loadEverything, replaceEverything, getSettings } from '../db.js';
import { state } from '../state.js';
import { YearMonth } from '../yearmonth.js';
import { makeBackup, encodeBackup, backupFileName, decodeBackup, recordCount, BackupError } from '../backup.js';
import { listAutomaticBackups, saveAutomaticBackup } from '../autobackup.js';
import { render } from '../app.js';

// 前回バックアップした日（このブラウザの中に覚えておきます）
const LAST_BACKUP_KEY = 'kakeibo.lastBackupDate';

// 「2026年12月21日 21:30」
function dateTimeText(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function lastBackupText() {
  const value = localStorage.getItem(LAST_BACKUP_KEY);
  return value ? dateTimeText(value) : 'まだバックアップしていません';
}

// ファイルとして保存します（「ダウンロード」に入ります）
function download(text, fileName) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: fileName, class: 'visually-hidden' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// 保存場所の説明の1行
function placeRow(title, text) {
  return h('div', { class: 'row' }, h('div', { class: 'grow stack' },
    h('span', { class: 'block strong-text', text: title }),
    h('span', { class: 'block small-text', text })));
}

export function renderBackup() {
  const container = h('div');

  // ファイルを選ぶための部品（見えないところに置いて、ボタンから開きます）
  // Androidでは、選べるファイルの種類をしぼると、バックアップのファイルがうすく表示されて選べないことがあります。
  // そのためAndroidでは種類をしぼらず、選んだあとに中身を確かめます（家計簿のバックアップでなければ、読み込みません）。
  const isAndroid = /Android/i.test(navigator.userAgent);
  const fileInput = h('input', {
    type: 'file', accept: isAndroid ? null : '.json,application/json',
    class: 'visually-hidden', 'aria-hidden': 'true', tabindex: -1,
  });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    let text;
    try {
      text = await file.text();
    } catch {
      await showAlert({ title: '読み込めませんでした', message: 'ファイルを開けませんでした。もう一度お試しください。' });
      return;
    }
    await prepareRestore(text);
  });

  async function startBackup() {
    const now = new Date();
    const fileName = backupFileName(now);

    // WindowsやMacの Chrome・Edge では、保存する場所を選ぶ画面を出します。
    // （ボタンを押してすぐに出す必要があるので、データを読む前に出します）
    let handle = null;
    if (typeof window.showSaveFilePicker === 'function') {
      try {
        handle = await window.showSaveFilePicker({
          suggestedName: fileName,
          types: [{ description: '家計簿のバックアップ', accept: { 'application/json': ['.json'] } }],
        });
      } catch (error) {
        // 「キャンセル」を押したときは、何もしません
        if (error && error.name === 'AbortError') return;
        handle = null;   // そのほかの理由で使えないときは、ふつうのダウンロードにします
      }
    }

    try {
      const text = encodeBackup(makeBackup(await loadEverything(), now));
      let message;
      if (handle) {
        const writable = await handle.createWritable();
        await writable.write(new Blob([text], { type: 'application/json' }));
        await writable.close();
        message = `「${handle.name}」というファイルを、選んだ場所に保存しました。`;
      } else {
        download(text, fileName);
        message = `「${fileName}」というファイルを、ダウンロードの場所に保存しました。`;
      }
      localStorage.setItem(LAST_BACKUP_KEY, now.toISOString());
      await showAlert({ title: 'バックアップを作りました', message });
      refresh();
    } catch (error) {
      await showAlert({ title: 'バックアップを作れませんでした', message: String(error.message || error) });
    }
  }

  // ファイルの中身を確かめて、復元してよいか聞きます
  async function prepareRestore(text) {
    let data;
    try {
      data = decodeBackup(text);
    } catch (error) {
      await showAlert({
        title: '読み込めませんでした',
        message: error instanceof BackupError ? error.message : 'このファイルは読み込めません。今のデータは変わっていません。',
      });
      return;
    }
    const ok = await showAlert({
      title: 'このバックアップで復元しますか？',
      message: '今のデータはすべて、バックアップの内容に置き換わります。\n\n'
        + `作った日時：${dateTimeText(data.exportedAt)}\n`
        + `利用開始：${new YearMonth(data.settings.startYear, data.settings.startMonth).displayName}\n`
        + `記録：${recordCount(data)}件`,
      buttons: [
        { label: 'キャンセル', value: false },
        { label: '復元する', value: true, style: 'danger' },
      ],
    });
    if (ok) await restore(data);
  }

  async function restore(data) {
    try {
      // ① 今のデータを自動でバックアップします（利用開始年月がまだないときは、守るデータがないので飛ばします）
      const current = await loadEverything();
      if (current.settings) await saveAutomaticBackup(encodeBackup(makeBackup(current)));
      // ② 入れ替えます（途中でうまくいかなかったときは、全部元のままです）
      await replaceEverything(data);
    } catch (error) {
      console.error(error);
      await showAlert({ title: '復元できませんでした', message: '復元できませんでした。今のデータは元のままです。' });
      return;
    }
    state.settings = await getSettings();
    await showAlert({ title: '復元しました', message: 'バックアップの内容に入れ替えました。' });
    render();
  }

  async function refresh() {
    const automatic = await listAutomaticBackups().catch(() => []);
    setChildren(container,
      h('h2', { class: 'section-title', text: 'バックアップ' }),
      h('div', { class: 'group' },
        h('div', { class: 'row' },
          h('div', { class: 'grow' },
            h('span', { class: 'subtitle block', text: '前回のバックアップ' }),
            h('strong', { class: 'block last-backup', text: lastBackupText() }))),
        h('button', { type: 'button', class: 'row row-button', onclick: startBackup }, icon('download'), 'バックアップを作る')),
      h('p', { class: 'section-note', text: '利用開始年月、すべての年の収入・支出、カテゴリー、カード、積立、繰越金、貯金箱のデータを、1つのファイルにまとめて保存します。iPhone版の家計簿でも読み込めます。' }),

      h('h2', { class: 'section-title', text: '保存場所' }),
      h('div', { class: 'group' },
        placeRow('パソコン（Windows）',
          'ふつうは「ダウンロード」フォルダに保存されます。Chrome や Edge では、保存する場所を選ぶ画面が出るので、USBメモリなどにも直接保存できます。「ダウンロード」や「ドキュメント」を OneDrive で同期しているときは、家計簿のデータがインターネットを通って Microsoft のサーバーに送られます。'),
        placeRow('パソコン（Mac）',
          'Safari では「ダウンロード」フォルダに保存されます。Chrome や Edge では、保存する場所を選ぶ画面が出ます。パソコンの中に保存したときは、インターネットには送られません。ただし、パソコンが壊れると、バックアップも一緒になくなります。USBメモリなどにも写しておくと安心です。'),
        placeRow('iPhone・iPad',
          '「ファイル」アプリの「ダウンロード」に保存されます。最初は iCloud Drive の中に保存されるため、家計簿のデータがインターネットを通って Apple のサーバーに送られます。iPhoneの中だけにしたいときは、「設定」→「アプリ」→「Safari」→「ダウンロード」で「iPhone内」を選んでください。'),
        placeRow('Androidスマホ',
          '「ファイル」アプリ（Files）の「ダウンロード」（Download）に保存されます。スマホの中に保存したときは、インターネットには送られません。Google ドライブに写したときは、家計簿のデータがインターネットを通って Google のサーバーに送られます。')),
      h('p', { class: 'section-note', text: 'この家計簿が勝手にインターネットへ送ることはありません。' }),

      h('h2', { class: 'section-title', text: '復元' }),
      h('div', { class: 'group' },
        h('button', { type: 'button', class: 'row row-button normal-weight', onclick: () => fileInput.click() }, icon('restore'), 'バックアップから復元')),
      h('p', { class: 'section-note', text: '復元すると、今のデータはすべてバックアップの内容に置き換わります。復元の前に、今のデータを自動でバックアップします。' }),

      automatic.length > 0
        ? [
          h('h2', { class: 'section-title', text: '復元の前の自動バックアップ' }),
          h('div', { class: 'group' },
            automatic.map((b) => h('button', { type: 'button', class: 'row', onclick: () => prepareRestore(b.text) },
              h('span', { class: 'row-icon' }, icon('history')),
              h('span', { class: 'grow', text: `${dateTimeText(b.savedAt)} の状態` }),
              icon('chevron')))),
          h('p', { class: 'section-note', text: 'まちがえて復元したときは、ここから復元の前の状態にもどせます。このブラウザの中だけに保存されています（新しいものを10個まで残します）。' }),
        ]
        : null,
      fileInput,
    );
  }

  refresh();
  return container;
}
