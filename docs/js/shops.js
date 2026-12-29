// 家計簿アプリのファイルから、店名のない給油記録に合う支出を探す。画面や保存に依存しない。
// ファイルから取り出すのは、支出の日付・金額・店名と、ガソリンのカテゴリかどうかだけ
const FUEL = /ガソリン|給油|軽油|燃料|ハイオク|レギュラー/;
const okDay = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s));

export function readBook(text) {
  let j = null;
  try {
    j = JSON.parse(text);
  } catch {
    // 下の確認で知らせる
  }
  if (j?.app === 'carlife') throw new Error('これは給油記録アプリのファイルです。家計簿アプリで書き出したファイルを選んでください');
  if (j?.app !== 'kakeibo' || !Array.isArray(j.records)) throw new Error('家計簿アプリで書き出したファイルではありません');
  const live = j.records.filter((r) => r && !r.deleted && r.data && typeof r.data === 'object');
  // カテゴリ。今の形（1つずつのタグ）と、以前の形（大カテゴリの中に入れ子）の両方を読む。into は、まとめた先のカテゴリ
  const tags = new Map();
  for (const { id, kind, data: d } of live) {
    if (kind === 'tag') tags.set(id, { name: String(d.name || ''), parent: d.into || d.parent });
    if (kind !== 'category') continue;
    tags.set(id, { name: String(d.name || '') });
    for (const g of d.genres || []) {
      tags.set(g.id, { name: String(g.name || ''), parent: id });
      for (const x of g.subs || []) tags.set(x.id, { name: String(x.name || ''), parent: g.id });
    }
  }
  const chain = (id) => {
    const out = [];
    for (let t = tags.get(id); t && out.length < 9; t = tags.get(t.parent)) out.push(t.name);
    return out;
  };
  const list = [];
  for (const { kind, data: d } of live) {
    if (kind !== 'tx' || (d.type && d.type !== 'payment') || !okDay(d.date) || !(d.amount > 0)) continue;
    const place = typeof d.place === 'string' ? d.place.trim().slice(0, 200) : '';
    if (!place) continue;
    const names = [...(Array.isArray(d.tags) ? d.tags : []), d.categoryId, d.genreId, d.subId].map(chain),
      fuel = names.some((c) => c.some((n) => FUEL.test(n))),
      own = names.map((c) => c[0]);
    list.push({ date: d.date, amount: d.amount, place, fuel, type: !fuel ? '' : own.includes('バイク') ? (own.includes('車') ? '' : 'bike') : own.includes('車') ? 'car' : '' });
  }
  return list;
}

// fills は店名のない給油記録（type は乗り物の種類）。候補を確かな順に並べ、日付と金額が同じ店が1つに決まるときだけ pick に入れる
export function findShops(fills, book) {
  const byDay = new Map();
  book.forEach((b) => byDay.set(b.date, [...(byDay.get(b.date) || []), b]));
  return fills.map((f) => {
    const t = Date.parse(f.date),
      found = [];
    for (let i = -7; i <= 7; i++)
      for (const b of byDay.get(new Date(t + i * 864e5).toISOString().slice(0, 10)) || []) {
        const same = f.yen > 0 && b.amount === f.yen;
        // 同じ日で同じ金額なら、どの支出でも。日付か金額が違うときは、ガソリンの支出だけを候補にする
        if (i === 0 ? !same && !b.fuel : !same || !b.fuel) continue;
        const other = !!b.type && !!f.type && b.type !== f.type,
          notes = [];
        if (i) notes.push(`家計簿では${Math.abs(i)}日${i > 0 ? 'あと' : '前'}`);
        if (!same) notes.push(f.yen ? `家計簿では${b.amount.toLocaleString('ja-JP')}円` : `${b.amount.toLocaleString('ja-JP')}円`);
        if (!b.fuel) notes.push('ガソリン以外の支出');
        if (other) notes.push(`${b.type === 'bike' ? 'バイク' : '車'}のガソリン`);
        found.push({ place: b.place, notes, rank: (same ? 0 : 20) + Math.abs(i) + (b.fuel ? 0 : 10) + (other ? 10 : 0) });
      }
    found.sort((a, b) => a.rank - b.rank);
    const options = found.filter((x, i) => found.findIndex((y) => y.place === x.place) === i),
      sure = options.filter((x) => x.rank === 0);
    return { fill: f, options, pick: sure.length === 1 ? sure[0].place : '' };
  });
}
