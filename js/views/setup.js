// 初めて開いたときに出る「利用開始年月」の設定画面（iPhone版の StartSetupView と同じ内容です）

import { h, icon, infoText, showAlert } from '../dom.js';
import { YearMonth } from '../yearmonth.js';
import { saveSettings, isoDate } from '../db.js';

export function renderSetup(onDone) {
  const now = YearMonth.current();

  // 選べる年の範囲（2000年〜今年の10年後）
  const yearSelect = h('select', { id: 'setup-year' });
  for (let y = 2000; y <= now.year + 10; y++) {
    yearSelect.append(h('option', { value: y, selected: y === now.year, text: `${y}年` }));
  }

  const monthSelect = h('select', { id: 'setup-month' });
  for (let m = 1; m <= 12; m++) {
    monthSelect.append(h('option', { value: m, selected: m === now.month, text: `${m}月` }));
  }

  async function start() {
    const chosen = new YearMonth(Number(yearSelect.value), Number(monthSelect.value));
    const ok = await showAlert({
      title: '確認',
      message: `${chosen.displayName}から始めます。よろしいですか？`,
      buttons: [
        { label: 'キャンセル', value: false },
        { label: '始める', value: true, style: 'bold' },
      ],
    });
    if (!ok) return;
    try {
      await saveSettings({ startYear: chosen.year, startMonth: chosen.month, createdAt: isoDate() });
      onDone();
    } catch (error) {
      await showAlert({ title: '保存できませんでした', message: String(error.message || error) });
    }
  }

  return h('div', { class: 'screen no-tabbar' },
    h('main', { class: 'setup' },
      h('span', { class: 'setup-icon' }, icon('book')),
      h('h2', { text: 'ようこそ' }),
      h('p', { text: '家計簿をつけ始める年と月を選んでください。' }),
      h('div', { class: 'setup-pickers' },
        h('label', { for: 'setup-year' }, '年', yearSelect),
        h('label', { for: 'setup-month' }, '月', monthSelect),
      ),
      h('div', { class: 'info-list' },
        infoText('選んだ月より前の記録は、集計に入りません。'),
        infoText('家計簿のデータは、この端末のブラウザの中だけに保存されます。外には送りません。', 'lock'),
      ),
      h('button', { type: 'button', class: 'btn btn-primary btn-wide', text: 'この年月から始める', onclick: start }),
    ),
  );
}
