// グラフ（SVGで描く）
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { M, E } from '../lib/master.ts';
import { G_MAX, RANK_COLOR, fmtTop, nf } from '../lib/engine.ts';

const f = (v: number) => v.toFixed(1);
const clampG = (v: number) => Math.max(0, Math.min(G_MAX, v));

// ランク帯（下限〜上限）。EXは100〜110で表示
export interface Band { rank: string; lo: number; hi: number }
export function rankBands(): Band[] {
  const out: Band[] = [];
  let hi = G_MAX;
  M.ranks.forEach(r => { const lo = r.min < -1e8 ? 0 : Math.floor(r.min); out.push({ rank: r.rank, lo, hi }); hi = lo; });
  return out;
}

// 総合スコアのメーター
export function Gauge({ total, small }: { total: number; small?: boolean }) {
  const [angle, setAngle] = useState(0);
  useEffect(() => { const t = requestAnimationFrame(() => requestAnimationFrame(() => setAngle(clampG(total) / G_MAX * 180))); return () => cancelAnimationFrame(t); }, [total]);
  const W = small ? 220 : 260, cx = W / 2, cy = small ? 100 : 118, R = small ? 82 : 96;
  const pt = (v: number, r: number) => { const t = Math.PI * (1 - clampG(v) / G_MAX); return [cx + r * Math.cos(t), cy - r * Math.sin(t)]; };
  const cur = E.toRank(total);
  const idx = M.ranks.findIndex(r => r.rank === cur);
  const next = idx > 0 ? M.ranks[idx - 1] : null;
  const tip = cx - R + 8, back = cx - R + 34;
  return (
    <div className="gauge-wrap">
      <svg className="gauge" viewBox={`0 0 ${W} ${small ? 112 : 138}`} role="img" aria-label={`総合スコア${total}点・${cur}ランク`}>
        {rankBands().map(b => {
          const on = b.rank === cur;
          const [x0, y0] = pt(b.lo + (b.lo > 0 ? 0.6 : 0), R), [x1, y1] = pt(b.hi - (b.hi < G_MAX ? 0.6 : 0), R);
          const [tx, ty] = pt((b.lo + b.hi) / 2, R + 17);
          return (
            <g key={b.rank}>
              <path d={`M${f(x0)} ${f(y0)} A${R} ${R} 0 0 1 ${f(x1)} ${f(y1)}`} fill="none" stroke={RANK_COLOR[b.rank]} strokeWidth={on ? (small ? 16 : 20) : (small ? 11 : 14)} opacity={on ? 1 : 0.3} />
              {!small && <text x={f(tx)} y={f(ty + 4)} textAnchor="middle" fontSize="11" fontWeight={on ? 900 : 700} fill={RANK_COLOR[b.rank]}>{b.rank}</text>}
            </g>
          );
        })}
        <g className="needle" style={{ transform: `rotate(${angle}deg)`, transformOrigin: `${cx}px ${cy}px` }}>
          <polygon points={`${tip},${cy} ${back},${cy - 7} ${back},${cy + 7}`} className="fill-text" />
        </g>
        <text x={cx} y={cy - 14} textAnchor="middle" fontSize={small ? 26 : 30} fontWeight="900" fill={RANK_COLOR[cur]}>{total}</text>
        {!small && <text x={cx} y={cy + 4} textAnchor="middle" fontSize="10" className="fill-muted">点（理想個体＝100）</text>}
      </svg>
      {!small && <div className="gauge-next">{next ? <>次の<b style={{ color: RANK_COLOR[next.rank] }}>{next.rank}</b>まで あと<b>{Math.max(0.1, Math.ceil((next.min - total) * 10) / 10)}点</b></> : '最高ランクです'}</div>}
    </div>
  );
}

