// 「貯める」タブの「資産」と、資産1つの画面（iPhone版の AssetsView・AssetDetailView と同じです）

import { h, icon, setChildren, showAlert, openSheet, infoText } from '../dom.js';
import { yen } from '../money.js';
import { YearMonth } from '../yearmonth.js';
import { isoDate } from '../db.js';
import { trimName } from '../categories.js';
import { loadCards } from '../cards.js';
import { loadMoneyRecords } from '../records.js';
import { loadSavingRecords } from '../savings.js';
import { loadPiggyBankRecords } from '../piggybank.js';
import {
  ASSET_KINDS, ASSET_GROUPS, kindLabel, kindGroup, isBankKind, canBeCardAccount, amountLabel,
  loadAssets, loadAssetRecords, isAssetNameTaken, addAsset, updateAsset, deleteAsset, saveAssetOrder,
  saveAssetRecord, deleteAssetRecord,
} from '../assets.js';
import {
  recordsOf, currentValue, monthRows, currentTotal, totalChange, usesPreviousRecord, signedYenText, accountSummaries,
} from '../assetcalc.js';
import { pendingAmount } from '../calculator.js';
import { loadRecurringTransfers, loadTransferRecords, transferItems } from '../transfers.js';
import { fullDateText, dateInputValue, dateFromInput, isSameDay } from '../calculator.js';
import { amountText, dot, actionBar } from '../components.js';
import { amountInput } from './fields.js';

// 資産の計算に使うデータを、まとめて読みます
export async function loadAssetData() {
  const [assets, assetRecords, moneyRecords, cards, savingRecords, piggyBankRecords, recurringTransfers, transferRecords] = await Promise.all([
    loadAssets(), loadAssetRecords(), loadMoneyRecords(), loadCards(), loadSavingRecords(), loadPiggyBankRecords(),
    loadRecurringTransfers(), loadTransferRecords(),
  ]);
  return {
    assets, assetRecords, moneyRecords, cards, savingRecords, piggyBankRecords, recurringTransfers, transferRecords,
    transferItems: transferItems(recurringTransfers, transferRecords),
  };
}

// +20,000円（青）/ −10,000円（赤）
function changeText(value, className = '') {
  return h('span', { class: `amount ${value < 0 ? 'c-expense' : 'c-income'} ${className}`.trim(), text: signedYenText(value, yen) });
}

function amountOrUnrecorded(value, className = '') {
  return value === null
    ? h('span', { class: `amount c-muted ${className}`.trim(), text: '未記録' })
    : amountText(value, { className });
}

// ---------- 資産の一覧 ----------

