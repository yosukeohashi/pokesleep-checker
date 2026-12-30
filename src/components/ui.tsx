// 画面の部品
import { useEffect, useRef, useState, type ReactNode } from 'react';

type Kids = { children?: ReactNode };

export const TYPE_COLOR: Record<string, string> = { berry: '#e0567a', ingredient: '#e8912d', skill: '#3b9ed8', all: '#8a5cd1' };

// fold：たたんでおけるカード（たたんだときに出す一言）。開き具合は端末に覚える
const foldOpen = (id: string) => { try { return localStorage.getItem('pks2_fold_' + id) === '1'; } catch { return false; } };
export function Card({ title, sub, actions, children, className = '', id, wide, fold }: Kids & { title?: ReactNode; sub?: ReactNode; actions?: ReactNode; className?: string; id?: string; wide?: boolean; fold?: ReactNode }) {
  const [open, setOpenRaw] = useState(() => !id || foldOpen(id));
  const ref = useRef<HTMLElement>(null);
  const setOpen = (v: boolean) => { setOpenRaw(v); if (id) try { localStorage.setItem('pks2_fold_' + id, v ? '1' : '0'); } catch { /* 保存できなくても動く */ } };
  // 進み具合のボタンなどから「開いて」と言われたら開く
  useEffect(() => {
    const el = ref.current; if (!el || fold === undefined) return;
    const h = () => setOpenRaw(true);
    el.addEventListener('unfold', h);
    return () => el.removeEventListener('unfold', h);
  }, [fold]);
  if (fold !== undefined) return (
    <section ref={ref} className={`card fold ${open ? 'is-open' : ''} ${wide ? 'wide' : ''} ${className}`} id={id}>
      <header className="card-h">
        <button type="button" className="fold-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
          <h2>{title}{sub && open && <small>{sub}</small>}</h2>
          {!open && <span className="fold-sum">{fold}</span>}
          <span className="fold-ic" aria-hidden="true">{open ? '−' : '＋'}</span>
        </button>
        {open && actions && <div className="card-act">{actions}</div>}
      </header>
      {open && children}
    </section>
  );
  return (
    <section className={`card ${wide ? 'wide' : ''} ${className}`} id={id}>
      {(title || actions) && (
        <header className="card-h">
          <h2>{title}{sub && <small>{sub}</small>}</h2>
          {actions && <div className="card-act">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

// 切りかえボタン（options：[[値, 表示], …]）
export type SegOption<T> = readonly [T, ReactNode] | readonly [T, ReactNode, string | undefined];
export function Seg<T extends string | number>({ value, options, onChange, size }: { value: T; options: readonly SegOption<T>[]; onChange: (v: T) => void; size?: string }) {
  const isOn = (v: T) => value === v;
  return (
    <div className={`seg ${size || ''}`} role="group">
      {options.map(([v, label, title]) => (
        <button type="button" key={String(v)} className={isOn(v) ? 'on' : ''} aria-pressed={isOn(v)} title={title}
          onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

export function Chip({ on, onClick, tone, children, title, disabled }: Kids & { on?: boolean; onClick?: () => void; tone?: string; title?: string; disabled?: boolean }) {
  const cls = `chip ${on ? 'on' : ''} ${tone || ''} ${onClick ? 'pick' : ''}`;
  return onClick
    ? <button type="button" className={cls} onClick={onClick} title={title} disabled={disabled} aria-pressed={!!on}>{children}</button>
    : <span className={cls} title={title}>{children}</span>;
}

export function Badge({ tone, color, children }: Kids & { tone?: string; color?: string }) {
  return <span className={`badge ${tone || ''}`} style={color ? { background: color } : undefined}>{children}</span>;
}

export function Meter({ pct, color }: { pct: number; color?: string }) {
  return <div className="meter"><span style={{ width: `${Math.max(0, Math.min(100, pct)).toFixed(1)}%`, background: color }} /></div>;
}

export interface Tile { label: ReactNode; value: ReactNode; sub?: ReactNode; big?: boolean; color?: string }
export function Tiles({ items, cols }: { items: (Tile | false | null | undefined | 0)[]; cols?: number }) {
  return (
    <div className={`tiles ${cols ? 'c' + cols : ''}`}>
      {items.filter((t): t is Tile => !!t).map((t, i) => (
        <div key={i} className={t.big ? 'big' : ''}>
          <span className="k">{t.label}</span>
          <b style={t.color ? { color: t.color } : undefined}>{t.value}</b>
          {t.sub && <span className="s">{t.sub}</span>}
        </div>
      ))}
    </div>
  );
}

export const Note = ({ children, tone }: Kids & { tone?: string }) => <p className={`note ${tone || ''}`}>{children}</p>;
export const Empty = ({ children }: Kids) => <div className="empty">{children}</div>;
export const SecTitle = ({ children, right }: Kids & { right?: ReactNode }) => <h3 className="sec-title"><span>{children}</span>{right}</h3>;

export function Switch({ checked, onChange, label, desc }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; desc?: ReactNode }) {
  return (
    <label className="switch-row">
      <span className="txt"><b>{label}</b>{desc && <small>{desc}</small>}</span>
      <span className="switch"><input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} /><span /></span>
    </label>
  );
}
export function Check({ checked, onChange, children }: Kids & { checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="check"><input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} /><span>{children}</span></label>;
}

export function Field({ label, children, hint, grow }: Kids & { label: ReactNode; hint?: ReactNode; grow?: number }) {
  return (
    <label className="field" style={grow ? { flex: grow } : undefined}>
      <span className="lbl">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

// 数値の入力（入力中は文字のまま持ち、確定した数値を onChange に渡す）
type NumBase = { value: number | '' | null | undefined; min?: number; max?: number; step?: number; placeholder?: string; width?: number; label?: string };
type NumProps = NumBase & ({ allowEmpty: true; onChange: (v: number | '') => void } | { allowEmpty?: false; onChange: (v: number) => void });
export function NumInput(props: NumProps) {
  const { value, min, max, step, placeholder, width, allowEmpty, label } = props;
  const onChange = props.onChange as (v: number | '') => void;
  const [txt, setTxt] = useState(value === '' || value === null || value === undefined ? '' : String(value));
  const last = useRef(value);
  useEffect(() => { if (value !== last.current) { last.current = value; setTxt(value === '' || value === null || value === undefined ? '' : String(value)); } }, [value]);
  return (
    <input type="number" inputMode={step && step < 1 ? 'decimal' : 'numeric'} value={txt} min={min} max={max} step={step} placeholder={placeholder} aria-label={label}
      style={width ? { width } : undefined}
      onChange={e => {
        const t = e.target.value;
        setTxt(t);
        if (t === '') { if (allowEmpty) { last.current = ''; onChange(''); } return; }
        let n = Number(t);
        if (isNaN(n)) return;
        if (min !== undefined) n = Math.max(min, n);
        if (max !== undefined) n = Math.min(max, n);
        last.current = n;
        onChange(n);
      }} />
  );
}

export function Btn({ children, onClick, kind, disabled, small, type = 'button', title }: Kids & { onClick?: () => void; kind?: string; disabled?: boolean; small?: boolean; type?: 'button' | 'submit'; title?: string }) {
  return <button type={type} className={`btn ${kind || ''} ${small ? 'sm' : ''}`} onClick={onClick} disabled={disabled} title={title}>{children}</button>;
}

export function Modal({ onClose, children, title }: Kids & { onClose: () => void; title?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal" role="dialog" aria-modal="true" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-in">
        {title && <div className="modal-h"><b>{title}</b><button type="button" className="icon-btn" onClick={onClose} aria-label="閉じる">✕</button></div>}
        {children}
      </div>
    </div>
  );
}

// コピー（使えない環境では選択だけする）
export async function copyText(text: string, el?: HTMLTextAreaElement | null) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* 次の方法へ */ }
  try {
    const ta = el || document.createElement('textarea');
    if (!el) { ta.value = text; document.body.appendChild(ta); }
    ta.focus(); ta.select();
    const ok = document.execCommand('copy');
    if (!el) ta.remove();
    return ok;
  } catch (e) { return false; }
}

// ランクのしるし：色だけでなく形でも見分けられるようにする
const RANK_SHAPE: Record<string, string> = { EX: '★', SS: '◆', S: '▲', A: '●', B: '■', C: '▼', D: '▽' };
export function RankBadge({ rank, size }: { rank: string; size?: 'sm' | 'lg' }) {
  return <span className={`rb rb-${rank} ${size ? 'rb-' + size : ''}`}><i aria-hidden="true">{RANK_SHAPE[rank] || '▽'}</i>{rank}</span>;
}
