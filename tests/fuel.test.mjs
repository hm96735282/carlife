import test from 'node:test';
import assert from 'node:assert/strict';
import { before, byYear, distances, economy, monthly, parseForm, summary, twinOf } from '../docs/js/fuel.js';
import { goneRecords, newer, packRecords, unpackRecords } from '../docs/js/pack.js';
let n = 0;
const f = (date, odo, litres, full = true, missed = false) => ({ id: `f${n++}`, date, odo, litres, yen: litres * 100, full, missed });
const kmL = (l) => economy(l).map((r) => r.kmL);
test('満タンから満タンまでで計算する', () => assert.deepEqual(kmL([f('2026-01-01', 1000, 30), f('2026-01-10', 1500, 25)]), [null, 20]));
test('満タンでない給油は次に合算する', () => assert.deepEqual(kmL([f('2026-01-01', 0, 30), f('2026-01-10', 200, 10, false), f('2026-01-20', 600, 20)]), [null, null, 20]));
test('記録漏れをはさむ区間は計算せず、次から再開する', () => assert.deepEqual(kmL([f('2026-01-01', 0, 30), f('2026-01-10', 900, 30, true, true), f('2026-01-20', 1400, 25)]), [null, null, 20]));
test('満タンでない記録漏れのあとは、次の満タンまで計算しない', () => assert.deepEqual(kmL([f('2026-01-01', 0, 30), f('2026-01-10', 300, 10, false, true), f('2026-01-20', 500, 20), f('2026-01-30', 800, 20)]), [null, null, null, 15]));
test('距離が戻る記録は計算から外す', () => { const r = economy([f('2026-01-01', 500, 30), f('2026-01-10', 400, 30), f('2026-01-20', 900, 25)]); assert.deepEqual(r.map((x) => x.kmL), [null, null, 20]); assert.equal(r[1].wrong, true); });
test('入力した順ではなく日付順で計算する', () => assert.deepEqual(kmL([f('2026-01-10', 500, 25), f('2026-01-01', 0, 30)]), [null, 20]));
test('平均は距離の合計÷量の合計', () => { const s = summary(economy([f('2026-01-01', 0, 30), f('2026-01-10', 100, 10), f('2026-01-20', 700, 30)])); assert.equal(s.avg, 17.5); assert.equal(s.yen, 7000); });
test('記録がなくても壊れない', () => assert.equal(summary(economy([])).avg, null));
const form = (o) => ({ id: null, vehicleId: 'v', date: '2026-02-01', mode: 'odo', km: '', litres: '', yen: '', full: true, missed: false, place: '', memo: '', ...o });
const list = [f('2026-01-01', 1000, 30), f('2026-01-20', 1500, 30), f('2026-03-01', 2000, 30)];
test('距離の前後を確かめる', () => {
  const p = (o) => parseForm(form({ litres: '30', yen: '5000', ...o }), list, '2026-12-31');
  assert.match(p({ km: '1400' }).err, /前回/); assert.match(p({ km: '2100' }).err, /次の記録/); assert.equal(p({ km: '1800' }).ok, true);
  assert.equal(p({ km: '300.5', mode: 'trip' }).data.odo, 1800.5); assert.match(p({ km: '10', mode: 'trip', date: '2025-01-01' }).err, /総走行距離/); assert.match(p({ date: '2027-01-01' }).err, /未来/); assert.equal(p({ km: '1.2.3' }).ok, false);
});
test('同じ日の1件目も直せる', () => { const l = [f('2026-01-01', 100, 5), f('2026-01-01', 200, 5)]; assert.equal(parseForm(form({ id: l[0].id, date: '2026-01-01', km: '110', litres: '5', yen: '500' }), l, '2026-12-31').ok, true); assert.equal(before(l, { id: l[1].id, date: '2026-01-01' }).id, l[0].id); });
test('二重の入力を見つける', () => { assert.ok(twinOf(list, { id: 'x', date: '2026-01-01', yen: 3000, litres: 30 })); assert.equal(twinOf(list, list[0]), undefined); });
const v = { id: 'v', kind: 'vehicle', data: { name: '車', type: 'car', order: 1 }, updatedAt: 1, deleted: false },
  r = (id, updatedAt, odo = 100, deleted = false) => ({ id, kind: 'fill', data: { vehicleId: 'v', date: '2026-01-01', odo, litres: 10, yen: 1000, full: true, missed: false, place: '', memo: '' }, updatedAt, deleted });
