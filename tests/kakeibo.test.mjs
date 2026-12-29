import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suggest } from '../docs/js/guess.js';
import { COLS, handover, toCsv } from '../docs/js/kakeibo.js';
import { packRecords, unpackRecords } from '../docs/js/pack.js';

const cars = [
  { id: 'c', name: '愛車', type: 'car' },
  { id: 'b', name: '通勤', type: 'bike' },
];
const sv = (id, type, yen, o = {}) => ({ id, vehicleId: 'c', type, date: '2026-05-01', by: 'shop', title: '', odo: null, yen, insurance: null, tax: null, stamp: null, parts: null, labor: null, until: '', place: '架空の店', memo: '', ...o });
const fill = (id, yen, o = {}) => ({ id, vehicleId: 'c', date: '2026-05-02', odo: 100, litres: 30.5, yen, full: true, missed: false, place: '架空石油', memo: '', ...o });
const brief = (p) => p.rows.map((r) => [r.yen, r.name, r.cat.slice(1).join('>')]);

test('車検は、基本料・税金・保険に分け、合計は総額のまま', () => {
  const p = handover([sv('i', 'inspect', 90000, { insurance: 17650, tax: 24600, stamp: 2300, labor: 40000 })], [], cars);
  assert.deepEqual(brief(p).sort(), [[17650, '自賠責保険料', '保険>自賠責保険料'], [2300, '検査手数料', '税金>検査手数料'], [24600, '自動車重量税', '税金>自動車重量税'], [45450, '車検', '点検・車検']].map(([y, n, c]) => [y, n === '自動車重量税' ? '重量税' : n, c]).sort());
  assert.equal(p.yen, 90000);
  assert.equal(p.n, 1);
  assert.ok(p.rows.every((r) => r.tags.join() === '車,車検'));
  assert.equal(new Set(p.rows.map((r) => r.id)).size, 4);
  // 内訳が合計より多ければ、分けずに総額を渡す
  assert.deepEqual(brief(handover([sv('i', 'inspect', 1000, { tax: 24600 })], [], cars)), [[1000, '車検', '点検・車検']]);
});
test('整備は、分かれば部品代と工賃に分け、残りは整備にする', () => {
  const of = (o, type = 'oil') => brief(handover([sv('x', type, 7000, o)], [], cars));
  assert.deepEqual(of({ parts: 5000, labor: 1500, title: '0W-20' }), [[500, 'オイル交換 0W-20', '整備'], [1500, 'オイル交換 0W-20（工賃）', '整備>工賃'], [5000, 'オイル交換 0W-20（部品代）', '整備>部品代']]);
  assert.deepEqual(of({}), [[7000, 'オイル交換', '整備']]);
  assert.deepEqual(of({ by: 'self' }), [[7000, 'オイル交換', '整備>部品代']]);
  assert.deepEqual(of({ parts: 8000 }), [[7000, 'オイル交換', '整備']]);
  assert.deepEqual(of({ labor: 7000 }, 'check12'), [[7000, '12か月点検', '点検・車検']]);
});
test('給油と費用を、家計簿のカテゴリに当てはめる', () => {
  const p = (type, o) => handover([sv('x', type, 100, o)], [], cars).rows[0].cat.slice(1).join('>');
  assert.deepEqual(brief(handover([], [fill('f', 5000), fill('g', 900, { vehicleId: 'b' })], cars)), [[5000, 'ガソリン', 'ガソリン>車'], [900, 'ガソリン', 'ガソリン>バイク']]);
  assert.deepEqual(['wash', 'park', 'toll', 'license', 'goods'].map((t) => p(t)), ['洗車', '駐車場', '高速料金', '免許・教習', '整備>工具・整備用品']);
  assert.deepEqual([p('insure'), p('insure', { title: '自賠責' })], ['保険>任意保険', '保険>自賠責保険料']);
  assert.deepEqual([p('cartax'), p('cartax', { vehicleId: 'b' }), p('cartax', { levy: 'other' }), p('cartax', { levy: 'env' })], ['税金>自動車税', '税金>軽自動車税', '税金', '税金>環境性能割']);
  assert.deepEqual(['', '車両本体', '登録手数料', '届出代行料', 'ローンの利息', 'リサイクル料金'].map((title) => p('body', { title })), ['本体代', '本体代>本体価格', '本体代>手数料', '本体代>届出代行料', '本体代>利息', '本体代>リサイクル料金']);
});
test('金額のない記録、家計簿から取り込んだ記録、未分類は渡さず、件数を知らせる', () => {
  const l = [sv('a', 'wash', null), sv('b', 'wash', 700, { src: ['t1'], cat: '洗車' }), sv('c', 'unsorted', 500), sv('d', 'wash', 800), sv('e', 'wash', 900, { date: '2026-04-30' })],
    p = handover(l, [fill('f', 0)], cars, '2026-05-01');
  assert.deepEqual(p.left, { none: 2, src: 1, unsorted: 1 });
  assert.deepEqual(p.rows.map((r) => r.id), ['carlife-d']);
});
test('CSVは、カンマや改行や引用符を含んでも崩れず、何度作っても同じ', () => {
  const l = [sv('a', 'goods', 2980, { title: 'レンチ, "大"', memo: '1行目\n2行目' }), sv('b', 'license', 3300, { vehicleId: '' })],
    s = toCsv(handover(l, [], cars).rows);
  assert.equal(s, `${COLS.join(',')}\r\n2026/05/01,実支出,2980,"レンチ, ""大""",架空の店,車・バイク > 整備 > 工具・整備用品,,,,"愛車・1行目\n2行目",車,carlife-a\r\n2026/05/01,実支出,3300,免許・講習,架空の店,車・バイク > 免許・教習,,,,,,carlife-b\r\n`);
  assert.equal(toCsv(handover([...l].reverse(), [], cars).rows), s);
  assert.throws(() => unpackRecords(s), /家計簿に渡すファイル/);
  assert.throws(() => unpackRecords('{"app":"kakeibo","records":[]}'), /家計簿アプリのファイル/);
});
test('家計簿から取り込んだ記録は、これからも読み書きできる', () => {
  const { id, ...data } = sv('book-1', 'unsorted', 700, { src: ['t1'], cat: '自転車' }),
    recs = [{ id: 'c', kind: 'vehicle', data: { name: '車', type: 'car', order: 1 }, updatedAt: 1, deleted: false }, { id, kind: 'service', data, updatedAt: 2, deleted: false }];
  assert.deepEqual(unpackRecords(packRecords(recs)).records, recs);
});
test('未分類のカテゴリから、付け替える種類の案を出す', () => assert.deepEqual(['駐車場', '高速料金', '任意保険', '免許・教習', 'カテゴリなし', '税金 › 自動車税', '自転車', '車両購入 › 車両本体', '整備 › 部品代'].map(suggest), ['park', 'toll', 'insure', 'license', '', 'cartax', '', 'body', 'goods']));
