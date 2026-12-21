// アプリ全体で使う「今の状態」

import { YearMonth } from './yearmonth.js';

export const state = {
  settings: null,   // 利用開始年月 { startYear, startMonth, createdAt }
};

// 利用開始の年月
export function startMonth() {
  return new YearMonth(state.settings.startYear, state.settings.startMonth);
}