const merge = (a, b) => { const m = new Map(a.map((x) => [x.id, x])); newer(b, m).forEach((x) => m.set(x.id, x)); return [...m.values()].sort((x, y) => (x.id < y.id ? -1 : 1)); };
test('書き出しと読み込みで内容が変わらない', () => assert.deepEqual(unpackRecords(packRecords([v, r('a', 5)])).records, [v, r('a', 5)]));
test('統合は順番によらず同じで、二重にならない', () => { const a = [v, r('a', 5, 100), r('b', 9, 1, true), r('c', 3, 7)], b = [v, r('a', 6, 200), r('b', 8), r('c', 3, 8)]; assert.deepEqual(merge(a, b), merge(b, a)); assert.deepEqual(merge(merge(a, b), b), merge(a, b)); assert.equal(merge(a, b).find((x) => x.id === 'a').data.odo, 200); assert.equal(merge(a, b).find((x) => x.id === 'b').deleted, true); });
test('おかしなファイルは読み込まない', () => {
  const bad = (rows, o = {}) => assert.throws(() => unpackRecords(JSON.stringify({ app: 'carlife', version: 1, records: rows, ...o })));
  bad([r('a', 1)]); bad([v, { ...r('a', 1), kind: 'constructor' }]); bad([v, r('a', 1, -5)]); bad([v], { version: 11 }); bad([v], { app: 'kakeibo' }); bad([v, { ...r('a', 1), data: { ...r('a', 1).data, date: '2026-02-30' } }]); assert.throws(() => unpackRecords('x'));
});
test('この端末で消した記録だけを、戻せるものとして見つける', () => { const cur = new Map([v, r('a', 5, 1, true), r('b', 5), r('c', 5, 1, true)].map((x) => [x.id, x])); assert.deepEqual(goneRecords([v, r('a', 4), r('b', 4), r('c', 9), r('d', 1)], cur).map((x) => x.id), ['a']); });
test('金額の分からない給油は、1kmあたりの計算から外す', () => { const l = [f('2026-01-01', 0, 30), { ...f('2026-01-10', 400, 20), yen: 0 }, f('2026-01-20', 900, 25)], s = summary(economy(l)); assert.equal(s.perKm, 5); assert.equal(s.avg, 20); const p = JSON.parse(packRecords([v, { ...r('a', 1), data: { ...r('a', 1).data, yen: 0 } }])); assert.equal(p.version, 2); assert.equal(unpackRecords(JSON.stringify(p)).records.length, 2); });
test('走行距離を日数で月に割り振る', () => {
  const l = [f('2026-01-22', 1000, 30), f('2026-02-11', 1400, 30), f('2026-02-21', 1500, 30, true, true), f('2026-02-21', 1510, 5), f('2026-04-02', 1910, 30)], d = distances(l);
  assert.deepEqual(d.months.map((m) => [m.month, Math.round(m.km), m.part]), [['2026-01', 200, true], ['2026-02', 390, false], ['2026-03', 310, false], ['2026-04', 10, true]]); assert.equal(Math.round(d.total), 910); assert.equal(d.days, 70);
  const e = distances(l, '2026-02-01'); assert.equal(Math.round(e.total), 710); assert.deepEqual([e.months[0].month, e.months[0].part, e.days], ['2026-02', false, 60]); assert.deepEqual(distances(l, '2026-05-01').months, []);
});
test('オドメーターの書き間違いで距離を二重に数えない', () => assert.equal(Math.round(distances([f('2026-01-01', 500, 1), f('2026-01-05', 400, 1), f('2026-01-09', 900, 1)]).total), 400));
test('年ごとの走行距離', () => { const y = byYear(monthly([f('2024-12-31', 0, 1), f('2026-01-01', 3660, 1)])); assert.deepEqual(y.map((x) => [x.year, Math.round(x.km), x.part]), [['2024', 10, true], ['2025', 3650, false], ['2026', 0, true]]); assert.deepEqual(distances([]).months, []); });
test('月ごとの燃費は、距離と量を日数で割り振って求める', () => {
  const m = monthly([f('2026-01-22', 0, 30), f('2026-02-11', 400, 20), f('2026-02-21', 500, 10), f('2026-03-05', 900, 20, true, true)]);
  assert.deepEqual(m.map((x) => [Math.round(x.span), Math.round(x.used), x.cover]), [[200, 10, 10], [300, 20, 20], [0, 0, 0]]);
  assert.equal(m[1].span / m[1].used, 15); const y = byYear(m)[0]; assert.equal(Math.round(y.span / y.used * 100), 1667);
  assert.deepEqual(monthly([]), []);
});
test('ガソリン代は給油した月に数え、金額のない給油を数える', () => {
  const m = monthly([f('2026-01-31', 0, 30), { ...f('2026-02-01', 400, 20), yen: 0 }, f('2026-02-21', 500, 10)]);
  assert.deepEqual(m.map((x) => [x.yen, x.noYen, x.fills]), [[3000, 0, 1], [1000, 1, 2]]);
});
