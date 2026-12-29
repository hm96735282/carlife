import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, plan, readBook, readTags, toData } from '../docs/js/book.js';
import { kindOf, packRegroup, readRegroup, regroup } from '../docs/js/regroup.js';
// 家計簿の用意した構成と同じ形の、架空の記録
const tag = (id, name, parent = null, o = {}) => ({ id, kind: 'tag', data: { name, parent, order: 0, ...o }, updatedAt: 1, deleted: false }),
  G = { group: true },
  TAGS = [tag('k08', '車・バイク', null, { type: 'payment' }), tag('k08-1', '車両購入', 'k08'), tag('k08-1-1', '車両本体代', 'k08-1'), tag('k08-1-2', '付属品代', 'k08-1', { order: 1 }), tag('k08-1-3', '購入代行費用', 'k08-1', { order: 2 }), tag('k08-1-4', 'ローン利息', 'k08-1', { order: 3 }), tag('k08-2-5', 'リサイクル料金', 'k08-2', { order: 5 }), tag('k08-2', '購入法定費用', 'k08', { order: 1 }), tag('k08-2-1', '環境性能割', 'k08-2', { marks: ['m06'] }), tag('k08-2-2', '自動車重量税', 'k08-2', { marks: ['m06'] }), tag('k08-2-3', '自賠責保険料', 'k08-2', { marks: ['m07-1'] }), tag('k08-2-4', '登録・車庫証明手数料', 'k08-2'), tag('k08-3', '整備', 'k08'), tag('k08-3-2', '工賃', 'k08-3'), tag('k08-4', '車検法定費用', 'k08', { marks: ['m08'] }), tag('k08-4-1', '自動車重量税', 'k08-4', { marks: ['m06'] }), tag('k08-4-2', '自賠責保険料', 'k08-4', { marks: ['m07-1'] }), tag('k08-4-3', '検査手数料', 'k08-4'), tag('k08-5', '税金', 'k08', { marks: ['m06'], order: 4 }), tag('k08-5-1', '自動車税', 'k08-5'), tag('k08-6', '任意保険', 'k08', { marks: ['m07-2'], order: 5 }), tag('k16', '税金・社会保険料', null, { type: 'payment' }), tag('k16-1', '税金', 'k16'),
    tag('m03', '車', null, G), tag('m06', '税金', null, G), tag('m07', '保険', null, G), tag('m07-1', '強制保険', 'm07', G), tag('m07-2', '任意加入保険', 'm07', G), tag('m08', '車検', null, G)],
  tx = (id, amount, tags, o = {}) => ({ id, kind: 'tx', data: { type: 'payment', date: '2026-05-01', amount, place: '架空自動車', item: '', memo: '', tags, createdAt: 3, ...o }, updatedAt: 5, deleted: false }),
  file = (r, t = TAGS, o = {}) => JSON.stringify({ app: 'kakeibo', version: 15, from: 'mac', createdAt: 1, records: [...t, ...r], ...o }),
  sv = (id, type, o = {}) => ({ id, type, vehicleId: 'c', date: '2026-05-01', title: '', yen: 1, insurance: null, tax: null, stamp: null, parts: null, labor: null, src: [id], cat: '', ...o }),
  go = (r, o = {}) => regroup(readRegroup(file(r, o.tags)), o.services || [], [{ id: 'c', type: 'car' }, { id: 'b', type: 'bike' }], o.pick, o.cuts, 1000),
  merged = (r, p, tags = TAGS) => { const m = new Map([...tags, ...r].map((x) => [x.id, x])); p.records.forEach((x) => m.set(x.id, x)); return [...m.values()]; },
  look = (recs, id) => { const v = readTags(recs), d = recs.find((x) => x.id === id).data; return [v.catOf(d).slice(1).map((n) => n.name).join('›'), v.marksOf(d).map((x) => v.tags.get(x).name).sort().join(',')]; };
