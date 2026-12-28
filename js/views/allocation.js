// 余ったお金の振り分け（翌月への繰越・貯金箱）の画面
// iPhone版の「振り分け」と同じきまりです。

import { h, openSheet, showAlert, setChildren } from '../dom.js';
import { state } from '../state.js';
import { parseYen } from '../money.js';
import { monthSummary, allocationFor } from '../calculator.js';
import { loadMoneyRecords } from '../records.js';
import { loadSavingRecords } from '../savings.js';
import { loadPiggyBankRecords } from '../piggybank.js';
import { loadAllocations, confirmAllocation, undoProblem, undoAllocation } from '../allocations.js';
import { amountText } from '../components.js';
import { amountInput } from './fields.js';

async function loadData() {
  const [moneyRecords, savingRecords, piggyBankRecords, allocations] = await Promise.all([
    loadMoneyRecords(), loadSavingRecords(), loadPiggyBankRecords(), loadAllocations(),
  ]);
  return { moneyRecords, savingRecords, piggyBankRecords, allocations };
}

// 金額の1行（color：数字の色。マイナスのときは赤）
function amountRow(title, amount, { color = null, bold = false } = {}) {
  return h('div', { class: 'row' },
    h('div', { class: 'amount-row grow' },
      h('span', { class: bold ? 'name strong' : 'name', text: title }),
      amountText(amount, { color: amount < 0 ? 'expense' : color, className: bold ? 'large' : 'normal' })));
}

