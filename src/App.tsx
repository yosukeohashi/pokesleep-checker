import { useDialog } from './components/ui.tsx';
import { lazy, Suspense, useEffect, useState, type ComponentType, type ReactElement, useRef, type ReactNode } from 'react';
import { useStore, go, update } from './lib/store.ts';
import { warmJudge } from './lib/judgeClient.ts';
import Home from './pages/Home.tsx';
import Checker from './pages/Checker.tsx';
import Team from './pages/Team.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import { useT } from './lib/i18n.ts';
import { TABBAR_DEFAULT } from './lib/nav.ts';
// あまり開かないページは、開いたときに読み込む（最初の表示を速くする）
const Dex = lazy(() => import('./pages/Dex.tsx'));
const Field = lazy(() => import('./pages/Dex.tsx').then(m => ({ default: m.Field })));
const Cook = lazy(() => import('./pages/Cook.tsx'));
const Grow = lazy(() => import('./pages/Cook.tsx').then(m => ({ default: m.Grow })));
const Box = lazy(() => import('./pages/Box.tsx'));
const Dict = lazy(() => import('./pages/Dict.tsx'));
const Settings = lazy(() => import('./pages/Settings.tsx'));
const Items = lazy(() => import('./pages/Items.tsx'));
const Research = lazy(() => import('./pages/Research.tsx'));
import Dashboard from './pages/Dashboard.tsx';
import UpdateBar from './components/UpdateBar.tsx';
import Palette from './components/Palette.tsx';

// ナビのアイコン（オリジナルの線画）
const I: Record<string, ReactElement> = {
  home: <><path d="M3 11l9-7 9 7" /><path d="M5 10v10h5v-6h4v6h5V10" /></>,
  items: <><path d="M12 3c3 3 5 5.5 5 9a5 5 0 0 1-10 0c0-3.5 2-6 5-9z" /><path d="M12 13v5" /></>,
  more: <><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></>,
  checker: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3.5" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></>,
  dex: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 7h6M9 11h6M9 15h4" /></>,
  team: <><circle cx="9" cy="9" r="3" /><circle cx="17" cy="10" r="2.4" /><path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6M15 15.2c2.6-.4 4.8 1 5.4 3.8" /></>,
  cook: <><path d="M4 11h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z" /><path d="M2 11h20M9 7c0-1.5 1-1.5 1-3M14 7c0-1.5 1-1.5 1-3" /></>,
  grow: <><path d="M3 20h18" /><path d="M5 16l5-5 3 3 6-7" /><path d="M15 7h4v4" /></>,
  box: <><rect x="3" y="4" width="18" height="5" rx="1.5" /><path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4" /></>,
  field: <><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" /><path d="M9 4v14M15 6v14" /></>,
  dict: <><path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z" /><path d="M4 20a2 2 0 0 0 2 1h13v-3M9 8h6" /></>,
  research: <><circle cx="10.5" cy="10.5" r="6" /><path d="M15 15l5 5" /><path d="M8 10.5h5M10.5 8v5" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></>
};
export const PAGES: [string, string, ComponentType][] = [
  ['home', 'ホーム', Home], ['checker', '個体値', Checker], ['dex', '図鑑', Dex], ['team', 'チーム', Team], ['cook', '料理', Cook], ['grow', '育成', Grow],
  ['box', '手持ち', Box], ['items', 'アイテム', Items], ['research', 'リサーチ', Research], ['field', 'フィールド', Field], ['dict', '辞典', Dict], ['settings', '設定', Settings]
];

// スマホの下のタブに出すページ（残りは「その他」）。設定で選べる

