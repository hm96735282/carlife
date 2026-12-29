// SVGのグラフ。どれも1系列・1軸で、触れると値が出る
const n0 = (v) => Math.round(v).toLocaleString('ja-JP');
const step = (v) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 5, 10].map((x) => x * p).find((x) => x >= v); };
export function chart(el, data, { type, unit, avg, digits = 1 }) {
  const W = el.clientWidth, H = el.clientHeight, L = 46, R = type === 'col' ? 8 : 50, T = 22, B = 24;
  if (!data.length) { el.innerHTML = `<text x="${W / 2}" y="${H / 2}" class="tick" text-anchor="middle">この期間には表示できる記録がありません</text>`; return; }
  const v = data.map((d) => d.v), hi = Math.max(...v), lo = type === 'col' ? 0 : Math.min(...v), s = step(Math.max((hi - lo) / 3, digits ? 0.5 : 1)), a = Math.floor(lo / s) * s, b = Math.max(Math.ceil(hi / s) * s, a + s);
  const y = (x) => T + (1 - (x - a) / (b - a)) * (H - T - B), bw = (W - L - R) / data.length;
  const x = (i) => (type === 'col' ? L + bw * (i + 0.5) : data.length < 2 ? (L + W - R) / 2 : L + 8 + ((W - L - R - 8) * i) / (data.length - 1));
  let o = '';
  for (let t = a; t <= b + s / 9; t += s) o += `<line x1="${L}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${L - 8}" y="${y(t) + 4}" class="tick" text-anchor="end">${s < 1 ? t.toFixed(1) : n0(t)}</text>`;
  const every = Math.ceil(data.length / Math.max(2, Math.floor((W - L) / 52)));
  data.forEach((d, i) => { if ((data.length - 1 - i) % every === 0) o += `<text x="${x(i)}" y="${H - 5}" class="tick" text-anchor="middle">${d.l}</text>`; });
  if (type === 'col') { const w = Math.max(1, Math.min(28, bw * 0.72)); data.forEach((d, i) => { const h = y(0) - y(d.v), r = Math.min(4, h, w / 2); if (h > 0) o += `<path class="col" ${d.part ? 'opacity=".45"' : ''} d="M${x(i) - w / 2} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>`; }); }
  else {
    if (avg) o += `<line x1="${L}" x2="${W}" y1="${y(avg)}" y2="${y(avg)}" class="avg"/>`;
    o += `<path class="ln" d="${data.map((d, i) => `${i ? 'L' : 'M'}${x(i)} ${y(d.v)}`).join('')}"/>` + data.map((d, i) => `<circle class="dot"${(W - L - R) / data.length < 11 ? ' style="stroke:none"' : ''} cx="${x(i)}" cy="${y(d.v)}" r="${(W - L - R) / data.length < 11 ? 2 : 4.5}"/>`).join('');
    const k = data.length - 1; o += `<text class="lab" x="${x(k) + 9}" y="${y(data[k].v) + 4.5}">${data[k].v.toFixed(digits)}</text>`;
  }
  el.innerHTML = o;
  el.onpointermove = el.onpointerdown = (e) => {
    const px = e.clientX - el.getBoundingClientRect().left; let i = 0;
    data.forEach((_, j) => { if (Math.abs(x(j) - px) < Math.abs(x(i) - px)) i = j; });
    const t = document.querySelector('#tip'), box = el.getBoundingClientRect(); t.textContent = `${data[i].t}\n${digits ? data[i].v.toFixed(digits) : n0(data[i].v)} ${unit}`; t.classList.add('on');
    t.style.left = `${Math.max(8, Math.min(innerWidth - t.offsetWidth - 8, box.left + x(i) - t.offsetWidth / 2))}px`; t.style.top = `${Math.max(8, box.top + y(data[i].v) - t.offsetHeight - 14)}px`;
  };
  el.onpointerleave = () => document.querySelector('#tip').classList.remove('on');
}
