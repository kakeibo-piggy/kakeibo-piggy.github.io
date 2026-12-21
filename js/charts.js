// グラフの部品（外の部品は使わず、SVG という絵の機能で描きます）
// ・グラフを指でなぞる（マウスを乗せる）と、その点の金額が下に出ます
// ・矢印キーでも点を選べます
// ・画面の読み上げ（VoiceOver）のために、同じ数字の表も入れています

import { h } from './dom.js';
import { yen } from './money.js';
import { shortYen } from './calculator.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== null && value !== undefined) el.setAttribute(key, String(value));
  }
  return el;
}

// 目もりにちょうどよい区切り（1・2・5 × 10の何乗）
export function niceStep(range, count = 4) {
  if (range <= 0) return 1;
  const raw = range / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  const nice = unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10;
  return nice * power;
}

// 目もりの範囲（0 を必ず入れます）
export function niceScale(values, count = 4) {
  let min = Math.min(0, ...values);
  let max = Math.max(0, ...values);
  if (min === max) max = min + 1000;
  const step = niceStep(max - min, count);
  min = Math.floor(min / step) * step;
  max = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = min; v <= max + step / 2; v += step) ticks.push(v);
  return { min, max, ticks };
}

// 大きさが変わったら描き直します
function whenSized(box, draw) {
  let lastWidth = 0;
  const redraw = () => {
    const width = Math.floor(box.clientWidth);
    if (width > 0 && width !== lastWidth) {
      lastWidth = width;
      draw(width);
    }
  };
  if ('ResizeObserver' in window) {
    new ResizeObserver(redraw).observe(box);
  } else {
    window.addEventListener('resize', redraw);
  }
  requestAnimationFrame(redraw);
}