// はじめての人向け：データが少ないあいだ、各ページの上に出す一言
const HINTS: Record<string, string> = {
  home: '判定して保存した個体のまとめが並びます。上の「まとめ／チーム／記録」で切りかえます。',
  checker: 'ポケモン・サブスキル・性格を入れて「判定する」。📷 スクショからも入力できます。',
  box: '保存した個体の一覧です。状態（育成中・控えなど）とレベルを入れると、ほかのページの提案が正確になります。',
  team: '5匹を選ぶと、1日のエナジーと1週間のカビゴン評価の予測が出ます。',
  research: '朝のリサーチで出会ったポケモンを記録すると、どこで出やすいかと、今週のおすすめのフィールドが出ます。',
  items: 'ミント・サブスキルのたね・メインスキルのたね・進化を、誰に使うと一番伸びるかを並べます。',
  dex: 'ポケモンを調べたり、強い順に並べたりできます。',
  cook: '料理の候補と、作れる料理を出します。',
  grow: 'ゆめのかけらとアメで、どこまでレベルを上げられるかを計算します。',
  field: 'フィールドごとに強いポケモンを比べます。',
  dict: 'サブスキル・性格・メインスキルの意味を調べられます。'
};

function useTheme() {
  const theme = useStore(s => s.settings.theme);
  useEffect(() => {
    const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && mq && mq.matches);
      document.documentElement.classList.toggle('dark', !!dark);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', dark ? '#12151f' : '#f4f6fb');
    };
    apply();
    if (mq && mq.addEventListener) { mq.addEventListener('change', apply); return () => mq.removeEventListener('change', apply); }
  }, [theme]);
  return theme;
}


