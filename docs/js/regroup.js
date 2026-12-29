// 家計簿アプリの「車・バイク」の分類を、このアプリの費用の分け方にそろえる。画面や保存に依存しない。
//   自賠責保険料と任意保険は「保険」、重量税・環境性能割・検査手数料（印紙代）などは「税金」に入れる
//   「車両購入」は「本体代」に改め、本体価格・手数料・利息などの小カテゴリをそろえる（BODIES）
//   「購入法定費用」「車検法定費用」は、中のものを「保険」「税金」「本体代」に移して、なくす
//   1件にまとまった車検の支出は、本人が入れた内訳（splits）どおりに、別々の支出に分ける。合計が元の金額と同じときだけ分ける
// 家計簿の記録はカテゴリのIDを持つだけなので、カテゴリを移せば、金額や日付に触れずに、これまでの記録もまとめて移る。
// カテゴリだけでは決まらない支出（このアプリで保険や税金にしたものなど）は、その支出のカテゴリだけを付け替える。
// 変えたものだけを、家計簿の「ファイルを読み込む」で合流できる形で返す
import { BODY, SPLIT, norm, parseBook, readTags } from './book.js';
import { IN_INSPECT, INSPECTS, LEGAL, levyIn } from './service.js';

// 家計簿の受け渡しファイルの、内容を確かめた版。新しい版は形が変わっているかもしれないので断る
const KNOWN = 15;
// 足す中カテゴリのID。どの端末で作っても同じになるように決めておく。形は、家計簿が同じ名前のカテゴリをまとめる対象にするもの
const NEW = { ins: 'g-ca711fe0-0000-4000-8000-000000000001', tax: 'g-ca711fe0-0000-4000-8000-000000000002', insp: 'g-ca711fe0-0000-4000-8000-000000000003', fix: 'g-ca711fe0-0000-4000-8000-000000000004', body: 'g-ca711fe0-0000-4000-8000-000000000005' };
export const MID = { ins: '保険', tax: '税金', insp: '点検・車検', fix: '整備', body: '本体代' };
const IS_MID = { ins: /^(自動車|車|車両)?の?保険料?$/, tax: /^(自動車|車)?の?税金?$/, insp: /^((法定)?点検([・、/]?車検)?|車検([・、/]?点検)?)(費用?|代|料金?)?$/, fix: /^(整備|メンテナンス)([・、/](修理|整備|メンテナンス))?(費用?|代)?$/, body: /^((車両|自動車|車|バイク)の?(購入(費用?|代金?)?|本体(代金?|価格)?)|本体代金?)$/ };
const LAW = /法定費用/;
// 本体代の小カテゴリ。old は名前を改める前のカテゴリ、item は品目からの判断に使う
export const BODIES = [
  { id: 'g-ca711fe0-0000-4000-8000-000000000011', name: '本体価格', old: /^(車両)?本体(代金?|価格)?$|^車両(代金?|価格)$/, item: /本体|車両(代|価格)/ },
  { id: 'g-ca711fe0-0000-4000-8000-000000000012', name: '手数料', old: /^((登録|車庫証明|届出)([・、/](登録|車庫証明|届出))*)の?(手数料|費用)$/, item: /登録|車庫証明|手数料/ },
  { id: 'g-ca711fe0-0000-4000-8000-000000000013', name: '届出代行料', old: /^(購入|届け?出|登録|手続き?)*の?代行(手数料|費用?|料金?)?$/, item: /代行/ },
  { id: 'g-ca711fe0-0000-4000-8000-000000000014', name: '利息', old: /^(自動車|車)?ローンの?(利息|金利)$|^金利$/, item: /利息|金利/ },
  { id: 'g-ca711fe0-0000-4000-8000-000000000015', name: 'リサイクル料金', old: /^リサイクル(料|費用?|預託金)?$/, item: /リサイクル/ },
];
const bodyName = (name) => BODIES.find((b) => key(b.name) === key(name) || b.old.test(key(name)))?.name;
// 車検の支出の分け方。mid は中カテゴリ、sub はその中の小カテゴリ。上から順に、最初に金額のあるものを元の支出に残す
export const SPLITS = {
  basic: { name: '基本料', mid: 'insp', item: '車検基本料' },
  labor: { name: '整備の工賃', mid: 'fix', sub: /工賃/, item: '車検時の整備の工賃' },
  parts: { name: '整備の部品代', mid: 'fix', sub: /部品/, item: '車検時の整備の部品代' },
  other: { name: '整備（内訳なし）', mid: 'fix', item: '車検時の整備' },
  tax: { name: '重量税', mid: 'tax', sub: /重量税/, item: '重量税' },
  stamp: { name: '検査手数料（印紙代）', mid: 'tax', sub: /印紙|検査手数料/, item: '検査手数料' },
  insurance: { name: '自賠責保険料', mid: 'ins', sub: /自賠責/, item: '自賠責保険料' },
};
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
//   cuts: 支出のID → { on: 分けるか, vals: SPLITS ごとの金額 }
export function regroup(j, services, vehicles, pick = {}, cuts = {}, now = Date.now()) {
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
    const old = under(top).find((n) => (k === 'insp' ? LAW.test(n.name) && /車検/.test(n.name) : kindOf(n.name) === k && !under(n.id).length));
    set(id, 'tag', { name: MID[k], parent: top, order: old ? (recs.get(old.id).data.order ?? 0) : place(top) });
    v = view();
    return v.path(id).at(-1);
  };

  // ---------- カテゴリを移す ----------
  // 「法定費用」の中のもの。登録・車庫証明手数料とリサイクル料金は、本体代に含める（本人の決定）。どれか決められない名前は、移さない
  const lawKind = (p) => {
    if (p.length < 3 || !LAW.test(p[1].name)) return null;
    const s = norm(p.at(-1).name),
      ks = [/自賠責|保険/.test(s) && 'ins', levyIn(s) && 'tax', /購入/.test(p[1].name) && bodyName(s) && 'body'].filter(Boolean);
    return ks.length === 1 ? ks[0] : null;
  };
  const tops = nodes().filter((p) => p.length === 1 && v.isCar(p)).map((p) => p[0].id);
  for (const top of tops) {
    // 「車両購入」と中のカテゴリの名前を改める。同じ名前がすでにあれば、そのままにする
    const old = under(top).find((n) => key(n.name) === MID.body) || midOf(top, 'body');
    if (old) {
      const rename = (n, name) => {
        if (n.name !== name) set(n.id, 'tag', { ...recs.get(n.id).data, name });
      };
      rename(old, MID.body);
      const kids = under(old.id);
      for (const b of BODIES) {
        const n = !kids.some((x) => key(x.name) === key(b.name)) && kids.find((x) => b.old.test(key(x.name)));
        if (n) rename(n, b.name);
      }
      v = view();
    }
    const moves = nodes()
      .filter((p) => p[0].id === top && p.length > 1)
      .map((p) => ({ p, n: p.at(-1), k: kindOf(p.at(-1).name) || lawKind(p), kids: under(p.at(-1).id).length, from: p.slice(1, -1).flatMap((t) => t.marks) }))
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
        name = (k === 'body' && bodyName(n.name)) || n.name,
        twin = under(to.id).find((x) => key(x.name) === key(name)),
        has = over([...to.marks, ...(twin?.marks || []), ...p[0].marks]),
        data = recs.get(n.id).data;
      // 親のカテゴリから付いていた集計タグが外れないように、このカテゴリに付けておく。まとめて消すカテゴリに付けた分も、前の記録に残る
      const marks = uniq([...from, ...n.marks]).filter((x) => !has.has(x) || (!twin && n.marks.includes(x)));
      set(n.id, 'tag', { ...data, ...(twin ? { into: [twin.id] } : { name, parent: to.id, order: place(to.id) }), ...((marks.length || data.marks) && { marks }) });
      v = view();
    }
    // 足りない小カテゴリを足す
    const body = midOf(top, 'body');
    for (const b of body ? BODIES : []) {
      if (under(body.id).some((n) => key(n.name) === key(b.name)) || recs.has(b.id)) continue;
      set(b.id, 'tag', { name: b.name, parent: body.id, order: place(body.id) });
      v = view();
    }
  }

  // ---------- 支出を選んで変える ----------
  const mine = new Map(services.flatMap((x) => (x.src || []).map((id) => [id, x]))),
    bikes = new Set(vehicles.filter((x) => x.type === 'bike').map((x) => x.id)),
    rows = [],
    list = [...first.values()].filter((r) => r.kind === 'tx' && !r.deleted && Array.isArray(r.data.tags) && (!r.data.type || r.data.type === 'payment')).map((r) => ({ id: r.id, d: r.data, was: before.catOf(r.data) })).filter((t) => t.was && before.isCar(t.was));
  // 記録に直接付けた集計タグと、前のカテゴリから付いていた「車」「車検」などは残す。前のカテゴリの「税金」「保険」は、新しいカテゴリの分に替わる
  const tagsFor = (d, to) => {
    const off = d.off || [],
      has = over(to.flatMap((n) => n.marks));
    return uniq([...to.map((n) => n.id), ...d.tags.filter((m) => before.tags.get(m)?.group), ...[...over(v.marksOf(d))].filter((m) => !has.has(m) && !off.includes(m) && !/税|保険/.test(v.tags.get(m).name))]);
  };

  // ---------- まとまった車検の支出を分ける ----------
  const splits = [],
    cutting = new Set(),
    group = [...before.tags].find(([, t]) => t.group && !t.into && !t.up && key(t.name) === '車検')?.[0],
    // ほかの記録（未払いの支払いなど）から使われている支出
    linked = (id) => j.records.some((r) => r?.id !== id && !r?.deleted && ['move', 'asset', 'income'].includes(r?.kind) && JSON.stringify(r.data).includes(JSON.stringify(id)));
  // このアプリの車検の記録から、この支出の内訳の案を作る。ほかの支出になっている法定費用は除く
  const propose = (t, x) => {
    if (!x || !INSPECTS.includes(x.type)) return { vals: {}, full: false };
    const levies = Object.fromEntries(Object.entries(IN_INSPECT).map(([l, k]) => [k, l])),
      ats = x.src.filter((id) => id !== t.id && first.has(id) && !first.get(id).deleted).map((id) => v.catOf(first.get(id).data) || []),
      found = (k) => ats.some((p) => p.some((n) => (k === 'insurance' ? /自賠責/.test(n.name) : levyIn(norm(n.name)) === levies[k]))),
      own = {},
      add = (o, k, n) => {
        if (n > 0) o[k] = (o[k] || 0) + n;
      },
      sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    for (const k of LEGAL) if (!found(k)) add(own, k, x[k]);
    add(own, 'basic', x.labor);
    add(own, 'parts', x.parts);
    // 一緒に入れた整備も足すと合うなら、そちらを使う
    const all = { ...own };
    for (const y of services.filter((s) => x.visit && s.visit === x.visit && s.id !== x.id && !s.src)) {
      add(all, 'parts', y.parts);
      add(all, 'labor', y.labor);
      add(all, 'other', (y.yen || 0) - (y.parts || 0) - (y.labor || 0));
    }
    const vals = sum(all) === t.d.amount ? all : own;
    return { vals: sum(vals) <= t.d.amount ? vals : {}, full: sum(vals) === t.d.amount };
  };
  for (const t of list) {
    const x = mine.get(t.id),
      at = v.catOf(t.d),
      words = norm(`${t.d.item || ''} ${t.d.memo || ''}`),
      isCheck = !!x && INSPECTS.includes(x.type),
      isInspect = x?.type === 'inspect' || (!isCheck && (/車検/.test(words) || before.marksOf(t.d).some((m) => key(before.tags.get(m).name) === '車検') || t.was.some((n) => /車検/.test(n.name))));
    if (!(t.d.amount > 0) || !(isCheck || isInspect || (at[1] && LAW.test(at[1].name)))) continue;
    // 種類が決まっている支出、すでに分けた支出、保険・税金・点検・車検に入っている支出は除く
    if ((x && !isCheck && x.type !== 'unsorted') || kindOf(String(t.d.item || '')) || t.id.includes(SPLIT) || [...first.keys()].some((id) => id.startsWith(t.id + SPLIT) && !first.get(id).deleted)) continue;
    if (['ins', 'tax', 'insp'].some((m) => at[1] && IS_MID[m].test(key(at[1].name)))) continue;
    const guess = propose(t, x),
      cut = cuts[t.id] || {},
      vals = cut.vals || guess.vals,
      no = t.d.due || t.d.refund || t.d.incomeId || linked(t.id) || t.id.length > 180,
      on = !no && (cut.on ?? guess.full),
      nums = Object.keys(SPLITS).map((k) => [k, Number(vals[k] || 0)]).filter(([, n]) => n !== 0),
      left = t.d.amount - nums.reduce((s, [, n]) => s + n, 0),
      ok = nums.length > 0 && left === 0 && nums.every(([, n]) => Number.isSafeInteger(n) && n > 0);
    splits.push({ id: t.id, date: t.d.date, yen: t.d.amount, title: String(t.d.item || t.d.place || ''), from: t.was.slice(1).map((n) => n.name).join(' › ') || 'カテゴリなし', vals, on, left, ok, no });
    if (!on || !ok) continue;
    cutting.add(t.id);
    const { recurringId, importId, ...rest } = t.d,
      base = isInspect && group ? { ...rest, tags: uniq([...rest.tags, group]) } : rest;
    nums.forEach(([k, amount], i) => {
      const { mid, sub, item } = SPLITS[k],
        to = ensure(at[0].id, mid),
        low = sub && under(to.id).find((n) => sub.test(norm(n.name))),
        path = [v.path(at[0].id)[0], to, ...(low ? [low] : [])],
        d = { ...base, tags: tagsFor(base, path), amount };
      // 元の支出は、金額とカテゴリだけを変えて残す。このアプリの記録との対応が切れないようにするため
      if (!i) set(t.id, 'tx', { ...d, ...(recurringId && { recurringId }), ...(importId && { importId }) });
      else set(t.id + SPLIT + k, 'tx', { ...d, item });
    });
  }

  // ---------- 支出ごとの付け替え ----------
  const names = (p) => p.slice(1).map((t) => t.name).join(' › ') || 'カテゴリなし';
  const offered = new Set(splits.map((s) => s.id));
  for (const t of list) {
    if (offered.has(t.id)) continue;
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
      body = k === 'body' && nodes().filter((p) => p[0].id === top && isBody(p.at(-1))).sort((a, b) => a.length - b.length)[0];
    if ((k === 'body' && !body) || (k === 'body' ? at.some(isBody) : at.length > 2 && isBody(at[1]))) continue;
    const use = typeof pick[t.id] === 'boolean' ? pick[t.id] : by !== 'maybe';
    let to = body;
    if (!to) {
      const mid = use ? ensure(top, k) : midOf(top, k),
        kids = mid ? under(mid.id) : [],
        text = norm(`${x && by === 'app' ? `${x.title} ${x.cat || ''} ` : ''}${item}`),
        levy = by === 'app' && k === 'tax' ? x.levy || (bikes.has(x.vehicleId) ? 'kei' : 'car') : levyIn(norm(item)),
        sub = kids.find((n) => (k === 'tax' ? levyIn(norm(n.name)) === levy : /自賠責/.test(text) ? /自賠責/.test(n.name) : /任意/.test(text) && /任意/.test(n.name)));
      to = [v.path(top)[0], mid || { name: MID[k] }, ...(sub ? [sub] : [])];
    }
    if (use) set(t.id, 'tx', { ...t.d, tags: tagsFor(t.d, to) });
    rows.push({ id: t.id, date: t.d.date, yen: t.d.amount, title: item || String(t.d.place || ''), from: names(at), to: names(to), by, use });
  }

  // ---------- 本体代の小カテゴリを選ぶ ----------
  // 中カテゴリだけが付いた支出。品目から1つに決まれば案にし、決まらなければ本人が選ぶまでそのままにする
  const bodies = [];
  for (const t of list) {
    const d = recs.get(t.id).data,
      at = v.catOf(d);
    if (at.length !== 2 || !IS_MID.body.test(key(at[1].name)) || t.id.includes(SPLIT)) continue;
    const kids = under(at[1].id).sort((a, b) => (recs.get(a.id).data.order ?? 0) - (recs.get(b.id).data.order ?? 0)),
      word = norm(`${t.d.item || ''}`),
      hits = kids.filter((n) => word && (BODIES.find((b) => b.name === n.name)?.item.test(word) || word.includes(norm(n.name)))),
      sub = pick[t.id] !== undefined && typeof pick[t.id] === 'string' ? pick[t.id] : hits.length === 1 ? hits[0].id : '',
      to = kids.find((n) => n.id === sub);
    if (to) set(t.id, 'tx', { ...d, tags: tagsFor(d, [...at, to]) });
    bodies.push({ id: t.id, date: t.d.date, yen: t.d.amount, title: String(t.d.item || t.d.place || ''), sub: to ? to.id : '', to: kids.map((n) => [n.id, n.name]) });
  }
  v = view();

  // ---------- 空になった「法定費用」をなくす ----------
  // 前からの記録に付いたIDが読めるように、消さずに「まとめた」印（into）を付ける。家計簿の画面で消したときと同じ形
  const gone = [];
  for (const top of tops)
    for (const n of under(top).filter((x) => LAW.test(x.name))) {
      const used = [...recs.values()].filter((r) => !r.deleted && Array.isArray(r.data.tags) && v.catOf(r.data)?.at(-1).id === n.id).length;
      if (under(n.id).length || used) stay.push({ why: 'law', name: n.name, n: used });
      else {
        set(n.id, 'tag', { ...recs.get(n.id).data, into: [top] });
        gone.push(n.name);
      }
    }
  v = view();

  // ---------- 変わる内容のまとめ ----------
  const groups = new Map();
  for (const t of list) {
    if (recs.get(t.id) !== first.get(t.id)) continue; // 支出ごとの付け替えは、rows と splits と bodies で1件ずつ見せる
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
    if (a !== b && !gone.includes(a) && !groups.has(`${a}\n${b}`)) groups.set(`${a}\n${b}`, { from: a, to: b, n: 0, yen: 0 });
  }
  const made = [...recs.values()].filter((r) => r.kind === 'tag' && !first.has(r.id)).map((r) => names(v.path(r.id)));
  const records = [...recs.values()].filter((r) => r !== first.get(r.id));
  return { records, groups: [...groups.values()].sort((a, b) => b.n - a.n), rows: rows.sort((a, b) => (a.date < b.date ? 1 : -1)), made, bodies: bodies.sort((a, b) => (a.date < b.date ? 1 : -1)), splits: splits.sort((a, b) => (a.date < b.date ? 1 : -1)), wrong: splits.filter((s) => s.on && !s.ok).length, gone, stay, cars: list.length };
}
// 変えたものだけのファイル。from が mac でなければ、家計簿は「未保存の変更」として扱い、変わる内容を一覧で見せる
export const packRegroup = (j, records, createdAt = Date.now()) => JSON.stringify({ app: 'kakeibo', version: j.version, from: 'carlife', createdAt, records });