export function renderAssets() {
  const container = h('div', { class: 'adaptive' });
  let isReordering = false;

  async function refresh() {
    const data = await loadAssetData();
    const { assets } = data;
    const total = currentTotal(data);
    const thisMonth = YearMonth.current();
    const change = totalChange(thisMonth, data);
    const pending = pendingAmount(data.moneyRecords);
    const summaries = accountSummaries(data);

    const assetRow = (asset) => {
      const latest = recordsOf(asset, data.assetRecords)[0];
      let sub = kindLabel(asset.kind);
      if (latest) {
        sub += `・最後の記録 ${fullDateText(latest.date)}`;
        if (usesPreviousRecord(asset, thisMonth, data.assetRecords)) sub += '（今月は未記録）';
      }
      const account = summaries.find((s) => s.id === asset.id);
      return h('a', { class: 'row', href: `#save/asset/${asset.id}` },
        h('span', { class: 'amount-row grow' },
          h('span', { class: 'name stack' },
            h('span', { class: 'title block', text: asset.name }),
            h('span', { class: 'subtitle block', text: sub }),
            account && account.totalPending > 0
              ? h('span', { class: 'subtitle block c-expense', text: `引き落とし待ち −${yen(account.totalPending)}・使える残高 ${account.usable === null ? '未記録' : yen(account.usable)}` })
              : null),
          amountOrUnrecorded(currentValue(asset, data), 'normal')),
        icon('chevron'));
    };

    const reorderRow = (asset, list, index) => h('div', { class: 'row' },
      h('span', { class: 'grow title', text: asset.name }),
      h('div', { class: 'move-buttons' },
        h('button', {
          type: 'button', class: 'icon-button', text: '↑', disabled: index === 0, 'aria-label': `${asset.name}を上へ`,
          onclick: () => move(assets, list, index, -1),
        }),
        h('button', {
          type: 'button', class: 'icon-button', text: '↓', disabled: index === list.length - 1, 'aria-label': `${asset.name}を下へ`,
          onclick: () => move(assets, list, index, 1),
        })));

    const tansuRow = (title, amount, color) => h('div', { class: 'row' },
      h('div', { class: 'amount-row grow' },
        h('span', { class: 'name' }, dot(color), h('span', { text: title })),
        amountText(amount, { className: 'normal' })));

    const groupSections = ASSET_GROUPS.map((group) => {
      const list = assets.filter((a) => kindGroup(a.kind) === group.value);
      const showsTansu = group.value === 'other' && !isReordering && (total.tansuSaving !== 0 || total.tansuPiggy !== 0);
      if (list.length === 0 && !showsTansu) return null;
      let sum = list.reduce((s, a) => s + (currentValue(a, data) ?? 0), 0);
      if (showsTansu) sum += total.tansuSaving + total.tansuPiggy;
      return [
        h('h2', { class: 'section-title', text: group.label }),
        h('div', { class: 'group' },
          list.map((a, index) => (isReordering ? reorderRow(a, list, index) : assetRow(a))),
          showsTansu ? tansuRow('タンス預金（積立）', total.tansuSaving, 'saving') : null,
          showsTansu ? tansuRow('タンス預金（貯金箱）', total.tansuPiggy, 'piggy') : null,
          isReordering ? null : h('div', { class: 'row' },
            h('div', { class: 'amount-row grow' },
              h('span', { class: 'name title bold', text: `${group.label}の合計` }),
              amountText(sum)))),
      ];
    });

    setChildren(container,
      h('div', { class: 'group' },
        h('div', { class: 'hero' },
          h('div', { class: 'label', text: '総資産' }),
          amountText(total.total),
          pending > 0
            ? [
              h('div', { class: 'hero-sub small c-expense' },
                h('span', { text: 'カードの引き落とし待ち　' }), h('span', { class: 'amount', text: `−${yen(pending)}` })),
              h('div', { class: 'hero-sub' },
                h('span', { text: '引き落とし待ちを引いた資産額　' }), h('span', { class: 'amount', text: yen(total.total - pending) })),
            ]
            : null,
          change !== null
            ? h('div', { class: 'hero-sub' }, h('span', { text: '前月からの増減　' }), changeText(change))
            : null)),
      h('p', { class: 'section-note', text: '記録していない資産は、前に記録した金額で合計しています。積立と貯金箱の残高は、タンス預金として足しています。カードの引き落とし待ちは、総資産からは引かずに、別に出しています。' }),

      h('div', { class: 'group mt' },
        data.cards.length > 0 || data.recurringTransfers.length > 0
          ? h('a', { class: 'row', href: '#save/cards' },
            h('span', { class: 'row-icon' }, icon('card')),
            h('span', { class: 'grow', text: '引き落とし待ち・使える残高' }),
            icon('chevron'))
          : null,
        h('a', { class: 'row', href: '#save/asset-charts' },
          h('span', { class: 'row-icon' }, icon('chart')),
          h('span', { class: 'grow', text: '資産のグラフを見る' }),
          icon('chevron')),
        h('a', { class: 'row', href: '#save/transfers' },
          h('span', { class: 'row-icon' }, icon('restore')),
          h('span', { class: 'grow', text: '定期の引き落とし（NISAの積立など）' }),
          icon('chevron'))),

      assets.length === 0
        ? h('div', { class: 'group mt' },
          h('p', { class: 'empty', text: 'まだ資産がありません。\n下の「＋資産を追加」から、銀行口座やNISAなどを登録してください。' }))
        : null,

      h('div', { class: 'toolbar-row' },
        assets.length > 1
          ? h('button', {
            type: 'button', class: isReordering ? 'text-button bold' : 'text-button',
            text: isReordering ? '完了' : '並べ替え',
            onclick: () => { isReordering = !isReordering; refresh(); },
          })
          : null),

      groupSections,

      isReordering ? null : h('button', { type: 'button', class: 'btn btn-secondary btn-wide mt', onclick: () => openAdd(assets) },
        icon('plus'), '資産を追加'),
      h('div', { class: 'group mt' },
        h('div', { class: 'row' }, infoText('口座番号やログイン情報は登録しません。名前と金額だけを記録します。', 'lock'))),

      assets.length > 0 && !isReordering
        ? actionBar(h('button', {
          type: 'button', class: 'btn btn-primary wrap', text: '残高・評価額を記録する',
          onclick: async () => {
            if (await openAssetRecordEditor({ assets, asset: null, record: null })) refresh();
          },
        }))
        : null,
    );
  }

  // グループの中で並べ替え（ほかのグループの順番は変えません）
  async function move(assets, list, index, step) {
    const groupList = [...list];
    const [item] = groupList.splice(index, 1);
    groupList.splice(index + step, 0, item);
    const group = kindGroup(item.kind);
    let i = 0;
    const all = assets.map((a) => (kindGroup(a.kind) === group ? groupList[i++] : a));
    await saveAssetOrder(all);
    await refresh();
    const buttons = container.querySelectorAll('.move-buttons');
    const target = [...buttons].find((b) => b.querySelector('button')?.getAttribute('aria-label') === `${item.name}を上へ`);
    target?.querySelectorAll('button')[step < 0 ? 0 : 1]?.focus();
  }

  async function openAdd(assets) {
    const input = await assetSheet({ title: '資産を追加', buttonTitle: '登録', initial: { name: '', kind: 'ordinaryDeposit' }, assets });
    if (!input || input === DELETE) return;
    await addAsset(assets, input);
    refresh();
  }

  refresh();
  return container;
}

