import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { open } from '../src/index.js';
import { readXlsx } from '../src/xlsx.js';
import { formatValue } from '../src/format.js';
import { sheetOf, xlsx } from './make.js';

const sample = (n) => readFileSync(new URL(`../samples/${n}.xlsx`, import.meta.url));
const by = (list, id) => list.find((q) => q.id === id);

test('every sample gives the answers saved in it', () => { for (const f of readdirSync(new URL('../samples', import.meta.url)).filter((q) => q.endsWith('.xlsx'))) { const r = open(readFileSync(new URL(`../samples/${f}`, import.meta.url))).check(); assert.ok(r.compared > 2, f); assert.equal(r.same, r.compared, f); assert.equal(r.unsupported.length, 0, f); } });
test('inputs and results are found', () => {
  const w = open(sample('home-loan')); assert.equal(w.spec.title, 'Home loan calculator'); assert.deepEqual(w.spec.inputs.map((f) => [f.label, f.type]), [['Property price', 'number'], ['Down payment', 'percent'], ['Interest rate', 'percent'], ['Loan length', 'number']]); assert.equal(w.spec.outputs.find((f) => f.main).label, 'Monthly payment');
  const q = open(sample('website-quote')); assert.deepEqual(q.spec.inputs.map((f) => f.type), ['number', 'choice', 'number', 'choice', 'date', 'choice', 'number']); assert.deepEqual(by(q.spec.inputs, 'design').options, ['Template', 'Custom', 'Premium']); assert.equal(by(q.spec.inputs, 'pages').max, 60);
});
test('cells can be chosen by hand', () => {
  const w = open(sample('home-loan'), { inputs: ['C6'], outputs: ['C9'], title: 'Mine' }); assert.deepEqual(w.data.inputs.map((f) => f.label), ['Interest rate']); assert.equal(w.data.outputs[0].label, 'Loan amount'); assert.equal(w.data.title, 'Mine');
  assert.throws(() => open(sample('home-loan'), { inputs: ['C9'] }), /holds a formula/); assert.throws(() => open(sample('home-loan'), { outputs: ['Nope!A1'] }), /no cell/); assert.throws(() => open(sample('home-loan'), { outputs: ['ZZZZ9'] }), /no cell/);
});
test('sheets that are not needed stay out of the file', () => { const w = open(sample('website-quote')), text = w.html(); assert.ok(w.report.leftSheets.includes('Internal costs')); assert.ok(!text.includes('Internal costs') && !text.includes('Lowest price we accept')); assert.deepEqual(w.report.sheets.filter((s) => s.hidden).map((s) => s.name), ['Rates']); });
test('people can type numbers the way they write them', () => {
  const c = open(sample('home-loan')).calculator(), pay = (a) => by(c.run(a).results, 'monthly_payment')?.text;
  assert.equal(pay({}), 'AED 6,501'); for (const v of ['2000000', '2,000,000', 'AED 2,000,000', '2 000 000', '\u0662\u0660\u0660\u0660\u0660\u0660\u0660', '2e6', 2e6]) assert.equal(pay({ property_price: v }), 'AED 8,668', String(v));
  for (const v of ['5', '5%', '5.0', 5]) assert.equal(pay({ interest_rate: v }), 'AED 7,015', String(v));
  for (const v of ['abc', '=1+1', '1/2', '--5', '1e999', 'NaN', {}, [], Infinity]) { const r = c.run({ property_price: v }); assert.equal(r.ok, false, String(v)); assert.ok(r.errors.property_price); }
  assert.equal(c.run({ nope: 1 }).ok, false, 'unknown names are refused');
});
test('limits and choices from the workbook are kept', () => { const c = open(sample('website-quote')).calculator(); assert.match(c.run({ pages: 61 }).errors.pages, /Between 1 and 60/); assert.equal(c.run({ pages: 2.5 }).ok, false); assert.equal(c.run({ design: 'Gold' }).ok, false); assert.equal(c.run({ design: 'premium' }).values.design, 'Premium'); assert.equal(c.run({ start_date: '2027-02-30' }).ok, false); });
test('working backwards', () => { const c = open(sample('website-quote')).calculator(); assert.equal(c.solve('total_price', 21600, 'pages'), 20); assert.equal(c.solve('total_price', 1e9, 'pages'), null); const l = open(sample('home-loan')).calculator(), x = l.solve('monthly_payment', 7000, 'interest_rate'); assert.ok(Math.abs(by(l.run({ interest_rate: x * 100 }).results, 'monthly_payment').value - 7000) < 0.01); });
test('the calculator inside the page is the same as the library', async () => { const w = open(sample('website-quote')), { buildModule } = await import('../src/module.js'), m = await import(`data:text/javascript;base64,${Buffer.from(buildModule(w.data)).toString('base64')}`), c = w.calculator(); for (const a of [{}, { pages: 3 }, { pages: 40, design: 'Template', languages: 4 }, { online_shop: 'Yes', rush_delivery: 'Yes', care_plan: 24 }]) assert.deepEqual(m.calculate(a).results, c.run(a).results); });
test('shared formulas, array formulas, spills and names survive packing', () => {
  const sheet = '<worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c><c r="B1"><f t="shared" ref="B1:B3" si="0">A1*10+$A$1</f><v>11</v></c></row><row r="2"><c r="A2"><v>2</v></c><c r="B2"><f t="shared" si="0"/><v>21</v></c></row><row r="3"><c r="A3"><v>3</v></c><c r="B3"><f t="shared" si="0"/><v>31</v></c><c r="C3"><f t="array" ref="C3">SUM(A1:A3*B1:B3)</f><v>146</v></c><c r="D3"><f>C3+extra</f><v>150</v></c></row></sheetData></worksheet>';
  const w = open(xlsx([{ name: 'S', cells: { A1: 1 } }], { names: [{ name: 'extra', f: 'S!$A$1+3' }], replace: { 'xl/worksheets/sheet1.xml': sheet } }), { inputs: ['A3'], outputs: ['D3'] }); assert.deepEqual([w.check().same, w.check().compared], [5, 5]); assert.equal(w.calculator().run({ [w.data.inputs[0].id]: 5 }).results[0].value, 1 * 11 + 2 * 21 + 5 * 51 + 4);
});
test('strange but valid files open', () => {
  const plain = readXlsx(sheetOf({ A1: 'x_x0041_y', B2: ' spaces ', C3: false, D4: { f: 'A1&""', v: 'x' } })).sheets[0].cells; assert.equal(plain.get('A1'), 'xAy'); assert.equal(plain.get('B2'), ' spaces '); assert.equal(plain.get('C3'), false);
  const prefixed = '<x:worksheet xmlns:x="m"><x:sheetData><x:row><x:c><x:v>4</x:v></x:c><x:c><x:f>A1*2</x:f><x:v>8</x:v></x:c></x:row></x:sheetData></x:worksheet>', w = open(xlsx([{ name: 'S', cells: { A1: 1 } }], { replace: { 'xl/worksheets/sheet1.xml': prefixed } })); assert.deepEqual([w.check().compared, w.check().same], [1, 1], 'no cell addresses, prefixed names');
});
test('number formats', () => { for (const [v, f, want] of [[1234.5, '#,##0.00', '1,234.50'], [-5, '#,##0;(#,##0)', '(5)'], [0, '0;-0;"none"', 'none'], [0.256, '0%', '26%'], [1234567, '#,##0.0,,"M"', '1.2M'], [1.5, '# ?/?', '1 1/2'], [12345.678, '0.00E+00', '1.23E+04'], [45351, 'dd/mm/yyyy', '29/02/2024'], [45351.75, 'd mmm yy h:mm AM/PM', '29 Feb 24 6:00 PM'], [1.25, '[h]:mm', '30:00'], ['abc', '0;0;0;"<"@">"', '<abc>'], [5, '[$AED] #,##0', 'AED 5'], [5, '[Red][<10]"low";"high"', 'low'], [0.1 + 0.2, 'General', '0.3'], [1e21, 'General', '1E+21']]) { const r = formatValue(v, f); assert.equal(r?.text ?? r, want, `${v} as ${f}`); } });
