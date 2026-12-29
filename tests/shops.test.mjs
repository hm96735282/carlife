import test from 'node:test';
import assert from 'node:assert/strict';
import { findShops, readBook } from '../docs/js/shops.js';
const tag = (id, name, parent = null, o = {}) => ({ id, kind: 'tag', data: { name, parent, ...o }, updatedAt: 1 }),
  tags = [tag('k08', '車・バイク'), tag('k08-7', 'ガソリン', 'k08'), tag('k08-7-1', '車', 'k08-7'), tag('k08-7-2', 'バイク', 'k08-7'), tag('k01', '食費')],
  tx = (date, amount, place, t = ['k08', 'k08-7'], o = {}) => ({ id: Math.random() + '', kind: 'tx', data: { type: 'payment', date, amount, place, tags: t, item: '秘密', memo: '秘密', ...o }, updatedAt: 1 }),
  book = (...r) => readBook(JSON.stringify({ app: 'kakeibo', version: 15, records: [...tags, ...r] })),
  fill = (date, yen, type = 'car') => ({ id: 'f', date, yen, type }),
  one = (f, ...r) => findShops([f], book(...r))[0];
test('同じ日・同じ金額のガソリンは選んでおく', () => assert.equal(one(fill('2026-05-01', 5000), tx('2026-05-01', 5000, 'みほん石油'), tx('2026-05-01', 800, '食堂', ['k01'])).pick, 'みほん石油'));
test('同じ条件で店が2つあるときは選ばない。同じ店なら選ぶ', () => { const a = one(fill('2026-05-01', 5000), tx('2026-05-01', 5000, 'A'), tx('2026-05-01', 5000, 'B')); assert.deepEqual([a.pick, a.options.length], ['', 2]); assert.equal(one(fill('2026-05-01', 5000), tx('2026-05-01', 5000, 'A'), tx('2026-05-01', 5000, 'A')).pick, 'A'); });
test('日付のずれ・金額の違い・ガソリン以外は、候補に出すだけ', () => {
  for (const [r, n] of [[tx('2026-05-03', 5000, 'A'), /2日あと/], [tx('2026-05-01', 4900, 'A'), /4,900円/], [tx('2026-05-01', 5000, 'A', ['k01']), /ガソリン以外/]]) { const a = one(fill('2026-05-01', 5000), r); assert.equal(a.pick, ''); assert.match(a.options[0].notes.join(), n); }
  for (const r of [tx('2026-05-09', 5000, 'A'), tx('2026-05-02', 4900, 'A'), tx('2026-05-02', 5000, 'A', ['k01']), tx('2026-05-01', 800, 'A', ['k01'])]) assert.equal(one(fill('2026-05-01', 5000), r).options.length, 0);
});
test('車とバイクを取り違えない', () => { const b = tx('2026-05-01', 1000, 'A', ['k08', 'k08-7', 'k08-7-2']); assert.equal(one(fill('2026-05-01', 1000, 'car'), b).pick, ''); assert.equal(one(fill('2026-05-01', 1000, 'bike'), b).pick, 'A'); });
test('金額のない給油は、同じ日のガソリンを候補に出すだけ', () => { const a = one(fill('2026-05-01', 0), tx('2026-05-01', 5000, 'A')); assert.deepEqual([a.pick, a.options.length], ['', 1]); });
test('取り出すのは照合に使うものだけ。消した記録と店名のない支出は使わない', () => { const b = book(tx('2026-05-01', 5000, 'A'), tx('2026-05-01', 1, ''), { ...tx('2026-05-01', 2, 'B'), deleted: true }, tx('2026-05-01', 3, 'C', [], { type: 'income' })); assert.deepEqual(b, [{ date: '2026-05-01', amount: 5000, place: 'A', fuel: true, type: '' }]); });
test('以前の形と、まとめたカテゴリも読む', () => {
  const old = readBook(JSON.stringify({ app: 'kakeibo', version: 1, records: [{ id: 'k08', kind: 'category', data: { name: '車・バイク', genres: [{ id: 'k08-7', name: 'ガソリン', subs: [{ id: 's', name: '車' }] }] } }, { id: 't', kind: 'tx', data: { type: 'payment', date: '2026-05-01', amount: 5, place: 'A', categoryId: 'k08', genreId: 'k08-7', subId: 's' } }] })); assert.deepEqual([old[0].fuel, old[0].type], [true, 'car']);
  assert.equal(book(tag('u1', 'スタンド', null, { into: 'k08-7' }), tx('2026-05-01', 5, 'A', ['u1']))[0].fuel, true); assert.equal(book(tag('x', 'x', 'y'), tag('y', 'y', 'x'), tx('2026-05-01', 5, 'A', ['x']))[0].fuel, false);
});
test('ほかのファイルは断る', () => { assert.throws(() => readBook('{}'), /家計簿/); assert.throws(() => readBook('日付,金額'), /家計簿/); assert.throws(() => readBook('{"app":"carlife","records":[]}'), /給油記録アプリ/); });