// 開いたあと手が空いたときに、ほかのページを先に読んでおく（はじめて開くときの「読み込み中…」を出さない）
function prefetchPages() {
  const run = () => { void import('./pages/Dex.tsx'); void import('./pages/Cook.tsx'); void import('./pages/Box.tsx'); void import('./pages/Dict.tsx'); void import('./pages/Settings.tsx'); void import('./pages/Items.tsx'); void import('./pages/Research.tsx'); };
  const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void };
  if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 4000 }); else setTimeout(run, 2500);
}
export default function App() {
  useEffect(() => { prefetchPages(); warmJudge(); }, []);
  const page = useStore(s => s.page);
  const dash = useStore(s => s.dash);
  const shared = useStore(s => s.shared);
  const big = useStore(s => s.settings.big);
  const fontSize = useStore(s => s.settings.fontSize || (s.settings.big ? 'l' : 'm'));
  const tabsSet = useStore(s => s.settings.tabs);
  const hintsOff = useStore(s => s.settings.hintsOff);
  const few = useStore(s => s.records.length < 3);
  const oneHand = useStore(s => s.settings.oneHand);
  const toastMsg = useStore(s => s.toast);
  const toastAct = useStore(s => s.toastAct);
  const version = useStore(s => s.version);
  const theme = useTheme();
  const cur = PAGES.find(p => p[0] === page) || PAGES[0];
  const { t, lang } = useT();
  const [sheet, setSheet] = useState(false);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const [pal, setPal] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPal(v => !v); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const TABBAR = tabsSet && tabsSet.length ? tabsSet.filter(k => PAGES.some(p => p[0] === k)).slice(0, 4) : TABBAR_DEFAULT;
  const inTab = TABBAR.includes(page);
  const hint = few && HINTS[page] && !(hintsOff || []).includes(page) ? HINTS[page] : '';
  const goSheet = (k: string) => { setSheet(false); go(k); };
  const Page = cur[2];
  const nextTheme = ({ auto: 'dark', dark: 'light', light: 'auto' } as const)[theme];
  return (
    <div className={`app ${dash || shared ? 'dash-open' : ''} fs-${fontSize} ${oneHand ? 'onehand' : ''}`}>
      <a href="#main" className="skip" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus(); }}>本文へ</a>
      <header className="topbar">
        <div className="brand" onClick={() => go('home')} role="link" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') go('home'); }}>
          <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="var(--brand)" /><path d="M20.5 8.5a8 8 0 1 0 3 11.2 6.4 6.4 0 0 1-3-11.2z" fill="#fff" /><circle cx="22.5" cy="10" r="1.3" fill="#ffd166" /></svg>
          <span><b>{lang === 'en' ? t('ポケスリ個体値チェッカー') : <>ポケスリ<wbr />個体値チェッカー</>}</b><small>{t(cur[1])}</small></span>
        </div>
        <button type="button" className="search-btn" onClick={() => setPal(true)} aria-label={t('さがす')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg><span>{t('さがす')}</span><kbd aria-hidden="true">⌘K</kbd>
        </button>
        <button type="button" className="icon-btn" onClick={() => update('settings', { theme: nextTheme })} aria-label={`配色：${{ auto: '自動', dark: 'ダーク', light: 'ライト' }[theme]}（押すと切りかえ）`} title="配色を切りかえ">
          {theme === 'dark' ? '🌙' : theme === 'light' ? '☀️' : '🌓'}
        </button>
      </header>
      <nav className="nav" aria-label="ページ">
        <button type="button" className="search-btn in-nav" onClick={() => setPal(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg><span>{t('さがす')}</span><kbd aria-hidden="true">⌘K</kbd>
        </button>
        {PAGES.map(([k, label]) => (
          <button type="button" key={k} className={k === page ? 'on' : ''} aria-current={k === page ? 'page' : undefined} onClick={() => go(k)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{I[k]}</svg><span>{t(label)}</span>
          </button>
        ))}
      </nav>
      <main className={`main page-${page}`} key={version} id="main" tabIndex={-1}>
        <h1 className="sr-only">{t(cur[1])}｜{t('ポケスリ個体値チェッカー')}</h1>
        {hint && <div className="page-hint" role="note"><span>💡 {t(hint)}</span><button type="button" aria-label="この案内を閉じる" onClick={() => update('settings', { hintsOff: [...(hintsOff || []), page] })}>×</button></div>}
        <ErrorBoundary key={cur[0]} name={cur[0]}><Suspense fallback={<div className="page-loading"><span className="spin" />読み込み中…</div>}><Page /></Suspense></ErrorBoundary>
      </main>
      <nav className="tabbar" aria-label="ページ（スマホ）">
        {TABBAR.map(k => { const p = PAGES.find(x => x[0] === k)!; return (
          <button type="button" key={k} className={k === page ? 'on' : ''} aria-current={k === page ? 'page' : undefined} onClick={() => goSheet(k)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{I[k]}</svg><span>{t(p[1])}</span>
          </button>
        ); })}
        <button type="button" className={!inTab ? 'on' : ''} aria-expanded={sheet} onClick={() => setSheet(!sheet)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">{I.more}</svg><span>{t('その他')}</span>{!inTab && <i className="tab-dot" aria-label={`いま：${cur[1]}`} />}
        </button>
      </nav>
      {sheet && (
        <div className="sheet-bg" onClick={() => setSheet(false)}>
          <MoreSheet onClose={() => setSheet(false)}>
            {PAGES.filter(p => !TABBAR.includes(p[0])).map(([k, label]) => (
              <button type="button" key={k} className={k === page ? 'on' : ''} aria-current={k === page ? 'page' : undefined} onClick={() => goSheet(k)}>
                <svg viewBox="0 0 24 24" aria-hidden="true">{I[k]}</svg><span>{t(label)}</span>
              </button>
            ))}
          </MoreSheet>
        </div>
      )}
      <ErrorBoundary key={'d' + (dash || '') + (shared ? 's' : '')} name="dashboard">{shared ? <Dashboard shared={shared} /> : dash && <Dashboard id={dash} />}</ErrorBoundary>
      <div className="sr-only" role="status" aria-live="polite">{toastMsg || ''}</div>
      {toastMsg && <div className={`toast ${toastAct ? 'has-act' : ''}`}>{toastMsg}{toastAct && <button type="button" onClick={() => toastAct.run()}>{toastAct.label}</button>}</div>}
      <UpdateBar />
      {pal && <Palette pages={PAGES.map(p => [p[0], p[1]] as [string, string])} onClose={() => setPal(false)} />}
    </div>
  );
}

// 「その他」のページの一覧：開いたら中にフォーカス、Esc で閉じる
function MoreSheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, onClose);
  return <div className="sheet" role="dialog" aria-modal="true" aria-label="ほかのページ" ref={ref} tabIndex={-1} onClick={e => e.stopPropagation()}>{children}</div>;
}
