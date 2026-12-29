import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, readBook, readTags } from '../docs/js/book.js';
import { kindOf, packRegroup, readRegroup, regroup } from '../docs/js/regroup.js';
// 家計簿の用意した構成と同じ形の、架空の記録
const tag = (id, name, parent = null, o = {}) => ({ id, kind: 'tag', data: { name, parent, order: 0, ...o }, updatedAt: 1, deleted: false }),
  G = { group: true },
  TAGS = [tag('k08', '車・バイク', null, { type: 'payment' }), tag('k08-1', '車両購入', 'k08'), tag('k08-1-1', '車両本体代', 'k08-1'), tag('k08-2', '購入法定費用', 'k08', { order: 1 }), tag('k08-2-1', '環境性能割', 'k08-2', { marks: ['m06'] }), tag('k08-2-2', '自動車重量税', 'k08-2', { marks: ['m06'] }), tag('k08-2-3', '自賠責保険料', 'k08-2', { marks: ['m07-1'] }), tag('k08-2-4', '登録・車庫証明手数料', 'k08-2'), tag('k08-3', '整備', 'k08'), tag('k08-3-2', '工賃', 'k08-3'), tag('k08-4', '車検法定費用', 'k08', { marks: ['m08'] }), tag('k08-4-1', '自動車重量税', 'k08-4', { marks: ['m06'] }), tag('k08-4-2', '自賠責保険料', 'k08-4', { marks: ['m07-1'] }), tag('k08-4-3', '検査手数料', 'k08-4'), tag('k08-5', '税金', 'k08', { marks: ['m06'], order: 4 }), tag('k08-5-1', '自動車税', 'k08-5'), tag('k08-6', '任意保険', 'k08', { marks: ['m07-2'], order: 5 }), tag('k16', '税金・社会保険料', null, { type: 'payment' }), tag('k16-1', '税金', 'k16'),
    tag('m03', '車', null, G), tag('m06', '税金', null, G), tag('m07', '保険', null, G), tag('m07-1', '強制保険', 'm07', G), tag('m07-2', '任意加入保険', 'm07', G), tag('m08', '車検', null, G)],
  tx = (id, amount, tags, o = {}) => ({ id, kind: 'tx', data: { type: 'payment', date: '2026-05-01', amount, place: '架空自動車', item: '', memo: '', tags, createdAt: 3, ...o }, updatedAt: 5, deleted: false }),
  file = (r, t = TAGS, o = {}) => JSON.stringify({ app: 'kakeibo', version: 15, from: 'mac', createdAt: 1, records: [...t, ...r], ...o }),
  sv = (id, type, o = {}) => ({ id, type, vehicleId: 'c', date: '2026-05-01', title: '', yen: 1, insurance: null, tax: null, stamp: null, parts: null, labor: null, src: [id], cat: '', ...o }),
  go = (r, o = {}) => regroup(readRegroup(file(r, o.tags)), o.services || [], [{ id: 'c', type: 'car' }, { id: 'b', type: 'bike' }], o.pick, 1000),
  merged = (r, p, tags = TAGS) => { const m = new Map([...tags, ...r].map((x) => [x.id, x])); p.records.forEach((x) => m.set(x.id, x)); return [...m.values()]; },
  look = (recs, id) => { const v = readTags(recs), d = recs.find((x) => x.id === id).data; return [v.catOf(d).slice(1).map((n) => n.name).join('›'), v.marksOf(d).map((x) => v.tags.get(x).name).sort().join(',')]; };
