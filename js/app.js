// 家計簿 Web版 のはじまり
// 1. データの保存場所を開きます
// 2. 利用開始年月がまだなら、最初の設定画面を出します
// 3. 設定ずみなら、下のタブ（ホーム・記録・貯める・グラフ・設定）の画面を出します

import { h, icon, showAlert, setChildren } from './dom.js';
import { openDatabase, getSettings, requestPersistentStorage } from './db.js';
import { removeOldAssetData } from './autobackup.js';
import { renderSetup } from './views/setup.js';
import { renderComingSoon } from './views/comingsoon.js';
import { settingsRoute } from './views/settings.js';
import { recordsRoute } from './views/records.js';
import { saveRoute } from './views/save.js';
import { homeRoute } from './views/home.js';
import { chartsRoute } from './views/charts.js';
import { state } from './state.js';
import { applyBackgroundTheme } from './theme.js';
import { applyTextSize } from './textsize.js';
import { showLockScreen, watchVisibility } from './views/lock.js';

// 選んである背景の色を、最初に付けておきます
applyBackgroundTheme();
// 選んである文字の大きさも、最初に付けておきます
applyTextSize();

// まだ作っていないタブの仮の画面
const comingSoon = (title) => () => ({ title, view: renderComingSoon(title) });

// 下のタブ（iPhone版と同じ並び）
// route(path) は { title: 上の題名, back: もどる先（なければ出さない）, view: 画面の中身 } を返します。
const TABS = [
  { id: 'home', title: 'ホーム', icon: 'home', route: homeRoute },
  { id: 'records', title: '記録', icon: 'list', route: recordsRoute },
  { id: 'save', title: '貯める', icon: 'save', route: saveRoute },
  { id: 'charts', title: 'グラフ', icon: 'chart', route: chartsRoute },
  { id: 'settings', title: '設定', icon: 'settings', route: settingsRoute },
];

const root = document.getElementById('app');

// 今開いている画面（アドレスの「#settings/categories」などで覚えます）
function currentRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const tab = TABS.find((t) => t.id === parts[0]) || TABS[0];
  return { tab, path: tab.id === parts[0] ? parts.slice(1) : [] };
}

// 画面を作り直します
export async function render() {
  setChildren(root);

  if (!state.settings) {
    root.append(renderSetup(async () => {
      state.settings = await getSettings();
      history.replaceState(null, '', '#home');
      render();
    }));
    return;
  }

  const { tab, path } = currentRoute();
  let page;
  try {
    page = await tab.route(path);
  } catch (error) {
    console.error(error);
    page = { title: tab.title, view: h('p', { class: 'loading', text: '画面を表示できませんでした。ページを開き直してください。' }) };
  }
  document.title = `${page.title} - 家計簿`;

  const topbar = h('header', { class: 'topbar' },
    page.back
      ? h('a', { class: 'back', href: page.back, 'aria-label': 'もどる' }, icon('back'), 'もどる')
      : null,
    h('h1', { text: page.title }),
  );
  const screen = h('div', { class: 'screen' },
    topbar,
    h('main', { class: 'content', id: 'main' }, page.view),
  );
  setChildren(root, screen, renderTabBar(tab.id));
}

function renderTabBar(activeID) {
  return h('nav', { class: 'tabbar', 'aria-label': 'タブ' },
    h('div', { class: 'tabbar-inner' },
      TABS.map((tab) => h('button', {
        type: 'button',
        class: 'tab',
        'aria-current': tab.id === activeID ? 'page' : null,
        onclick: () => {
          if (location.hash !== `#${tab.id}`) {
            location.hash = `#${tab.id}`;
          } else {
            render();
          }
          window.scrollTo(0, 0);
        },
      }, icon(tab.icon), h('span', { text: tab.title }))),
    ),
  );
}

async function start() {
  try {
    await openDatabase();
    state.settings = await getSettings();
  } catch (error) {
    setChildren(root, h('p', { class: 'loading', text: String(error.message || error) }));
    return;
  }

  // データを勝手に消されにくくします（使えないブラウザでは何もしません）
  requestPersistentStorage();

  // やめた資産のデータが、前の版の自動バックアップに残っていれば消します
  removeOldAssetData().catch((error) => console.error(error));

  // インターネットがつながっていないときも開けるようにします（https か、このパソコンの中で開いたときだけ）
  const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || isLocal)) {
    navigator.serviceWorker.register('sw.js').catch((error) => console.error(error));
  }

  window.addEventListener('hashchange', () => render());
  // アプリの鍵がかかっていれば、先に鍵の画面を出します（家計簿の画面は、その下に作ります）
  showLockScreen();
  watchVisibility();
  render();
}

// 思いがけないエラーが出たときに、だまって止まらないようにします
window.addEventListener('unhandledrejection', (event) => {
  console.error(event.reason);
  showAlert({ title: 'エラー', message: 'うまく動きませんでした。ページを開き直してください。\n' + String(event.reason?.message || event.reason || '') });
});

start();