// ---------- 資産1つの画面 ----------

export function assetDetailRoute(assetID) {
  const container = h('div', { class: 'adaptive' });
  const page = { title: '資産', back: '#save', view: container };

  async function refresh() {
    const data = await loadAssetData();
    const asset = data.assets.find((a) => a.id === assetID);
    if (!asset) {
      setChildren(container, h('p', { class: 'empty', text: 'この資産は見つかりませんでした。' }));
      return;
    }
    document.querySelector('.topbar h1')?.replaceChildren(asset.name);
    document.title = `${asset.name} - 家計簿`;

    const label = amountLabel(asset.kind);
    const history = recordsOf(asset, data.assetRecords);
    const rows = monthRows(asset, data);
    const current = currentValue(asset, data);
    const hasLinkedCard = canBeCardAccount(asset.kind);

    const openRecord = async (record) => {
      if (await openAssetRecordEditor({ assets: data.assets, asset, record })) refresh();
    };

    setChildren(container,
      h('div', { class: 'group' },
        h('div', { class: 'hero' },
          h('div', { class: 'label', text: `今の${label}` }),
          amountOrUnrecorded(current),
          h('div', { class: 'hero-sub muted-text', text: kindLabel(asset.kind) }))),
      hasLinkedCard
        ? h('p', { class: 'section-note', text: '最後に記録した日より後に「引き落とし済み」にしたカードや定期の引き落としの金額は、自動で引いています。' })
        : null,

      h('div', { class: 'toolbar-row' },
        h('button', { type: 'button', class: 'text-button', text: '資産の名前・種類を変える', onclick: () => editAsset(data, asset) })),

      h('h2', { class: 'section-title', text: `毎月の${label}と前月からの増減` }),
      h('div', { class: 'group' },
        rows.length === 0
          ? h('p', { class: 'empty', text: 'まだ記録がありません。' })
          : rows.map((row) => h('div', { class: 'row' },
            h('div', { class: 'amount-row grow' },
              h('span', { class: 'name title', text: row.yearMonth.displayName }),
              h('span', { class: 'month-values' },
                amountOrUnrecorded(row.amount, 'normal'),
                row.change !== null
                  ? h('span', { class: 'block small' }, h('span', { text: '前月から ' }), changeText(row.change, 'small'))
                  : row.amount !== null ? h('span', { class: 'block small muted-text', text: '前月比 ―' }) : null))))),
      h('p', { class: 'section-note', text: '月末の金額は、その月の最後の記録です。買い増しや売却による変化も入るため、「運用の損益」ではなく「前月からの評価額の増減」です。前月が未記録のときは、増減は出しません。' }),

      h('h2', { class: 'section-title', text: '記録の履歴' }),
      h('div', { class: 'group' },
        history.length === 0
          ? h('p', { class: 'empty', text: 'まだ記録がありません。' })
          : history.map((r) => h('button', { type: 'button', class: 'row', onclick: () => openRecord(r) },
            h('span', { class: 'amount-row grow' },
              h('span', { class: 'name stack' },
                h('span', { class: 'title block', text: fullDateText(r.date) }),
                r.memo ? h('span', { class: 'subtitle block clamp-2', text: r.memo }) : null),
              amountText(r.amount, { className: 'normal' }))))),
      history.length > 0 ? h('p', { class: 'section-note', text: '押すと、金額や日付を直したり削除したりできます。' }) : null,

      actionBar(h('button', { type: 'button', class: 'btn btn-primary wrap', text: `${label}を記録する`, onclick: () => openRecord(null) })),
    );
  }

  async function editAsset(data, asset) {
    const result = await assetSheet({ title: '資産の変更', buttonTitle: '保存', initial: asset, assets: data.assets, asset, cards: data.cards });
    if (!result) return;
    if (result === DELETE) {
      const ok = await showAlert({
        title: 'この資産を削除しますか？',
        message: 'この資産の、残高・評価額の記録もすべて削除されます。削除したものは元にもどせません。',
        buttons: [{ label: 'キャンセル', value: false }, { label: '削除', value: true, style: 'danger' }],
      });
      if (!ok) return;
      await deleteAsset(asset, data.assetRecords, data.cards);
      location.hash = '#save';
      return;
    }
    await updateAsset(asset, result, data.cards);
    refresh();
  }

  refresh();
  return page;
}