const R = [tx('a', 6000, ['k08', 'k08-2', 'k08-2-2', 'm03']), tx('b', 20000, ['k08', 'k08-2', 'k08-2-3']), tx('c', 24600, ['k08', 'k08-4', 'k08-4-1']), tx('d', 17650, ['k08', 'k08-4', 'k08-4-2']), tx('e', 1800, ['k08', 'k08-4', 'k08-4-3']), tx('f', 4000, ['k08', 'k08-6']), tx('g', 34500, ['k08', 'k08-5', 'k08-5-1']), tx('h', 2600, ['k08', 'k08-2', 'k08-2-4']), tx('i', 900, ['k16', 'k16-1'], { item: '重量税' }), tx('z', 30000, ['k08', 'k08-3', 'k08-3-2'])];
test('購入時と車検の自賠責を保険に、重量税などを税金に移す。「車検」の集計タグは、車検の分にだけ残る', () => {
  const p = go(R), m = merged(R, p), at = (id) => look(m, id);
  assert.deepEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'z'].map(at), [['税金›自動車重量税', '税金,車'], ['保険›自賠責保険料', '保険,強制保険'], ['税金›自動車重量税', '税金,車検'], ['保険›自賠責保険料', '保険,強制保険,車検'], ['税金›検査手数料', '税金,車検'], ['保険›任意保険', '任意加入保険,保険'], ['税金›自動車税', '税金'], ['購入法定費用›登録・車庫証明手数料', ''], ['税金', ''], ['整備›工賃', '']]);
  assert.ok(p.records.every((x) => x.kind === 'tag' && x.updatedAt === 1000), '支出の記録には触れない');
  assert.deepEqual(p.groups.filter((g) => g.n).map((g) => g.n), [1, 1, 1, 1, 1, 1]); assert.equal(p.groups.reduce((t, g) => t + g.yen, 0), 74050); assert.ok(p.groups.some((g) => g.from === '購入法定費用 › 環境性能割' && g.n === 0));
});
test('更新したあとにもう一度行っても、何も変わらない。カーライフへの取り込みの種類も変わらない', () => {
  const m = merged(R, go(R)), n = regroup(readRegroup(JSON.stringify({ app: 'kakeibo', version: 15, records: m })), [], []); assert.deepEqual([n.records, n.rows, n.groups], [[], [], []]);
  const kinds = (r) => Object.fromEntries(readBook(JSON.stringify({ app: 'kakeibo', version: 15, records: r })).list.map((t) => { const c = classify(t); return [t.id, [c.type, c.cost]]; })), x = kinds([...TAGS, ...R]), y = kinds(m);
  for (const id of ['b', 'c', 'd', 'e', 'f', 'g', 'h', 'z']) assert.deepEqual(y[id], x[id], id); assert.equal(y.a[0], 'cartax');
});
test('このアプリで保険・税金・本体代にした支出は、その支出だけを移す。金額などは変えない', () => {
  const r = [tx('1', 5, ['k08', 'k08-3', 'k08-3-2', 'm03', 'm08'], { off: ['m07'], refund: 'wait' }), tx('2', 6, ['k08']), tx('3', 7, ['k08']), tx('4', 8, ['k08-4', 'k08'])],
    p = go(r, { services: [sv('1', 'insure', { title: '自賠責' }), sv('2', 'cartax', { vehicleId: 'c' }), sv('3', 'body'), sv('4', 'cartax', { levy: 'weight' })] }), m = merged(r, p);
  assert.deepEqual(['1', '2', '3', '4'].map((id) => look(m, id)[0]), ['保険›自賠責保険料', '税金›自動車税', '車両購入›車両本体代', '税金›自動車重量税']); assert.match(look(m, '1')[1], /車,車検/); assert.match(look(m, '4')[1], /車検/);
  for (const t of r) assert.deepEqual({ ...m.find((x) => x.id === t.id).data, tags: 0 }, { ...t.data, tags: 0 });
});
test('品目がそのまま税金や保険なら選んでおき、含んでいるだけなら選ばずに見せる', () => {
  const r = [tx('1', 5, ['k08', 'k08-3', 'k08-3-2'], { item: '自賠責保険料' }), tx('2', 6, ['k08', 'k08-3', 'k08-3-2'], { item: '車検一式（重量税込み）' }), tx('3', 7, ['k08'], { item: '重量税' })], u = (o) => go(r, o).rows.map((x) => [x.id, x.use]).sort();
  assert.deepEqual(u(), [['1', true], ['2', false], ['3', true]]); assert.deepEqual(u({ pick: { 1: false, 2: true } }), [['1', false], ['2', true], ['3', true]]); assert.deepEqual(u({ services: [sv('3', 'oil')] }), [['1', true], ['2', false]]);
});
test('1件にまとまった車検は分けずに知らせる。別々の支出になっていれば知らせない', () => {
  const s = [sv('z', 'inspect', { yen: 30000, tax: 24600, insurance: 17650, src: ['z'] })]; assert.deepEqual(go(R, { services: s }).stay, [{ why: 'one', date: '2026-05-01', yen: 30000, parts: [['自賠責保険料', 17650], ['重量税', 24600]] }]);
  assert.deepEqual(go(R, { services: [{ ...s[0], src: ['z', 'c', 'd'] }] }).stay, []);
});
test('自分で作った「保険」を使い、小カテゴリのあるカテゴリは移さない', () => {
  const t = [...TAGS, tag('my', '保険', 'k08'), tag('kid', '車', 'k08-6')], p = go(R, { tags: t }); assert.equal(p.stay[0].name, '任意保険'); assert.ok(!p.records.some((x) => x.id.startsWith('g-'))); assert.equal(look(merged(R, p, t), 'b')[0], '保険›自賠責保険料'); assert.equal(look(merged(R, p, t), 'f')[0], '任意保険');
});
test('名前の全体が税金や保険のときだけ、種類を決める', () => assert.deepEqual(['自動車重量税', '重量税・印紙代', '環境性能割', '自動車取得税', '検査手数料', '自賠責', '任意保険', '車検（重量税込）', '登録・車庫証明手数料', '税金', '保険', '重量税・工賃', '自賠責・重量税'].map(kindOf), ['tax', 'tax', 'tax', 'tax', 'tax', 'ins', 'ins', null, null, null, null, null, null]));
test('新しい版や、以前の形のファイルは断る。ファイルには変えた分だけを入れる', () => {
  assert.throws(() => readRegroup(file([], TAGS, { version: 16 })), /新しい版/); assert.throws(() => readRegroup(file([{ id: 'x', kind: 'category', data: {} }])), /以前の形/); assert.throws(() => readRegroup('{}'), /家計簿/);
  const p = go(R), j = JSON.parse(packRegroup({ version: 15 }, p.records, 9)); assert.deepEqual([j.app, j.version, j.from, j.records.length], ['kakeibo', 15, 'carlife', p.records.length]);
});
