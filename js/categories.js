// カテゴリーの読み書き（iPhone版の CategoryManagementView と同じきまりです）
// カテゴリーを削除しても、本当には消さずに「削除済み」の印を付けるだけです。
// そうすることで、過去の記録や集計はそのまま残ります。

import { getAll, put, putMany, newID, isoDate } from './db.js';

export const CATEGORY_KINDS = [
  { value: 'income', label: '収入', placeholder: '例：給料' },
  { value: 'expense', label: '支出', placeholder: '例：食費' },
  { value: 'saving', label: '積立', placeholder: '例：旅行' },
];

export function kindLabel(kind) {
  return CATEGORY_KINDS.find((k) => k.value === kind)?.label ?? '';
}

// すべてのカテゴリー（削除済みも入れます）
export async function loadCategories() {
  return getAll('categories');
}

// 削除していないカテゴリーを、並び順に
export function activeCategories(categories, kind) {
  return categories
    .filter((c) => c.kind === kind && !c.isArchived)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

// 前後の空白を取った名前
export function trimName(name) {
  return String(name).replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
}

// 同じ種類の中に、同じ名前があるかどうか（削除済みは数えません）
export function isNameTaken(categories, name, kind, exceptID = null) {
  return categories.some((c) => c.kind === kind && !c.isArchived && c.name === name && c.id !== exceptID);
}

// 追加（いちばん下に入れます）
export async function addCategory(categories, name, kind) {
  const sameKind = categories.filter((c) => c.kind === kind && !c.isArchived);
  const nextOrder = sameKind.reduce((max, c) => Math.max(max, c.sortOrder), -1) + 1;
  const category = {
    id: newID(),
    name,
    kind,
    sortOrder: nextOrder,
    isArchived: false,
    createdAt: isoDate(),
  };
  await put('categories', category);
  return category;
}

// 名前の変更
export async function renameCategory(category, name) {
  await put('categories', { ...category, name });
}

// 削除（「削除済み」の印を付けるだけで、過去の記録は残ります）
export async function archiveCategory(category) {
  await put('categories', { ...category, isArchived: true });
}

// 並べ替え（list の順番どおりに、番号を付け直します）
export async function saveOrder(list) {
  await putMany('categories', list.map((c, index) => ({ ...c, sortOrder: index })));
}
