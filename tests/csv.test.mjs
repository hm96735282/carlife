import test from 'node:test';
import assert from 'node:assert/strict';
import { HEADER, decode, plan, readCsv, readDate, readNumber } from '../docs/js/csv.js';
const T = '2026-12-31',
  read = (body, head = HEADER) => readCsv(`${head}\n${body}`, T).rows,
  base = '2026/1/1,10000,,30,5000,166.7,\n2026/1/20,10500,500,25,4200,168,20.0\n2026/2/10,11100,600,30,5100,170,20.0';
test('そのままの形を読む', () => {
  const p = plan(read(base), [], 'v');
  assert.deepEqual(p.used.map((o) => [o.data.date, o.data.odo, o.data.litres, o.data.yen, o.data.full, o.kmL]), [['2026-01-01', 10000, 30, 5000, true, null], ['2026-01-20', 10500, 25, 4200, true, 20], ['2026-02-10', 11100, 30, 5100, true, 20]]);
  assert.equal(p.check.length, 0);
});
test('日付のいろいろな書き方', () => { for (const s of ['2026-01-05', '2026/1/5', '2026.1.5', '2026年1月5日', '２０２６／１／５', '2026/1/5 0:00', '2026/01/05(月)', '20260105']) assert.equal(readDate(s), '2026-01-05', s); for (const s of ['1/5/2026', '26/1/5', '2026/2/30', '合計', '2026/1/55']) assert.equal(readDate(s), null, s); });
test('数字のいろいろな書き方', () => { for (const [s, v] of [['12,345', 12345], ['１２．５', 12.5], ['¥5,000', 5000], ['30.5 L', 30.5], ['15.2km/L', 15.2], ['', null], ['-', null], ['--', null]]) assert.equal(readNumber(s), v, s); assert.ok(Number.isNaN(readNumber('-5'))); assert.ok(Number.isNaN(readNumber('abc'))); });
test('囲み、改行、BOM、タブ区切り、列の順番、全角の見出し', () => {
  assert.equal(readCsv(`\uFEFF"日付","オドメーター(km)","給油量(L)"\r\n"2026/1/1","10,000","30"\r\n\r\n`, T).rows[0].odo, 10000);
  const r = readCsv('燃費（ｋｍ／Ｌ）\t給油量 (L)\t日付\tオドメーター（km）\n\t30\t2026/1/1\t100', T).rows[0]; assert.deepEqual([r.litres, r.odo], [30, 100]);
});
test('Shift_JISとUTF-16を見分ける', () => { assert.equal(decode(new Uint8Array([0x93, 0xfa, 0x95, 0x74]).buffer), '日付'); assert.equal(decode(new Uint8Array([0xff, 0xfe, 0xe5, 0x65]).buffer), '日'); assert.equal(decode(new TextEncoder().encode('日付').buffer), '日付'); });
test('新しい順のファイルでも同じ結果', () => { const a = base.split('\n'), f = (s) => plan(read(s), [], 'v').used.map((o) => [o.id, o.kmL, o.full]); assert.deepEqual(f([...a].reverse().join('\n')), f(base)); });
test('燃費が空欄なら満タンでない給油。最初の行は満タン。選び直せる', () => {
  const rows = read('2026/1/1,10000,,30,5000,,\n2026/1/10,10200,200,10,1700,,\n2026/1/20,10600,400,20,3400,,20'), p = plan(rows, [], 'v');
  assert.deepEqual(p.used.map((o) => o.full), [true, false, true]); assert.equal(p.used[2].kmL, 20); assert.equal(plan(rows, [], 'v', { [rows[1].line]: { full: true } }).used[1].kmL, 20);
  assert.deepEqual(plan(read('2026/1/1,10000,,30,,,\n2026/1/10,10200,200,10,,,'), [], 'v').used.map((o) => o.full), [true, true], '燃費の列がすべて空欄');
});
test('燃費の違いを知らせ、丸めの差は知らせない', () => { assert.match(plan(read(base.replace('168,20.0', '168,18.0')), [], 'v').check[0].notes[0], /18\.0 km\/L/); assert.equal(plan(read('2026/1/1,10000,,30,,,\n2026/1/9,10500,500,30.1,5000,,16.6'), [], 'v').check.filter((o) => /燃費は/.test(o.notes.join())).length, 0); });
test('読み直しても二重にならない。直した記録も上書きしない', () => {
  const have = plan(read(base), [], 'v').used.map((o) => ({ ...o.data, id: o.id })), p = plan(read(base), have, 'v'); assert.deepEqual([p.used.length, p.have], [0, 3]);
  have[1] = { ...have[1], odo: 10480 }; assert.equal(plan(read(base), have, 'v').used.length, 0);
});
test('手で入れた似た記録は、選ぶまで取り込まない', () => { const have = [{ id: 'x', date: '2026-01-20', odo: 10450, litres: 25, yen: 4200, full: true, missed: false }], p = plan(read(base), have, 'v'); assert.deepEqual(p.rows.map((o) => o.state), ['new', 'maybe', 'new']); assert.equal(p.used.length, 2); assert.equal(plan(read(base), have, 'v', { [p.rows[1].line]: { use: true } }).used.length, 3); });
test('読めない行は理由を示し、次の行の燃費は計算しない', () => {
  const p = plan(read(base.replace('10500,500,25', '10500,500,abc') + '\n2026/3/1,11500,400,20,3400,,20\n合計,,1500,,,,'), [], 'v');
  assert.equal(p.bad, 2); assert.deepEqual(p.used.map((o) => [o.missed, o.kmL]), [[false, null], [true, null], [false, 20]]);
  assert.match(read('2026/1/1,10,000,,30,5000,166.7,')[0].error, /桁区切り/); assert.match(read('2027/1/1,1,,1,1,,')[0].error, /未来/);
});
test('オドメーターの差と走行距離が合わなければ、記録漏れとみなす', () => { const p = plan(read('2026/1/1,10000,,30,,,\n2026/3/1,11500,500,25,,,20'), [], 'v'); assert.deepEqual([p.used[1].missed, p.used[1].kmL], [true, null]); });
test('オドメーターがない行は走行距離から求める', () => { assert.deepEqual(read('2026/1/1,,,30,,,\n2026/1/9,10500,500,25,,,\n2026/1/20,,400,20,,,').map((r) => r.odo), [10000, 10500, 10900]); assert.match(read('2026/1/1,,,30,,,')[0].error, /オドメーター/); });
test('金額は単価から補い、どちらもなければ金額なしで取り込む', () => { const u = plan(read('2026/1/1,100,,30,,170,\n2026/1/9,500,,30,,,'), [], 'v').used; assert.deepEqual(u.map((o) => o.data.yen), [5100, 0]); });
test('今の記録との間が空いていたら知らせる', () => { const have = [{ id: 'x', date: '2026-12-01', odo: 19000, litres: 30, yen: 5000, full: true, missed: false }]; assert.deepEqual(plan(read(base), have, 'v').after.map((x) => x.id), ['x']); have[0] = { ...have[0], odo: 11700 }; assert.equal(plan(read(base), have, 'v').after.length, 0); });
test('CSVの中の重複', () => assert.equal(plan(read(`${base}\n2026/2/10,11100,600,30,5100,170,20.0`), [], 'v').used.length, 3));
test('見出しがなければ、書き方を知らせる', () => { assert.throws(() => readCsv('a,b\n1,2', T), /見出し/); assert.throws(() => readCsv(HEADER, T), /記録がありません/); });