// 振り分けの画面を開きます（閉じるまで待ちます）
export async function openAllocation(yearMonth) {
  let data = await loadData();
  // 入力した金額（文字）
  let carryOverText = '';
  let piggyBankText = '';    // 貯金箱Aに入れる金額
  let piggyBankBText = '';   // 貯金箱Bに入れる金額

  // 前に入力したことがあれば、その金額を入れておきます
  const fillFromSaved = () => {
    const existing = allocationFor(yearMonth, data.allocations);
    if (existing && !existing.isConfirmed) {
      carryOverText = existing.carryOverAmount > 0 ? String(existing.carryOverAmount) : '';
      piggyBankText = existing.piggyBankAmount > 0 ? String(existing.piggyBankAmount) : '';
      piggyBankBText = existing.piggyBankAmountB > 0 ? String(existing.piggyBankAmountB) : '';
    }
  };
  fillFromSaved();

  return openSheet(`${yearMonth.displayName}の振り分け`, (body, close) => {
    const draw = () => {
      const summary = monthSummary(yearMonth, state.settings, data);
      let content;
      if (summary.isConfirmed) {
        content = confirmedSection(summary);
      } else if (summary.surplus <= 0) {
        content = h('div', { class: 'group mt' },
          h('p', { class: 'empty', text: 'この月は余ったお金がないため、振り分けできません。' }));
      } else {
        content = inputSections(summary);
      }
      setChildren(body,
        h('div', { class: 'group' }, amountRow('余った金額の合計', summary.surplus, { color: 'income', bold: true })),
        h('p', { class: 'section-note', text: '余った金額 ＝ 今月使えるお金の合計（収入・繰越金・取り出したお金）− 支出 − 積立' }),
        content);
    };

    // 入力する部分
    const inputSections = (summary) => {
      const remainderValue = h('div');
      const remainderNote = h('p', { class: 'section-note' });
      const confirmButton = h('button', { type: 'button', class: 'btn btn-primary btn-wide', text: '確定', onclick: () => confirm() });

      // まだ振り分けていない金額と、確定ボタンを入力に合わせて直します
      const update = () => {
        const unallocated = summary.surplus - parseYen(carryOverText) - parseYen(piggyBankText) - parseYen(piggyBankBText);
        setChildren(remainderValue, amountRow('まだ振り分けていない金額', unallocated, { bold: true }));
        remainderNote.textContent = unallocated < 0
          ? '余った金額を超えています。金額を減らしてください。'
          : '振り分けなかった金額は、その月の残りとして記録に残ります。繰り越さずにその月に残すときは、0円のまま「確定」を押してください。';
        remainderNote.classList.toggle('error-text', unallocated < 0);
        confirmButton.disabled = !(summary.surplus > 0 && unallocated >= 0);
      };

      const carryField = amountInput('carry-over', carryOverText, (text) => { carryOverText = text; update(); }, { big: true });
      const piggyField = amountInput('piggy-bank', piggyBankText, (text) => { piggyBankText = text; update(); }, { big: true, note: false });
      const piggyBField = amountInput('piggy-bank-b', piggyBankBText, (text) => { piggyBankBText = text; update(); }, { big: true, note: false });
      // 入力欄を空にします（「全額を…」を押したときに、ほかの欄を空にするため）
      const clear = (field) => { field.querySelector('input').value = ''; };
      const setAll = (field, apply) => {
        apply(String(summary.surplus));
        field.querySelector('input').value = String(summary.surplus);
        update();
      };

      const confirm = async () => {
        const carryOver = parseYen(carryOverText);
        const piggyBank = parseYen(piggyBankText);
        const piggyBankB = parseYen(piggyBankBText);
        if (!(summary.surplus > 0 && summary.surplus - carryOver - piggyBank - piggyBankB >= 0)) return;
        confirmButton.disabled = true;
        await confirmAllocation(yearMonth, data.allocations, carryOver, piggyBank, piggyBankB);
        close(true);
      };

      update();
      return [
        h('h2', { class: 'section-title', text: '翌月への繰越金額' }),
        h('div', { class: 'group' },
          h('div', { class: 'row' }, h('div', { class: 'grow' }, carryField)),
          h('button', {
            type: 'button', class: 'row link-row', text: '全額を翌月へ繰り越す',
            onclick: () => setAll(carryField, (t) => {
              carryOverText = t; piggyBankText = ''; piggyBankBText = ''; clear(piggyField); clear(piggyBField);
            }),
          })),
        h('h2', { class: 'section-title', text: '貯金箱Aに入れる金額' }),
        h('div', { class: 'group' },
          h('div', { class: 'row' }, h('div', { class: 'grow' }, piggyField)),
          h('button', {
            type: 'button', class: 'row link-row', text: '全額を貯金箱Aに入れる',
            onclick: () => setAll(piggyField, (t) => {
              piggyBankText = t; carryOverText = ''; piggyBankBText = ''; clear(carryField); clear(piggyBField);
            }),
          })),
        h('h2', { class: 'section-title', text: '貯金箱Bに入れる金額' }),
        h('div', { class: 'group' },
          h('div', { class: 'row' }, h('div', { class: 'grow' }, piggyBField)),
          h('button', {
            type: 'button', class: 'row link-row', text: '全額を貯金箱Bに入れる',
            onclick: () => setAll(piggyBField, (t) => {
              piggyBankBText = t; carryOverText = ''; piggyBankText = ''; clear(carryField); clear(piggyField);
            }),
          })),
        h('div', { class: 'group mt' }, remainderValue),
        remainderNote,
        h('div', { class: 'mt' }, confirmButton),
      ];
    };

    // 確定したあとの表示
    const confirmedSection = (summary) => [
      h('h2', { class: 'section-title', text: '確定済み' }),
      h('div', { class: 'group' },
        amountRow('翌月への繰越金額', summary.allocatedCarryOver, { color: 'income' }),
        amountRow('貯金箱Aに入れた金額', allocationFor(yearMonth, data.allocations)?.piggyBankAmount || 0, { color: 'piggy' }),
        amountRow('貯金箱Bに入れた金額', allocationFor(yearMonth, data.allocations)?.piggyBankAmountB || 0, { color: 'piggy' }),
        amountRow('振り分けなかった金額', summary.remaining)),
      summary.isOverAllocated
        ? h('p', { class: 'section-note error-text', text: '振り分けた後で記録が変わり、余った金額を超えています。確定を取り消して、やり直してください。' })
        : null,
      h('div', { class: 'mt' },
        h('button', { type: 'button', class: 'btn btn-danger btn-wide', text: '確定を取り消す', onclick: () => requestUndo() })),
    ];

    // 取り消してよいか確かめてから、取り消します
    const requestUndo = async () => {
      const problem = undoProblem(yearMonth, data.allocations, data.piggyBankRecords);
      if (problem) {
        await showAlert({ title: '取り消せません', message: problem });
        return;
      }
      const ok = await showAlert({
        title: '振り分けの確定を取り消しますか？',
        message: '翌月への繰越金と、貯金箱に入れた記録が元にもどります。',
        buttons: [
          { label: 'キャンセル', value: false },
          { label: '取り消す', value: true, style: 'danger' },
        ],
      });
      if (!ok) return;
      await undoAllocation(yearMonth, data.allocations, data.piggyBankRecords);
      data = await loadData();
      fillFromSaved();
      draw();
    };

    draw();
  }, { autofocus: false, closeLabel: '閉じる' });
}
