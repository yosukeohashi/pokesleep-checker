// ホーム（ダッシュボード）：手持ち・チーム・育成・目標・記録を1画面で見わたす。カードは並べかえ・非表示ができる
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { M, E, XT, eventOf, cookCap, sortedEvPokemon, BUILT_ADDED } from '../lib/master.ts';
import { RANK_COLOR, TYPE_SHORT, fmtTop, nf, nf1, topText } from '../lib/engine.ts';
import { useStore, setState, update, go, toast } from '../lib/store.ts';
import { syncNow, cloudReady, pendingCount } from '../lib/cloud.ts';
import { itemUses, evoGains, wantedPokemon, reachPlan, goalChance } from '../lib/insights.ts';
import { weeklyReport } from '../lib/report.ts';
import { BADGES, earnedNow } from '../lib/badges.ts';
import { buzz } from '../lib/feel.ts';
import { useT } from '../lib/i18n.ts';
import { Btn, Badge, Modal, Note, RankBadge, RecName } from '../components/ui.tsx';
import { Donut, BarList, HistoryChart, WeekChart, type HistPoint } from '../components/charts.tsx';
import { PokeAvatar, BerryIcon } from '../components/icons.tsx';
import { scoreOf } from './SavedList.tsx';
import { useTeamResult } from './Team.tsx';
import { reviewRecord } from './Checker.tsx';
import { missedSlots } from '../lib/unlock.ts';
import { FieldRecCard } from '../components/FieldRec.tsx';
import type { SavedRecord } from '../lib/types.ts';
import type { MemberResult } from '../lib/extras.ts';

const MILESTONES: [number, string][] = ([...M.levels.map((l, i): [number, string] => [l.lv, `サブスキル${i + 1}つ目`]), [30, '食材2つ目'], [60, '食材3つ目']] as [number, string][]).sort((a, b) => a[0] - b[0]);

// ホームのカード（この順番が初期の並び）
export const HOME_CARDS: [string, string][] = [
  ['history', '厳選の記録'], ['box', '手持ちのまとめ'], ['collect', '図鑑のうめ具合'], ['team', 'チームの成果'], ['reach', 'カビゴン評価の目標'],
  ['goals', '目標'], ['grow', '育成の次の一手'], ['items', 'アイテムの使い先'], ['evo', '進化させたときの伸び'],
  ['fieldrec', '今週のフィールドのおすすめ'], ['review', 'サブスキルが開いた個体'], ['cleanup', 'ボックス整理'], ['research', 'リサーチの記録'],
  ['field', '今週のフィールド向け'], ['wanted', '狙うべきポケモン'], ['weeks', '週の記録'], ['badges', '実績'], ['timeline', '手持ちの年表'], ['news', '新しく増えたポケモン'], ['recent', '最近の判定']
];
const WIDE = new Set(['history']);
// ホームを3つに分けて、1回に見るカードを少なくする
export const HOME_SECS: { id: string; name: string; cards: string[] }[] = [
  { id: 'sum', name: 'まとめ', cards: ['box', 'review', 'grow', 'items', 'evo', 'cleanup', 'goals', 'recent'] },
  { id: 'team', name: 'チーム', cards: ['team', 'fieldrec', 'reach', 'field', 'wanted', 'weeks'] },
  { id: 'log', name: '記録', cards: ['history', 'research', 'collect', 'badges', 'timeline', 'news'] }
];
const SEC_KEY = 'pks2_homeSec';

interface CardCtl { hidden: boolean; first: boolean; last: boolean; move: (d: number) => void; toggle: () => void }
function Panel({ title, sub, more, onMore, children, wide, ctl }: { title: string; sub?: string; more?: string; onMore?: () => void; children: ReactNode; wide?: boolean; ctl?: CardCtl }) {
  return (
    <section className={`hp ${wide ? 'wide' : ''} ${ctl?.hidden ? 'is-hidden' : ''}`}>
      <header className="hp-h">
        <h2>{title}{sub && <small>{sub}</small>}</h2>
        {ctl ? (
          <span className="hp-ctl">
            <button type="button" disabled={ctl.first} onClick={() => ctl.move(-1)} aria-label="前へ">↑</button>
            <button type="button" disabled={ctl.last} onClick={() => ctl.move(1)} aria-label="後ろへ">↓</button>
            <button type="button" className={ctl.hidden ? 'on' : ''} onClick={ctl.toggle}>{ctl.hidden ? '表示する' : '隠す'}</button>
          </span>
        ) : more && onMore && <button type="button" className="hp-more" onClick={onMore}>{more} ›</button>}
      </header>
      {!ctl?.hidden && children}
    </section>
  );
}

// 数字を0から目標の値まで数え上げる（動きを減らす設定のときはそのまま出す）
function CountUp({ to, digits = 0 }: { to: number; digits?: number }) {
  const [v, setV] = useState(to);
  const from = useRef(0);
  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setV(to); from.current = to; return; }
    const a = from.current, t0 = performance.now(), dur = 700;
    let raf = 0;
    const step = (t: number) => { const k = Math.min(1, (t - t0) / dur); const e = 1 - Math.pow(1 - k, 3); setV(a + (to - a) * e); if (k < 1) raf = requestAnimationFrame(step); else from.current = to; };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>{digits ? v.toFixed(digits) : Math.round(v).toLocaleString()}</>;
}

function Kpi({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string }) {
  return <div className={`kpi ${tone ? 'tone-' + tone : ''}`}><span className="k">{label}</span><b>{value}</b>{sub && <span className="s">{sub}</span>}</div>;
}

const ago = (iso: string) => {
  if (!iso) return '';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'たった今';
  if (m < 60) return `${m}分前`;
  if (m < 60 * 24) return `${Math.round(m / 60)}時間前`;
  return `${Math.round(m / 60 / 24)}日前`;
};
const monday = (d = new Date()) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const pc = (p: number) => p >= 0.1 ? Math.round(p * 100) + '%' : p >= 0.01 ? (Math.round(p * 1000) / 10) + '%' : (Math.round(p * 10000) / 100) + '%';
// キーボードでも押せる行（Enter・スペース）
const act = (fn: () => void) => ({ onClick: fn, role: 'button' as const, tabIndex: 0, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } } });
const KIND_LABEL = { mint: 'ミント', sub: 'サブのたね', skill: 'スキルのたね' } as const;