// ランダムな個体の総合スコアの分布
export function DistChart({ tot, curTotal, topPct }: { tot: ArrayLike<number> | null | undefined; curTotal: number; topPct: number }) {
  const n = tot ? tot.length : 0;
  if (!n) return null;
  const t = tot as ArrayLike<number>;
  const q = (p: number) => t[Math.min(n - 1, Math.max(0, Math.floor(p * n)))];
  let lo = Math.floor(Math.min(q(0.005), curTotal, 0) / 5) * 5;
  let hi = Math.ceil(Math.max(q(0.995), curTotal, 30) / 5) * 5;
  lo = Math.max(-50, lo); hi = Math.min(130, Math.max(hi, lo + 30));
  const bw = hi - lo > 80 ? 5 : 2.5, nb = Math.round((hi - lo) / bw);
  const cnt = new Array(nb).fill(0);
  for (let i = 0; i < n; i++) cnt[Math.max(0, Math.min(nb - 1, Math.floor((t[i] - lo) / bw)))]++;
  const W = 320, H = 150, x0 = 6, x1 = 314, yT = 30, yB = 112;
  const X = (v: number) => x0 + (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * (x1 - x0);
  const maxC = Math.max(...cnt);
  const bands = rankBands();
  const colorOf = (v: number) => RANK_COLOR[(bands.find(b => v >= b.lo) || bands[bands.length - 1]).rank];
  const med = q(0.5), mx = X(med), cxp = X(curTotal);
  const anchor = cxp > W * 0.7 ? 'end' : (cxp < W * 0.3 ? 'start' : 'middle');
  const tx = anchor === 'end' ? Math.min(cxp + 4, x1) : (anchor === 'start' ? Math.max(cxp - 4, x0) : cxp);
  return (
    <figure className="viz">
      <svg className="dist" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`ランダムな個体の総合スコアの分布。この個体は上位${fmtTop(topPct)}`}>
        {bands.filter(b => b.lo > lo && b.lo < hi).map(b => (
          <g key={'l' + b.rank}>
            <line x1={f(X(b.lo))} y1={yT - 4} x2={f(X(b.lo))} y2={yB} className="stroke-grid" />
            <text x={f(X(b.lo))} y={yB + 12} textAnchor="middle" fontSize="9" className="fill-muted">{b.lo}</text>
          </g>
        ))}
        {bands.map(b => {
          const l = Math.max(lo, b.lo), r = Math.min(hi, b.hi);
          if (r - l < (hi - lo) * 0.05) return null;
          return <text key={'t' + b.rank} x={f((X(l) + X(r)) / 2)} y={yB + 24} textAnchor="middle" fontSize="10" fontWeight="700" fill={RANK_COLOR[b.rank]}>{b.rank}</text>;
        })}
        {cnt.map((c, i) => {
          if (!c) return null;
          const s = lo + i * bw, bx = X(s), bwid = Math.max(1, X(s + bw) - bx - 1), bh = Math.max(1.5, c / maxC * (yB - yT));
          return <rect key={i} x={f(bx)} y={f(yB - bh)} width={f(bwid)} height={f(bh)} rx="1.5" fill={colorOf(s + bw / 2)} opacity={s + bw / 2 >= curTotal ? 0.9 : 0.22}><title>{`${s}〜${s + bw}点：${c.toLocaleString()}体`}</title></rect>;
        })}
        <line x1={x0} y1={yB} x2={x1} y2={yB} className="stroke-axis" />
        <line x1={f(mx)} y1={yT} x2={f(mx)} y2={yB} className="stroke-axis" strokeDasharray="2 3" />
        <line x1={f(cxp)} y1={yT - 8} x2={f(cxp)} y2={yB} className="stroke-text" strokeWidth="2" />
        <text x={f(tx)} y={yT - 12} textAnchor={anchor} fontSize="11" fontWeight="900" className="fill-text">この個体 上位{fmtTop(topPct)}</text>
        {Math.abs(mx - cxp) > 34 && <text x={f(mx)} y={yT + 8} textAnchor="middle" fontSize="9" className="fill-muted halo">中央値{Math.round(med)}</text>}
      </svg>
      <figcaption>同じポケモン・同じ条件で、性格とサブスキルをランダムに付けた{n.toLocaleString()}体の総合スコア。色の濃い部分がこの個体と同じかそれ以上（上位{fmtTop(topPct)}）。</figcaption>
    </figure>
  );
}