// ---------- 折れ線グラフ ----------
// points：[{ x: 6, value: 10000 }, ...]（x は月や日にち）
// color：'saving'・'piggy'・'expense' など（線の色）
export function lineChart({
  points, xDomain, xTicks, xLabel, color, title, readout, emptyText = 'まだデータがありません。', height = 200,
  defaultText = 'グラフを指でなぞると、その時の金額が出ます。', showDots = true,
}) {
  if (points.length === 0) return h('p', { class: 'empty', text: emptyText });

  const box = h('div', { class: 'chart' });
  const readoutEl = h('p', { class: 'chart-readout', 'aria-live': 'polite' });
  readoutEl.textContent = defaultText;

  // 読み上げ用の表
  const table = h('table', { class: 'visually-hidden' },
    h('caption', { text: title }),
    h('tbody', {}, points.map((p) => h('tr', {}, h('th', { text: xLabel(p.x) }), h('td', { text: yen(p.value) })))));

  let selected = null;

  whenSized(box, (width) => {
    const scale = niceScale(points.map((p) => p.value));
    const labelWidth = Math.max(...scale.ticks.map((t) => shortYen(t).length)) * 8 + 10;
    const m = { top: 12, right: labelWidth, bottom: 26, left: 10 };
    const plotW = Math.max(width - m.left - m.right, 50);
    const plotH = height - m.top - m.bottom;
    const [x0, x1] = xDomain;
    const xPos = (x) => m.left + (x1 === x0 ? plotW / 2 : ((x - x0) / (x1 - x0)) * plotW);
    const yPos = (v) => m.top + plotH - ((v - scale.min) / (scale.max - scale.min)) * plotH;

    const svg = svgEl('svg', {
      width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': title, tabindex: 0, class: 'chart-svg',
    });

    // 横の目もり線と金額
    for (const t of scale.ticks) {
      const y = yPos(t);
      svg.append(svgEl('line', { x1: m.left, x2: m.left + plotW, y1: y, y2: y, class: t === 0 ? 'axis-line' : 'grid-line' }));
      const label = svgEl('text', { x: m.left + plotW + 6, y: y + 4, class: 'axis-text' });
      label.textContent = shortYen(t);
      svg.append(label);
    }

    // 下の目もり（月や日にち）
    for (const x of xTicks) {
      svg.append(svgEl('line', { x1: xPos(x), x2: xPos(x), y1: m.top, y2: m.top + plotH, class: 'grid-line' }));
      const label = svgEl('text', { x: xPos(x), y: height - 6, class: 'axis-text', 'text-anchor': 'middle' });
      label.textContent = xLabel(x);
      svg.append(label);
    }

    // 線
    const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xPos(p.x).toFixed(1)},${yPos(p.value).toFixed(1)}`).join(' ');
    svg.append(svgEl('path', { d, class: `series-line s-${color}` }));

    // 点
    for (const p of showDots ? points : []) {
      svg.append(svgEl('circle', { cx: xPos(p.x), cy: yPos(p.value), r: 4, class: `series-dot s-${color}` }));
    }

    // 選んだ点の印
    const rule = svgEl('line', { y1: m.top, y2: m.top + plotH, class: 'cross-line', visibility: 'hidden' });
    const focusDot = svgEl('circle', { r: 6, class: `focus-dot s-${color}`, visibility: 'hidden' });
    svg.append(rule, focusDot);

    const show = (index) => {
      if (index === null) {
        rule.setAttribute('visibility', 'hidden');
        focusDot.setAttribute('visibility', 'hidden');
        readoutEl.textContent = defaultText;
        return;
      }
      const p = points[index];
      rule.setAttribute('x1', xPos(p.x));
      rule.setAttribute('x2', xPos(p.x));
      rule.setAttribute('visibility', 'visible');
      focusDot.setAttribute('cx', xPos(p.x));
      focusDot.setAttribute('cy', yPos(p.value));
      focusDot.setAttribute('visibility', 'visible');
      readoutEl.textContent = readout(p);
    };

    // いちばん近い点を探します（点より広い範囲で反応します）
    const nearest = (clientX) => {
      const rect = svg.getBoundingClientRect();
      const x = clientX - rect.left;
      let best = 0;
      points.forEach((p, i) => {
        if (Math.abs(xPos(p.x) - x) < Math.abs(xPos(points[best].x) - x)) best = i;
      });
      return best;
    };

    svg.addEventListener('pointerdown', (e) => { selected = nearest(e.clientX); show(selected); });
    svg.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' || e.buttons) { selected = nearest(e.clientX); show(selected); }
    });
    svg.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') { selected = null; show(null); }
    });
    svg.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        if (selected === null) selected = e.key === 'ArrowRight' ? 0 : points.length - 1;
        else selected = Math.min(Math.max(selected + (e.key === 'ArrowRight' ? 1 : -1), 0), points.length - 1);
        show(selected);
      }
    });
    svg.addEventListener('blur', () => { selected = null; show(null); });

    box.replaceChildren(svg);
    if (selected !== null && selected < points.length) show(selected);
  });

  return h('div', {}, box, readoutEl, table);
}

// 毎月末の残高の折れ線グラフ（積立と貯金箱で使います）
export function balanceLineChart(points, color, title) {
  return lineChart({
    points,
    xDomain: [1, 12],
    xTicks: [1, 3, 5, 7, 9, 11],
    xLabel: (m) => `${m}月`,
    color,
    title,
    readout: (p) => `${p.x}月末の残高：${yen(p.value)}`,
  });
}

// ---------- 円グラフ（ドーナツの形） ----------
// slices：[{ id, name, amount, color }]（color は 'cat1'〜'cat8'・'other'）
// 切れを押すと、まん中にその名前と金額と割合が出ます。もう一度押すと、もとにもどります。
export function pieChart({ slices, title, percent, totalLabel = '支出の合計', hint = 'グラフを押すと、そのカテゴリーの金額が真ん中に出ます。' }) {
  const total = slices.reduce((t, s) => t + s.amount, 0);
  const size = 240;
  const outer = size / 2 - 4;
  const inner = outer * 0.6;
  const c = size / 2;
  const gap = slices.length > 1 ? 0.025 : 0;   // 切れと切れのすきま（ラジアン）

  const centerLabel = h('span', { class: 'pie-label' });
  const centerAmount = h('span', { class: 'pie-amount' });
  const centerPercent = h('span', { class: 'pie-percent' });
  const center = h('div', { class: 'pie-center', 'aria-live': 'polite' }, centerLabel, centerAmount, centerPercent);

  const svg = svgEl('svg', {
    width: size, height: size, viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': title, tabindex: 0, class: 'chart-svg pie-svg',
  });

  const point = (angle, r) => [c + r * Math.sin(angle), c - r * Math.cos(angle)];
  const arcPath = (a0, a1) => {
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0] = point(a0, outer);
    const [x1, y1] = point(a1, outer);
    const [x2, y2] = point(a1, inner);
    const [x3, y3] = point(a0, inner);
    return `M${x0},${y0} A${outer},${outer} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${inner},${inner} 0 ${large} 0 ${x3},${y3} Z`;
  };

  let selected = null;
  const paths = [];
  let start = 0;
  slices.forEach((slice, index) => {
    const angle = (slice.amount / total) * Math.PI * 2;
    // 1切れだけのときは、輪がとじるように少しだけ短くします
    const end = Math.min(start + angle, Math.PI * 2 - 0.0001);
    const path = svgEl('path', {
      d: arcPath(start + gap / 2, Math.max(end - gap / 2, start + gap / 2 + 0.001)),
      class: `pie-slice f-${slice.color}`,
    });
    path.addEventListener('click', () => select(selected === index ? null : index));
    paths.push(path);
    svg.append(path);
    start += angle;
  });

  const select = (index) => {
    selected = index;
    paths.forEach((p, i) => p.classList.toggle('dimmed', index !== null && i !== index));
    if (index === null) {
      centerLabel.textContent = totalLabel;
      centerAmount.textContent = yen(total);
      centerPercent.textContent = '';
    } else {
      const slice = slices[index];
      centerLabel.textContent = slice.name;
      centerAmount.textContent = yen(slice.amount);
      centerPercent.textContent = percent(slice.amount, total);
    }
  };
  svg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const step = e.key === 'ArrowRight' ? 1 : -1;
      select(selected === null ? (step > 0 ? 0 : slices.length - 1) : (selected + step + slices.length) % slices.length);
    } else if (e.key === 'Escape') {
      select(null);
    }
  });
  select(null);

  // 一覧（色・名前・金額・割合）。読み上げでも、この一覧で内容がわかります
  const list = h('ul', { class: 'pie-list' },
    slices.map((slice) => h('li', {},
      h('span', { class: 'pie-name' }, h('span', { class: `swatch f-${slice.color}`, 'aria-hidden': 'true' }), h('span', { text: slice.name })),
      h('span', { class: 'pie-values' },
        h('span', { class: 'amount normal', text: yen(slice.amount) }),
        h('span', { class: 'pie-list-percent', text: percent(slice.amount, total) })))));

  return h('div', { class: 'pie-chart' },
    h('div', { class: 'pie-wrap' }, svg, center),
    list,
    h('p', { class: 'chart-readout', text: hint }));
}

// ---------- 棒グラフ ----------
// groups：横に並べるもの
//   年間：[{ label: '6月', values: [収入, 支出, 積立, 貯金箱] }, ...]
//   月間：[{ label: '収入', values: [金額], seriesIndex: 0 }, ...]（1つの場所に1本）
// series：[{ name: '収入', color: 'income' }, ...]
// showValues：棒の上に金額を出す（月間）／出さずに、押した月の金額を下に出す（年間）
export function barChart({ groups, series, title, showValues, axisLabel = (g) => g.label, height = 240 }) {
  const box = h('div', { class: 'chart' });
  const readoutEl = h('div', { class: 'chart-readout', 'aria-live': 'polite' });
  const defaultText = 'グラフを指でなぞると、その月の金額が出ます。';

  const legend = h('ul', { class: 'chart-legend' },
    series.map((s) => h('li', {}, h('span', { class: `swatch f-${s.color}`, 'aria-hidden': 'true' }), h('span', { text: s.name }))));

  const table = h('table', { class: 'visually-hidden' },
    h('caption', { text: title }),
    h('thead', {}, h('tr', {}, h('th', { text: '' }),
      showValues ? h('th', { text: '金額' }) : series.map((s) => h('th', { text: s.name })))),
    h('tbody', {}, groups.map((g) => h('tr', {}, h('th', { text: g.label }), g.values.map((v) => h('td', { text: yen(v) }))))));

  let selected = null;

  const showSelection = (index) => {
    if (showValues) return;
    if (index === null) {
      readoutEl.textContent = defaultText;
      return;
    }
    const g = groups[index];
    setReadout(g);
  };
  const setReadout = (g) => {
    readoutEl.replaceChildren(
      h('strong', { class: 'block', text: g.label }),
      h('span', { class: 'readout-values' },
        series.map((s, i) => h('span', { class: 'readout-value' },
          h('span', { class: 'block', text: s.name }),
          h('span', { class: 'block readout-amount', text: yen(g.values[i]) })))));
  };

  whenSized(box, (width) => {
    const scale = niceScale(groups.flatMap((g) => g.values));
    const labelWidth = Math.max(...scale.ticks.map((t) => shortYen(t).length)) * 8 + 10;
    const m = { top: showValues ? 20 : 10, right: labelWidth, bottom: 26, left: 4 };
    const plotW = Math.max(width - m.left - m.right, 50);
    const plotH = height - m.top - m.bottom;
    const yPos = (v) => m.top + plotH - ((v - scale.min) / (scale.max - scale.min)) * plotH;
    const band = plotW / groups.length;

    const svg = svgEl('svg', {
      width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': title,
      tabindex: showValues ? null : 0, class: 'chart-svg',
    });

    for (const t of scale.ticks) {
      const y = yPos(t);
      svg.append(svgEl('line', { x1: m.left, x2: m.left + plotW, y1: y, y2: y, class: t === 0 ? 'axis-line' : 'grid-line' }));
      const label = svgEl('text', { x: m.left + plotW + 6, y: y + 4 });
      label.textContent = shortYen(t);
      svg.append(label);
    }

    const groupEls = groups.map((g, gi) => {
      const el = svgEl('g', { class: 'bar-group' });
      // 月間は1つの場所に1本、年間は1つの月に4本ならべます。
      // 棒の太さは、月間も年間も同じ（いちばん太くて28）にそろえます。年間で月が多いときは、全部入るように細くします。
      // 年間は、1つの月の場所の92％を4本で同じように分けて、月間と同じように間を空けてならべます
      // （残りの8％が、月と月のあいだのすき間になります）
      const count = showValues ? 1 : series.length;
      const span = band * (showValues ? 1 : 0.92);
      const slot = span / count;
      const barW = Math.max(Math.min(28, slot * 0.8), 1);
      const spanLeft = m.left + gi * band + (band - span) / 2;
      const items = showValues ? [{ v: g.values[0], si: g.seriesIndex }] : g.values.map((v, si) => ({ v, si }));
      items.forEach(({ v, si }, k) => {
        const x = spanLeft + k * slot + (slot - barW) / 2;
        const y0 = yPos(0);
        const y1 = yPos(v);
        const hgt = Math.max(y0 - y1, 0);
        if (hgt > 0) {
          const r = Math.min(4, barW / 2, hgt);
          // 上の角だけを丸くした棒
          const d = `M${x},${y0} L${x},${y1 + r} Q${x},${y1} ${x + r},${y1} L${x + barW - r},${y1} Q${x + barW},${y1} ${x + barW},${y1 + r} L${x + barW},${y0} Z`;
          el.append(svgEl('path', { d, class: `f-${series[si].color}` }));
        }
        if (showValues) {
          const label = svgEl('text', { x: x + barW / 2, y: y1 - 5, 'text-anchor': 'middle' });
          label.textContent = shortYen(v);
          el.append(label);
        }
      });
      const xl = svgEl('text', { x: m.left + gi * band + band / 2, y: height - 6, 'text-anchor': 'middle' });
      xl.textContent = axisLabel(g);
      el.append(xl);
      svg.append(el);
      return el;
    });

    const highlight = (index) => {
      groupEls.forEach((el, i) => el.classList.toggle('dimmed', index !== null && i !== index));
      showSelection(index);
    };

    if (!showValues) {
      const pick = (clientX) => {
        const rect = svg.getBoundingClientRect();
        const i = Math.floor((clientX - rect.left - m.left) / band);
        return Math.min(Math.max(i, 0), groups.length - 1);
      };
      svg.addEventListener('pointerdown', (e) => { selected = pick(e.clientX); highlight(selected); });
      svg.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'mouse' || e.buttons) { selected = pick(e.clientX); highlight(selected); }
      });
      svg.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'mouse') { selected = null; highlight(null); }
      });
      svg.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          if (selected === null) selected = e.key === 'ArrowRight' ? 0 : groups.length - 1;
          else selected = Math.min(Math.max(selected + (e.key === 'ArrowRight' ? 1 : -1), 0), groups.length - 1);
          highlight(selected);
        }
      });
      svg.addEventListener('blur', () => { selected = null; highlight(null); });
    }

    box.replaceChildren(svg);
    highlight(selected !== null && selected < groups.length ? selected : null);
  });

  if (!showValues) readoutEl.textContent = defaultText;
  return h('div', {}, legend, box, showValues ? null : readoutEl, table);
}

// ---------- 増減の棒グラフ（増えたら青で上へ、減ったら赤で下へ） ----------
// items：[{ label: '3月', axis: '3', value: 20000 または null }, ...]（null は「比べられない」で、棒を出しません）
export function changeBarChart({ items, title, height = 220, signed }) {
  const box = h('div', { class: 'chart' });
  const readoutEl = h('p', { class: 'chart-readout', 'aria-live': 'polite' });
  const defaultText = '青は増えた額、赤は減った額です。グラフを指でなぞると、金額が出ます。';
  readoutEl.textContent = defaultText;

  const table = h('table', { class: 'visually-hidden' },
    h('caption', { text: title }),
    h('tbody', {}, items.map((it) => h('tr', {}, h('th', { text: it.label }), h('td', { text: it.value === null ? '比べられません' : signed(it.value) })))));

  let selected = null;

  whenSized(box, (width) => {
    const values = items.filter((it) => it.value !== null).map((it) => it.value);
    const scale = niceScale(values);
    const labelWidth = Math.max(...scale.ticks.map((t) => shortYen(t).length)) * 8 + 10;
    const m = { top: 10, right: labelWidth, bottom: 26, left: 4 };
    const plotW = Math.max(width - m.left - m.right, 50);
    const plotH = height - m.top - m.bottom;
    const yPos = (v) => m.top + plotH - ((v - scale.min) / (scale.max - scale.min)) * plotH;
    const band = plotW / Math.max(items.length, 1);
    const barW = Math.max(Math.min(28, band * 0.7), 2);

    const svg = svgEl('svg', {
      width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': title, tabindex: 0, class: 'chart-svg',
    });

    for (const t of scale.ticks) {
      const y = yPos(t);
      svg.append(svgEl('line', { x1: m.left, x2: m.left + plotW, y1: y, y2: y, class: t === 0 ? 'axis-line' : 'grid-line' }));
      const label = svgEl('text', { x: m.left + plotW + 6, y: y + 4 });
      label.textContent = shortYen(t);
      svg.append(label);
    }

    const groupEls = items.map((it, i) => {
      const el = svgEl('g', { class: 'bar-group' });
      if (it.value !== null && it.value !== 0) {
        const x = m.left + i * band + (band - barW) / 2;
        const y0 = yPos(0);
        const y1 = yPos(it.value);
        const top = Math.min(y0, y1);
        const hgt = Math.abs(y0 - y1);
        const r = Math.min(4, barW / 2, hgt);
        // 0 から遠いほうの角だけを丸くした棒
        const d = it.value > 0
          ? `M${x},${y0} L${x},${top + r} Q${x},${top} ${x + r},${top} L${x + barW - r},${top} Q${x + barW},${top} ${x + barW},${top + r} L${x + barW},${y0} Z`
          : `M${x},${y0} L${x},${y1 - r} Q${x},${y1} ${x + r},${y1} L${x + barW - r},${y1} Q${x + barW},${y1} ${x + barW},${y1 - r} L${x + barW},${y0} Z`;
        el.append(svgEl('path', { d, class: it.value < 0 ? 'f-expense' : 'f-income' }));
      }
      const xl = svgEl('text', { x: m.left + i * band + band / 2, y: height - 6, 'text-anchor': 'middle' });
      xl.textContent = it.axis;
      el.append(xl);
      svg.append(el);
      return el;
    });

    const highlight = (index) => {
      groupEls.forEach((el, i) => el.classList.toggle('dimmed', index !== null && i !== index));
      if (index === null) {
        readoutEl.textContent = defaultText;
      } else {
        const it = items[index];
        readoutEl.textContent = it.value === null ? `${it.label}：前と比べられません` : `${it.label}：${signed(it.value)}`;
      }
    };
    const pick = (clientX) => {
      const rect = svg.getBoundingClientRect();
      const i = Math.floor((clientX - rect.left - m.left) / band);
      return Math.min(Math.max(i, 0), items.length - 1);
    };
    svg.addEventListener('pointerdown', (e) => { selected = pick(e.clientX); highlight(selected); });
    svg.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' || e.buttons) { selected = pick(e.clientX); highlight(selected); }
    });
    svg.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') { selected = null; highlight(null); }
    });
    svg.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        if (selected === null) selected = e.key === 'ArrowRight' ? 0 : items.length - 1;
        else selected = Math.min(Math.max(selected + (e.key === 'ArrowRight' ? 1 : -1), 0), items.length - 1);
        highlight(selected);
      }
    });
    svg.addEventListener('blur', () => { selected = null; highlight(null); });

    box.replaceChildren(svg);
    highlight(selected !== null && selected < items.length ? selected : null);
  });

  return h('div', {}, box, readoutEl, table);
}
