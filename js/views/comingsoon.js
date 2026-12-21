// まだ作っていない画面（作り終わったら、それぞれの画面に入れ替えます）

import { h, icon } from '../dom.js';

export function renderComingSoon(title) {
  return h('div', { class: 'coming-soon' },
    icon('tools'),
    h('p', { text: `「${title}」の画面は、これから作ります。` }),
  );
}