// アイテム使用前→使用後（ランク帯の上で矢印）
export function ShiftBar({ from, to }: { from: number; to: number }) {
  if (Math.abs(to - from) < 0.05) return null;
  const W = 300, x0 = 8, x1 = 292, y = 22;
  const X = (v: number) => x0 + clampG(v) / G_MAX * (x1 - x0);
  const a = X(from), b = X(to), d = b - a, rc = RANK_COLOR[E.toRank(to)];
  const dir = Math.sign(d), tip = b - dir * 7;
  return (
    <svg className="shift" viewBox={`0 0 ${W} 40`} role="img" aria-label={`総合${from}点から${to}点`}>
      {rankBands().map(bd => (
        <g key={bd.rank}>
          <rect x={f(X(bd.lo))} y={y - 4} width={f(Math.max(0, X(bd.hi) - X(bd.lo) - 1))} height="8" fill={RANK_COLOR[bd.rank]} opacity=".28" />
          {bd.hi - bd.lo >= 10 && <text x={f((X(bd.lo) + X(bd.hi)) / 2)} y={y + 16} textAnchor="middle" fontSize="8" fontWeight="700" fill={RANK_COLOR[bd.rank]}>{bd.rank}</text>}
        </g>
      ))}
      {Math.abs(d) > 9 && <>
        <line x1={f(a + dir * 5)} y1={y} x2={f(tip)} y2={y} stroke={rc} strokeWidth="3" />
        <polygon points={`${f(tip + dir)},${y - 5} ${f(tip + dir)},${y + 5} ${f(b - dir)},${y}`} fill={rc} />
      </>}
      <circle cx={f(a)} cy={y} r="5" className="fill-surface" stroke="#7a8a99" strokeWidth="2" />
      <circle cx={f(b)} cy={y} r="5.5" fill={rc} stroke="#fff" strokeWidth="1.5" />
      {Math.abs(d) > 26
        ? <><text x={f(a)} y={y - 9} textAnchor="middle" fontSize="9" className="fill-muted">{from}</text><text x={f(b)} y={y - 9} textAnchor="middle" fontSize="10" fontWeight="900" fill={rc}>{to}</text></>
        : <text x={f(Math.max(30, Math.min(W - 30, b)))} y={y - 9} textAnchor="middle" fontSize="10" fontWeight="900" fill={rc}>{from}→{to}</text>}
    </svg>
  );
}

// 基準・理想と比べた位置（右ほど良い）
export function DotRow({ label, v, n, i, fmt, lowerBetter }: { label: ReactNode; v: number; n: number; i: number; fmt: (x: number) => ReactNode; lowerBetter?: boolean }) {
  const vals = [v, n, i];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.25, Math.abs(hi) * 0.03, 1e-6);
  lo -= pad; hi += pad;
  const W = 220, x0 = 10, x1 = 210, y = 17;
  const X = (t: number) => { const r = (t - lo) / (hi - lo); return x0 + (lowerBetter ? 1 - r : r) * (x1 - x0); };
  const better = lowerBetter ? v < n : v > n;
  const col = Math.abs(v - n) < 1e-9 ? '#7a8a99' : (better ? 'var(--good)' : 'var(--bad)');
  return (
    <div className="dot-row">
      <div className="nm">{label}<b style={{ color: col }}>{fmt(v)}</b></div>
      <svg viewBox={`0 0 ${W} 34`} role="img" aria-label={`${label} ${fmt(v)}（基準${fmt(n)}・理想${fmt(i)}）`}>
        <line x1={x0} y1={y} x2={x1} y2={y} className="stroke-track" strokeWidth="6" strokeLinecap="round" />
        <line x1={f(X(n))} y1={y - 7} x2={f(X(n))} y2={y + 7} stroke="#9aa5b1" strokeWidth="2" />
        <text x={f(X(n))} y={y + 15} textAnchor="middle" fontSize="8" className="fill-muted">基準</text>
        <path d={`M${f(X(i))} ${y - 6} l5 6 l-5 6 l-5 -6z`} fill="none" stroke="#d4a017" strokeWidth="1.8" />
        <text x={f(X(i))} y={y - 9} textAnchor="middle" fontSize="8" fill="#b88a00">理想</text>
        <circle cx={f(X(v))} cy={y} r="5.5" fill={col} stroke="#fff" strokeWidth="1.5" />
      </svg>
    </div>
  );
}

