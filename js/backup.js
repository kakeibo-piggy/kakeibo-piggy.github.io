// バックアップの書き出しと読み込み（iPhone版の BackupService と同じ形です）
// ・Web版で作ったバックアップは、iPhone版で読み込めます
// ・iPhone版で作ったバックアップは、Web版で読み込めます
// そのために、ファイルに書く項目・日付の書き方・番号（UUID）の形を、iPhone版とぴったり同じにします。

import { isoDate } from './db.js';

export const APP_IDENTIFIER = 'MoneyBook';
// 1：最初の形
// 2：資産（assets・assetRecords）と、カードの引き落とし管理を追加
//    （1のファイルには、これらが入っていないので「なし」として読みます）
// 3：定期の引き落とし（recurringTransfers・transferRecords）を追加
export const CURRENT_FORMAT_VERSION = 3;
export const APP_VERSION = '1.0';

// 読み込めなかったときの理由（iPhone版と同じ文です）
export const BACKUP_ERRORS = {
  notBackupFile: 'このファイルは、この家計簿アプリのバックアップではないか、壊れているため読み込めません。',
  newerFormat: 'このバックアップは、新しいバージョンのアプリで作られています。アプリを最新にしてから、もう一度お試しください。',
  noSettings: 'このバックアップには、利用開始年月が入っていないため読み込めません。',
};

export class BackupError extends Error {
  constructor(reason) {
    super(BACKUP_ERRORS[reason]);
    this.reason = reason;
  }
}

// ---------- 書き出し ----------

// 日付を iPhone版と同じ書き方にします（例：2026-12-21T03:00:00Z。秒より細かい数字は付けません）
function dateText(value) {
  return isoDate(value instanceof Date ? value : new Date(value));
}

const uuidOrNull = (value) => (value ? String(value).toUpperCase() : null);

