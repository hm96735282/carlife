// 家計簿アプリの「車・バイク」の分類を、このアプリの費用の分け方にそろえる。画面や保存に依存しない。
//   自賠責保険料と任意保険は「保険」、重量税・環境性能割・検査手数料（印紙代）などは「税金」に入れる
// 家計簿の記録はカテゴリのIDを持つだけなので、カテゴリを移せば、金額や日付に触れずに、これまでの記録もまとめて移る。
// カテゴリだけでは決まらない支出（このアプリで保険や税金にしたものなど）は、その支出のカテゴリだけを付け替える。
// 変えたものだけを、家計簿の「ファイルを読み込む」で合流できる形で返す
import { BODY, norm, parseBook, readTags } from './book.js';
import { COSTS, IN_INSPECT, LEGAL, levyIn } from './service.js';

// 家計簿の受け渡しファイルの、内容を確かめた版。新しい版は形が変わっているかもしれないので断る
const KNOWN = 15;
// 足す中カテゴリのID。どの端末で作っても同じになるように決めておく。形は、家計簿が同じ名前のカテゴリをまとめる対象にするもの
const NEW = { ins: 'g-ca711fe0-0000-4000-8000-000000000001', tax: 'g-ca711fe0-0000-4000-8000-000000000002' };
export const MID = { ins: '保険', tax: '税金' };
const IS_MID = { ins: /^(自動車|車|車両)?の?保険料?$/, tax: /^(自動車|車)?の?税金?$/ };
const key = (s) => norm(s).replace(/\s+/g, '').toLowerCase();
const uniq = (a) => [...new Set(a)];
// 名前の全体が保険や税金を指すときだけ、どちらかを返す。「車検（重量税込み）」のように、ほかのものを含みそうな名前は決めない
const PART = {
  ins: /^(自賠責|任意)(保険|共済)?(料|料金|代)?$/,
  tax: /^((軽?自動車)?(重量税|取得税)|軽?自動車税(種別割|環境性能割)?|環境性能割|(車検|検査)?(手数料)?印紙代?|(車検|自動車)?検査手数料)$/,
};
export const kindOf = (name) => {
  const parts = key(name).split(/[・、,/＋+&]/);
  return ['ins', 'tax'].find((k) => parts.every((p) => PART[k].test(p))) || null;
};

export function readRegroup(text) {
  const j = parseBook(text);
  if (!(j.version <= KNOWN)) throw new Error('家計簿アプリの新しい版で作られたファイルです。このアプリの対応が必要なため、更新用のファイルは作れません');
  const old = (r) => !r?.deleted && (r?.kind === 'category' || (r?.kind === 'tx' && r.data && !Array.isArray(r.data.tags) && ('categoryId' in r.data || 'genreId' in r.data)));
  if (j.records.some(old)) throw new Error('以前の形のファイルです。家計簿アプリを開いて、もう一度書き出したファイルを選んでください');
  return j;
}

