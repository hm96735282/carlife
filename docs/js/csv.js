// 給油記録のCSVの読み取りと、取り込む前の確認。画面や保存に依存しない
import { economy } from './fuel.js';

// 見出し。単位のかっこ、空白、全角と半角の違いは無視する
const NAMES = {
  date: ['日付', '給油日'],
  odo: ['オドメーター', '総走行距離', 'odo'],
  dist: ['走行距離', '区間距離'],
  litres: ['給油量'],
  yen: ['給油金額', '金額'],
  unit: ['単価', 'ガソリン単価'],
  eco: ['燃費'],
};
export const HEADER = '日付,オドメーター(km),走行距離(km),給油量(L),給油金額(円),単価(円/L),燃費(km/L)';
const plain = (s) => s.normalize('NFKC').replace(/\(.*?\)|\[.*?\]|\s/g, '').toLowerCase();

// 文字コードは、UTF-8・UTF-16・Shift_JIS（Excel）を見分ける
export function decode(buffer) {
  const b = new Uint8Array(buffer);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch {
    return new TextDecoder('shift_jis').decode(b);
  }
}
// "…" で囲んだ欄の中の、区切り・改行・"" も読む。line はファイルの行番号
function cells(text) {
  const s = text.replace(/^\uFEFF/, ''),
    head = s.split(/\r\n|\r|\n/).find((l) => plain(l).includes('日')) || '',
    sep = ['\t', ';', ','].find((c) => head.split(c).length > 2) || ',',
    out = [];
  let row = [],
    cur = '',
    quoted = false,
    line = 1,
    start = 1;
  const end = () => {
    row.push(cur);
    if (row.some((c) => c.trim())) out.push({ line: start, cells: row });
    row = [];
    cur = '';
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\n' || (c === '\r' && s[i + 1] !== '\n')) line++;
    if (quoted) {
      if (c !== '"') cur += c;
      else if (s[i + 1] === '"') {
        cur += c;
        i++;
      } else quoted = false;
    } else if (c === '"' && !cur.trim()) {
      quoted = true;
      cur = '';
    } else if (c === sep) {
      row.push(cur);
      cur = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') continue;
      end();
      start = line;
    } else cur += c;
  }
  end();
  return out;
}
export function readDate(s) {
  const t = s.normalize('NFKC').trim(),
    m = t.match(/^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?(?=$|[\sT(])/) || t.match(/^(\d{4})(\d\d)(\d\d)$/);
  if (!m) return null;
  const [y, mo, d] = m.slice(1).map(Number),
    x = new Date(Date.UTC(y, mo - 1, d));
  return y > 1900 && x.getUTCMonth() === mo - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : null;
}
// 空欄や「-」は null、読めない文字は NaN
export function readNumber(s) {
  const t = s
    .normalize('NFKC')
    .replace(/km\/l|円\/l|km|l|円|[¥\\,\s]/gi, '')
    .trim();
  if (/^[-–—ー―−]*$/.test(t)) return null;
  return /^\d+(\.\d+)?$|^\.\d+$/.test(t) ? Number(t) : NaN;
}

const LABEL = { odo: 'オドメーター', dist: '走行距離', litres: '給油量', yen: '給油金額', unit: '単価', eco: '燃費' };
const r1 = (v) => Math.round(v * 10) / 10,
  r2 = (v) => Math.round(v * 100) / 100;
export function readCsv(text, today) {
  const all = cells(text),
    col = (row, k) => row.cells.findIndex((c) => NAMES[k].includes(plain(c))),
    top = all.slice(0, 20).findIndex((r) => col(r, 'date') >= 0 && (col(r, 'litres') >= 0 || col(r, 'yen') >= 0));
  if (top < 0) throw new Error(`見出しの行が見つかりません。1行目に「${HEADER}」と書いてください`);
  const at = Object.fromEntries(Object.keys(NAMES).map((k) => [k, col(all[top], k)])),
    width = all[top].cells.length;
  if (at.odo < 0 && at.dist < 0) throw new Error('「オドメーター(km)」か「走行距離(km)」の列が必要です');
  if (at.litres < 0) throw new Error('「給油量(L)」の列が必要です');
  let rows = all.slice(top + 1).map(({ line, cells: c }) => {
    const get = (k) => (at[k] < 0 ? '' : c[at[k]] || ''),
      r = { line, date: readDate(get('date')), error: '', notes: [], text: c.join(' ').trim().slice(0, 80) };
    for (const k of Object.keys(LABEL)) {
      const v = readNumber(get(k));
      if (Number.isNaN(v)) r.error ||= `${LABEL[k]}「${get(k).trim().slice(0, 20)}」を数字として読めません`;
      r[k] = v || null; // 0は書いていないものとして扱う
    }
    const split = c.length > width && c.some((x, i) => /^\s*\d{1,3}\s*$/.test(x) && /^\s*\d{3}(\.\d+)?\s*$/.test(c[i + 1] || ''));
    if (split || c.slice(width).some((x) => x.trim())) r.error = '列が見出しより多くあります。桁区切りのカンマがある欄は "12,345" のように囲んでください';
    else if (!r.date) r.error = get('date').trim() ? `日付「${get('date').trim().slice(0, 20)}」を読めません。2026/1/31 の形で書いてください` : '日付がありません';
    else if (r.date > today) r.error = '未来の日付になっています';
    return r;
  });
  if (!rows.length) throw new Error('見出しの下に、記録がありません');
  // 新しい順のファイルは古い順に直す。日付の読めない行は、前の行の位置に置く
  const dated = rows.filter((r) => r.date);
  if (dated.length > 1 && dated[0].date > dated.at(-1).date) rows.reverse();
  let d = '';
  rows.forEach((r) => {
    d = r.date || d;
    r.sort = d;
  });
  rows = rows
    .map((r, i) => [r, i])
    .sort(([a, i], [b, j]) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : a.odo && b.odo ? a.odo - b.odo : i - j))
    .map(([r]) => r);
  rows.forEach((r) => {
    if (r.error) return;
    if (!r.litres && r.yen && r.unit) {
      r.litres = r2(r.yen / r.unit);
      r.notes.push('給油量は、金額と単価から計算しました');
    }
    if (!r.litres) r.error = '給油量がありません';
    if (!r.yen && r.unit && r.litres) r.yen = Math.round(r.unit * r.litres);
    if (!r.yen) r.notes.push('金額がないため、給油代の集計には入りません');
    else if (r.unit && Math.abs(r.yen / r.litres - r.unit) > r.unit * 0.05) r.notes.push(`単価が、金額÷給油量（${(r.yen / r.litres).toFixed(1)}円/L）と違います。金額を優先します`);
  });
  // オドメーターがない行は、となりの行と走行距離から求める
  const own = rows.map((r) => !!r.odo),
    fill = (r, v) => {
      if (r.odo || r.error || !(v > 0)) return;
      r.odo = r1(v);
      r.notes.push('オドメーターは、走行距離から計算しました');
    };
  rows.forEach((r, i) => i && rows[i - 1].odo && r.dist && fill(r, rows[i - 1].odo + r.dist));
  for (let i = rows.length - 2; i >= 0; i--) if (rows[i + 1].odo && rows[i + 1].dist) fill(rows[i], rows[i + 1].odo - rows[i + 1].dist);
  rows.forEach((r, i) => {
    if (!r.error && !r.odo) r.error = 'オドメーターがなく、前後の行からも計算できません';
    const p = rows[i - 1];
    // オドメーターの差が走行距離より大きければ、間に書いていない給油がある
    r.gap = !!p && !r.error && own[i] && own[i - 1] && !!r.dist && r.odo - p.odo - r.dist > Math.max(3, r.dist * 0.03);
  });
  // 燃費が空欄なら満タンでない給油とみなす。ただし、いちばん古い行と記録漏れの直後は、満タンでも燃費が出ない
  const hasEco = rows.some((r) => r.eco);
  let first = true;
  rows.forEach((r) => {
    if (r.error) return;
    r.guess = !!r.eco || !hasEco || first || r.gap;
    first = false;
  });
  return { rows, hasEco };
}