// 横の積み上げ棒（parts：[{ w, color, label, cls }]）
export interface HPart { w: number; color?: string; label?: ReactNode; cls?: string; title?: string }
export function HBar({ parts }: { parts: HPart[] }) {
  return (
    <div className="hbar">
      {parts.filter(p => p.w > 0).map((p, i) => <span key={i} className={p.cls || ''} style={{ width: `${p.w.toFixed(2)}%`, background: p.color }} title={p.title}>{p.label}</span>)}
    </div>
  );
}

// ドーナツ（parts：[[名前, 値, 色]]）
export function Donut({ parts, center }: { parts: [string, number, string][]; center?: [ReactNode, ReactNode] }) {
  const sum = parts.reduce((t, x) => t + x[1], 0) || 1;
  const C = 60, r = 46, w = 16;
  let a0 = -Math.PI / 2;
  const segs = parts.map(([nm, v, col]) => {
    const a1 = a0 + v / sum * Math.PI * 2;
    const s0 = a0 + 0.025, s1 = Math.max(s0, a1 - 0.025);
    a0 = a1;
    if (v <= 0) return null;
    const large = s1 - s0 > Math.PI ? 1 : 0;
    return <path key={nm} d={`M${f(C + r * Math.cos(s0))} ${f(C + r * Math.sin(s0))} A${r} ${r} 0 ${large} 1 ${f(C + r * Math.cos(s1))} ${f(C + r * Math.sin(s1))}`} fill="none" stroke={col} strokeWidth={w}><title>{`${nm} ${nf(v)}（${Math.round(v / sum * 100)}%）`}</title></path>;
  });
  return (
    <svg viewBox="0 0 120 120" className="donut" role="img" aria-label={center ? `${center[0]} ${center[1]}` : '内訳'}>
      {segs}
      {center && <><text x="60" y="56" textAnchor="middle" fontSize="9" className="fill-muted">{center[0]}</text><text x="60" y="72" textAnchor="middle" fontSize="16" fontWeight="900" className="fill-text">{center[1]}</text></>}
    </svg>
  );
}