// 更新の案を作る。画面で選び直すたびに、最初から作り直す
//   services: このアプリの整備と費用の記録、vehicles: 乗り物、pick: 支出のID → 付け替えるか
export function regroup(j, services, vehicles, pick = {}, now = Date.now()) {
  const recs = new Map(j.records.filter((r) => r && typeof r.id === 'string' && r.data && typeof r.data === 'object').map((r) => [r.id, r])),
    first = new Map(recs),
    view = () => readTags([...recs.values()].filter((r) => !r.deleted)),
    set = (id, kind, data) => recs.set(id, { id, kind, data, updatedAt: Math.max(now, (first.get(id)?.updatedAt || 0) + 1), deleted: false }),
    before = view(),
    stay = [];
  let v = before;
  const nodes = () => [...v.tags.keys()].filter((id) => !v.tags.get(id).group).map((id) => v.path(id)).filter((p, i, a) => p.length && a.findIndex((q) => q.at(-1).id === p.at(-1).id) === i),
    under = (id) => nodes().filter((p) => p.at(-2)?.id === id).map((p) => p.at(-1)),
    // 集計タグの、親もたどった一覧
    over = (ids) => new Set(ids.flatMap((id) => v.path(id).map((t) => t.id)));
  const midOf = (top, k) => under(top).find((n) => IS_MID[k].test(key(n.name)));
  const place = (top) => Math.max(-1, ...under(top).map((n) => recs.get(n.id).data.order ?? 0)) + 1;
  const ensure = (top, k) => {
    const has = midOf(top, k);
    if (has) return has;
    let id = NEW[k];
    // 複数の大カテゴリに作るときや、前に作って消したものが残っているときは、別のIDにする
    for (let n = 1; recs.has(id); n++) id = NEW[k].slice(0, -2) + String(n).padStart(2, '0') + NEW[k].slice(-2);
    // 「任意保険」などを中に移すときは、それがあった並び順に置く
    const old = under(top).find((n) => kindOf(n.name) === k && !under(n.id).length);
    set(id, 'tag', { name: MID[k], parent: top, order: old ? (recs.get(old.id).data.order ?? 0) : place(top) });
    v = view();
    return v.path(id).at(-1);
  };

  // ---------- カテゴリを移す ----------
  const tops = nodes().filter((p) => p.length === 1 && v.isCar(p)).map((p) => p[0].id);
  for (const top of tops) {
    const moves = nodes()
      .filter((p) => p[0].id === top && p.length > 1)
      .map((p) => ({ p, n: p.at(-1), k: kindOf(p.at(-1).name), kids: under(p.at(-1).id).length, from: p.slice(1, -1).flatMap((t) => t.marks) }))
      .filter(({ p, k }) => k && !IS_MID[k].test(key(p[1].name)))
      // 受け継いでいる集計タグ（「車検」など）の少ないものから移し、同じ名前のものは、それにまとめる。購入時の分に「車検」が付かないようにするため
      .sort((a, b) => a.from.length - b.from.length);
    for (const { p, n, k, kids, from } of moves) {
      // 家計簿のカテゴリは3段までなので、下に小カテゴリがあるものは移せない
      if (kids) {
        stay.push({ why: 'kids', name: p.slice(1).map((t) => t.name).join(' › ') });
        continue;
      }
      const to = ensure(top, k),
        twin = under(to.id).find((x) => key(x.name) === key(n.name)),
        has = over([...to.marks, ...(twin?.marks || []), ...p[0].marks]),
        data = recs.get(n.id).data;
      // 親のカテゴリから付いていた集計タグが外れないように、このカテゴリに付けておく。まとめて消すカテゴリに付けた分も、前の記録に残る
      const marks = uniq([...from, ...n.marks]).filter((x) => !has.has(x) || (!twin && n.marks.includes(x)));
      set(n.id, 'tag', { ...data, ...(twin ? { into: [twin.id] } : { parent: to.id, order: place(to.id) }), ...((marks.length || data.marks) && { marks }) });
      v = view();
    }
  }

  // ---------- 支出ごとの付け替え ----------
  const mine = new Map(services.flatMap((x) => (x.src || []).map((id) => [id, x]))),
    bikes = new Set(vehicles.filter((x) => x.type === 'bike').map((x) => x.id)),
    rows = [],
    list = [...first.values()].filter((r) => r.kind === 'tx' && !r.deleted && Array.isArray(r.data.tags) && (!r.data.type || r.data.type === 'payment')).map((r) => ({ id: r.id, d: r.data, was: before.catOf(r.data) })).filter((t) => t.was && before.isCar(t.was));
  const names = (p) => p.slice(1).map((t) => t.name).join(' › ') || 'カテゴリなし';
  for (const t of list) {
    const x = mine.get(t.id),
      at = v.catOf(t.d),
      item = String(t.d.item || ''),
      said = kindOf(item),
      hint = said || (/自賠責/.test(norm(item)) ? 'ins' : levyIn(norm(item)) ? 'tax' : null);
    let k = null,
      by = 'app';
    if (x && ['insure', 'cartax', 'body'].includes(x.type)) k = { insure: 'ins', cartax: 'tax', body: 'body' }[x.type];
    else if (hint && (!x || ['inspect', 'unsorted'].includes(x.type))) [k, by] = [hint, said ? 'item' : 'maybe'];
    if (!k) continue;
    // すでに保険か税金に入っている支出は、このアプリで別の種類にしたものだけを直す
    const now = ['ins', 'tax'].find((m) => at.slice(1).some((n) => IS_MID[m].test(key(n.name)) || kindOf(n.name) === m));
    if (now && (now === k || by !== 'app')) continue;
    const top = at[0].id,
      isBody = (n) => BODY.test(norm(n.name)),
      body = k === 'body' && nodes().filter((p) => p[0].id === top && isBody(p.at(-1))).sort((a, b) => b.length - a.length)[0];
    if (k === 'body' && (!body || at.some(isBody))) continue;
    const use = pick[t.id] ?? by !== 'maybe';
    let to = body;
    if (!to) {
      const mid = use ? ensure(top, k) : midOf(top, k),
        kids = mid ? under(mid.id) : [],
        text = norm(`${x && by === 'app' ? `${x.title} ${x.cat || ''} ` : ''}${item}`),
        levy = by === 'app' && k === 'tax' ? x.levy || (bikes.has(x.vehicleId) ? 'kei' : 'car') : levyIn(norm(item)),
        sub = kids.find((n) => (k === 'tax' ? levyIn(norm(n.name)) === levy : /自賠責/.test(text) ? /自賠責/.test(n.name) : /任意/.test(text) && /任意/.test(n.name)));
      to = [v.path(top)[0], mid || { name: MID[k] }, ...(sub ? [sub] : [])];
    }
    if (use) {
      // 記録に直接付けた集計タグと、前のカテゴリから付いていた「車」「車検」などは残す。前のカテゴリの「税金」「保険」は、新しいカテゴリの分に替わる
      const off = t.d.off || [],
        lost = [...over(v.marksOf(t.d))].filter((m) => !over(to.flatMap((n) => n.marks)).has(m) && !off.includes(m) && !/税|保険/.test(v.tags.get(m).name)),
        own = t.d.tags.filter((m) => before.tags.get(m)?.group);
      set(t.id, 'tx', { ...t.d, tags: uniq([...to.map((n) => n.id), ...own, ...lost]) });
    }
    rows.push({ id: t.id, date: t.d.date, yen: t.d.amount, title: item || String(t.d.place || ''), from: names(at), to: names(to), by, use });
  }

  // ---------- 変わる内容のまとめ ----------
  const groups = new Map();
  for (const t of list) {
    if (recs.get(t.id) !== first.get(t.id)) continue; // 支出ごとの付け替えは、rows で1件ずつ見せる
    const [a, b] = [names(t.was), names(v.catOf(t.d))];
    if (a === b) continue;
    const g = groups.get(`${a}\n${b}`) || { from: a, to: b, n: 0, yen: 0 };
    g.n++;
    g.yen += t.d.amount;
    groups.set(`${a}\n${b}`, g);
  }
  // 記録のないカテゴリの移動も見せる
  for (const id of before.tags.keys()) {
    if (before.tags.get(id).group || recs.get(id) === first.get(id)) continue;
    const [a, b] = [names(before.path(id)), names(v.path(id))];
    if (a !== b && !groups.has(`${a}\n${b}`)) groups.set(`${a}\n${b}`, { from: a, to: b, n: 0, yen: 0 });
  }
  // このアプリの車検の内訳にある法定費用のうち、家計簿では別の支出になっていないもの。1件を推測で分けず、知らせるだけにする
  const car = new Map(list.map((t) => [t.id, t]));
  for (const x of services) {
    if (x.type !== 'inspect' || !x.src?.some((id) => car.has(id))) continue;
    const ats = x.src.filter((id) => car.has(id)).map((id) => v.catOf(recs.get(id).data)),
      levies = Object.fromEntries(Object.entries(IN_INSPECT).map(([l, k]) => [k, l])),
      found = (k) => ats.some((p) => p.some((n) => (k === 'insurance' ? /自賠責/.test(n.name) : levyIn(norm(n.name)) === levies[k]))),
      miss = LEGAL.filter((k) => x[k] > 0 && !found(k));
    if (miss.length) stay.push({ why: 'one', date: x.date, yen: x.yen, parts: miss.map((k) => [COSTS[k], x[k]]) });
  }
  const records = [...recs.values()].filter((r) => r !== first.get(r.id));
  return { records, groups: [...groups.values()].sort((a, b) => b.n - a.n), rows: rows.sort((a, b) => (a.date < b.date ? 1 : -1)), stay, cars: list.length };
}
// 変えたものだけのファイル。from が mac でなければ、家計簿は「未保存の変更」として扱い、変わる内容を一覧で見せる
export const packRegroup = (j, records, createdAt = Date.now()) => JSON.stringify({ app: 'kakeibo', version: j.version, from: 'carlife', createdAt, records });
