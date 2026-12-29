import test from 'node:test';
import assert from 'node:assert/strict';
import { packRecords, unpackRecords } from '../docs/js/pack.js';
import { FIELDS, dueOf, era, eraOfYear, fieldsOf, parsePaper, unitOf } from '../docs/js/paper.js';
const p = (o) => parsePaper({ vehicleId: 'v', doc: 'shaken', ...o }, '2026-12-31');
test('入れた項目だけを持ち、書類にない項目は残さない', () => {
  assert.deepEqual(p({ number: ' みほん 300 あ 00-00 ', frame: 'ＡＢＣ－０００１', model: '' }).data, { vehicleId: 'v', doc: 'shaken', number: 'みほん 300 あ 00-00', frame: 'ABC-0001' });
  assert.deepEqual(p({ doc: 'hyoshiki', until: '2028-01-01', number: 'x' }).data, { vehicleId: 'v', doc: 'hyoshiki', number: 'x' });
  assert.equal(p({ owner: '髙橋　㈱' }).data.owner, '髙橋　㈱', '氏名の字体は変えない');
  assert.deepEqual([p({ firstY: '2019', firstM: '05' }).data.first, p({ firstY: '2019' }).data.first], ['2019-05', '2019']);
});
test('おかしな入力を止める', () => {
  assert.match(p({}).err, /1つ以上/); assert.match(p({ firstM: '05', maker: 'x' }).err, /年を選んで/); assert.match(p({ issued: '2027-01-01' }).err, /未来/); assert.match(p({ issued: '2026-01-01', until: '2026-01-01' }).err, /より後/); assert.equal(p({ until: '2020-01-01' }).err, '');
});
test('和暦と単位', () => {
  assert.deepEqual([era('2019-04-30'), era('2019-05-01'), era('2028-05-10'), eraOfYear('2019'), eraOfYear('2026')], ['平成31年', '令和元年', '令和10年', '平成31年・令和元年', '令和8年']);
  const u = (fuel, doc = 'shaken') => unitOf({ key: 'size' }, { fuel, doc }); assert.deepEqual([u('ガソリン'), u('ガソリン・電気'), u('電気'), u('', 'hyoshiki')], ['L', 'L', 'kW', 'cc']);
});
test('項目の名前は、書類の中で重ならない', () => { for (const d of ['shaken', 'todoke', 'hyoshiki']) { const l = fieldsOf(d).map((f) => f.label); assert.equal(new Set(l).size, l.length); } assert.equal(fieldsOf('shaken').length, Object.keys(FIELDS).length); });
test('満了日は、車検の記録と車検証から1つに決める', () => {
  const i = (date, until = '') => [{ id: 'a', type: 'inspect', date, until }], c = (until, doc = 'shaken') => ({ doc, until });
  assert.equal(dueOf([], undefined), null); assert.equal(dueOf([], c('2028-01-01', 'todoke')), null);
  assert.deepEqual(dueOf([], c('2028-01-01')), { date: '2028-01-01' }); assert.deepEqual(dueOf(i('2026-01-01', '2028-01-01')), { date: '2028-01-01' });
  assert.deepEqual(dueOf(i('2026-01-01', '2028-01-01'), c('2028-01-01')), { date: '2028-01-01' }); assert.deepEqual(dueOf(i('2026-01-01'), c('2028-01-01')), { date: '2028-01-01' });
  // 車検証だけを新しくした、車検の記録だけが新しい、満了日を入れずに早めに車検を受けた
  assert.deepEqual(dueOf(i('2024-01-01', '2026-01-01'), c('2028-01-01')), { date: '2028-01-01' }); assert.deepEqual(dueOf(i('2026-01-01', '2028-01-01'), c('2026-01-20')), { date: '2028-01-01', old: true }); assert.deepEqual(dueOf(i('2026-01-01'), c('2026-01-20')), { date: null, old: true });
  // 食い違うときは早い方
  assert.deepEqual(dueOf(i('2026-01-01', '2028-01-11'), c('2028-01-01')), { date: '2028-01-01', other: '2028-01-11' }); assert.deepEqual(dueOf(i('2026-01-01', '2028-01-01'), c('2028-01-11')), { date: '2028-01-01', other: '2028-01-11' });
});
test('書き出しは版8になり、おかしな内容は読み込まない', () => {
  const v = { id: 'v', kind: 'vehicle', data: { name: '車', type: 'car', order: 1 }, updatedAt: 1, deleted: false }, r = (o) => ({ id: 'paper-v', kind: 'paper', data: { vehicleId: 'v', doc: 'shaken', ...o }, updatedAt: 2, deleted: false }),
    t = packRecords([v, r({ first: '2019-05', until: '2028-01-01', notes: 'a\nb' })]);
  assert.equal(JSON.parse(t).version, 8); assert.equal(unpackRecords(t).records[1].data.notes, 'a\nb'); assert.equal(JSON.parse(packRecords([v])).version, 1);
  for (const o of [{ doc: 'toString' }, { until: '2028-02-30' }, { first: '2019-13' }, { owner: 1 }, { constructor: 'x' }, { vehicleId: 'w' }, { maker: 'x'.repeat(201) }]) assert.throws(() => unpackRecords(packRecords([v, r(o)])), JSON.stringify(o));
});