const R = [tx('a', 6000, ['k08', 'k08-2', 'k08-2-2', 'm03']), tx('b', 20000, ['k08', 'k08-2', 'k08-2-3']), tx('c', 24600, ['k08', 'k08-4', 'k08-4-1']), tx('d', 17650, ['k08', 'k08-4', 'k08-4-2']), tx('e', 1800, ['k08', 'k08-4', 'k08-4-3']), tx('f', 4000, ['k08', 'k08-6']), tx('g', 34500, ['k08', 'k08-5', 'k08-5-1']), tx('h', 2600, ['k08', 'k08-2', 'k08-2-4']), tx('i', 900, ['k16', 'k16-1'], { item: '重量税' }), tx('z', 30000, ['k08', 'k08-3', 'k08-3-2'])];
test('購入時と車検の自賠責を保険に、重量税などを税金に移す。「車検」の集計タグは、車検の分にだけ残る', () => {
  const p = go(R), m = merged(R, p), at = (id) => look(m, id);
  assert.deepEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'z'].map(at), [['税金›自動車重量税', '税金,車'], ['保険›自賠責保険料', '保険,強制保険'], ['税金›自動車重量税', '税金,車検'], ['保険›自賠責保険料', '保険,強制保険,車検'], ['税金›検査手数料', '税金,車検'], ['保険›任意保険', '任意加入保険,保険'], ['税金›自動車税', '税金'], ['本体代›手数料', ''], ['税金', ''], ['整備›工賃', '']]);
  assert.ok(p.records.every((x) => x.kind === 'tag' && x.updatedAt === 1000), '支出の記録には触れない');
  assert.deepEqual(p.groups.filter((g) => g.n).map((g) => g.n), [1, 1, 1, 1, 1, 1, 1]); assert.deepEqual(p.gone, ['購入法定費用', '車検法定費用']); assert.equal(p.groups.reduce((t, g) => t + g.yen, 0), 76650); assert.ok(p.groups.some((g) => g.from === '購入法定費用 › 環境性能割' && g.n === 0));
});
test('更新したあとにもう一度行っても、何も変わらない。カーライフへの取り込みの種類も変わらない', () => {
  const m = merged(R, go(R)), n = regroup(readRegroup(JSON.stringify({ app: 'kakeibo', version: 15, records: m })), [], []); assert.deepEqual([n.records, n.rows, n.groups], [[], [], []]);
  const kinds = (r) => Object.fromEntries(readBook(JSON.stringify({ app: 'kakeibo', version: 15, records: r })).list.map((t) => { const c = classify(t); return [t.id, [c.type, c.cost]]; })), x = kinds([...TAGS, ...R]), y = kinds(m);
  for (const id of ['b', 'c', 'd', 'e', 'f', 'g', 'z']) assert.deepEqual(y[id], x[id], id); assert.deepEqual([y.a[0], y.h[0]], ['cartax', 'body']);
});
test('このアプリで保険・税金・本体代にした支出は、その支出だけを移す。金額などは変えない', () => {
  const r = [tx('1', 5, ['k08', 'k08-3', 'k08-3-2', 'm03', 'm08'], { off: ['m07'], refund: 'wait' }), tx('2', 6, ['k08']), tx('3', 7, ['k08'], { item: '車両本体' }), tx('4', 8, ['k08-4', 'k08'])],
    p = go(r, { services: [sv('1', 'insure', { title: '自賠責' }), sv('2', 'cartax', { vehicleId: 'c' }), sv('3', 'body'), sv('4', 'cartax', { levy: 'weight' })] }), m = merged(r, p);
  assert.deepEqual(['1', '2', '3', '4'].map((id) => look(m, id)[0]), ['保険›自賠責保険料', '税金›自動車税', '本体代›本体価格', '税金›自動車重量税']); assert.match(look(m, '1')[1], /車,車検/); assert.match(look(m, '4')[1], /車検/);
  for (const t of r) assert.deepEqual({ ...m.find((x) => x.id === t.id).data, tags: 0 }, { ...t.data, tags: 0 });
});
test('品目がそのまま税金や保険なら選んでおき、含んでいるだけなら選ばずに見せる', () => {
  const r = [tx('1', 5, ['k08', 'k08-3', 'k08-3-2'], { item: '自賠責保険料' }), tx('2', 6, ['k08', 'k08-3', 'k08-3-2'], { item: '整備一式（重量税込み）' }), tx('3', 7, ['k08'], { item: '重量税' })], u = (o) => go(r, o).rows.map((x) => [x.id, x.use]).sort();
  assert.deepEqual(u(), [['1', true], ['2', false], ['3', true]]); assert.deepEqual(u({ pick: { 1: false, 2: true } }), [['1', false], ['2', true], ['3', true]]); assert.deepEqual(u({ services: [sv('3', 'oil')] }), [['1', true], ['2', false]]);
});
const CUT = { basic: 40000, parts: 5000, labor: 3000, tax: '24600', stamp: 1800, insurance: 17650 },
  bundle = (o = {}, tags = ['k08', 'k08-3', 'k08-3-2', 'm03']) => tx('v', 92050, tags, { item: '車検一式', memo: '控え', recurringId: 'r', ...o });