// レベルごとの期待値（積み上げ面＋基準の点線）
export interface GrowthRow { lv: number; b: number; i: number; s: number; n: number }
export function GrowthChart({ rows, cur }: { rows: GrowthRow[]; cur?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(340);
  const [hv, setHv] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setW(Math.max(320, Math.min(1000, Math.round(el.clientWidth || 340))));
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) ro.observe(el); else window.addEventListener('resize', measure);
    return () => { if (ro) ro.disconnect(); else window.removeEventListener('resize', measure); };
  }, []);
  const H = W > 600 ? 260 : 210, x0 = 40, x1 = W - 10, yT = 12, yB = H - 28;
  const n = rows.length;
  const max = Math.max(...rows.map(d => Math.max(d.b + d.i + d.s, d.n))) * 1.08 || 1;
  const X = (lv: number) => x0 + (lv - 1) / (n - 1) * (x1 - x0);
  const Y = (v: number) => yB - v / max * (yB - yT);
  const area = (lo: (d: GrowthRow) => number, hi: (d: GrowthRow) => number) => 'M' + rows.map(d => `${f(X(d.lv))} ${f(Y(hi(d)))}`).join(' L') + ' L' + rows.slice().reverse().map(d => `${f(X(d.lv))} ${f(Y(lo(d)))}`).join(' L') + 'Z';
  const step = Math.pow(10, Math.floor(Math.log10(max / 4)));
  const tick = [1, 2, 5, 10].map(k => k * step).find(t => max / t <= 5) || step * 10;
  const ticks = [];
  for (let v = 0; v <= max; v += tick) ticks.push(v);
  const onMove = (e: RPointerEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width * W;
    setHv(Math.max(1, Math.min(n, Math.round((px - x0) / (x1 - x0) * (n - 1) + 1))));
  };
  const d = hv ? rows[hv - 1] : null;
  return (
    <div className="growth" ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="レベルごとの1日の期待値">
        {ticks.map(v => <g key={v}><line x1={x0} x2={x1} y1={f(Y(v))} y2={f(Y(v))} className="stroke-grid" /><text x={x0 - 4} y={f(Y(v) + 3)} textAnchor="end" fontSize="9" className="fill-muted">{v >= 1000 ? (v / 1000) + 'k' : v}</text></g>)}
        {[10, 25, 30, 50, 60].map(l => <g key={l}><line x1={f(X(l))} x2={f(X(l))} y1={yT} y2={yB} className="stroke-axis" strokeDasharray="2 3" /><text x={f(X(l))} y={yB + 12} textAnchor="middle" fontSize="9" className="fill-muted">{l}</text></g>)}
        <text x={x1} y={yB + 24} textAnchor="end" fontSize="9" className="fill-muted">レベル</text>
        <path d={area(() => 0, d => d.b)} fill="var(--berry)" opacity=".85" />
        <path d={area(d => d.b, d => d.b + d.i)} fill="var(--ing)" opacity=".85" />
        <path d={area(d => d.b + d.i, d => d.b + d.i + d.s)} fill="var(--skill)" opacity=".85" />
        <path d={'M' + rows.map(d => `${f(X(d.lv))} ${f(Y(d.n))}`).join(' L')} fill="none" stroke="#7a8691" strokeWidth="2" strokeDasharray="5 4" />
        {cur && <line x1={f(X(cur))} x2={f(X(cur))} y1={yT} y2={yB} className="stroke-text" strokeWidth="2" />}
        {hv && <line x1={f(X(hv))} x2={f(X(hv))} y1={yT} y2={yB} className="stroke-text" strokeWidth="1" />}
        <rect x={x0} y={yT} width={x1 - x0} height={yB - yT} fill="transparent" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHv(null)} />
        <line x1={x0} x2={x1} y1={yB} y2={yB} className="stroke-axis" />
      </svg>
      {d && hv && (
        <div className="tip" style={{ left: `${Math.min(88, Math.max(0, X(hv) / W * 100 - 12))}%` }}>
          <b>Lv{hv}</b> 合計{nf(d.b + d.i + d.s)}<br />
          <i style={{ background: 'var(--berry)' }} />きのみ {nf(d.b)}<br />
          <i style={{ background: 'var(--ing)' }} />食材 {nf(d.i)}<br />
          <i style={{ background: 'var(--skill)' }} />スキル {nf(d.s)}<br />基準個体 {nf(d.n)}
        </div>
      )}
    </div>
  );
}

// レーダーチャート（values：基準0・理想1）
export function Radar({ axes, values }: { axes: string[]; values: number[] }) {
  const C = 150, R = 92, N = axes.length;
  const pt = (i: number, k: number) => { const t = -Math.PI / 2 + i / N * Math.PI * 2; const rr = R * (0.3 + 0.7 * k); return [C + rr * Math.cos(t), 120 + rr * Math.sin(t)]; };
  const poly = (k: number) => axes.map((_, i) => pt(i, k).map(f).join(',')).join(' ');
  return (
    <svg viewBox="0 0 300 245" className="radar" role="img" aria-label="能力のバランス">
      {[0, 0.5, 1].map(k => <polygon key={k} points={poly(k)} fill="none" stroke={k === 1 ? '#d4a017' : 'var(--line)'} strokeWidth={k === 1 ? 1.5 : 1} strokeDasharray={k === 0 ? '4 3' : undefined} />)}
      {axes.map((a, i) => { const [x, y] = pt(i, 1), [lx, ly] = pt(i, 1.32); return <g key={a}><line x1={C} y1="120" x2={f(x)} y2={f(y)} className="stroke-grid" /><text x={f(lx)} y={f(ly + 3)} textAnchor="middle" fontSize="10" fontWeight="700" className="fill-text">{a}</text></g>; })}
      <polygon points={values.map((v, i) => pt(i, Math.max(0, v)).map(f).join(',')).join(' ')} fill="rgba(91,108,255,.22)" stroke="var(--brand)" strokeWidth="2" />
      {values.map((v, i) => { const [x, y] = pt(i, Math.max(0, v)); return <circle key={i} cx={f(x)} cy={f(y)} r="4.5" fill="var(--brand)" stroke="#fff" strokeWidth="2"><title>{`${axes[i]}：${Math.round(v * 100)}`}</title></circle>; })}
    </svg>
  );
}

