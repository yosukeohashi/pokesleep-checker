// 画面の部品
import { useEffect, useRef, useState } from 'react';

export const TYPE_COLOR = { berry: '#e0567a', ingredient: '#e8912d', skill: '#3b9ed8', all: '#8a5cd1' };

export function Card({ title, sub, actions, children, className = '', id, wide }) {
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
export function Seg({ value, options, onChange, size, multi }) {
  const isOn = v => multi ? value.includes(v) : value === v;
  return (
    <div className={`seg ${size || ''}`} role="group">
      {options.map(([v, label, title]) => (
        <button type="button" key={String(v)} className={isOn(v) ? 'on' : ''} aria-pressed={isOn(v)} title={title}
          onClick={() => onChange(multi ? (isOn(v) ? value.filter(x => x !== v) : value.concat([v])) : v)}>{label}</button>
      ))}
    </div>
  );
}

export function Chip({ on, onClick, tone, children, title, disabled }) {
  const cls = `chip ${on ? 'on' : ''} ${tone || ''} ${onClick ? 'pick' : ''}`;
  return onClick
    ? <button type="button" className={cls} onClick={onClick} title={title} disabled={disabled} aria-pressed={!!on}>{children}</button>
    : <span className={cls} title={title}>{children}</span>;
}

export function Badge({ tone, color, children }) {
  return <span className={`badge ${tone || ''}`} style={color ? { background: color } : undefined}>{children}</span>;
}

export function Meter({ pct, color }) {
  return <div className="meter"><span style={{ width: `${Math.max(0, Math.min(100, pct)).toFixed(1)}%`, background: color }} /></div>;
}

export function Tiles({ items, cols }) {
  return (
    <div className={`tiles ${cols ? 'c' + cols : ''}`}>
      {items.filter(Boolean).map((t, i) => (
        <div key={i} className={t.big ? 'big' : ''}>
          <span className="k">{t.label}</span>
          <b style={t.color ? { color: t.color } : undefined}>{t.value}</b>
          {t.sub && <span className="s">{t.sub}</span>}
        </div>
      ))}
    </div>
  );
}

export const Note = ({ children, tone }) => <p className={`note ${tone || ''}`}>{children}</p>;
export const Empty = ({ children }) => <div className="empty">{children}</div>;
export const SecTitle = ({ children, right }) => <h3 className="sec-title"><span>{children}</span>{right}</h3>;

export function Switch({ checked, onChange, label, desc }) {
  return (
    <label className="switch-row">
      <span className="txt"><b>{label}</b>{desc && <small>{desc}</small>}</span>
      <span className="switch"><input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} /><span /></span>
    </label>
  );
}
export function Check({ checked, onChange, children }) {
  return <label className="check"><input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} /><span>{children}</span></label>;
}

export function Field({ label, children, hint, grow }) {
  return (
    <label className="field" style={grow ? { flex: grow } : undefined}>
      <span className="lbl">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

// 数値の入力（入力中は文字のまま持ち、確定した数値を onChange に渡す）
export function NumInput({ value, onChange, min, max, step, placeholder, width, allowEmpty }) {
  const [txt, setTxt] = useState(value === '' || value === null || value === undefined ? '' : String(value));
  const last = useRef(value);
  useEffect(() => { if (value !== last.current) { last.current = value; setTxt(value === '' || value === null || value === undefined ? '' : String(value)); } }, [value]);
  return (
    <input type="number" inputMode={step && step < 1 ? 'decimal' : 'numeric'} value={txt} min={min} max={max} step={step} placeholder={placeholder}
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

export function Btn({ children, onClick, kind, disabled, small, type = 'button', title }) {
  return <button type={type} className={`btn ${kind || ''} ${small ? 'sm' : ''}`} onClick={onClick} disabled={disabled} title={title}>{children}</button>;
}

export function Modal({ onClose, children, title }) {
  useEffect(() => {
    const k = e => { if (e.key === 'Escape') onClose(); };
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
export async function copyText(text, el) {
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
