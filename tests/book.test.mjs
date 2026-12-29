import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, plan, readBook, suggest, toData, vehicleOf } from '../docs/js/book.js';
import { packRecords, unpackRecords } from '../docs/js/pack.js';
// 家計簿の用意した構成と同じ形の、架空の記録
const tag = (id, name, parent = null, o = {}) => ({ id, kind: 'tag', data: { name, parent, ...o }, updatedAt: 1 }),
  C = { k08: ['車・バイク'], buy: ['購入法定費用', 'k08'], buyI: ['自賠責保険料', 'buy'], fix: ['整備', 'k08'], part: ['部品代', 'fix'], labor: ['工賃', 'fix'], tool: ['工具・整備用品', 'fix'], law: ['車検法定費用', 'k08', { marks: ['m08'] }], tax: ['自動車重量税', 'law'], ins: ['自賠責保険料', 'law'], stamp: ['検査手数料', 'law'], any: ['任意保険', 'k08'], gas: ['ガソリン', 'k08'], gasC: ['車', 'gas'], park: ['駐車場', 'k08'], wash: ['洗車', 'k08'], road: ['高速料金', 'k08'], lic: ['免許・教習', 'k08'], cyc: ['自転車', 'k08'], food: ['食費'], train: ['公共交通機関'], tr: ['電車', 'train'] },
  tags = [...Object.entries(C).map(([id, [n, p, o]]) => tag(id, n, p, o)), tag('m03', '車', null, { group: true }), tag('m04', 'バイク', null, { group: true }), tag('m04-1', 'カブ', 'm04', { group: true }), tag('m08', '車検', null, { group: true })],
  tx = (id, date, amount, t, o = {}) => ({ id, kind: 'tx', data: { type: 'payment', date, amount, place: '', item: '', memo: '', tags: [t].flat(), ...o }, updatedAt: 1 }),
  read = (r, t = tags) => readBook(JSON.stringify({ app: 'kakeibo', version: 15, records: [...t, ...r] })),
  V = [{ id: 'c', name: '車', type: 'car' }, { id: 'b', name: '通勤用', type: 'bike' }],
  go = (r, o = {}) => plan(read(r), V, o.services || [], o.booked || new Map(), o.pick, o.cut),
  D = '2026-05-01',
  type = (t, item = '', o = {}) => classify(read([tx('a', D, 1, t, { item, ...o })]).list[0]).type;