// 横棒の一覧（ラベル・棒・値）
export interface BarRow { label: ReactNode; v: number; text: ReactNode; color?: string; me?: boolean; onClick?: () => void }
export function BarList({ rows, max, color }: { rows: BarRow[]; max?: number; color?: string }) {
  const mx = max || Math.max(...rows.map(r => r.v), 1e-9);
  return (
    <div className="barlist">
      {rows.map((r, i) => (
        <div key={i} className={`bl ${r.me ? 'me' : ''}`} onClick={r.onClick} role={r.onClick ? 'button' : undefined} tabIndex={r.onClick ? 0 : undefined} onKeyDown={r.onClick ? (e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); r.onClick!(); } }) : undefined}>
          <span className="nm">{r.label}</span>
          <span className="tr"><span style={{ width: `${(r.v / mx * 100).toFixed(1)}%`, background: r.color || color }} /></span>
          <b>{r.text}</b>
        </div>
      ))}
    </div>
  );
}


// 厳選の記録：保存した順の総合点（点）と、それまでのベスト（線）
export interface HistPoint { n: number; v: number; rank: string; label: string; id: string }
export function HistoryChart({ pts, onPick }: { pts: HistPoint[]; onPick?: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(340);
  const [hv, setHv] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setW(Math.max(300, Math.min(1000, Math.round(el.clientWidth || 340))));
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) ro.observe(el); else window.addEventListener('resize', measure);
    return () => { if (ro) ro.disconnect(); else window.removeEventListener('resize', measure); };
  }, []);
  const n = pts.length;
  const H = 190, x0 = 30, x1 = W - 10, yT = 10, yB = H - 24;
  const lo = Math.min(0, ...pts.map(p => p.v)), hi = Math.max(100, ...pts.map(p => p.v));
  const X = (i: number) => n <= 1 ? (x0 + x1) / 2 : x0 + (i - 1) / (n - 1) * (x1 - x0);
  const Y = (v: number) => yB - (v - lo) / (hi - lo) * (yB - yT);
  let best = -Infinity;
  const bestPts = pts.map(p => { best = Math.max(best, p.v); return [X(p.n), Y(best)] as const; });
  const step = bestPts.map(([x, y], i) => (i === 0 ? `M${f(x)} ${f(y)}` : `H${f(x)} V${f(y)}`)).join(' ');
  const lines = M.ranks.filter(r => r.min > lo && r.min < hi && ['S', 'A', 'B', 'SS'].includes(r.rank));
  const onMove = (e: RPointerEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg || !n) return;
    const r = svg.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width * W;
    setHv(Math.max(1, Math.min(n, Math.round(n <= 1 ? 1 : (px - x0) / (x1 - x0) * (n - 1) + 1))));
  };
  const d = hv ? pts[hv - 1] : null;
  return (
    <div className="growth" ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`保存した${n}匹の総合点の記録`}>
        {lines.map(r => <g key={r.rank}><line x1={x0} x2={x1} y1={f(Y(r.min))} y2={f(Y(r.min))} stroke={RANK_COLOR[r.rank]} strokeDasharray="3 4" opacity=".55" /><text x={x0 - 4} y={f(Y(r.min) + 3)} textAnchor="end" fontSize="9" fontWeight="800" fill={RANK_COLOR[r.rank]}>{r.rank}</text></g>)}
        <line x1={x0} x2={x1} y1={yB} y2={yB} className="stroke-axis" />
        <text x={x0} y={yB + 14} fontSize="9" className="fill-muted">1匹目</text>
        <text x={x1} y={yB + 14} textAnchor="end" fontSize="9" className="fill-muted">{n}匹目</text>
        <path d={step} fill="none" stroke="var(--brand)" strokeWidth="2" />
        {hv && <line x1={f(X(hv))} x2={f(X(hv))} y1={yT} y2={yB} className="stroke-text" strokeWidth="1" />}
        {pts.map(p => <circle key={p.id} cx={f(X(p.n))} cy={f(Y(p.v))} r={hv === p.n ? 6 : 4.5} fill={RANK_COLOR[p.rank] || '#9aa5b1'} stroke="var(--surface)" strokeWidth="2" />)}
        <rect x={x0 - 6} y={yT} width={x1 - x0 + 12} height={yB - yT} fill="transparent" style={{ cursor: onPick ? 'pointer' : undefined }}
          onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHv(null)} onClick={() => { if (d && onPick) onPick(d.id); }} />
      </svg>
      {d && hv && (
        <div className="tip" style={{ left: `${Math.min(80, Math.max(0, X(hv) / W * 100 - 12))}%` }}>
          <b>{hv}匹目</b> {d.label}<br />総合 <b style={{ color: RANK_COLOR[d.rank] }}>{d.v}点 {d.rank}</b>
        </div>
      )}
    </div>
  );
}

