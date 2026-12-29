// SVGのグラフ。chart は給油ごとの折れ線、periods は月や年ごとの縦棒か折れ線。どれも1軸で、触れると値が出る
const n0 = (v) => Math.round(v).toLocaleString('ja-JP');
const step = (v) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 5, 10].map((x) => x * p).find((x) => x >= v); };
// x(i) が触れた所に近い項目の、値の札を出す
const tips = (el, data, x, top, text) => {
  el.onpointermove = el.onpointerdown = (e) => {
    const px = e.clientX - el.getBoundingClientRect().left; let i = 0;
    data.forEach((_, j) => { if (Math.abs(x(j) - px) < Math.abs(x(i) - px)) i = j; });
    const t = document.querySelector('#tip'), box = el.getBoundingClientRect(); t.textContent = text(data[i]); t.classList.add('on');
    t.style.left = `${Math.max(8, Math.min(innerWidth - t.offsetWidth - 8, box.left + x(i) - t.offsetWidth / 2))}px`; t.style.top = `${Math.max(8, box.top + top(data[i]) - t.offsetHeight - 14)}px`;
  };
  el.onpointerleave = () => document.querySelector('#tip').classList.remove('on');
};
// 月や年ごとの縦棒（line なら折れ線）。左から古い順。d.old（前の年の同じ月）は、棒なら左に並べ、線なら重ねる。
// 折れ線は、値のない月で途切れさせる。縦軸は、棒なら0から、線なら変化が分かる範囲にする。
// 数値は、隣と重ならない幅があるときだけ棒の上に出す。出せないときは true を返す
export function periods(el, data, { fmt, say, line }) {
  const W = el.clientWidth, H = el.clientHeight, L = 50, T = 22, B = 40, all = data.flatMap((d) => (d.old ? [d.old, d] : [d]));
  const vs = all.filter((b) => b.v !== null).map((b) => b.v), hi = Math.max(...vs, line ? -Infinity : 1), lo = line ? Math.min(...vs) : 0, s = step(Math.max((hi - lo) / 3, line ? 0.5 : 0)), base = Math.floor(lo / s) * s, top = Math.max(base + s, Math.ceil(hi / s) * s);
  const y = (v) => T + (1 - (v - base) / (top - base)) * (H - T - B), bw = (W - L) / data.length, x = (i) => L + bw * (i + 0.5), pair = !line && data.some((d) => d.old), slot = pair ? bw / 2 : bw;
  const label = (b) => `${b.v === null ? '' : fmt(b.v)}${b.mark ? '※' : ''}`, fits = Math.max(...all.map((b) => label(b).length * 6.6 + (b.mark ? 5 : 0))) + 4 <= slot * (pair ? 0.94 : 1);
  const w = Math.max(1, Math.min(pair ? 30 : 40, slot * 0.76)), gap = pair ? (fits ? slot : w + Math.min(2, slot * 0.1)) / 2 : 0;
  let o = '';
  for (let t = base; t <= top + s / 9; t += s) o += `<line x1="${L}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${L - 8}" y="${y(t) + 4}" class="tick" text-anchor="end">${s < 1 ? t.toFixed(1) : n0(t)}</text>`;
  const every = Math.ceil(data.length / Math.max(2, Math.floor((W - L) / 46))), years = data.map((d, i) => (d.y ? i : -1)).filter((i) => i >= 0);
  data.forEach((d, i) => { if ((data.length - 1 - i) % every === 0) o += `<text x="${x(i)}" y="${H - 22}" class="tick" text-anchor="middle">${d.l}</text>`; });
  // 最初の月と1月には年も書く。近すぎるときは後の方だけ
  years.forEach((i, k) => { if (!(k + 1 < years.length && x(years[k + 1]) - x(i) < 50)) o += `<text x="${Math.min(W - 20, x(i))}" y="${H - 5}" class="tick" text-anchor="middle">${data[i].y}</text>`; });
  const bar = (b, c, cls) => {
    const h = b.v ? y(0) - y(b.v) : 0, r = Math.min(4, h, w / 2), text = fits ? label(b) : b.mark ? '※' : '';
    if (h > 0) o += `<path class="col ${cls}${b.part ? ' part' : ''}" d="M${c - w / 2} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>`;
    if (text) o += `<text class="val ${cls}" x="${c}" y="${y(0) - h - 5}" text-anchor="middle">${text}</text>`;
  };
  const trace = (pts, cls) => {
    let pen = 'M', path = '';
    pts.forEach((b, i) => { if (!b || b.v === null) pen = 'M'; else { path += `${pen}${x(i)} ${y(b.v)}`; pen = 'L'; } });
    o += `<path class="ln ${cls}" d="${path}"/>`;
    pts.forEach((b, i) => { if (b && b.v !== null) o += `<circle class="dot ${cls}${b.part ? ' part' : ''}" cx="${x(i)}" cy="${y(b.v)}" r="${b.part ? 3.5 : 4.5}"/>${fits && !cls ? `<text class="val" x="${x(i)}" y="${y(b.v) - 10}" text-anchor="middle">${label(b)}</text>` : ''}`; });
  };
  if (line) { if (data.some((d) => d.old)) trace(data.map((d) => d.old), 'old'); trace(data, ''); }
  else data.forEach((d, i) => { if (d.old) bar(d.old, x(i) - gap, 'old'); bar(d, x(i) + gap, ''); });
  el.innerHTML = o;
  tips(el, data, x, (d) => y(Math.max(d.v || base, d.old?.v || base)), say);
  return !fits;
}
export function chart(el, data, { unit, avg, digits = 1 }) {
  const W = el.clientWidth, H = el.clientHeight, L = 46, R = 50, T = 22, B = 24;
  if (!data.length) { el.innerHTML = `<text x="${W / 2}" y="${H / 2}" class="tick" text-anchor="middle">この期間には表示できる記録がありません</text>`; return; }
  const v = data.map((d) => d.v), hi = Math.max(...v), lo = Math.min(...v), s = step(Math.max((hi - lo) / 3, digits ? 0.5 : 1)), a = Math.floor(lo / s) * s, b = Math.max(Math.ceil(hi / s) * s, a + s);
  const y = (x) => T + (1 - (x - a) / (b - a)) * (H - T - B);
  const x = (i) => (data.length < 2 ? (L + W - R) / 2 : L + 8 + ((W - L - R - 8) * i) / (data.length - 1));
  let o = '';
  for (let t = a; t <= b + s / 9; t += s) o += `<line x1="${L}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${L - 8}" y="${y(t) + 4}" class="tick" text-anchor="end">${s < 1 ? t.toFixed(1) : n0(t)}</text>`;
  const every = Math.ceil(data.length / Math.max(2, Math.floor((W - L) / 52)));
  data.forEach((d, i) => { if ((data.length - 1 - i) % every === 0) o += `<text x="${x(i)}" y="${H - 5}" class="tick" text-anchor="middle">${d.l}</text>`; });
  if (avg) o += `<line x1="${L}" x2="${W}" y1="${y(avg)}" y2="${y(avg)}" class="avg"/>`;
  o += `<path class="ln" d="${data.map((d, i) => `${i ? 'L' : 'M'}${x(i)} ${y(d.v)}`).join('')}"/>` + data.map((d, i) => `<circle class="dot"${(W - L - R) / data.length < 11 ? ' style="stroke:none"' : ''} cx="${x(i)}" cy="${y(d.v)}" r="${(W - L - R) / data.length < 11 ? 2 : 4.5}"/>`).join('');
  const k = data.length - 1; o += `<text class="lab" x="${x(k) + 9}" y="${y(data[k].v) + 4.5}">${data[k].v.toFixed(digits)}</text>`;
  el.innerHTML = o;
  tips(el, data, x, (d) => y(d.v), (d) => `${d.t}\n${digits ? d.v.toFixed(digits) : n0(d.v)} ${unit}`);
}
