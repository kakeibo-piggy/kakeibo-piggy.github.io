// 「資産のグラフ」の画面（「貯める」→「資産」→「資産のグラフを見る」）
// iPhone版の AssetChartsView と同じ内容です。
// ・資産全体の推移（折れ線）・NISA・株式等の推移（折れ線）・毎月の増減（棒）・資産の内訳（円）

import { h, setChildren, segmented } from '../dom.js';
import { YearMonth } from '../yearmonth.js';
import { yen } from '../money.js';
import { percentText } from '../calculator.js';
import { signedYenText } from '../assetcalc.js';
import { monthBreakdown, firstRecordMonth, monthlyAssetPoints, yearlyAssetPoints } from '../assetchart.js';
import { monthSwitcher } from '../components.js';
import { lineChart, pieChart, changeBarChart } from '../charts.js';
import { loadAssetData } from './assets.js';

// 画面を移っても、選んでいたものを覚えておきます
let mode = 'month';
let chartMonth = null;

export function assetChartsRoute() {
  const container = h('div');
  const body = h('div', { class: 'adaptive' });

  async function refresh() {
    const data = await loadAssetData();
    const thisMonth = YearMonth.current();
    const first = firstRecordMonth(data.assetRecords) || thisMonth;
    const minimum = first.id < thisMonth.id ? first : thisMonth;
    if (!chartMonth) chartMonth = thisMonth;
    if (chartMonth.id > thisMonth.id) chartMonth = thisMonth;
    if (chartMonth.id < minimum.id) chartMonth = minimum;

    const isMonth = mode === 'month';
    const points = isMonth ? monthlyAssetPoints(chartMonth.year, data) : yearlyAssetPoints(data);
    const periodTitle = isMonth ? `${chartMonth.year}年` : '年ごと';
    const pieMonth = isMonth ? chartMonth : thisMonth;

    const empty = (text) => h('p', { class: 'empty', text });
    const section = (title, note, ...content) => [
      h('h2', { class: 'section-title', text: title }),
      h('div', { class: 'group' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, content))),
      note ? h('p', { class: 'section-note', text: note }) : null,
    ];

    // 折れ線グラフ（値がある点だけをつなぎます）
    const line = (key, color, title, emptyText) => {
      const list = points.filter((p) => p[key] !== null).map((p) => ({ x: p.index, value: p[key], label: p.label }));
      if (list.length === 0) return empty(emptyText);
      const years = points.map((p) => p.index);
      const step = Math.max(1, Math.ceil(years.length / 5));
      return lineChart({
        points: list,
        xDomain: isMonth ? [1, 12] : [years[0] - 0.5, years[years.length - 1] + 0.5],
        xTicks: isMonth ? [1, 3, 5, 7, 9, 11] : years.filter((_, i) => i % step === 0),
        xLabel: (x) => (isMonth ? `${x}月` : `${x}`),
        color,
        title,
        height: 220,
        readout: (p) => `${p.label}：${yen(p.value)}`,
      });
    };

    // 円グラフ
    const b = monthBreakdown(pieMonth, data);
    const slices = b.hasAnyRecord
      ? [
        { id: 'bank', name: '銀行預金', amount: b.bank, color: 'cat1' },
        { id: 'investment', name: 'NISA・株式・投資信託', amount: b.investment, color: 'cat2' },
        { id: 'other', name: '現金・その他', amount: b.other, color: 'cat3' },
        { id: 'tansu', name: 'タンス預金（積立・貯金箱）', amount: b.tansu, color: 'cat4' },
      ].filter((s) => s.amount > 0)
      : [];

    const barItems = points.map((p) => ({
      label: p.label, axis: p.label.replace(isMonth ? '月' : '年', ''), value: p.change,
    }));
    const hasBars = barItems.some((it) => it.value !== null);

    setChildren(body,
      isMonth
        ? [
          h('div', { class: 'group' },
            h('div', { class: 'row' }, h('div', { class: 'grow' },
              monthSwitcher(chartMonth, minimum, thisMonth, (ym) => { chartMonth = ym; refresh(); })))),
          h('p', { class: 'section-note', text: '線と棒のグラフは、選んだ月の年（1月〜12月）を出します。円グラフは、選んだ月の月末です。' }),
        ]
        : null,

      section(`${periodTitle}の資産全体の推移`,
        isMonth
          ? '毎月末の総資産です。積立と貯金箱（タンス預金）も足しています。記録していない月は、前に記録した金額を使っています。'
          : 'その年の最後（今年は今月末）の総資産です。積立と貯金箱（タンス預金）も足しています。',
        line('total', 'cat1', `${periodTitle}の資産全体の推移`, 'この期間の資産の記録がありません。')),

      section(`${periodTitle}のNISA・株式等の推移`,
        '種類が「NISA」「株式」「投資信託」の資産の合計です。',
        line('investment', 'cat2', `${periodTitle}のNISA・株式等の推移`, 'NISA・株式・投資信託の記録がまだありません。')),

      section(isMonth ? `${periodTitle}の毎月の増減` : '年ごとの増減',
        isMonth ? '前の月末と比べて、総資産がいくら増えたか・減ったかです。' : '前の年の最後と比べて、総資産がいくら増えたか・減ったかです。',
        hasBars
          ? changeBarChart({ items: barItems, title: isMonth ? `${periodTitle}の毎月の増減` : '年ごとの増減', signed: (v) => signedYenText(v, yen) })
          : empty(isMonth ? '比べられる月がまだありません。\n2か月以上記録すると、増減が出ます。' : '比べられる年がまだありません。\n2年以上記録すると、増減が出ます。')),

      section(`${pieMonth.displayName}末の資産の内訳`, null,
        slices.length === 0
          ? empty('この月の資産の記録がありません。')
          : pieChart({
            slices, title: `${pieMonth.displayName}末の資産の内訳`, percent: percentText,
            totalLabel: '総資産', hint: 'グラフを押すと、その種類の金額が真ん中に出ます。',
          })),
    );
  }

  const draw = () => {
    setChildren(container,
      h('div', { class: 'top-segment' },
        segmented('月別・年別', [{ value: 'month', label: '月別' }, { value: 'year', label: '年別' }], mode, (value) => {
          mode = value;
          draw();
        })),
      body);
    refresh();
  };
  draw();
  return { title: '資産のグラフ', back: '#save', view: container };
}