// 今のデータを、バックアップの形にします（iPhone版で読める項目だけを、決まった名前で入れます）
export function makeBackup(data, now = new Date()) {
  if (!data.settings) throw new BackupError('noSettings');
  return {
    app: APP_IDENTIFIER,
    formatVersion: CURRENT_FORMAT_VERSION,
    exportedAt: dateText(now),
    appVersion: APP_VERSION,
    settings: {
      startYear: data.settings.startYear,
      startMonth: data.settings.startMonth,
      createdAt: dateText(data.settings.createdAt || now),
    },
    categories: data.categories.map((c) => ({
      id: uuidOrNull(c.id), name: c.name, kind: c.kind, sortOrder: c.sortOrder,
      isArchived: Boolean(c.isArchived), createdAt: dateText(c.createdAt),
    })),
    cards: data.cards.map((c) => {
      const item = {
        id: uuidOrNull(c.id), name: c.name, closingDay: c.closingDay, paymentMonthOffset: c.paymentMonthOffset,
        paymentDay: c.paymentDay, sortOrder: c.sortOrder, isArchived: Boolean(c.isArchived), createdAt: dateText(c.createdAt),
      };
      // 引き落とし口座を決めたカードにだけ付けます（iPhone版も、ないときは書きません）
      if (c.bankAssetID) item.bankAssetID = uuidOrNull(c.bankAssetID);
      return item;
    }),
    moneyRecords: data.moneyRecords.map((r) => withPayment(r, {
      id: uuidOrNull(r.id),
      date: dateText(r.date),
      kind: r.kind,
      amount: r.amount,
      lines: (r.lines || []).map((l) => ({
        id: uuidOrNull(l.id), amount: l.amount, priceTypeRaw: l.priceTypeRaw, taxRate: l.taxRate,
      })),
      categoryID: uuidOrNull(r.categoryID),
      categoryName: r.categoryName || '',
      memo: r.memo || '',
      paymentMethod: r.paymentMethod || 'cash',
      cardID: uuidOrNull(r.cardID),
      cardName: r.cardName || '',
      createdAt: dateText(r.createdAt),
      updatedAt: dateText(r.updatedAt),
    })),
    savingRecords: data.savingRecords.map((r) => ({
      id: uuidOrNull(r.id), date: dateText(r.date), flow: r.flow, amount: r.amount,
      categoryID: uuidOrNull(r.categoryID), categoryName: r.categoryName || '', memo: r.memo || '',
      createdAt: dateText(r.createdAt), updatedAt: dateText(r.updatedAt),
    })),
    piggyBankRecords: data.piggyBankRecords.map((r) => {
      const item = {
        id: uuidOrNull(r.id), date: dateText(r.date), flow: r.flow, amount: r.amount, memo: r.memo || '',
        createdAt: dateText(r.createdAt), updatedAt: dateText(r.updatedAt),
      };
      // 振り分けで入れた記録にだけ付けます（iPhone版も、ないときは書きません）
      if (Number.isInteger(r.allocationYear)) item.allocationYear = r.allocationYear;
      if (Number.isInteger(r.allocationMonth)) item.allocationMonth = r.allocationMonth;
      return item;
    }),
    allocations: data.allocations.map((a) => {
      const item = {
        id: uuidOrNull(a.id), year: a.year, month: a.month, carryOverAmount: a.carryOverAmount,
        piggyBankAmount: a.piggyBankAmount, isConfirmed: Boolean(a.isConfirmed),
        createdAt: dateText(a.createdAt), updatedAt: dateText(a.updatedAt),
      };
      if (a.confirmedAt) item.confirmedAt = dateText(a.confirmedAt);
      return item;
    }),
    assets: (data.assets || []).map((a) => ({
      id: uuidOrNull(a.id), name: a.name, kind: a.kind, sortOrder: a.sortOrder, createdAt: dateText(a.createdAt),
    })),
    assetRecords: (data.assetRecords || []).map((r) => ({
      id: uuidOrNull(r.id), assetID: uuidOrNull(r.assetID), date: dateText(r.date), amount: r.amount,
      memo: r.memo || '', createdAt: dateText(r.createdAt), updatedAt: dateText(r.updatedAt),
    })),
    recurringTransfers: (data.recurringTransfers || []).map((t) => withOptional({
      id: uuidOrNull(t.id), name: t.name, amount: t.amount, intervalMonths: t.intervalMonths,
      firstDate: dateText(t.firstDate), sortOrder: t.sortOrder, isArchived: Boolean(t.isArchived), createdAt: dateText(t.createdAt),
    }, { bankAssetID: uuidOrNull(t.bankAssetID), targetAssetID: uuidOrNull(t.targetAssetID) })),
    transferRecords: (data.transferRecords || []).map((r) => withOptional({
      id: uuidOrNull(r.id), name: r.name, amount: r.amount, scheduledDate: dateText(r.scheduledDate),
      isSkipped: Boolean(r.isSkipped), memo: r.memo || '', createdAt: dateText(r.createdAt), updatedAt: dateText(r.updatedAt),
    }, {
      recurringID: uuidOrNull(r.recurringID), bankAssetID: uuidOrNull(r.bankAssetID), targetAssetID: uuidOrNull(r.targetAssetID),
      occurrenceDate: r.occurrenceDate ? dateText(r.occurrenceDate) : null, withdrawnAt: r.withdrawnAt ? dateText(r.withdrawnAt) : null,
    })),
  };
}

// 値があるものだけ付けます（iPhone版も、ないときは書きません）
function withOptional(item, optional) {
  for (const [key, value] of Object.entries(optional)) if (value !== null && value !== undefined) item[key] = value;
  return item;
}

// 引き落とし予定日を変えた記録・引き落とし済みの記録にだけ、その日付を付けます
function withPayment(record, item) {
  if (record.scheduledPaymentDate) item.scheduledPaymentDate = dateText(record.scheduledPaymentDate);
  if (record.withdrawnAt) item.withdrawnAt = dateText(record.withdrawnAt);
  return item;
}

// 名前の順に並べた JSON の文字にします（iPhone版の sortedKeys・prettyPrinted と同じ考え方）
export function encodeBackup(backup) {
  const sortKeys = (value) => {
    if (Array.isArray(value)) return value.map(sortKeys);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.keys(value).sort().map((k) => [k, sortKeys(value[k])]));
    }
    return value;
  };
  return JSON.stringify(sortKeys(backup), null, 2);
}

