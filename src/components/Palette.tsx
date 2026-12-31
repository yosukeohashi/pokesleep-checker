import { RankBadge, useDialog } from './ui.tsx';
// さがす（⌘K / Ctrl+K）：ページ・保存した個体・ポケモン・よく使う操作に、すぐ飛べる
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { M, toKatakana } from '../lib/master.ts';
import { RANK_COLOR } from '../lib/engine.ts';
import { useStore, setState, setCk, go, toast, update, getState } from '../lib/store.ts';
import { syncNow, cloudReady } from '../lib/cloud.ts';
import { pokemonPatch } from '../pages/Checker.tsx';
import { PokeAvatar } from './icons.tsx';

interface Item { key: string; group: string; label: string; sub?: string; icon?: ReactNode; words: string; run: () => void }

export default function Palette({ pages, onClose }: { pages: [string, string][]; onClose: () => void }) {
  const records = useStore(s => s.records);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { input.current?.focus(); }, []);

  const all = useMemo<Item[]>(() => {
    const out: Item[] = [];
    pages.forEach(([k, l]) => out.push({ key: 'p:' + k, group: 'ページ', label: l, words: l + k, run: () => go(k) }));
    out.push({ key: 'a:judge', group: '操作', label: '個体を判定する', sub: '個体値の画面へ', words: 'はんてい判定チェック', run: () => go('checker') });
    if (cloudReady()) out.push({ key: 'a:sync', group: '操作', label: '今すぐ同期', words: 'どうき同期sync', run: () => { void syncNow().then(r => toast(r.ok ? '同期しました' : r.error)); } });
    out.push({ key: 'a:theme', group: '操作', label: '配色を切りかえる', sub: 'ライト／ダーク／自動', words: 'ダークライトテーマ配色', run: () => { const t = getState().settings.theme; update('settings', { theme: t === 'auto' ? 'dark' : t === 'dark' ? 'light' : 'auto' }); } });
    records.forEach(r => out.push({
      key: 'r:' + r.id, group: '保存した個体', label: r.pokemon + (r.memo ? '｜' + r.memo : ''), sub: `${r.rank}・${r.total === '' ? r.main : r.total}点・${r.nature}`,
      icon: <span className="pal-rank"><RankBadge rank={r.rank} size="sm" /></span>,
      words: [r.pokemon, r.memo, r.nature, (r.tags || []).join(' '), r.rank, r.inputName].join(' '), run: () => setState({ dash: r.id })
    }));
    M.pokemon.filter(p => p.ev).forEach(p => out.push({
      key: 'k:' + p.name, group: 'ポケモンを判定', label: p.name, sub: 'この名前で個体値の入力をはじめる', icon: <PokeAvatar p={p} size={22} />, words: p.name,
      run: () => { setCk(pokemonPatch(p.name)); setState({ judged: null }); go('checker'); }
    }));
    return out;
  }, [pages, records]);

  const shown = useMemo(() => {
    const kq = toKatakana(q.trim()).toLowerCase();
    if (!kq) return all.filter(i => i.group === 'ページ' || i.group === '操作' || (i.group === '保存した個体' && all.indexOf(i) < 40)).slice(0, 24);
    const hit = all.filter(i => toKatakana(i.words + ' ' + i.label).toLowerCase().includes(kq));
    // 名前が先頭から合うものを上に
    return hit.sort((a, b) => Number(!toKatakana(a.label).startsWith(kq)) - Number(!toKatakana(b.label).startsWith(kq))).slice(0, 40);
  }, [q, all]);

  const pick = (i: Item | undefined) => { if (!i) return; onClose(); i.run(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel(v => Math.min(shown.length - 1, v + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(v => Math.max(0, v - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(shown[sel]); }
  };
  const box = useRef<HTMLDivElement>(null);
  useDialog(box, onClose);
  useEffect(() => { list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  let lastGroup = '';
  return (
    <div className="pal-bg" onClick={onClose}>
      <div className="pal" role="dialog" aria-modal="true" aria-label="さがす" ref={box} onClick={e => e.stopPropagation()}>
        <div className="pal-in">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
          <input ref={input} value={q} onChange={e => { setQ(e.target.value); setSel(0); }} onKeyDown={onKey} placeholder="ポケモン・保存した個体・ページをさがす" aria-label="さがす"
            role="combobox" aria-expanded="true" aria-controls="pal-list" aria-autocomplete="list" aria-activedescendant={shown[sel] ? 'pal-o' + sel : undefined} />
          <kbd>esc</kbd>
        </div>
        <div className="pal-list" ref={list} role="listbox" id="pal-list" aria-label="さがした結果">
          {shown.length === 0 && <p className="muted pal-none">見つかりませんでした</p>}
          {shown.map((i, n) => {
            const head = i.group !== lastGroup ? <div className="pal-g" key={'g' + i.key}>{i.group}</div> : null;
            lastGroup = i.group;
            return [head, (
              <button type="button" role="option" id={'pal-o' + n} tabIndex={-1} aria-selected={n === sel} key={i.key} className={n === sel ? 'on' : ''} onMouseEnter={() => setSel(n)} onClick={() => pick(i)}>
                <span className="pal-ic">{i.icon || '›'}</span>
                <span className="pal-t"><b>{i.label}</b>{i.sub && <small>{i.sub}</small>}</span>
              </button>
            )];
          })}
        </div>
        <div className="pal-foot"><span>↑↓ でえらぶ・Enter で開く</span><span>⌘K / Ctrl+K でいつでも</span></div>
      </div>
    </div>
  );
}