test('「車・バイク」だけを取り出し、ガソリンと返金は件数だけ数える', () => { const b = read([tx('1', D, 500, 'wash'), tx('2', D, 5000, 'gasC'), tx('3', D, 900, 'food'), tx('4', D, 200, 'tr'), tx('5', D, -100, 'park'), { ...tx('6', D, 1, 'wash'), deleted: true }]); assert.deepEqual([b.list.map((x) => x.id), b.fuel, b.bad], [['1'], 1, 1]); });
test('カテゴリと品目から種類を決める', () => {
  for (const [t, item, want] of [['wash', '', 'wash'], ['part', 'エンジンオイル 5W-30', 'oil'], ['labor', 'ｵｲﾙ交換', 'oil'], ['part', 'ブレーキオイル', 'parts'], ['part', 'タイヤ', 'tire'], ['tool', 'オイルジョッキ', 'goods'], ['part', 'ミラー', 'goods'], ['labor', '', 'unsorted'], ['tax', '', 'inspect'], [['labor', 'm08'], '', 'inspect'], ['any', '5月分', 'insure'], ['buyI', '', 'insure'], ['park', '車検の間', 'park'], ['road', '', 'toll'], ['road', 'ETC', 'toll'], ['labor', '高速道路で故障', 'unsorted'], ['k08', '駐車場代', 'park'], ['lic', '', 'license'], ['k08', '免許の更新', 'license'], ['cyc', '', 'unsorted'], ['buy', '', 'unsorted'], ['k08', '洗車', 'wash']]) assert.equal(type(t, item), want, `${t} ${item}`);
});
test('点検は12か月と24か月を読み分け、分からなければ決めない', () => { for (const [s, want] of [['12ヶ月点検', 'check12'], ['１２カ月点検', 'check12'], ['法定12か月', 'check12'], ['1年点検', 'check12'], ['24ヵ月点検', 'check24'], ['法定点検', 'check'], ['6か月点検', 'check'], ['112か月点検', 'check'], ['12か月と24か月の点検', 'check']]) assert.equal(type('labor', s), want, s); assert.equal(classify(read([tx('a', D, 1, 'x', { item: '12か月' })], [...tags, tag('x', '点検', 'fix')]).list[0]).type, 'check12'); });
test('車とバイクを分け、決まらないものは空にする', () => { const f = (t, o) => go([tx('a', D, 1, t, o)]).rows[0].vehicleId; assert.deepEqual([f(['wash', 'm03']), f(['wash', 'm04-1']), f('wash', { item: 'バイクの洗車' }), f('wash', { memo: '通勤用' }), f('wash'), f(['wash', 'm03', 'm04'])], ['c', 'b', 'b', 'b', '', '']); assert.equal(plan(read([tx('a', D, 1, 'wash')]), [V[0]], [], new Map()).rows[0].vehicleId, 'c'); });
test('同じ日・同じ店の部品代と工賃を、内訳つきの1件にする。分けることもできる', () => {
  const r = [tx('1', D, 5000, 'part', { item: 'オイル', place: '店' }), tx('2', D, 1800, 'labor', { place: '店' }), tx('3', D, 700, 'labor', { place: '別の店' })],
    a = go(r, { pick: { 'book-1': { vehicleId: 'c' } } }).rows, m = toData(a.find((x) => x.id === 'book-1'));
  assert.equal(a.length, 2); assert.deepEqual([m.type, m.yen, m.parts, m.labor, m.tax, m.src], ['oil', 6800, 5000, 1800, null, ['1', '2']]); assert.equal(go(r, { cut: new Set(['book-1']) }).rows.length, 3);
});
test('車検の費用と24か月点検を1件にし、自賠責を保険に二重に数えない', () => { const p = go([tx('1', D, 24600, 'tax', { place: '店' }), tx('2', D, 17650, 'ins'), tx('3', D, 30000, 'labor', { item: '24ヶ月点検', place: '店' }), tx('4', D, 4000, 'any', { place: '保険会社' })]), m = toData(p.rows.find((x) => x.type === 'inspect')); assert.equal(p.rows.length, 2); assert.deepEqual([m.yen, m.tax, m.insurance, m.labor, m.title], [72250, 24600, 17650, 30000, '24ヶ月点検']); });
test('違う整備や、2回の洗車、物品の購入はまとめない', () => { assert.equal(go([tx('1', D, 1, 'part', { item: 'オイル' }), tx('2', D, 1, 'labor', { item: 'オイル交換' }), tx('3', D, 1, 'part', { item: 'タイヤ' }), tx('4', D, 1, 'labor', { item: 'タイヤ交換' })]).rows.length, 2); assert.equal(go([tx('1', D, 5, 'wash'), tx('2', D, 5, 'wash'), tx('3', D, 5, 'tool'), tx('4', D, 5, 'tool'), tx('5', D, 5, ['part', 'm03']), tx('6', D, 5, ['labor', 'm04'])]).rows.length, 6); });
test('読み直しても二重にしない。手で入れた記録との重なりと、消した記録は外しておく', () => {
  const s = (o) => ({ id: 'h', vehicleId: 'c', type: 'wash', date: D, yen: 500, title: '', ...o }), r = [tx('1', D, 500, ['wash', 'm03'])], u = (o) => { const p = go(r, o); return [p.rows.length, p.have, p.rows[0]?.use]; };
  assert.deepEqual(u(), [1, 0, true]); assert.deepEqual(u({ booked: new Map([['1', true]]) }), [0, 1, undefined]); assert.deepEqual(u({ booked: new Map([['1', false]]) }), [1, 0, false]);
  assert.deepEqual(u({ services: [s()] }), [1, 0, false]); assert.deepEqual(u({ services: [s({ date: '2026-05-04' })] }), [1, 0, false]); assert.deepEqual(u({ services: [s({ yen: 600 })] }), [1, 0, true]); assert.deepEqual(u({ services: [s({ src: ['9'] })] }), [1, 0, true]);
  assert.equal(go([...r, tx('2', D, 500, ['wash', 'm03'])], { services: [s()] }).ready.length, 1, '1件の記録は、1件の支出にだけ当てる');
});
test('毎月同じ額の保険料は、すべて別の記録にする', () => assert.equal(go([1, 2, 3].map((n) => tx(`${n}`, `2026-0${n}-27`, 4000, ['any', 'm03'], { place: '保険' }))).ready.length, 3));
test('未分類も、そのまま書き出して読み込める形で保存する', () => { const p = go([tx('1', D, 800, ['cyc', 'm03'], { item: 'あ'.repeat(300), memo: 'x' }), tx('長'.repeat(200), D, 5, ['wash', 'm03'])]), rows = p.ready.map((r) => ({ id: r.id, kind: 'service', data: toData(r), updatedAt: 5, deleted: false })), v = { id: 'c', kind: 'vehicle', data: { name: '車', type: 'car', order: 1 }, updatedAt: 1, deleted: false }; assert.equal(rows.length, 2); assert.equal(rows.find((r) => r.id === 'book-1').data.cat, '自転車'); assert.deepEqual(unpackRecords(packRecords([v, ...rows])).records, [v, ...rows]); });
test('以前の形と、まとめたり消したりしたカテゴリも読む', () => {
  const old = [{ id: 'k08', kind: 'category', data: { name: '車・バイク', genres: [{ id: 'g', name: '整備', subs: [{ id: 's', name: '工賃' }] }] } }, tag('m', 'バイク', null, { group: true })];
  const o = read([tx('1', D, 5, [], { categoryId: 'k08', genreId: 'g', subId: 's', own: ['m'], tags: undefined })], old).list[0]; assert.deepEqual([o.names, o.marks], [['整備', '工賃'], ['バイク']]);
  const u = read([tx('1', D, 5, 'u1'), tx('2', D, 5, 'u2')], [...tags, tag('u1', '手洗い', null, { into: ['wash'] }), tag('u2', '細かい部品', 'part', { into: [] })]).list; assert.deepEqual(u.map((x) => x.names), [['洗車'], ['整備', '部品代']]);
  assert.equal(read([tx('1', D, 5, 'x')], [tag('x', 'x', 'y'), tag('y', 'y', 'x')]).list.length, 0); assert.deepEqual(read([tx('1', D, 5, 'tax', { off: ['m08'] })]).list[0].marks, []);
});
test('ほかのファイルは断る', () => { assert.throws(() => readBook('{}'), /家計簿/); assert.throws(() => readBook('{"app":"carlife","records":[]}'), /給油記録アプリ/); });
test('駐車場は、手で入れた同じ日の記録とだけ重なりを調べる', () => { const u = (date) => go([tx('1', D, 500, ['park', 'm03'])], { services: [{ id: 'h', vehicleId: 'c', type: 'park', date, yen: 500, title: '' }] }).rows[0].use; assert.deepEqual([u(D), u('2026-05-02')], [false, true]); });
test('未分類のカテゴリから、付け替える種類の案を出す', () => assert.deepEqual(['駐車場', '高速料金', '任意保険', '免許・教習', 'カテゴリなし', '税金 › 自動車税'].map(suggest), ['park', 'toll', 'insure', 'license', '', 'cartax']));
test('免許・講習は「共通」にし、乗り物を選ばなくても取り込める。ほかの種類に変えたら乗り物を求める', () => { const r = [tx('1', D, 3000, ['lic', 'm03'])], u = (o) => { const p = go(r, { pick: { 'book-1': o } }); return [p.ready.length, p.noCar.length, p.rows[0].vehicleId]; }; assert.deepEqual(u({}), [1, 0, '']); assert.deepEqual(u({ vehicleId: 'b' }), [1, 0, 'b']); assert.deepEqual(u({ type: 'other', vehicleId: '' }), [0, 1, '']); });
test('自動車税は、軽自動車税も含めて分ける。車検の重量税と、車検の印は混ぜない', () => {
  const c = (names, o) => classify({ names, marks: [], item: '', memo: '', ...o }).type;
  assert.deepEqual([c(['自動車税']), c(['税金', '軽自動車税']), c(['自動車税'], { marks: ['車検'] }), c(['税金'], { item: '自動車税 種別割' }), c([], { item: '軽自動車税' })], Array(5).fill('cartax'));
  assert.equal(c(['車検法定費用', '自動車重量税'], { marks: ['車検'] }), 'inspect'); assert.deepEqual([c(['自動車重量税']), c(['購入法定費用', '自動車重量税']), c(['購入法定費用', '自動車取得税']), c(['税金']), c(['税金'], { item: '重量税' }), c(['環境性能割'])], Array(6).fill('cartax'));
  const vs = [{ id: 'c', name: '車', type: 'car' }, { id: 'b', name: 'バイク', type: 'bike' }], w = (names, marks = []) => vehicleOf({ names, marks, item: '', memo: '' }, vs); assert.deepEqual([w(['自動車税']), w(['自動車税'], ['バイク']), w(['軽自動車税'])], ['c', 'b', '']);
});
test('本体代は、車やバイクそのものの代金だけにする', () => {
  const c = (names, item = '') => classify({ names, marks: [], item, memo: '' }).type;
  assert.deepEqual([c(['本体代']), c(['購入', '車両本体価格']), c(['車両代']), c(['バイク購入']), c(['購入費用'], '車両本体'), c([], '本体代')], Array(6).fill('body'));
  assert.deepEqual([c(['購入法定費用']), c(['購入法定費用', '自賠責保険料']), c(['工具・整備用品'], 'ドラレコ本体'), c(['タイヤ']), c(['整備', '部品代'])].includes('body'), false);
});
test('重量税は、同じ日の車検とはまとめ、単独なら税金にする。どの税金かも読む', () => {
  const vs = [{ id: 'c', name: '車', type: 'car' }], t = (id, date, yen, names, o) => ({ id, date, yen, names, marks: [], place: '店', item: '', memo: '', ...o }), go = (list, hand = []) => plan({ list }, vs, hand, new Map()).rows, lv = (r) => toData(r).levy;
  const j = go([t('a', '2026-01-01', 24600, ['税金', '重量税']), t('b', '2026-01-01', 30000, ['車検'])]); assert.equal(j.length, 1); assert.deepEqual([j[0].type, toData(j[0]).tax, 'levy' in toData(j[0])], ['inspect', 24600, false]);
  const one = go([t('a', '2026-01-01', 24600, ['税金', '重量税'])]); assert.deepEqual([one[0].type, lv(one[0]), toData(one[0]).tax], ['cartax', 'weight', null]);
  assert.deepEqual([['自動車税'], ['軽自動車税'], ['購入法定費用', '自動車取得税'], ['自動車税環境性能割'], ['税金']].map((n) => lv(go([t('a', '2026-01-01', 1, n)])[0])), ['car', 'kei', 'env', 'env', 'other']);
  // 手で入れた車検に、同じ額の重量税があれば、はじめは選ばない
  const h = go([t('a', '2026-01-10', 24600, ['重量税'])], [{ id: 'h', type: 'inspect', vehicleId: 'c', date: '2026-01-01', yen: 90000, tax: 24600 }])[0]; assert.deepEqual([h.inside, h.use], [true, false]);
});
test('車検と一緒に払った整備は、それぞれの種類に分け、同じ支払いの印を残す', () => {
  const t = (id, yen, names, item = '') => ({ id, date: '2026-01-01', yen, names, marks: ['車検'], place: '店', item, memo: '' }), rows = plan({ list: [t('a', 24600, ['車検法定費用', '自動車重量税']), t('b', 30000, ['整備', '工賃'], '24か月点検'), t('c', 4000, ['整備', '部品代'], 'エンジンオイル'), t('d', 1500, ['整備', '工賃'], 'オイル交換'), t('e', 2000, ['整備', '部品代'], 'ワイパー'), t('f', 900, ['整備', '部品代'], '謎の品')] }, [{ id: 'c', name: '車', type: 'car' }], [], new Map()).rows, by = (k) => toData(rows.find((r) => r.type === k));
  assert.equal(rows.length, 3); assert.deepEqual([by('inspect').yen, by('inspect').tax, by('inspect').labor, by('inspect').parts], [54600, 24600, 30000, null]); assert.deepEqual([by('oil').yen, by('oil').parts, by('oil').labor], [5500, 4000, 1500]); assert.equal(by('parts').yen, 2900); assert.equal(new Set(rows.map((r) => toData(r).visit)).size, 1); assert.ok(by('oil').visit); assert.equal(rows.reduce((n, r) => n + r.yen, 0), 63000);
});
test('修理を分ける。「整備・修理」のようなまとめた名前や、修理の道具は、修理と決めない', () => {
  const c = (names, item = '') => classify({ names, marks: [], item, memo: '' }).type;
  assert.deepEqual([c(['修理']), c(['整備'], 'タイヤのパンク修理'), c(['整備・修理'], 'バンパー修理'), c(['車の修理代'])], Array(4).fill('repair')); assert.deepEqual([c(['整備・修理'], 'オイル交換'), c(['修理・メンテナンス']), c(['工具・整備用品'], 'パンク修理キット')], ['oil', 'unsorted', 'goods']);
});
