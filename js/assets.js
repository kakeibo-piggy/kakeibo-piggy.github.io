// 資産と、資産の記録の読み書き（形は iPhone版のバックアップと同じです）
// 資産：{ id, name, kind, sortOrder, createdAt }
// 記録：{ id, assetID, date, amount, memo, createdAt, updatedAt }
// 口座番号やログイン情報は登録しません。

import { getAll, put, putMany, applyChanges, newID, isoDate } from './db.js';

// 資産の種類（iPhone版の AssetKind と同じ名前です）
export const ASSET_KINDS = [
  { value: 'ordinaryDeposit', label: '普通預金', group: 'bank' },
  { value: 'timeDeposit', label: '定期預金', group: 'bank' },
  { value: 'nisa', label: 'NISA', group: 'investment' },
  { value: 'stock', label: '株式', group: 'investment' },
  { value: 'fund', label: '投資信託', group: 'investment' },
  { value: 'cash', label: '現金', group: 'other' },
  { value: 'other', label: 'その他の資産', group: 'other' },
];

// 画面でまとめて表示するときのグループ
export const ASSET_GROUPS = [
  { value: 'bank', label: '銀行預金' },
  { value: 'investment', label: 'NISA・株式・投資信託' },
  { value: 'other', label: '現金・その他' },
];

const kindInfo = (kind) => ASSET_KINDS.find((k) => k.value === kind) || ASSET_KINDS[ASSET_KINDS.length - 1];
export const kindLabel = (kind) => kindInfo(kind).label;
export const kindGroup = (kind) => kindInfo(kind).group;
export const isBankKind = (kind) => kindGroup(kind) === 'bank';
// カードの引き落とし口座にできるか（普通預金だけ）
export const canBeCardAccount = (kind) => kind === 'ordinaryDeposit';
// 記録する金額の呼び方
export const amountLabel = (kind) => (isBankKind(kind) || kind === 'cash' ? '残高' : '評価額');

export async function loadAssets() {
  return (await getAll('assets')).sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function loadAssetRecords() {
  return getAll('assetRecords');
}

export function isAssetNameTaken(assets, name, exceptID = null) {
  return assets.some((a) => a.name === name && a.id !== exceptID);
}

export async function addAsset(assets, { name, kind }) {
  const sortOrder = assets.reduce((max, a) => Math.max(max, a.sortOrder), -1) + 1;
  await put('assets', { id: newID(), name, kind, sortOrder, createdAt: isoDate() });
}

// 資産の名前と種類を変えます。
// 普通預金でなくなったときは、その口座を引き落とし口座にしているカードを「口座なし」にします。
export async function updateAsset(asset, { name, kind }, cards) {
  const changes = { assets: { put: [{ ...asset, name, kind }] } };
  if (canBeCardAccount(asset.kind) && !canBeCardAccount(kind)) {
    const linked = cards.filter((c) => c.bankAssetID === asset.id);
    if (linked.length > 0) changes.cards = { put: linked.map(({ bankAssetID, ...card }) => card) };
  }
  await applyChanges(changes);
}

// 資産と、その記録を削除します。カードの引き落とし口座からもはずします。
export async function deleteAsset(asset, records, cards) {
  const changes = {
    assets: { remove: [asset.id] },
    assetRecords: { remove: records.filter((r) => r.assetID === asset.id).map((r) => r.id) },
  };
  const linked = cards.filter((c) => c.bankAssetID === asset.id);
  if (linked.length > 0) changes.cards = { put: linked.map(({ bankAssetID, ...card }) => card) };
  await applyChanges(changes);
}

export async function saveAssetOrder(list) {
  await putMany('assets', list.map((a, index) => ({ ...a, sortOrder: index })));
}

// 記録を保存します（新しい記録なら番号と作った日を付けます）
export async function saveAssetRecord(existing, fields) {
  const now = isoDate();
  const record = existing
    ? { ...existing, ...fields, updatedAt: now }
    : { id: newID(), ...fields, createdAt: now, updatedAt: now };
  await put('assetRecords', record);
  return record;
}

export async function deleteAssetRecord(record) {
  await applyChanges({ assetRecords: { remove: [record.id] } });
}