test('まとまった車検は、入れた内訳どおりに分ける。合計・日付・店・集計タグは変えず、合計が合わなければ分けない', () => {
  const r = [...R, bundle()], u = (cuts) => go(r, { cuts }), p = u({ v: { on: true, vals: CUT } }), m = merged(r, p), mine = m.filter((x) => x.id.startsWith('v') );
  assert.deepEqual(mine.map((x) => [x.id, x.data.amount, look(m, x.id)[0]]), [['v', 40000, '点検・車検'], ['v~car-labor', 3000, '整備›工賃'], ['v~car-parts', 5000, '整備'], ['v~car-tax', 24600, '税金›自動車重量税'], ['v~car-stamp', 1800, '税金›検査手数料'], ['v~car-insurance', 17650, '保険›自賠責保険料']]);
  assert.equal(mine.reduce((t, x) => t + x.data.amount, 0), 92050); assert.ok(mine.every((x) => look(m, x.id)[1].includes('車,車検') || look(m, x.id)[1].split(',').filter((y) => ['車', '車検'].includes(y)).length === 2)); assert.ok(mine.every((x) => x.data.date === '2026-05-01' && x.data.place === '架空自動車' && x.data.memo === '控え')); assert.deepEqual(mine.map((x) => x.data.recurringId), ['r', ...Array(5).fill(undefined)]); assert.equal(mine[0].data.item, '車検一式');
  for (const vals of [{ ...CUT, basic: 39999 }, {}, { ...CUT, basic: 45000, parts: -5000, labor: 8000 }, { ...CUT, basic: 40000.5, parts: 4999.5 }]) { const q = u({ v: { on: true, vals } }); assert.equal(q.wrong, 1); assert.ok(!q.records.some((x) => x.id.startsWith('v'))); }
  const n = regroup(readRegroup(JSON.stringify({ app: 'kakeibo', version: 15, records: m })), [], []); assert.deepEqual([n.records, n.splits.map((s) => s.id)], [[], []], '分けたあとは、もう出さない');
  const book = readBook(JSON.stringify({ app: 'kakeibo', version: 15, records: m.filter((x) => x.kind === 'tag' || x.id.startsWith('v')) })), V = [{ id: 'c', name: '車', type: 'car' }];
  assert.deepEqual([plan(book, V, [], new Map([['v', true]])).rows.length, plan(book, V, [], new Map([['v', false]])).ready.length], [0, 0], '取り込み済みなら、分けた分も二重に取り込まない');
  const f = plan(book, V, [], new Map()).rows, x = f.find((y) => y.type === 'inspect'); assert.equal(f.reduce((t, y) => t + y.yen, 0), 92050); const d = toData(x); assert.deepEqual([d.labor, d.tax, d.stamp, d.insurance], [43000, 24600, 1800, 17650], '「車検」の印が付いた工賃は、これまでどおり基本料に入る');
});
test('カーライフの車検の記録に、合計の合う内訳があれば案にする。足りなければ選ばずに出し、ほかの支出になっている分は除く', () => {
  const x = sv('v', 'inspect', { id: 'X', src: ['v'], yen: 92050, tax: 24600, insurance: 17650 }), s = (services, r = [...R, bundle()]) => go(r, { services }).splits.find((y) => y.id === 'v');
  let q = s([x]); assert.deepEqual([q.on, q.left, q.vals], [false, 49800, { insurance: 17650, tax: 24600 }]); q = s([{ ...x, labor: 49800 }]); assert.deepEqual([q.on, q.ok], [true, true]);
  q = s([{ ...x, yen: 82250, labor: 40000, visit: 'k' }, sv('o', 'oil', { src: undefined, yen: 9800, parts: 5000, labor: 4000, visit: 'k' })]); assert.deepEqual([q.on, q.vals], [true, { insurance: 17650, tax: 24600, basic: 40000, parts: 5000, labor: 4000, other: 800 }]);
  q = s([{ ...x, src: ['v', 'c', 'd'], labor: 92050 }]); assert.deepEqual([q.on, q.vals], [true, { basic: 92050 }]); assert.equal(s([sv('v', 'oil')]), undefined);
});
test('ほかの記録と結び付いた支出は分けない', () => { const no = (o, more = []) => go([bundle(o), ...more], { cuts: { v: { on: true, vals: CUT } } }).splits[0]; assert.ok(!no({}).no); assert.ok(no({ due: true }).no && no({ refund: 'wait' }).no && no({}, [{ id: 'mv', kind: 'move', data: { assetId: 'v' }, updatedAt: 1 }]).no); assert.equal(no({ due: true }).on, false); });
test('法定費用に直接付いた記録があれば、そのカテゴリを残す。分ければなくなる', () => {
  const r = [...R, bundle({}, ['k08', 'k08-4', 'm03'])], a = go(r), b = go(r, { cuts: { v: { on: true, vals: CUT } } }); assert.deepEqual([a.gone, a.stay], [['購入法定費用'], [{ why: 'law', name: '車検法定費用', n: 1 }]]); assert.deepEqual([b.gone, b.stay], [['購入法定費用', '車検法定費用'], []]);
  assert.equal(go([{ id: 'q', kind: 'recurring', data: { tags: ['k08', 'k08-2'] }, updatedAt: 1 }]).gone.length, 1, '繰り返しで使っているカテゴリも残す'); const m = merged(r, b); assert.equal(look(m, 'c')[0], '税金›自動車重量税'); assert.match(look(m, 'v')[1], /車検/);
});
test('前の版で更新済みのファイルでも、残りだけを移す', () => {
  const T = TAGS.map((t) => { const o = { 'k08-2-1': { parent: 'k08-5' }, 'k08-2-2': { parent: 'k08-5' }, 'k08-2-3': { parent: 'g-ca711fe0-0000-4000-8000-000000000001' }, 'k08-6': { parent: 'g-ca711fe0-0000-4000-8000-000000000001' }, 'k08-4-1': { into: ['k08-2-2'], marks: ['m08'] }, 'k08-4-2': { into: ['k08-2-3'], marks: ['m08'] }, 'k08-4-3': { parent: 'k08-5', marks: ['m08'] } }[t.id]; return o ? { ...t, data: { ...t.data, ...o } } : t; }).concat(tag('g-ca711fe0-0000-4000-8000-000000000001', '保険', 'k08')),
    p = go(R, { tags: T }), m = merged(R, p, T), w = merged(R, go(R)); assert.deepEqual(p.records.map((x) => x.id).sort(), ['k08-1', 'k08-1-1', 'k08-1-3', 'k08-1-4', 'k08-2', 'k08-2-4', 'k08-2-5', 'k08-4']); for (const t of R) assert.deepEqual(look(m, t.id), look(w, t.id), t.id);
});
test('自分で作った「保険」を使い、小カテゴリのあるカテゴリは移さない', () => {
  const t = [...TAGS, tag('my', '保険', 'k08'), tag('kid', '車', 'k08-6')], p = go(R, { tags: t }); assert.equal(p.stay[0].name, '任意保険'); assert.ok(!p.records.some((x) => x.id.startsWith('g-'))); assert.equal(look(merged(R, p, t), 'b')[0], '保険›自賠責保険料'); assert.equal(look(merged(R, p, t), 'f')[0], '任意保険');
});
test('名前の全体が税金や保険のときだけ、種類を決める', () => assert.deepEqual(['自動車重量税', '重量税・印紙代', '環境性能割', '自動車取得税', '検査手数料', '自賠責', '任意保険', '車検（重量税込）', '登録・車庫証明手数料', '税金', '保険', '重量税・工賃', '自賠責・重量税'].map(kindOf), ['tax', 'tax', 'tax', 'tax', 'tax', 'ins', 'ins', null, null, null, null, null, null]));
test('新しい版や、以前の形のファイルは断る。ファイルには変えた分だけを入れる', () => {
  assert.throws(() => readRegroup(file([], TAGS, { version: 16 })), /新しい版/); assert.throws(() => readRegroup(file([{ id: 'x', kind: 'category', data: {} }])), /以前の形/); assert.throws(() => readRegroup('{}'), /家計簿/);
  const p = go(R), j = JSON.parse(packRegroup({ version: 15 }, p.records, 9)); assert.deepEqual([j.app, j.version, j.from, j.records.length], ['kakeibo', 15, 'carlife', p.records.length]);
});
test('「車両購入」を「本体代」に改め、中のカテゴリをそろえる。中カテゴリだけの支出は、品目から決まれば案にし、ほかは選ぶまでそのままにする', () => {
  const r = [tx('1', 900000, ['k08', 'k08-1', 'k08-1-1']), tx('2', 5000, ['k08', 'k08-1', 'k08-1-2']), tx('3', 30000, ['k08', 'k08-1', 'k08-1-3']), tx('4', 700, ['k08', 'k08-1', 'k08-1-4']), tx('5', 2600, ['k08', 'k08-2', 'k08-2-4']), tx('6', 9000, ['k08', 'k08-2', 'k08-2-5']), tx('7', 8000, ['k08', 'k08-1'], { item: 'リサイクル預託金' }), tx('8', 950000, ['k08', 'k08-1'], { item: '一式' }), tx('9', 1, ['k08', 'k08-1'], { item: '登録代行手数料' })],
    p = go(r), m = merged(r, p); assert.deepEqual(r.map((t) => look(m, t.id)[0]), ['本体代›本体価格', '本体代›付属品代', '本体代›届出代行料', '本体代›利息', '本体代›手数料', '本体代›リサイクル料金', '本体代›リサイクル料金', '本体代', '本体代']);
  assert.deepEqual([p.bodies.map((b) => b.id).sort(), p.made], [['7', '8', '9'], ['保険']]); assert.equal(look(merged(r, go(r, { pick: { 8: 'k08-1-1', 7: '' } })), '8')[0], '本体代›本体価格'); assert.equal(look(merged(r, go(r, { pick: { 7: '' } })), '7')[0], '本体代');
  const book = readBook(JSON.stringify({ app: 'kakeibo', version: 15, records: m })); assert.ok(book.list.every((t) => classify(t).type === 'body')); assert.ok(readBook(file(r)).list.filter((t) => ['5', '6'].includes(t.id)).every((t) => classify(t).type === 'body'), '更新前のファイルでも');
  const n = regroup(readRegroup(JSON.stringify({ app: 'kakeibo', version: 15, records: m })), [], []); assert.deepEqual([n.records, n.groups, n.made], [[], [], []]);
  const few = TAGS.filter((t) => !/^k08-1-|^k08-2-[45]/.test(t.id)); assert.deepEqual(go([], { tags: few }).made.filter((x) => /本体代/.test(x)), ['本体価格', '手数料', '届出代行料', '利息', 'リサイクル料金'].map((x) => `本体代 › ${x}`), '足りないものを足す');
});
