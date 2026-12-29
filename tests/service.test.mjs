import test from 'node:test';
import assert from 'node:assert/strict';
import { packRecords, unpackRecords } from '../docs/js/pack.js';
import { expiry, parseService, reshape, rest, total } from '../docs/js/service.js';
const form = (o) => ({ id: null, vehicleId: 'v', type: 'oil', by: 'shop', date: '2026-02-01', title: '', km: '', yen: '', insurance: '', tax: '', stamp: '', parts: '', labor: '', auto: true, until: '', place: '', memo: '', ...o });
const p = (o, s = [], f = []) => parseService(form(o), s, f, '2026-12-31');
test('内訳を入れると合計が出る', () => { const f = form({ parts: '5000', labor: '1800' }); total(f); assert.equal(f.yen, '6800'); assert.equal(rest(p(f).data), 0); assert.equal(p({ parts: '500' }).data.yen, 500); });
test('合計だけなら、内訳は0円ではなく不明とする', () => { const { data, err } = p({ yen: '6800', auto: false }); assert.equal(err, ''); assert.deepEqual([data.yen, data.parts, data.labor, rest(data)], [6800, null, null, null]); assert.equal(p({ yen: '5000', parts: '5000', labor: '0' }).data.labor, 0); });
test('自分で入れた合計は、内訳と違っても保つ', () => { const f = form({ yen: '8000', auto: false, labor: '3000' }); total(f); assert.equal(f.yen, '8000'); assert.equal(rest(p(f).data), 5000); assert.equal(rest(p({ yen: '900', parts: '1000' }).data), -100); });
test('自分で作業に変えても金額は残り、工賃は保存しない', () => { const f = form({ parts: '5000', labor: '1800' }); total(f); reshape(f, { by: 'self' }); const { data } = p(f); assert.deepEqual([data.yen, data.parts, data.labor], [6800, null, null]); });
test('走行距離も金額もなしで記録できる', () => { const { data, err } = p({ type: 'wash' }); assert.equal(err, ''); assert.deepEqual([data.odo, data.yen], [null, null]); assert.equal(p({ type: 'wash', yen: '0' }).data.yen, 0); });
test('おかしな入力を止める', () => { assert.match(p({ type: '' }).err, /種類/); assert.match(p({ date: '2027-01-01' }).err, /未来/); assert.match(p({ yen: '1.2.3' }).err, /金額/); assert.match(p({ km: '0' }).err, /距離/); assert.match(p({ type: 'inspect', until: '2026-02-01' }).err, /満了日/); });
test('距離の前後の食い違いは、保存を止めずに知らせる', () => { const f = [{ id: 'a', date: '2026-01-01', odo: 1000 }, { id: 'b', date: '2026-03-01', odo: 2000 }]; assert.match(p({ km: '900' }, [], f).warn[0], /小さい/); assert.match(p({ km: '2100' }, [], f).warn[0], /大きい/); assert.deepEqual(p({ km: '1500' }, [], f).warn, []); });
test('満了日は、いちばん新しい車検のものを使う', () => { const i = (id, date, until) => ({ id, type: 'inspect', date, until }); assert.equal(expiry([i('b', '2026-01-01', '2028-01-01'), i('a', '2024-01-01', '2026-01-01')]), '2028-01-01'); assert.equal(expiry([i('b', '2026-01-01', ''), i('a', '2024-01-01', '2026-01-01')]), null); assert.equal(expiry([]), null); });
const v = { id: 'v', kind: 'vehicle', data: { name: '車', type: 'car', order: 1 }, updatedAt: 1, deleted: false },
  s = (o) => ({ id: 's', kind: 'service', data: { ...p({ type: 'inspect', yen: '90000', tax: '24600', until: '2028-02-01' }).data, ...o }, updatedAt: 2, deleted: false });
test('整備の記録を書き出して読み込める。整備がなければ、古い版のアプリでも読める形にする', () => { const t = packRecords([v, s()]); assert.equal(JSON.parse(t).version, 3); assert.deepEqual(unpackRecords(t).records, [v, s()]); assert.equal(JSON.parse(packRecords([v])).version, 1); });
test('おかしな整備の記録は読み込まない', () => [{ type: 'toString' }, { yen: -1 }, { yen: '100' }, { labor: undefined }, { until: 'x' }, { odo: 0 }, { vehicleId: 'w' }].forEach((o) => assert.throws(() => unpackRecords(packRecords([v, s(o)])), JSON.stringify(o))));