export default function Home() {
  const records = useStore(s => s.records);
  const plan = useStore(s => s.plan);
  const cloud = useStore(s => s.cloudState);
  const settings = useStore(s => s.settings);
  const cook = useStore(s => s.cook);
  const goals = useStore(s => s.goals);
  const weeks = useStore(s => s.weeks);
  const synced = useStore(s => s.synced);
  const badges = useStore(s => s.badges);
  const autoDefLv = useStore(s => s.auto.defLv);
  const { R, team } = useTeamResult();
  const { t, pn } = useT();
  const [syncing, setSyncing] = useState(false);
  const [edit, setEdit] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const research = useStore(s => s.research);
  const boxCap = useStore(s => s.settings.boxCap || 0);
  const reviews = useMemo(() => records.map(r => ({ r, m: missedSlots(r) })).filter(x => x.m.length), [records]);
  const [sec, setSecRaw] = useState(() => { try { return localStorage.getItem(SEC_KEY) || 'sum'; } catch { return 'sum'; } });
  const setSec = (id: string) => { setSecRaw(id); try { localStorage.setItem(SEC_KEY, id); } catch { /* 保存できなくても動く */ } };
  const open = (id: string) => setState({ dash: id });

  // ---------- 手持ちのまとめ ----------
  const scored = records.filter(r => !XT.isOld(r));
  const avg = scored.length ? scored.reduce((t, r) => t + scoreOf(r), 0) / scored.length : 0;
  const rankCount: Record<string, number> = {};
  records.forEach(r => { rankCount[r.rank] = (rankCount[r.rank] || 0) + 1; });
  const topRanks = ['EX', 'SS', 'S'].reduce((t, k) => t + (rankCount[k] || 0), 0);
  const statusCount = M.extra.recordStatus.map(k => [k, records.filter(r => (r.status || '候補') === k).length] as const);
  const best = useMemo(() => {
    const m: Record<string, SavedRecord> = {};
    records.forEach(r => { if (!m[r.pokemon] || scoreOf(r) > scoreOf(m[r.pokemon])) m[r.pokemon] = r; });
    return Object.values(m).sort((a, b) => scoreOf(b) - scoreOf(a)).slice(0, 6);
  }, [records]);

  // ---------- 図鑑のうめ具合 ----------
  const collect = useMemo(() => {
    const finals = M.pokemon.filter(p => p.ev && XT.isFinal(p));
    const owned = new Set(records.map(r => r.pokemon));
    const by = (['berry', 'ingredient', 'skill', 'all'] as const).map(t => {
      const list = finals.filter(p => p.type === t);
      return { t, n: list.length, have: list.filter(p => owned.has(p.name)).length };
    }).filter(x => x.n > 0);
    const have = finals.filter(p => owned.has(p.name)).length;
    return { total: finals.length, have, by };
  }, [records]);

  // ---------- チームの成果 ----------
  const hasTeam = R.res.some(Boolean);
  const ev = eventOf(settings);
  const F = useMemo(() => hasTeam ? XT.weekForecast(R, { cat: settings.week.cat, great: settings.week.great, useStock: settings.week.stock, stock: cook.stock, cap: cookCap(cook), lv: cook.lv, event: ev }) : null,
    [R, hasTeam, settings.week, cook, ev]);
  const teamTotal = R.berryE + R.ingE + R.skillE;
  const rn = M.extra.rankNames;

  // ---------- カビゴン評価の目標から逆算 ----------
  const reachIdx = F ? (settings.reach >= 0 && settings.reach < R.isl.th.length ? settings.reach : Math.min(R.isl.th.length - 1, F.idx + 1)) : -1;
  const needWeek = F && reachIdx >= 0 ? R.isl.th[reachIdx] - F.total : 0;
  const acts = useMemo(() => F && needWeek > 0 ? reachPlan(R, records, team.mode, autoDefLv) : [], [F, needWeek, R, records, team.mode, autoDefLv]);
  let acc = 0;
  const actRows = acts.slice(0, 6).map(a => { const before = acc; acc += a.week; return { a, enough: before < needWeek && acc >= needWeek, done: before >= needWeek }; });

  // ---------- 育成の次の一手 ----------
  const growing = records.filter(r => (r.status || '候補') === '育成中');
  const steps = useMemo(() => records.length ? XT.planGrowth(records, { ...plan, maxSteps: 3 }).steps : [], [records, plan]);
  const nextMs = growing.map(r => {
    const lv = Number(r.curLv) || 0;
    const ms = MILESTONES.find(([l]) => l > lv);
    return { r, lv, ms };
  }).filter(x => x.lv > 0 && x.ms).sort((a, b) => (a.ms![0] - a.lv) - (b.ms![0] - b.lv)).slice(0, 4);

  // ---------- アイテム・進化 ----------
  const uses = useMemo(() => itemUses(records, autoDefLv).slice(0, 6), [records, autoDefLv]);
  const evos = useMemo(() => evoGains(records, autoDefLv).slice(0, 5), [records, autoDefLv]);

  // ---------- 厳選の記録 ----------
  const hist = useMemo(() => {
    const list = records.filter(r => !XT.isOld(r)).slice().sort((a, b) => (a.ts || 0) - (b.ts || 0));
    const pts: HistPoint[] = list.map((r, i) => ({ n: i + 1, v: scoreOf(r), rank: r.rank, label: r.pokemon + (r.memo ? '｜' + r.memo : ''), id: r.id }));
    const sMin = M.ranks.find(r => r.rank === 'S')?.min ?? 70;
    const firstS = pts.find(p => p.v >= sMin);
    let b = -Infinity, ups = 0;
    pts.forEach(p => { if (p.v > b) { b = p.v; ups++; } });
    return { pts, firstS, ups, sCount: pts.filter(p => p.v >= sMin).length };
  }, [records]);

  // ---------- 目標 ----------
  const [gPoke, setGPoke] = useState('');
  const [gRank, setGRank] = useState('S');
  const goalRows = goals.map(g => {
    const need = M.ranks.find(r => r.rank === g.rank)?.min ?? 0;
    const mine = records.filter(r => r.pokemon === g.pokemon);
    const top = mine.reduce<SavedRecord | null>((t, r) => !t || scoreOf(r) > scoreOf(t) ? r : t, null);
    const v = top ? scoreOf(top) : null;
    return { g, need, top, v, done: v !== null && v >= need, n: mine.length };
  }).sort((a, b) => Number(a.done) - Number(b.done));
  const addGoal = () => {
    if (!gPoke) { toast('ポケモンを選んでください'); return; }
    if (goals.some(g => g.pokemon === gPoke && g.rank === gRank)) { toast('同じ目標があります'); return; }
    setState(s => ({ goals: [...s.goals, { id: 'g' + Date.now().toString(36), pokemon: gPoke, rank: gRank, ts: Date.now() }] }));
    setGPoke('');
  };
  const delGoal = (id: string) => setState(s => ({ goals: s.goals.filter(g => g.id !== id) }));

  // ---------- 今週のフィールド向け・狙うべきポケモン ----------
  const isl = M.extra.islands[team.field] || M.extra.islands[0];
  const favs = isl.berries.length ? isl.berries : team.berries;
  const fieldPicks = useMemo(() => {
    const set = new Set(favs);
    return records.filter(r => (r.status || '候補') !== '控え')
      .map(r => XT.memberCalc({ name: r.pokemon, lv: Number(r.curLv) || autoDefLv, rec: r }, 0, set, team.mode, ev))
      .filter((m): m is MemberResult => !!m)
      .map(m => ({ m, v: m.e.berryE + m.e.ingE + m.e.skillRP, fav: set.has(m.p.ev.berry) }))
      .sort((a, b) => b.v - a.v).slice(0, 5);
  }, [records, favs, team.mode, ev, autoDefLv]);
  const pickMax = Math.max(1, ...fieldPicks.map(x => x.v));
  const applyPicks = () => {
    const members = fieldPicks.map(x => ({ name: x.m.p.name, lv: x.m.lv, rec: x.m.rec ? x.m.rec.id : '' }));
    while (members.length < 5) members.push({ name: '', lv: 50, rec: '' });
    update('team', { members });
    toast('この5匹をチームにしました');
  };
  const wanted = useMemo(() => wantedPokemon(records, favs, team.mode, 6), [records, favs, team.mode]);
  const wantMax = Math.max(1, ...wanted.map(w => w.v));

  // ---------- 週の記録 ----------
  const [wDate, setWDate] = useState(monday());
  const [wEnergy, setWEnergy] = useState('');
  const addWeek = () => {
    const energy = Number(String(wEnergy).replace(/[,，\s]/g, ''));
    if (!energy) { toast('エナジーの合計を数字で入れてください'); return; }
    setState(s => ({ weeks: [...s.weeks.filter(w => w.date !== wDate), { id: 'w' + Date.now().toString(36), date: wDate, field: team.field, energy, forecast: F ? Math.round(F.total) : null }].sort((a, b) => a.date.localeCompare(b.date)) }));
    setWEnergy('');
    toast('週の記録を入れました');
  };

  // ---------- 新しく増えたポケモン ----------
  const news = useMemo(() => {
    const since = Date.now() - 45 * 864e5;
    const seen = new Set<string>();
    return [...synced.added, ...BUILT_ADDED].filter(a => { if (seen.has(a.jp)) return false; seen.add(a.jp); const t = Date.parse(a.date); return !isNaN(t) && t >= since; })
      .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  }, [synced.added]);

  // ---------- 最近 ----------
  const recent = records.slice().sort((a, b) => (b.upd || b.ts || 0) - (a.upd || a.ts || 0)).slice(0, 5);
  const ready = cloudReady();
  const pending = useStore(s => cloudReady() ? pendingCount(s) : 0);
  const runSync = async () => {
    setSyncing(true);
    const r = await syncNow();
    setSyncing(false);
    toast(r.ok ? '同期しました' : r.error);
  };

  // ---------- 週の記録の答え合わせ ----------
  const checks = weeks.filter(w => w.forecast).map(w => ({ w, ratio: w.energy / (w.forecast as number) }));
  const avgRatio = checks.length >= 2 ? checks.slice(-6).reduce((t, x) => t + x.ratio, 0) / Math.min(6, checks.length) : null;
  const lastCheck = checks[checks.length - 1];
  const why = (r: number) => r > 1.15 ? ['料理の大成功が多かった', 'イベントのボーナスがあった', '予測のあとでチームを強くした']
    : r < 0.85 ? ['睡眠時間が短い日があった（げんきが下がる）', '料理を作らなかった・食材が足りなかった', '週のとちゅうでメンバーを入れ替えた'] : [];

  // ---------- 実績バッジ ----------
  const teamSize = R.res.filter(Boolean).length;
  const bctx = { records, goals, weeks, teamSize };
  const nowIds = earnedNow(bctx);
  const [party, setParty] = useState(false);
  useEffect(() => {
    const fresh = nowIds.filter(id => !badges[id]);
    if (!fresh.length) return;
    const t = Date.now();
    setState(s => ({ badges: { ...s.badges, ...Object.fromEntries(fresh.map(id => [id, t])) } }));
    // 初回（すでに条件を満たしていたもの）は静かに付ける。新しく取ったものだけお祝いする
    if (Object.keys(badges).length > 0 || fresh.length === 1) {
      const b = BADGES.find(x => x.id === fresh[fresh.length - 1])!;
      toast(`${b.icon} 実績「${b.name}」を達成！`);
      buzz([12, 40, 12]);
      setParty(true);
      setTimeout(() => setParty(false), 1600);
    }
  }, [nowIds.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- 今日のひとこと ----------
  const today = useMemo(() => {
    const tips: { text: ReactNode; go?: () => void; pri: number }[] = [];
    nextMs.forEach(({ r, lv, ms }) => { if (ms && ms[0] - lv <= 2) tips.push({ pri: 90 - (ms[0] - lv), text: <><b>{r.pokemon}</b>{r.memo ? `（${r.memo}）` : ''}があとLv{ms[0] - lv}で{ms[1]}</>, go: () => open(r.id) }); });
    goalRows.forEach(x => { if (!x.done && x.v !== null && x.need - x.v <= 5) tips.push({ pri: 80, text: <><b>{x.g.pokemon} {x.g.rank}以上</b>まであと{nf1(x.need - x.v)}点</> }); });
    if (F && needWeek > 0 && reachIdx >= 0) tips.push({ pri: 60, text: <><b>{rn[reachIdx]}</b>まで 1日あと{nf(needWeek / 7)}エナジー</> });
    const wk = Date.now() - 7 * 864e5, week = records.filter(r => (r.ts || 0) >= wk);
    if (week.length) tips.push({ pri: 40, text: <>この7日で<b>{week.length}匹</b>判定・S以上<b>{week.filter(r => scoreOf(r) >= (M.ranks.find(x => x.rank === 'S')?.min ?? 70)).length}匹</b></> });
    const mon = monday();
    if (weeks.length && !weeks.some(w => w.date === mon) && new Date().getDay() === 1) tips.push({ pri: 70, text: <>先週の結果を<b>週の記録</b>に入れよう</> });
    if (uses[0] && uses[0].pct >= 5) tips.push({ pri: 50, text: <><b>{uses[0].rec.pokemon}</b>に{KIND_LABEL[uses[0].kind]}で +{nf1(uses[0].pct)}%{uses.length > 1 ? `（ほか${uses.length - 1}件）` : ''}</>, go: () => go('items') });
    if (!tips.length) tips.push({ pri: 0, text: <>今日も1匹、判定してみよう</>, go: () => go('checker') });
    return tips.sort((a, b) => b.pri - a.pri).slice(0, 3);
  }, [nextMs, goalRows, F, needWeek, reachIdx, records, weeks, uses]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- 年表 ----------
  const [tlMore, setTlMore] = useState(false);
  const timeline = useMemo(() => {
    type Ev = { t: number; icon: string; text: ReactNode; id?: string };
    const ev: Ev[] = [];
    const bestSoFar: Record<string, number> = {};
    records.slice().sort((a, b) => (a.ts || 0) - (b.ts || 0)).forEach(r => {
      const v = scoreOf(r), up = bestSoFar[r.pokemon] === undefined || v > bestSoFar[r.pokemon];
      if (up) bestSoFar[r.pokemon] = v;
      ev.push({ t: r.ts || 0, icon: up ? '⬆️' : '・', id: r.id, text: <><b>{r.pokemon}</b> {r.rank} {v}点{up && <small className="good-t"> ベスト更新</small>}</> });
    });
    Object.entries(badges).forEach(([id, t]) => { const b = BADGES.find(x => x.id === id); if (b) ev.push({ t, icon: b.icon, text: <>実績「<b>{b.name}</b>」</> }); });
    weeks.forEach(w => ev.push({ t: Date.parse(w.date), icon: '📅', text: <>週の記録 <b>{nf(w.energy)}</b></> }));
    return ev.filter(e => e.t > 0).sort((a, b) => b.t - a.t);
  }, [records, badges, weeks]);
  const tlShown = timeline.slice(0, tlMore ? 80 : 12);
  const day = (t: number) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };

  // ---------- 並べかえ ----------
  const order = [...settings.home.order.filter(k => HOME_CARDS.some(c => c[0] === k)), ...HOME_CARDS.map(c => c[0]).filter(k => !settings.home.order.includes(k))];
  const hidden = new Set(settings.home.hidden);
  const setHome = (patch: Partial<typeof settings.home>) => update('settings', { home: { ...settings.home, order, ...patch } });
  const move = (k: string, d: number) => { const o = order.slice(); const i = o.indexOf(k); const j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; setHome({ order: o }); };
  const toggle = (k: string) => setHome({ hidden: hidden.has(k) ? settings.home.hidden.filter(x => x !== k) : [...settings.home.hidden, k] });

  if (!records.length && !hasTeam) return (
    <div className="home">
      <section className="hp wide hero-empty">
        <h2>{t('ようこそ')}</h2>
        <p>個体値チェッカーで判定して「保存する」を押すと、このホームに手持ちのまとめ・チームの成果・育成の次の一手などが並びます。</p>
        <div className="btn-line"><Btn kind="primary" onClick={() => go('checker')}>個体値を判定する</Btn>{!ready && <Btn kind="soft" onClick={() => go('settings')}>ほかの端末と同期する</Btn>}</div>
      </section>
    </div>
  );

  const cards: Record<string, () => ReactNode> = {
    history: () => hist.pts.length > 0 && <>
      <div className="hist-stats">
        <span>判定して保存<b>{hist.pts.length}</b>匹</span>
        <span>はじめてのS{hist.firstS ? <b>{hist.firstS.n}匹目</b> : <b>まだ</b>}</span>
        <span>Sランク以上<b>{hist.sCount}</b>匹</span>
        <span>ベスト更新<b>{hist.ups}</b>回</span>
      </div>
      <HistoryChart pts={hist.pts} onPick={open} />
      <p className="cap">●が1匹ずつの総合点（色＝ランク）、線はそれまでのベストです。点を押すとその個体のダッシュボードが開きます。</p>
    </>,
    box: () => records.length > 0 ? <>
      <div className="rank-strip" aria-label="ランクの内訳">
        {M.ranks.map(r => rankCount[r.rank] ? <span key={r.rank} style={{ flex: rankCount[r.rank], background: RANK_COLOR[r.rank] }} title={`${r.rank}：${rankCount[r.rank]}匹`}>{r.rank} {rankCount[r.rank]}</span> : null)}
      </div>
      <div className="status-row">
        {statusCount.map(([k, n]) => <button type="button" key={k} onClick={() => { update('box', { status: k }); go('box'); }}><span>{k}</span><b>{n}</b></button>)}
      </div>
      <h3 className="hp-sub">ポケモン別のベスト</h3>
      <BarList max={100} rows={best.map(r => ({ label: <span className="cell-poke"><PokeAvatar p={E.pokeByName(r.pokemon)} size={20} />{pn(r.pokemon)}<small> {r.rank}</small></span>, v: Math.max(0, scoreOf(r)), text: scoreOf(r) + '点', color: RANK_COLOR[r.rank], onClick: () => open(r.id) }))} />
    </> : <p className="muted">まだ保存した個体がありません。</p>,
    collect: () => records.length > 0 && <>
      <div className="collect">
        <Donut parts={[['持っている', collect.have, 'var(--brand)'], ['まだ', collect.total - collect.have, 'var(--surface-3)']]} center={[`${Math.round(collect.have / Math.max(1, collect.total) * 100)}%`, `${collect.have}/${collect.total}`]} />
        <div className="collect-bars">
          {collect.by.map(x => <div key={x.t} className="cb"><span>{TYPE_SHORT[x.t]}得意</span><div className="gl-bar"><span style={{ width: `${x.have / x.n * 100}%`, background: `var(--${x.t === 'ingredient' ? 'ing' : x.t === 'all' ? 'brand' : x.t})` }} /></div><b>{x.have}<small>/{x.n}</small></b></div>)}
        </div>
      </div>
      <p className="cap">最終進化のポケモンのうち、1匹でも保存しているものの割合です。</p>
    </>,
    team: () => hasTeam ? <>
      <div className="team-now">
        <Donut parts={[['きのみ', R.berryE, 'var(--berry)'], ['食材', R.ingE, 'var(--ing)'], ['スキル', R.skillE, 'var(--skill)']]} center={['1日', nf(teamTotal)]} />
        <div className="team-mem">
          {R.res.map((m, i) => m && <div key={i} className="tm"><PokeAvatar p={m.p} size={26} /><span>{pn(m.p.name)}<small>Lv{m.lv}</small></span></div>)}
        </div>
      </div>
      {F && <>
        <div className="week-line"><span>1週間の予測</span><b>{nf(F.total)}</b><Badge tone="dark">{rn[F.idx]}</Badge></div>
        {avgRatio !== null && Math.abs(avgRatio - 1) > 0.03 && <div className="week-line sub"><span>記録で補正すると</span><b>{nf(F.total * avgRatio)}</b><small>（実際は予測の{Math.round(avgRatio * 100)}%）</small></div>}
        {F.next && <div className="progress"><span style={{ width: `${Math.min(100, (F.total - R.isl.th[F.idx]) / Math.max(1, F.next - R.isl.th[F.idx]) * 100)}%` }} /><small>次の{rn[F.idx + 1]}まで あと{nf(F.next - F.total)}</small></div>}
      </>}
    </> : <><p className="muted">チームにポケモンを入れると、1日のエナジーと1週間の予測が出ます。</p><Btn small kind="primary" onClick={() => go('team')}>チームを組む</Btn></>,
    reach: () => F ? <>
      <div className="reach-h">
        <select value={reachIdx} onChange={e => update('settings', { reach: Number(e.target.value) })} aria-label="目指す評価">{R.isl.th.map((v, i) => <option key={i} value={i}>{rn[i]}（{nf(v)}）</option>)}</select>
        <span>を目指す</span>
      </div>
      {needWeek <= 0 ? <div className="keep best"><div className="keep-h"><b>今のチームで届きます</b></div><div className="keep-d">予測 {nf(F.total)} は {rn[reachIdx]} の {nf(R.isl.th[reachIdx])} をこえています。</div></div> : <>
        <div className="reach-need">あと <b>{nf(needWeek)}</b><small>／週（1日 {nf(needWeek / 7)}）</small></div>
        {actRows.length ? <ol className="next-steps">
          {actRows.map(({ a, enough, done }, i) => <li key={i} className={done ? 'dim' : ''}><b>{done && <span className="done-tag">済み</span>}{a.text}</b><span>+{nf(a.week)}/週</span><em>{enough ? 'ここで届く' : ''}</em><small className="muted">{a.sub}</small></li>)}
        </ol> : <p className="muted">入れ替えやレベル上げで伸ばせる個体が見つかりませんでした。手持ちを増やすか、料理を見直してください。</p>}
        <p className="cap">伸びの大きい順。入れ替えは1匹ずつ、料理のエナジーは今のままとした目安です。</p>
      </>}
    </> : false,
    goals: () => <>
      {goalRows.length > 0 ? (
        <ul className="goals">
          {goalRows.map(({ g, need, top, v, done, n }) => {
            const c = done ? null : goalChance(g.pokemon, g.rank);
            return (
              <li key={g.id} className={done ? 'done' : ''}>
                <div className="gl-h">
                  <span className="gl-nm"><PokeAvatar p={E.pokeByName(g.pokemon)} size={22} />{pn(g.pokemon)}<span className="gl-rk"><RankBadge rank={g.rank} size="sm" />以上</span></span>
                  <span className="gl-st">{done ? '✓ 達成' : v === null ? 'まだ0匹' : `あと${nf1(need - v)}点`}</span>
                  <button type="button" className="gl-del" aria-label="目標を消す" onClick={() => delGoal(g.id)}>×</button>
                </div>
                <div className="gl-bar"><span style={{ width: `${Math.max(2, Math.min(100, (v ?? 0) / Math.max(1, need) * 100))}%`, background: done ? 'var(--good)' : RANK_COLOR[g.rank] }} /></div>
                <small className="muted">{top ? <>ベスト {v}点（{top.rank}）・{n}匹判定 <button type="button" className="link-btn" onClick={() => open(top.id)}>見る</button></> : '判定して保存すると進みます'}
                  {c && (c.p > 0 ? <>｜出る確率 {pc(c.p)}・あと<b>{c.n50}</b>匹で50%</> : '｜ランダムではほぼ出ません')}</small>
              </li>
            );
          })}
        </ul>
      ) : <p className="muted">「エルフーン S以上」のように目標を決めると、ベストの個体との差と、あと何匹つかまえれば出るかが出ます。</p>}
      <div className="goal-add">
        <select value={gPoke} onChange={e => setGPoke(e.target.value)} aria-label="目標のポケモン"><option value="">ポケモンを選ぶ</option>{sortedEvPokemon().map(p => <option key={p.name}>{p.name}</option>)}</select>
        <select value={gRank} onChange={e => setGRank(e.target.value)} aria-label="目指すランク">{['EX', 'SS', 'S', 'A', 'B'].map(r => <option key={r} value={r}>{r}以上</option>)}</select>
        <Btn small kind="primary" onClick={addGoal}>追加</Btn>
      </div>
    </>,
    grow: () => <>
      {steps.length > 0 ? (
        <ol className="next-steps">
          {steps.map((s, i) => <li key={i}><b>{s.name}{s.memo && <small>｜{s.memo}</small>}</b><span>Lv{s.from}→{s.to}</span><em>+{nf(s.gain)}/日</em><small className="muted">かけら{nf(s.shards)}・アメ{nf(s.candies)}</small></li>)}
        </ol>
      ) : <p className="muted">{records.length ? '育成中・候補の個体で、上げると伸びるレベルがありません。手持ちで状態とレベルを入れてください。' : '個体を保存すると、ゆめのかけらを使う順番を提案します。'}</p>}
      {nextMs.length > 0 && <>
        <h3 className="hp-sub">もうすぐ解放（育成中）</h3>
        <div className="ms-list" role="group">
          {nextMs.map(({ r, lv, ms }) => <div key={r.id} {...act(() => open(r.id))}><span>{r.pokemon}{r.memo && <small>｜{r.memo}</small>}</span><span>Lv{lv}→<b>{ms![0]}</b></span><small>{ms![1]}</small></div>)}
        </div>
      </>}
    </>,
    items: () => uses.length ? <>
      <div className="uses" role="group">
        {uses.map((u, i) => <div key={i} {...act(() => open(u.rec.id))}>
          <span className={`use-k ${u.kind}`}>{KIND_LABEL[u.kind]}</span>
          <span className="use-b"><b>{u.rec.pokemon}{u.rec.memo && <small>｜{u.rec.memo}</small>}</b><small>{u.label}</small></span>
          <span className="use-g">+{nf1(u.pct)}%<small>+{nf(u.gain)}/日</small></span>
        </div>)}
      </div>
      <p className="cap">手持ち全員について、ミント・サブスキルのたね・メインスキルのたねを使ったときの期待値の伸び（評価した型・今のレベル）を比べ、伸びが大きい順に並べています。</p>
    </> : <p className="muted">{records.length ? '今の手持ちには、アイテムで大きく伸びる個体がありません。' : '個体を保存すると、アイテムを誰に使うと一番伸びるかを出します。'}</p>,
    fieldrec: () => hasTeam && <FieldRecCard home />,
    review: () => reviews.length > 0 && <>
      <div className="uses" role="group">
        {reviews.slice(0, 5).map(({ r, m }) => <div key={r.id} {...act(() => reviewRecord(r))}>
          <span className="use-k unlock">🔓 Lv{m[m.length - 1].lv}</span>
          <span className="use-b"><b>{r.inputName || r.pokemon}{r.memo && <small>｜{r.memo}</small>}</b><small>{m.map(x => x.sub || `${x.i + 1}つ目`).join('・')}が点数に入っていません</small></span>
          <span className="use-g"><small>見直す ›</small></span>
        </div>)}
      </div>
      <p className="cap">今のレベルで開いているサブスキルが、保存したときの判定の上限（{reviews[0] && reviews[0].r.capLabel}など）より後にある個体です。押すと上限を上げて判定し直せます。</p>
    </>,
    cleanup: () => boxCap > 0 && records.length >= boxCap * 0.9 && <>
      <div className="cap-bar"><i style={{ width: Math.min(100, records.length / boxCap * 100) + '%' }} className={records.length > boxCap ? 'over' : 'near'} /></div>
      <p>ボックスが <b>{records.length} / {boxCap}匹</b> です。手持ちの「ボックス整理の提案」で、逃がしてもよい個体を理由つきで出しています。</p>
    </>,
    research: () => research.length > 0 && <>
      <div className="hist-stats">
        <span>記録<b>{research.length}</b>回</span>
        <span>出会った<b>{research.reduce((a, l) => a + l.mons.length, 0)}</b>匹</span>
        <span>種類<b>{new Set(research.flatMap(l => l.mons)).size}</b>種</span>
      </div>
    </>,
    evo: () => evos.length ? <>
      <div className="uses" role="group">
        {evos.map((x, i) => <div key={i} {...act(() => open(x.rec.id))}>
          <span className="use-k evo">進化</span>
          <span className="use-b"><b>{x.rec.inputName || x.rec.pokemon}{x.rec.memo && <small>｜{x.rec.memo}</small>}</b><small>進化{x.from}回→{x.to}回（Lv{x.lv}）</small></span>
          <span className="use-g">+{nf1(x.pct)}%<small>+{nf(x.gain)}/日</small></span>
        </div>)}
      </div>
      <p className="cap">進化するとメインスキルLv+1・最大所持数+5になります。まだ進化できる個体を、伸びの大きい順に並べています。</p>
    </> : <p className="muted">まだ進化できる個体はありません（判定のときの「進化回数」が最大の個体は出ません）。</p>,
    field: () => <>
      <div className="chip-row fav-row">{favs.length ? favs.map(b => <span key={b} className="chip"><BerryIcon name={b} size={14} />{b}</span>) : <span className="muted">好きなきのみが未設定です（チームのページで選べます）</span>}</div>
      {fieldPicks.length > 0 ? <>
        <BarList max={pickMax} rows={fieldPicks.map(x => ({ label: <span className="cell-poke"><PokeAvatar p={x.m.p} size={20} />{pn(x.m.p.name)}{x.fav && <small className="fav"> 好物</small>}<small> Lv{x.m.lv}</small></span>, v: x.v, text: nf(x.v), color: x.fav ? 'var(--berry)' : 'var(--brand)', onClick: x.m.rec ? () => open(x.m.rec!.id) : undefined }))} />
        <div className="btn-line"><Btn small kind="primary" onClick={applyPicks}>この{fieldPicks.length}匹をチームにする</Btn></div>
        <p className="cap">手持ち（控え以外）を、このフィールドで1日に集めるエナジー（きのみ＋食材＋スキル評価値、好きなきのみは2倍）の順に並べています。</p>
      </> : <p className="muted">個体を保存すると、このフィールドで強い順に並べます。</p>}
    </>,
    wanted: () => wanted.length ? <>
      <BarList max={wantMax} rows={wanted.map(w => ({ label: <span className="cell-poke"><PokeAvatar p={w.p} size={20} />{pn(w.p.name)}{w.fav && <small className="fav"> 好物</small>}<small> {w.mine === null ? '手持ちなし' : `手持ちは${Math.round(w.mine / w.v * 100)}%`}</small></span>, v: w.v, text: nf(w.v), color: w.mine === null ? 'var(--bad)' : 'var(--warn)', onClick: w.rec ? () => open(w.rec!.id) : () => go('dex') }))} />
      <p className="cap">{isl.name}で強いのに、手持ちにいない（または基準の個体より弱い個体しかいない）ポケモンです。Lv50・補正なし・サブスキルなしの1日のエナジーで比べています。</p>
    </> : <p className="muted">このフィールドで強いポケモンは、どれも基準以上の個体を持っています。</p>,
    weeks: () => <>
      {weeks.length > 0 ? <WeekChart rows={weeks.slice(-10).map(w => ({ label: w.date.slice(5).replace('-', '/'), v: w.energy, f: w.forecast, rank: rn[(M.extra.islands[w.field] || isl).th.reduce((t, x, i) => w.energy >= x ? i : t, 0)] }))} />
        : <p className="muted">毎週の結果（集めたエナジーの合計）を入れると、伸び方がグラフになります。入れたときのチームの予測も一緒に残します。</p>}
      <div className="goal-add">
        <input type="date" value={wDate} onChange={e => setWDate(e.target.value)} aria-label="週のはじめの日" />
        <input type="text" inputMode="numeric" placeholder="エナジーの合計" value={wEnergy} onChange={e => setWEnergy(e.target.value)} aria-label="集めたエナジーの合計" />
        <Btn small kind="primary" onClick={addWeek}>記録</Btn>
      </div>
      {lastCheck && <div className={`check ${Math.abs(lastCheck.ratio - 1) > 0.15 ? 'off' : 'ok'}`}>
        <b>答え合わせ</b> 最新の週は予測の <b>{Math.round(lastCheck.ratio * 100)}%</b>{Math.abs(lastCheck.ratio - 1) <= 0.15 ? '（ほぼ予測どおり）' : lastCheck.ratio > 1 ? '（予測より多い）' : '（予測より少ない）'}
        {why(lastCheck.ratio).length > 0 && <ul>{why(lastCheck.ratio).map(t => <li key={t}>{t}</li>)}</ul>}
        {avgRatio !== null && <small>これまでの平均は予測の{Math.round(avgRatio * 100)}%。チームの予測にこの割合をかけた目安も出しています。</small>}
      </div>}
      {weeks.length > 0 && <p className="cap">フィールドは記録したときのチームの設定。同じ日付を入れると上書きします。<button type="button" className="link-btn" onClick={() => setState(s => ({ weeks: s.weeks.slice(0, -1) }))}>最後の記録を消す</button></p>}
    </>,
    badges: () => <>
      <div className="badges">
        {BADGES.map(b => { const [v, n] = b.prog(bctx); const got = !!badges[b.id] || v >= n; return (
          <div key={b.id} className={`badge-c ${got ? 'got' : ''}`} title={`${b.name}：${b.desc}`}>
            <span className="bi">{b.icon}</span><b>{b.name}</b>
            {got ? <small>{badges[b.id] ? day(badges[b.id]) : '達成'}</small> : <><div className="gl-bar"><span style={{ width: `${v / n * 100}%`, background: 'var(--brand)' }} /></div><small>{v}/{n}</small></>}
          </div>
        ); })}
      </div>
    </>,
    timeline: () => timeline.length > 0 && <>
      <div className="tl" role="group">
        {tlShown.map((e, i) => {
          const head = i === 0 || day(tlShown[i - 1].t) !== day(e.t);
          return <div key={i} className={`tl-row ${e.id ? 'link' : ''}`} {...(e.id ? act(() => open(e.id!)) : {})}>{head ? <span className="tl-d">{day(e.t)}</span> : <span className="tl-d" />}<span className="tl-i">{e.icon}</span><span className="tl-t">{e.text}</span></div>;
        })}
      </div>
      {timeline.length > 12 && <button type="button" className="link-btn blue" onClick={() => setTlMore(!tlMore)}>{tlMore ? 'たたむ' : `もっと見る（全${timeline.length}件）`}</button>}
    </>,
    news: () => news.length ? <div className="news" role="group">
      {news.map(a => <div key={a.jp} {...act(() => go('dex'))}><PokeAvatar p={a.pokemon} size={26} /><span><b>{a.jp}</b><small>{TYPE_SHORT[a.pokemon.type]}得意・{a.pokemon.skill}</small></span><Badge tone="warn">NEW</Badge><small className="muted">{a.date.slice(5, 10).replace('-', '/')}</small></div>)}
    </div> : <p className="muted">この45日で増えたポケモンはありません（収録 {M.pokemon.length}種・毎日自動で確認しています）。</p>,
    recent: () => <>
      {recent.length > 0 ? (
        <div className="recent" role="group">
          {recent.map(r => (
            <div key={r.id} {...act(() => open(r.id))}>
              <span className="rk"><RankBadge rank={r.rank} /></span>
              <span className="nm"><RecName r={r} tr={pn} /><small>{r.typeLabel || TYPE_SHORT[r.type || ''] || ''}・{r.nature}</small></span>
              <span className="sc">{scoreOf(r)}点{r.topPct !== '' && r.topPct !== undefined && <small>{topText(r.topPct)}</small>}</span>
            </div>
          ))}
        </div>
      ) : <p className="muted">まだ判定した個体がありません。</p>}
      <div className="sync-line">
        {ready ? <>
          <span className={cloud.error ? 'bad' : pending ? 'warn-t' : 'good-t'}>{cloud.error ? `● 同期できていません（${typeof navigator !== 'undefined' && !navigator.onLine ? '電波なし' : cloud.error}）` : pending ? `● 未同期 ${pending}件` : cloud.last ? `● 同期済み（${ago(cloud.last)}）` : '● まだ同期していません'}{(cloud.error || pending > 0) && pending > 0 && <small> 電波がもどると自動で送ります</small>}</span>
          <Btn small kind="soft" onClick={runSync} disabled={syncing}>{syncing ? '同期中…' : '今すぐ同期'}</Btn>
        </> : <><span className="muted">端末どうしの同期はオフ</span><Btn small kind="soft" onClick={() => go('settings')}>設定する</Btn></>}
      </div>
    </>
  };
  const meta: Record<string, { sub?: string; more?: [string, () => void] }> = {
    history: { sub: '保存した順の総合点' },
    box: { sub: `${records.length}匹`, more: ['手持ち', () => go('box')] },
    team: { sub: hasTeam ? R.isl.name : '', more: ['チーム', () => go('team')] },
    reach: { sub: F ? `予測 ${rn[F.idx]}` : '' },
    goals: { sub: goals.length ? `${goalRows.filter(x => x.done).length}／${goals.length} 達成` : '' },
    grow: { sub: `かけら${nf(plan.budget)}で`, more: ['育成', () => go('grow')] },
    items: { sub: 'ミント・たね', more: ['アイテム', () => go('items')] },
    field: { sub: isl.name, more: ['フィールド', () => go('field')] },
    wanted: { sub: isl.name, more: ['図鑑', () => go('dex')] },
    weeks: { sub: weeks.length ? `${weeks.length}週` : '' },
    badges: { sub: `${BADGES.filter(b => badges[b.id] || nowIds.includes(b.id)).length}／${BADGES.length}` },
    timeline: { sub: `${timeline.length}件` },
    recent: { more: ['個体値', () => go('checker')] },
    fieldrec: { more: ['リサーチ', () => go('research')] },
    review: { sub: `${reviews.length}匹` },
    cleanup: { more: ['手持ち', () => go('box')] },
    research: { more: ['記録する', () => go('research')] },
    collect: { sub: `${collect.have}／${collect.total}種`, more: ['図鑑', () => go('dex')] }
  };
  const secCards = new Set(HOME_SECS.find(s => s.id === sec)?.cards || HOME_SECS[0].cards);
  const shown = order.filter(k => edit || (!hidden.has(k) && secCards.has(k)));

  return (
    <div className="home">
      <div className="kpis">
        <Kpi label={t('保存した個体')} value={<><CountUp to={records.length} /><small>匹</small></>} sub={`育成中 ${statusCount.find(x => x[0] === '育成中')?.[1] || 0}匹`} />
        <Kpi label={t('Sランク以上')} value={<><CountUp to={topRanks} /><small>匹</small></>} sub={records.length ? `全体の${Math.round(topRanks / records.length * 100)}%` : ''} tone="gold" />
        <Kpi label={t('平均の総合点')} value={scored.length ? <CountUp to={Math.round(avg * 10) / 10} digits={1} /> : '－'} sub={scored.length ? `${E.toRank(avg)}ランク相当` : ''} />
        <Kpi label={t('チームの1日')} value={hasTeam ? <CountUp to={Math.round(teamTotal)} /> : '－'} sub={hasTeam ? 'エナジー' : 'チーム未設定'} tone="brand" />
      </div>
      <div className="today" role="status">
        <span className="today-h">{t('今日のひとこと')}</span>
        <ul>{today.map((t, i) => <li key={i} className={i === 0 ? 'top' : ''}>{t.go ? <button type="button" onClick={t.go}>{t.text} ›</button> : t.text}</li>)}</ul>
      </div>
      <div className="home-tools">
        <Btn small kind="soft" onClick={() => setReport(weeklyReport({ records, F, R, weeks, hasTeam }))}>{t('📸 週のふり返り画像')}</Btn>
        <Btn small kind={edit ? 'primary' : 'ghost'} onClick={() => setEdit(!edit)}>{t(edit ? '編集を終える' : 'ホームを編集')}</Btn>
        {edit && <Btn small kind="ghost" onClick={() => update('settings', { home: { order: [], hidden: [] } })}>{t('初期の並びにもどす')}</Btn>}
      </div>
      {!edit && <div className="home-secs" role="tablist" aria-label="ホームの表示" onKeyDown={e => {
        const i = HOME_SECS.findIndex(s => s.id === sec);
        const j = e.key === 'ArrowRight' ? (i + 1) % HOME_SECS.length : e.key === 'ArrowLeft' ? (i + HOME_SECS.length - 1) % HOME_SECS.length : e.key === 'Home' ? 0 : e.key === 'End' ? HOME_SECS.length - 1 : -1;
        if (j < 0) return;
        e.preventDefault(); setSec(HOME_SECS[j].id);
        (e.currentTarget.querySelectorAll('button')[j] as HTMLButtonElement | undefined)?.focus();
      }}>
        {HOME_SECS.map(s => <button type="button" key={s.id} role="tab" id={'tab-' + s.id} aria-selected={sec === s.id} aria-controls="home-panel" tabIndex={sec === s.id ? 0 : -1} className={sec === s.id ? 'on' : ''} onClick={() => setSec(s.id)}>{t(s.name)}</button>)}
      </div>}
      {edit && <Note>↑↓でカードの順番を変え、「隠す」で表示しないようにできます。この端末に保存されます。</Note>}
      <div className={`home-grid sec-${edit ? 'all' : sec}`} id="home-panel" role={edit ? undefined : 'tabpanel'} aria-labelledby={edit ? undefined : 'tab-' + sec}>
        {shown.map((k, i) => {
          const title = t(HOME_CARDS.find(c => c[0] === k)![1]);
          const body = cards[k]();
          if (!body && !edit) return null;
          const m = meta[k] || {};
          return (
            <Panel key={k} title={title} sub={m.sub} more={m.more?.[0]} onMore={m.more?.[1]} wide={WIDE.has(k)}
              ctl={edit ? { hidden: hidden.has(k), first: i === 0, last: i === shown.length - 1, move: d => move(k, d), toggle: () => toggle(k) } : undefined}>
              {body || <p className="muted">まだ表示するものがありません。</p>}
            </Panel>
          );
        })}
      </div>
      <p className="fresh">データ：Neroli's Lab（旧SleepAPI）・{new Date(__BUILD_DATE__).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' })}更新・毎日自動で確認・収録{M.pokemon.length}種{synced.lastSync && `・この端末で${new Date(synced.lastSync).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' })}にも確認`}</p>
      {party && <div className="confetti" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} style={{ '--i': i } as React.CSSProperties} />)}</div>}
      {report && (
        <Modal title="週のふり返り" onClose={() => setReport(null)}>
          <Note>画像を長押し（パソコンは右クリック）して保存できます。</Note>
          <img src={report} alt="週のふり返り" className="result-img" />
          <div className="btn-row"><a className="btn primary" href={report} download={`pokesleep_week_${monday()}.png`}>ダウンロード</a></div>
        </Modal>
      )}
    </div>
  );
}
