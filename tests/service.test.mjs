import test from 'node:test';
import assert from 'node:assert/strict';
import { packRecords, unpackRecords } from '../docs/js/pack.js';
import { expiry, guessOdo, pageList, parseItems, parseService, reshape, rest, sinceLast, sinceNow, splitLegal, total, totals } from '../docs/js/service.js';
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
test('点検・保険を記録できる。満了日と満期日は、車検と保険だけに残す', () => { const c = p({ type: 'check12', yen: '15000', until: '2028-01-01' }).data; assert.deepEqual([c.type, c.until], ['check12', '']); const i = p({ type: 'insure', yen: '4000', km: '5', until: '2027-02-01' }).data; assert.deepEqual([i.until, i.odo], ['2027-02-01', null]); assert.match(p({ type: 'insure', until: '2026-01-01' }).err, /満期日/); assert.equal(JSON.parse(packRecords([v, { ...s(), data: c }])).version, 4); assert.equal(expiry([{ id: 'a', type: 'insure', date: '2026-01-01', until: '2027-01-01' }]), null); });
test('取り込んだ記録を直しても、元の支出との対応が残る', () => assert.deepEqual(p({ src: ['a'], cat: '整備' }).data.src, ['a']));
test('駐車場と高速料金は、日付と金額だけで記録でき、書き出しは版5になる', () => { const { data, err, warn } = p({ type: 'toll', yen: '1320', km: '5' }); assert.deepEqual([err, warn, data.yen, data.odo], ['', [], 1320, null]); const t = packRecords([v, { ...s(), data }]); assert.equal(JSON.parse(t).version, 5); assert.equal(unpackRecords(t).records.length, 2); });
test('共通の記録は免許・講習だけに許し、書き出しは版6になる', () => { assert.match(p({ vehicleId: '' }).err, /乗り物/); const { data, err } = p({ type: 'license', vehicleId: '', yen: '3000' }); assert.equal(err, ''); const t = packRecords([v, { ...s(), data }]); assert.equal(JSON.parse(t).version, 6); assert.equal(unpackRecords(t).records[1].data.vehicleId, ''); assert.throws(() => unpackRecords(packRecords([v, s({ vehicleId: '' })]))); });
test('整備と費用のページ。金額のある整備と給油は費用にも出し、金額のない整備は整備だけに出す', () => {
  const x = (id, type, yen) => ({ id, type, yen, date: '2026-01-01' }), list = [x('a', 'oil', 5000), x('b', 'wash', null), x('c', 'wash', 0), x('d', 'park', null), x('e', 'goods', 300)], fills = [x('f', undefined, 4000), x('g', undefined, 0)], ids = (k) => pageList(k, list, fills).map((y) => y.id).join('');
  assert.deepEqual([ids('fix'), ids('cost')], ['abc', 'adef']); assert.equal(pageList('cost', [], fills)[0].type, 'fuel');
});
test('走行距離のない整備は、前後の記録の間を日数で按分して推測する', () => {
  const f = [{ id: 'a', date: '2026-01-01', odo: 1000 }, { id: 'b', date: '2026-01-11', odo: 2004 }], x = (date, o) => ({ id: 'x', type: 'wash', date, odo: null, ...o }), g = (y, s = [], l = f) => guessOdo(y, s, l)?.odo ?? null;
  assert.equal(g(x('2026-01-06')), 1500); assert.equal(g(x('2026-01-11')), 2004); assert.equal(g(x('2026-01-06'), [{ id: 's', date: '2026-01-05', odo: 1100 }]), 1250);
  // 前後がそろわない、実際の値がある、整備ではない、自分自身
  assert.deepEqual([g(x('2025-12-31')), g(x('2026-01-12')), g(x('2026-01-06', { odo: 1234 })), g(x('2026-01-06', { type: 'goods' })), g(x('2026-01-06'), [], [])], [null, null, null, null, null]); assert.equal(g(x('2026-01-06'), [x('2026-01-06', { odo: 9 })]), 1500);
  // 丸めても前後の外に出ない。書き間違いの大きい値は、前の日の推測に使わず、後の日は推測しない
  assert.equal(g(x('2026-01-02'), [], [{ date: '2026-01-01', odo: 1006 }, { date: '2026-01-03', odo: 1008 }]), 1008);
  const bad = [...f, { id: 'c', date: '2026-01-04', odo: 99999 }]; assert.equal(g(x('2026-01-03'), [], bad), 1200); assert.equal(g(x('2026-01-06'), [], bad), null);
});
test('前回の交換からの走行距離。推測を使った差には印を付け、分からない差は出さない', () => {
  const x = (id, date, odo, type = 'oil') => ({ id, type, date, odo }), f = [{ id: 'f', date: '2026-01-01', odo: 1000 }, { id: 'g', date: '2026-03-01', odo: 5003 }], a = x('a', '2026-01-01', 1000), b = x('b', '2026-02-01', 3005), t = x('t', '2026-01-20', 2000, 'tire');
  assert.deepEqual(sinceLast('oil', b, [a, b, t], f), { km: 2005, about: false, date: '2026-01-01', gap: 0 }); assert.equal(sinceLast('oil', a, [a, b, t], f), null); assert.equal(sinceLast('tire', t, [a, b, t], f), null); assert.equal(sinceLast('oil', x('w', '2026-02-01', 1, 'wash'), [x('v', '2026-01-01', 1, 'wash')], f), null);
  assert.deepEqual(sinceNow('oil', [a, b, t], f), { km: 1998, about: false, date: '2026-02-01', at: '2026-03-01', gap: 0 }); assert.equal(sinceNow('tire', [a, b], f), null); assert.deepEqual(sinceNow('oil', [a, b], []), { km: null, about: false, date: '2026-02-01', at: '', gap: 0 });
  const c = x('c', '2026-02-01', null); const l = sinceLast('oil', c, [a, c], f); assert.equal(l.about, true); assert.equal(l.km, 2100); assert.equal(sinceNow('oil', [a, c], f).about, true);
  // 前の交換の距離が不明なら、さらに前とは比べない。同じ日の記録どうしは比べない
  const o = x('o', '2025-12-01', null), z = x('z', '2025-11-01', 500); assert.equal(sinceLast('oil', a, [z, o, a], [f[0], f[1]]).about, true); assert.equal(sinceLast('oil', a, [o, a], f).km, null); assert.equal(sinceLast('oil', x('a2', '2026-01-01', 1000), [a], f), null);
});
test('オイルフィルターの交換は、していない・未記入を区別し、交換した記録どうしの距離を出す', () => {
  const x = (id, date, odo, filter) => ({ id, type: 'oil', date, odo, filter }), a = x('a', '2026-01-01', 1000, true), b = x('b', '2026-02-01', 3000, false), c = x('c', '2026-03-01', 5000), d = x('d', '2026-04-01', 7000, true), now = [{ date: '2026-05-01', odo: 8000 }];
  assert.deepEqual(sinceLast('filter', d, [a, b, d], now), { km: 6000, about: false, date: '2026-01-01', gap: 0 }); assert.equal(sinceLast('filter', d, [a, b, c, d], now).gap, 1); assert.equal(sinceLast('filter', b, [a, b], now), null); assert.equal(sinceLast('oil', d, [a, b, c, d], now).km, 2000);
  assert.deepEqual([sinceNow('filter', [a, b, c], now).km, sinceNow('filter', [a, b, c], now).gap, sinceNow('filter', [b, c], now)], [7000, 1, null]);
  // 選ばなければ何も書かない。オイル交換のほかには残さない。書き出しは版7になる
  assert.equal('filter' in p({}).data, false); assert.deepEqual([p({ filter: true }).data.filter, p({ filter: false }).data.filter, 'filter' in p({ filter: true, type: 'tire' }).data], [true, false, false]);
  const t = packRecords([v, { ...s(), data: p({ filter: false }).data }]); assert.equal(JSON.parse(t).version, 7); assert.equal(unpackRecords(t).records[1].data.filter, false); assert.throws(() => unpackRecords(packRecords([v, s({ filter: true })]))); assert.throws(() => unpackRecords(packRecords([v, { ...s(), data: { ...p({}).data, filter: 1 } }])));
});
test('種類ごとの合計は、ガソリンも含めて多い順に出し、金額のない記録は件数だけ数える', () => {
  const x = (type, yen, date = '2026-05-01', o) => ({ id: type, vehicleId: 'v', type, yen, date, ...o }), l = [x('wash', 700), x('wash', 800, '2025-05-01'), x('wash', null), x('inspect', 90000), x('check12', 15000), x('license', 3000, '2026-05-01', { vehicleId: '' }), x('tire', null)], f = [{ date: '2026-05-02', yen: 5000 }, { date: '2026-05-03', yen: 0 }];
  assert.deepEqual(totals(l, f).map((o) => [o.type, o.yen, o.n, o.none, o.shared]), [['inspect', 105000, 2, 0, 0], ['fuel', 5000, 1, 1, 0], ['license', 3000, 1, 0, 1], ['wash', 1500, 2, 1, 0], ['tire', 0, 0, 1, 0]]); assert.equal(totals(l, f, '2025').length, 1); assert.deepEqual(totals([], []), []);
});
test('税金は、日付と金額だけで記録でき、書き出しは版9になる', () => { const { data, err } = p({ type: 'cartax', yen: '30500', km: '5' }); assert.deepEqual([err, data.odo, data.yen], ['', null, 30500]); const t = packRecords([v, { ...s(), data }]); assert.equal(JSON.parse(t).version, 9); assert.equal(unpackRecords(t).records.length, 2); assert.match(p({ type: 'cartax', vehicleId: '' }).err, /乗り物/); });
test('本体代の記録は、書き出しが版10になる', () => { const { data, err } = p({ type: 'body', yen: '1500000', km: '5' }); assert.deepEqual([err, data.odo], ['', null]); const t = packRecords([v, { ...s(), data }]); assert.equal(JSON.parse(t).version, 10); assert.equal(unpackRecords(t).records.length, 2); });
test('どの税金かを持てる。前の版の自動車税はそのまま読め、ほかの種類には残さない', () => {
  const pk = (data) => packRecords([v, { ...s(), data }]), old = p({ type: 'cartax', yen: '30500' }).data; assert.equal('levy' in old, false); assert.equal(JSON.parse(pk(old)).version, 9); assert.deepEqual(unpackRecords(pk(old)).records[1].data, old);
  const d = p({ type: 'cartax', yen: '24600', levy: 'weight' }).data; assert.equal(d.levy, 'weight'); assert.equal(JSON.parse(pk(d)).version, 11); assert.equal(unpackRecords(pk(d)).records[1].data.levy, 'weight'); assert.equal('levy' in p({ type: 'wash', levy: 'car' }).data, false); assert.equal('levy' in p({ type: 'cartax', levy: 'toString' }).data, false);
  assert.throws(() => unpackRecords(pk({ ...d, levy: 'x' }))); assert.throws(() => unpackRecords(pk({ ...d, type: 'wash' })));
});
test('車検の費用に入れた重量税と、税金の重量税が近くにあれば知らせる', () => {
  const i = { id: 'i', type: 'inspect', date: '2026-01-20', tax: 24600, yen: 90000 }, w = { id: 'w', type: 'cartax', levy: 'weight', date: '2026-02-05', yen: 24600 };
  assert.match(p({ type: 'cartax', levy: 'weight', yen: '24600' }, [i]).warn[0], /二重/); assert.deepEqual(p({ type: 'cartax', levy: 'car', yen: '24600' }, [i]).warn, []); assert.deepEqual(p({ type: 'cartax', levy: 'weight', yen: '1' }, [{ ...i, date: '2025-01-20' }]).warn, []); assert.match(p({ type: 'inspect', tax: '24600' }, [w]).warn[0], /二重/); assert.deepEqual(p({ type: 'inspect', yen: '5' }, [w]).warn, []);
});
test('車検で払った法定費用は、見せるときだけ税金と保険に分ける。合わせると元の金額になる', () => {
  const i = { id: 'i', vehicleId: 'v', type: 'inspect', date: '2026-01-20', title: '', yen: 90000, insurance: 17650, tax: 24600, stamp: 2300, parts: null, labor: 40000 }, l = splitLegal([i]);
  assert.deepEqual(l.map((x) => [x.type, x.levy, x.yen, x.tax]), [['insure', undefined, 17650, null], ['cartax', 'stamp', 2300, null], ['cartax', 'weight', 24600, null], ['inspect', undefined, 45450, null]]); assert.equal(rest(l[3]), 5450); assert.equal(i.yen, 90000); assert.deepEqual(splitLegal(l), l);
  assert.deepEqual(totals([i], []).map((o) => [o.type, o.yen]), [['inspect', 45450], ['cartax', 26900], ['insure', 17650]]); assert.equal(pageList('cost', [i], []).length, 4); assert.equal(pageList('fix', [i], []).length, 1);
  // 合計だけの記録は推測で分けない。内訳が合計より多い記録も、そのまま
  for (const x of [{ ...i, tax: null, stamp: null, insurance: null }, { ...i, yen: 1000 }, { ...i, tax: 0, stamp: null, insurance: null }]) assert.deepEqual(splitLegal([x]), [x]);
});
test('一緒にした整備は、日付・距離・お店をそろえて、別々の記録にする', () => {
  const f = form({ type: 'inspect', km: '12000', place: '店', items: [{ type: 'oil', title: '5W-30', yen: '5000', filter: true }, { type: 'parts', title: 'ワイパー', yen: '' }, { type: '', title: '', yen: '' }] }), { list, err } = parseItems(f, [], [], '2026-12-31');
  assert.equal(err, ''); assert.deepEqual(list.map((d) => [d.type, d.title, d.yen, d.odo, d.date, d.place, d.filter]), [['oil', '5W-30', 5000, 12000, '2026-02-01', '店', true], ['parts', 'ワイパー', null, 12000, '2026-02-01', '店', undefined]]);
  assert.match(parseItems({ ...f, items: [{ type: '', title: 'x', yen: '' }] }, [], [], '2026-12-31').err, /種類/); assert.match(parseItems({ ...f, items: [{ type: 'oil', title: '', yen: '1.2.3' }] }, [], [], '2026-12-31').err, /金額/); assert.deepEqual(parseItems(form({}), [], [], '2026-12-31').list, []);
  const t = packRecords([v, { ...s(), data: { ...list[0], visit: 'a' } }]); assert.equal(JSON.parse(t).version, 11); assert.equal(unpackRecords(t).records[1].data.visit, 'a'); assert.equal(p({ visit: 'a' }).data.visit, 'a'); assert.throws(() => unpackRecords(packRecords([v, s({ visit: '' })])));
});
test('修理は、お店に依頼か自分で作業かと、部品代と工賃を持てる。書き出しは版11になる', () => {
  const d = p({ type: 'repair', title: 'バンパー', parts: '3000', labor: '8000' }).data; assert.deepEqual([d.by, d.yen, d.parts, d.labor], ['shop', 11000, 3000, 8000]); assert.equal(p({ type: 'repair', by: 'self' }).data.by, 'self'); assert.equal(pageList('fix', [{ id: 'a', ...d }], []).length, 1); const t = packRecords([v, { ...s(), data: d }]); assert.equal(JSON.parse(t).version, 11); assert.equal(unpackRecords(t).records.length, 2);
});