// ---------- 資産の名前と種類（追加と変更で共通） ----------

const DELETE = Symbol('delete');

function assetSheet({ title, buttonTitle, initial, assets, asset = null, cards = [] }) {
  return openSheet(title, (body, close) => {
    const input = { name: initial.name, kind: initial.kind };
    const nameInput = h('input', {
      type: 'text', class: 'field-input', id: 'asset-name', placeholder: '例：〇〇銀行、つみたてNISA',
      value: input.name, autocomplete: 'off', maxlength: 40,
    });
    const error = h('p', { class: 'error-text', role: 'alert' });
    const kindWarning = h('p', { class: 'error-text', role: 'alert' });
    const kindSelect = h('select', { id: 'asset-kind', class: 'field-select' },
      ASSET_KINDS.map((k) => h('option', { value: k.value, selected: k.value === input.kind, text: k.label })));
    const saveButton = h('button', { type: 'submit', class: 'btn btn-primary btn-wide mt', text: buttonTitle });

    const check = () => {
      const name = trimName(nameInput.value);
      input.name = name;
      input.kind = kindSelect.value;
      const taken = name !== '' && isAssetNameTaken(assets, name, asset?.id);
      error.textContent = taken ? '同じ名前の資産がすでにあります。' : '';
      const removesFromCards = asset && canBeCardAccount(asset.kind) && !canBeCardAccount(input.kind)
        && cards.some((c) => c.bankAssetID === asset.id);
      kindWarning.textContent = removesFromCards
        ? '種類を変えると、この口座を引き落とし口座にしているカードは「口座なし」になります。' : '';
      saveButton.disabled = name === '' || taken;
    };
    nameInput.addEventListener('input', check);
    kindSelect.addEventListener('change', check);

    const form = h('form', {
      novalidate: true,
      onsubmit: (e) => {
        e.preventDefault();
        check();
        if (!saveButton.disabled) close({ name: input.name, kind: input.kind });
      },
    },
      h('div', { class: 'form-group' },
        h('label', { class: 'field-label', for: 'asset-name', text: '資産の名前' }), nameInput, error,
        h('p', { class: 'section-note', text: '口座番号やログイン情報は入力しないでください。名前だけで大丈夫です。' })),
      h('div', { class: 'form-group' },
        h('label', { class: 'field-label', for: 'asset-kind', text: '種類' }), kindSelect, kindWarning,
        h('p', { class: 'section-note', text: '普通預金は、カードの引き落とし口座にできます。' })),
      saveButton,
      asset ? h('button', { type: 'button', class: 'btn btn-danger btn-wide mt', text: 'この資産を削除', onclick: () => close(DELETE) }) : null,
    );
    body.append(form);
    check();
  });
}

// ---------- 残高・評価額の記録（入力と編集） ----------

