// カードの読み書き（iPhone版の CardManagementView と同じきまりです）
// カード番号や口座番号は登録しません。名前と、締め日・引き落とし日、引き落とし口座（資産の普通預金）だけです。
// カードを削除しても、本当には消さずに「削除済み」の印を付けるだけです。

import { getAll, put, putMany, newID, isoDate } from './db.js';

// 選べる日にち（1日〜28日と末日。31は末日）
export const CARD_DAYS = [...Array.from({ length: 28 }, (_, i) => i + 1), 31];

export async function loadCards() {
  return getAll('cards');
}

// 削除していないカードを、並び順に
export function activeCards(cards) {
  return cards.filter((c) => !c.isArchived).sort((a, b) => a.sortOrder - b.sortOrder);
}

export function isCardNameTaken(cards, name, exceptID = null) {
  return cards.some((c) => !c.isArchived && c.name === name && c.id !== exceptID);
}

// 追加（いちばん下に入れます）
export async function addCard(cards, input) {
  const nextOrder = activeCards(cards).reduce((max, c) => Math.max(max, c.sortOrder), -1) + 1;
  const card = {
    id: newID(),
    name: input.name,
    closingDay: input.closingDay,
    paymentMonthOffset: input.paymentMonthOffset,
    paymentDay: input.paymentDay,
    sortOrder: nextOrder,
    isArchived: false,
    createdAt: isoDate(),
  };
  if (input.bankAssetID) card.bankAssetID = input.bankAssetID;
  await put('cards', card);
  return card;
}

export async function updateCard(card, input) {
  const updated = { ...card, ...input };
  if (!updated.bankAssetID) delete updated.bankAssetID;   // 口座を決めないときは、項目ごと消します
  await put('cards', updated);
}

export async function archiveCard(card) {
  await put('cards', { ...card, isArchived: true });
}

export async function saveCardOrder(list) {
  await putMany('cards', list.map((c, index) => ({ ...c, sortOrder: index })));
}