// ファイルの名前（例：家計簿バックアップ_2026-12-21.json）
export function backupFileName(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `家計簿バックアップ_${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
}

// 記録の件数（確認メッセージに出します）
export function recordCount(backup) {
  return backup.moneyRecords.length + backup.savingRecords.length + backup.piggyBankRecords.length
    + (backup.assetRecords || []).length + (backup.transferRecords || []).length;
}

// ---------- 読み込み ----------
// iPhone版が読めない形のデータが入らないように、1つずつ確かめます。
// 1つでもおかしいところがあれば、何も変えずに「読み込めません」とします。

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// iPhone版が読める日付の書き方（例：2026-12-21T03:00:00Z、2026-12-21T12:00:00+09:00）
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:?\d{2})$/;

const ASSET_KINDS = ['ordinaryDeposit', 'timeDeposit', 'nisa', 'stock', 'fund', 'cash', 'other'];
// 値があるときだけ項目を付けます
const optionalField = (name, value) => (value === null ? {} : { [name]: value });

function fail() {
  throw new BackupError('notBackupFile');
}
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const needInt = (v) => (Number.isInteger(v) ? v : fail());
const needString = (v) => (typeof v === 'string' ? v : fail());
const needBool = (v) => (typeof v === 'boolean' ? v : fail());
const needUUID = (v) => (typeof v === 'string' && UUID_PATTERN.test(v) ? v.toUpperCase() : fail());
const optionalUUID = (v) => (v === undefined || v === null ? null : needUUID(v));
const optionalInt = (v) => (v === undefined || v === null ? null : needInt(v));
const optionalDate = (v) => (v === undefined || v === null ? null : needDate(v));
// 日付は、この端末の中では秒までの「…Z」の形にそろえておきます
const needDate = (v) => {
  if (typeof v !== 'string' || !DATE_PATTERN.test(v)) fail();
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) fail();
  return isoDate(d);
};
const needArray = (v) => (Array.isArray(v) ? v : fail());
const eachItem = (list, read) => needArray(list).map((item) => (isObject(item) ? read(item) : fail()));

// ファイルの文字を読んで、家計簿のバックアップか確かめます。
// うまくいけば、この端末に入れる形のデータを返します。
export function decodeBackup(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    fail();
  }
  if (!isObject(file)) fail();
  if (file.app !== APP_IDENTIFIER) fail();
  if (!Number.isInteger(file.formatVersion)) fail();
  if (file.formatVersion > CURRENT_FORMAT_VERSION) throw new BackupError('newerFormat');
  if (!isObject(file.settings)) throw new BackupError('noSettings');

  const startYear = needInt(file.settings.startYear);
  const startMonth = needInt(file.settings.startMonth);
  if (startMonth < 1 || startMonth > 12 || startYear < 1900 || startYear > 9999) fail();

  const data = {
    exportedAt: needDate(file.exportedAt),
    appVersion: typeof file.appVersion === 'string' ? file.appVersion : '',
    settings: { startYear, startMonth, createdAt: needDate(file.settings.createdAt) },

    // iPhone版と同じく、知らない種類のカテゴリーは入れません
    categories: eachItem(file.categories, (c) => ({
      id: needUUID(c.id), name: needString(c.name), kind: needString(c.kind), sortOrder: needInt(c.sortOrder),
      isArchived: needBool(c.isArchived), createdAt: needDate(c.createdAt),
    })).filter((c) => ['income', 'expense', 'saving'].includes(c.kind)),

    cards: eachItem(file.cards, (c) => ({
      id: needUUID(c.id), name: needString(c.name), closingDay: needInt(c.closingDay),
      paymentMonthOffset: needInt(c.paymentMonthOffset), paymentDay: needInt(c.paymentDay),
      sortOrder: needInt(c.sortOrder), isArchived: needBool(c.isArchived), createdAt: needDate(c.createdAt),
      ...optionalField('bankAssetID', optionalUUID(c.bankAssetID)),
    })),

    moneyRecords: eachItem(file.moneyRecords, (r) => ({
      id: needUUID(r.id),
      date: needDate(r.date),
      // iPhone版と同じく、わからない種類は「支出」、わからない払い方は「現金」にします
      kind: needString(r.kind) === 'income' ? 'income' : 'expense',
      amount: needInt(r.amount),
      lines: eachItem(r.lines, (l) => ({
        id: needUUID(l.id), amount: needInt(l.amount), priceTypeRaw: needString(l.priceTypeRaw), taxRate: needInt(l.taxRate),
      })),
      categoryID: optionalUUID(r.categoryID),
      categoryName: needString(r.categoryName),
      memo: needString(r.memo),
      paymentMethod: needString(r.paymentMethod) === 'card' ? 'card' : 'cash',
      cardID: optionalUUID(r.cardID),
      cardName: needString(r.cardName),
      createdAt: needDate(r.createdAt),
      updatedAt: needDate(r.updatedAt),
      ...optionalField('scheduledPaymentDate', optionalDate(r.scheduledPaymentDate)),
      ...optionalField('withdrawnAt', optionalDate(r.withdrawnAt)),
    })),

    savingRecords: eachItem(file.savingRecords, (r) => ({
      id: needUUID(r.id), date: needDate(r.date),
      flow: needString(r.flow) === 'withdrawal' ? 'withdrawal' : 'deposit',
      amount: needInt(r.amount), categoryID: optionalUUID(r.categoryID),
      categoryName: needString(r.categoryName), memo: needString(r.memo),
      createdAt: needDate(r.createdAt), updatedAt: needDate(r.updatedAt),
    })),

    piggyBankRecords: eachItem(file.piggyBankRecords, (r) => {
      const item = {
        id: needUUID(r.id), date: needDate(r.date),
        flow: needString(r.flow) === 'withdrawal' ? 'withdrawal' : 'deposit',
        amount: needInt(r.amount), memo: needString(r.memo),
        createdAt: needDate(r.createdAt), updatedAt: needDate(r.updatedAt),
      };
      const year = optionalInt(r.allocationYear);
      const month = optionalInt(r.allocationMonth);
      if (year !== null) item.allocationYear = year;
      if (month !== null) item.allocationMonth = month;
      return item;
    }),

    allocations: eachItem(file.allocations, (a) => {
      const item = {
        id: needUUID(a.id), year: needInt(a.year), month: needInt(a.month),
        carryOverAmount: needInt(a.carryOverAmount), piggyBankAmount: needInt(a.piggyBankAmount),
        isConfirmed: needBool(a.isConfirmed),
        createdAt: needDate(a.createdAt), updatedAt: needDate(a.updatedAt),
      };
      if (a.confirmedAt !== undefined && a.confirmedAt !== null) item.confirmedAt = needDate(a.confirmedAt);
      return item;
    }),

    // 形式2で追加（形式1のファイルには入っていないので「なし」にします）
    // iPhone版と同じく、知らない種類の資産は「その他の資産」にします
    assets: file.assets === undefined || file.assets === null ? [] : eachItem(file.assets, (a) => ({
      id: needUUID(a.id), name: needString(a.name),
      kind: ASSET_KINDS.includes(needString(a.kind)) ? a.kind : 'other',
      sortOrder: needInt(a.sortOrder), createdAt: needDate(a.createdAt),
    })),
    assetRecords: file.assetRecords === undefined || file.assetRecords === null ? [] : eachItem(file.assetRecords, (r) => ({
      id: needUUID(r.id), assetID: needUUID(r.assetID), date: needDate(r.date), amount: needInt(r.amount),
      memo: needString(r.memo), createdAt: needDate(r.createdAt), updatedAt: needDate(r.updatedAt),
    })),

    // 形式3で追加
    recurringTransfers: file.recurringTransfers === undefined || file.recurringTransfers === null ? [] : eachItem(file.recurringTransfers, (t) => ({
      id: needUUID(t.id), name: needString(t.name), amount: needInt(t.amount),
      ...optionalField('bankAssetID', optionalUUID(t.bankAssetID)),
      ...optionalField('targetAssetID', optionalUUID(t.targetAssetID)),
      intervalMonths: needInt(t.intervalMonths), firstDate: needDate(t.firstDate), sortOrder: needInt(t.sortOrder),
      isArchived: needBool(t.isArchived), createdAt: needDate(t.createdAt),
    })),
    transferRecords: file.transferRecords === undefined || file.transferRecords === null ? [] : eachItem(file.transferRecords, (r) => ({
      id: needUUID(r.id),
      ...optionalField('recurringID', optionalUUID(r.recurringID)),
      name: needString(r.name), amount: needInt(r.amount),
      ...optionalField('bankAssetID', optionalUUID(r.bankAssetID)),
      ...optionalField('targetAssetID', optionalUUID(r.targetAssetID)),
      ...optionalField('occurrenceDate', optionalDate(r.occurrenceDate)),
      scheduledDate: needDate(r.scheduledDate),
      ...optionalField('withdrawnAt', optionalDate(r.withdrawnAt)),
      isSkipped: needBool(r.isSkipped), memo: needString(r.memo),
      createdAt: needDate(r.createdAt), updatedAt: needDate(r.updatedAt),
    })),
  };

  // 同じ番号が2つあると、どちらかが消えてしまうので、読み込みません
  for (const name of ['categories', 'cards', 'moneyRecords', 'savingRecords', 'piggyBankRecords', 'allocations',
    'assets', 'assetRecords', 'recurringTransfers', 'transferRecords']) {
    const ids = new Set(data[name].map((x) => x.id));
    if (ids.size !== data[name].length) fail();
  }
  return data;
}