// 週の記録：集めたエナジー（棒）と、記録したときの予測（横線）
export function WeekChart({ rows }: { rows: { label: string; v: number; f: number | null; rank: string }[] }) {
  const W = 340, H = 170, x0 = 8, x1 = W - 8, yT = 22, yB = H - 22;
  const max = Math.max(1, ...rows.map(r => Math.max(r.v, r.f || 0))) * 1.08;
  const n = rows.length, slot = (x1 - x0) / Math.max(n, 1), bw = Math.min(34, slot * 0.6);
  const Y = (v: number) => yB - v / max * (yB - yT);
  const short = (v: number) => v >= 1e6 ? (Math.round(v / 1e5) / 10) + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'k' : String(Math.round(v));
  return (
    <figure className="viz">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="週ごとに集めたエナジー">
        <line x1={x0} x2={x1} y1={yB} y2={yB} className="stroke-axis" />
        {rows.map((r, i) => {
          const cx = x0 + slot * (i + 0.5);
          return (
            <g key={i}>
              <rect x={f(cx - bw / 2)} y={f(Y(r.v))} width={f(bw)} height={f(yB - Y(r.v))} rx="4" fill="var(--brand)" opacity={i === n - 1 ? 1 : 0.55}><title>{`${r.label}：${Math.round(r.v).toLocaleString()}（${r.rank}）${r.f ? ` 予測${r.f.toLocaleString()}` : ''}`}</title></rect>
              {r.f !== null && <line x1={f(cx - bw / 2 - 3)} x2={f(cx + bw / 2 + 3)} y1={f(Y(r.f))} y2={f(Y(r.f))} stroke="#d4a017" strokeWidth="2.5" />}
              <text x={f(cx)} y={f(Y(r.v) - 5)} textAnchor="middle" fontSize="9" fontWeight="800" className="fill-text">{short(r.v)}</text>
              <text x={f(cx)} y={yB + 12} textAnchor="middle" fontSize="9" className="fill-muted">{r.label}</text>
            </g>
          );
        })}
      </svg>
      <figcaption>棒＝その週に集めたエナジー、黄色の線＝記録したときのチームの予測。最新の週が濃い色です。{rows.length > 0 && `最新：${rows[rows.length - 1].rank}`}</figcaption>
    </figure>
  );
}