// 保存・削除したら true を返します
function openAssetRecordEditor({ assets, asset, record }) {
  const title = record ? '記録の編集' : asset ? `${amountLabel(asset.kind)}を記録` : '残高・評価額を記録';
  return openSheet(title, (body, close) => {
    const s = {
      assetID: asset ? asset.id : assets[0].id,
      date: dateInputValue(record ? record.date : new Date()),
      amountText: record ? String(record.amount) : '',
      memo: record ? record.memo : '',
    };
    const selected = () => assets.find((a) => a.id === s.assetID) || asset;
    const chosenDate = () => dateFromInput(s.date);
    const canSave = () => Boolean(selected()) && s.amountText !== '' && chosenDate() !== null;

    const live = {};
    live.amountLabel = h('label', { class: 'field-label', for: 'asset-amount' });
    live.amountNote = h('p', { class: 'section-note' });
    live.dateError = h('p', { class: 'error-text', role: 'alert' });
    live.saveButton = h('button', { type: 'submit', class: 'btn btn-primary btn-wide mt', text: '保存' });
    live.saveNote = h('p', { class: 'section-note' });

    let assetPicker = null;
    if (!asset) {
      const select = h('select', { id: 'asset-picker', class: 'field-select' },
        assets.map((a) => h('option', { value: a.id, selected: a.id === s.assetID, text: a.name })));
      select.addEventListener('change', () => { s.assetID = select.value; updateLive(); });
      assetPicker = h('div', { class: 'form-group' },
        h('label', { class: 'field-label', for: 'asset-picker', text: '資産' }), select);
    }

    const dateInput = h('input', { type: 'date', id: 'asset-date', class: 'field-input', value: s.date });
    dateInput.addEventListener('input', () => { s.date = dateInput.value; updateLive(); });

    const memo = h('textarea', { id: 'asset-memo', class: 'field-input', rows: 1, maxlength: 200, placeholder: '例：月末に確認' });
    memo.value = s.memo;
    memo.addEventListener('input', () => { s.memo = memo.value; });

    const form = h('form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); save(); } },
      assetPicker,
      h('div', { class: 'form-group' },
        h('label', { class: 'field-label', for: 'asset-date', text: '記録日' }), dateInput, live.dateError,
        h('p', { class: 'section-note', text: '通帳やアプリ、証券会社のページで確かめた日です。月末の金額は、その月の最後の記録を使います。' })),
      h('div', { class: 'form-group' },
        live.amountLabel,
        amountInput('asset-amount', s.amountText, (text) => { s.amountText = text; updateLive(); }, { maxLength: 11 }),
        live.amountNote),
      h('div', { class: 'form-group' },
        h('label', { class: 'field-label', for: 'asset-memo', text: 'メモ' }), memo),
      live.saveButton,
      live.saveNote,
      record ? h('button', { type: 'button', class: 'btn btn-danger btn-wide mt', text: 'この記録を削除', onclick: confirmDelete }) : null,
    );
    body.append(form);

    function updateLive() {
      const kind = selected()?.kind || 'other';
      live.amountLabel.textContent = amountLabel(kind);
      live.amountNote.textContent = isBankKind(kind)
        ? '通帳やアプリに出ている残高を入力します。'
        : 'その日の評価額を入力します。毎日記録する必要はありません。';
      live.dateError.textContent = chosenDate() === null ? '日付を選んでください。' : '';
      live.saveButton.disabled = !canSave();
      live.saveNote.textContent = s.amountText === '' ? '金額を入力すると、保存できます。' : '';
    }

    async function save() {
      if (!canSave()) return;
      const picked = chosenDate();
      // 日にちを変えていなければ、元の時刻のままにします
      const date = record && isSameDay(record.date, picked) ? record.date : isoDate(picked);
      try {
        await saveAssetRecord(record, {
          assetID: record ? record.assetID : s.assetID,
          date, amount: Number(s.amountText), memo: s.memo,
        });
        close(true);
      } catch (error) {
        await showAlert({ title: '保存できませんでした', message: String(error.message || error) });
      }
    }

    async function confirmDelete() {
      const ok = await showAlert({
        title: 'この記録を削除しますか？',
        message: '削除した記録は元にもどせません。',
        buttons: [{ label: 'キャンセル', value: false }, { label: '削除', value: true, style: 'danger' }],
      });
      if (!ok) return;
      await deleteAssetRecord(record);
      close(true);
    }

    updateLive();
  }, { autofocus: false }).then((result) => result === true);
}