const near = (a, b) => Math.abs(a - b) <= 1;
// 取り込むとどうなるか。existing はその乗り物の今の記録、pick は画面で選び直した内容（行番号 → { use, full, missed }）
export function plan(rows, existing, vehicleId, pick = {}) {
  const ids = new Set(existing.map((x) => x.id)),
    seen = new Set(),
    out = [];
  let lost = false; // 直前に、取り込めない（取り込まない）給油があったか
  for (const r of rows) {
    const p = pick[r.line] || {},
      o = { ...r, notes: [...r.notes], state: 'new', use: false, id: `csv-${vehicleId}-${r.date}-${r.odo}` };
    out.push(o);
    if (r.error) {
      o.state = 'bad';
      lost = true;
      continue;
    }
    const like = existing.find((x) => (x.date === r.date && (x.litres === r2(r.litres) || (r.yen && x.yen === Math.round(r.yen)))) || (near(x.odo, r.odo) && Math.abs(Date.parse(x.date) - Date.parse(r.date)) <= 3 * 864e5));
    if (seen.has(o.id)) {
      o.state = 'twin';
      o.notes.push('同じ日・同じオドメーターの行が、CSVの中にもう1つあります');
      continue;
    }
    seen.add(o.id);
    if (ids.has(o.id) || existing.some((x) => x.date === r.date && near(x.odo, r.odo))) {
      o.state = 'have';
      lost = false;
      continue;
    }
    if (like) {
      o.state = 'maybe';
      o.notes.push(`似た記録がすでにあります（${like.date.replaceAll('-', '/')}・${Math.round(like.odo).toLocaleString('ja-JP')} km・${like.litres.toFixed(2)} L）`);
    }
    o.use = p.use ?? !like;
    o.full = p.full ?? r.guess;
    if (!o.use) {
      if (!like) lost = true;
      continue;
    }
    o.missed = p.missed ?? (r.gap || lost);
    if (r.gap) o.notes.push('オドメーターの差が走行距離より大きいため、間に記録していない給油があるとみなします');
    else if (lost) o.notes.push('直前の行を取り込まないため、この回の燃費は計算しません');
    if (!o.full && p.full === undefined) o.notes.push('燃費が空欄のため、満タンでない給油とみなします');
    lost = false;
    o.data = { vehicleId, date: r.date, odo: r1(r.odo), litres: r2(r.litres), yen: Math.round(r.yen || 0), full: o.full, missed: o.missed, place: '', memo: '' };
  }
  const used = out.filter((o) => o.data),
    calc = economy([...existing, ...used.map((o) => ({ ...o.data, id: o.id }))]),
    by = new Map(calc.map((x) => [x.id, x]));
  for (const o of used) {
    const e = by.get(o.id);
    o.kmL = e.kmL;
    if (e.wrong) o.notes.push('総走行距離が、前の記録と同じか小さくなっています');
    else if (o.kmL && o.eco && Math.abs(o.kmL - o.eco) > Math.max(0.1, o.eco * 0.01)) o.notes.push(`CSVの燃費は${o.eco.toFixed(1)} km/Lですが、計算では${o.kmL.toFixed(1)} km/Lになります`);
  }
  // 取り込む記録のすぐあとに今の記録が続くとき、間が空いていると、その回の燃費が大きくなりすぎる
  const list = used.map((o) => o.kmL).filter(Boolean).sort((a, b) => a - b),
    mid = list[list.length >> 1],
    mine = new Set(used.map((o) => o.id)),
    after = calc.filter((x, i) => mid && i && !mine.has(x.id) && mine.has(calc[i - 1].id) && x.kmL > mid * 1.6);
  return { rows: out, used, have: out.filter((o) => o.state === 'have').length, bad: out.filter((o) => o.state === 'bad').length, check: out.filter((o) => o.state !== 'have' && (o.error || o.notes.length)), after };
}
