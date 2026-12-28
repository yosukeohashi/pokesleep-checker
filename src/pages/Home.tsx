// ホーム（ダッシュボード）：手持ち・チーム・育成・最近の判定と同期を1画面で見わたす
import { useMemo, useState, type ReactNode } from 'react';
import { M, E, XT, eventOf, cookCap, sortedEvPokemon } from '../lib/master.ts';
import { RANK_COLOR, TYPE_SHORT, fmtTop, nf, nf1 } from '../lib/engine.ts';
import { useStore, setState, update, go, toast } from '../lib/store.ts';
import { syncNow, cloudReady } from '../lib/cloud.ts';
import { Btn, Badge } from '../components/ui.tsx';
import { Donut, BarList, HistoryChart, type HistPoint } from '../components/charts.tsx';
import { PokeAvatar, BerryIcon } from '../components/icons.tsx';
import { scoreOf } from './SavedList.tsx';
import { useTeamResult } from './Team.tsx';
import type { SavedRecord } from '../lib/types.ts';
import type { MemberResult } from '../lib/extras.ts';

const MILESTONES: [number, string][] = [[10, 'サブスキル1つ目'], [25, 'サブスキル2つ目'], [30, '食材2つ目'], [50, 'サブスキル3つ目'], [60, '食材3つ目'], [75, 'サブスキル4つ目'], [100, 'サブスキル5つ目']];

function Panel({ title, sub, more, onMore, children, wide }: { title: string; sub?: string; more?: string; onMore?: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <section className={`hp ${wide ? 'wide' : ''}`}>
      <header className="hp-h">
        <h2>{title}{sub && <small>{sub}</small>}</h2>
        {more && onMore && <button type="button" className="hp-more" onClick={onMore}>{more} ›</button>}
      </header>
      {children}
    </section>
  );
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

export default function Home() {
  const records = useStore(s => s.records);
  const plan = useStore(s => s.plan);
  const cloud = useStore(s => s.cloudState);
  const settings = useStore(s => s.settings);
  const cook = useStore(s => s.cook);
  const { R, team } = useTeamResult();
  const goals = useStore(s => s.goals);
  const autoDefLv = useStore(s => s.auto.defLv);
  const [syncing, setSyncing] = useState(false);
  const open = (id: string) => setState({ dash: id });

  // ---------- 手持ちのまとめ ----------
  const scored = records.filter(r => !XT.isOld(r));
  const avg = scored.length ? scored.reduce((t, r) => t + scoreOf(r), 0) / scored.length : 0;
  const rankCount: Record<string, number> = {};
  records.forEach(r => { rankCount[r.rank] = (rankCount[r.rank] || 0) + 1; });
  const topRanks = ['EX', 'SS', 'S'].reduce((t, k) => t + (rankCount[k] || 0), 0);
  const st = M.extra.recordStatus;
  const statusCount = st.map(k => [k, records.filter(r => (r.status || '候補') === k).length] as const);
  const best = useMemo(() => {
    const m: Record<string, SavedRecord> = {};
    records.forEach(r => { if (!m[r.pokemon] || scoreOf(r) > scoreOf(m[r.pokemon])) m[r.pokemon] = r; });
    return Object.values(m).sort((a, b) => scoreOf(b) - scoreOf(a)).slice(0, 6);
  }, [records]);

  // ---------- チームの成果 ----------
  const hasTeam = R.res.some(Boolean);
  const ev = eventOf(settings);
  const F = useMemo(() => hasTeam ? XT.weekForecast(R, { cat: settings.week.cat, great: settings.week.great, useStock: settings.week.stock, stock: cook.stock, cap: cookCap(cook), lv: cook.lv, event: ev }) : null,
    [R, hasTeam, settings.week, cook, ev]);
  const teamTotal = R.berryE + R.ingE + R.skillE;

  // ---------- 育成の次の一手 ----------
  const growing = records.filter(r => (r.status || '候補') === '育成中');
  const steps = useMemo(() => records.length ? XT.planGrowth(records, { ...plan, maxSteps: 3 }).steps : [], [records, plan]);
  const nextMs = growing.map(r => {
    const lv = Number(r.curLv) || 0;
    const ms = MILESTONES.find(([l]) => l > lv);
    return { r, lv, ms };
  }).filter(x => x.lv > 0 && x.ms).sort((a, b) => (a.ms![0] - a.lv) - (b.ms![0] - b.lv)).slice(0, 4);

  // ---------- 厳選の記録 ----------
  const hist = useMemo(() => {
    const list = records.filter(r => !XT.isOld(r)).slice().sort((a, b) => (a.ts || 0) - (b.ts || 0));
    const pts: HistPoint[] = list.map((r, i) => ({ n: i + 1, v: scoreOf(r), rank: r.rank, label: r.pokemon + (r.memo ? '｜' + r.memo : ''), id: r.id }));
    const sMin = M.ranks.find(r => r.rank === 'S')?.min ?? 70;
    const firstS = pts.find(p => p.v >= sMin);
    let b = -Infinity, ups = 0;
    pts.forEach(p => { if (p.v > b) { b = p.v; ups++; } });
    const sCount = pts.filter(p => p.v >= sMin).length;
    return { pts, firstS, ups, sCount };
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

  // ---------- 今週のフィールド向け ----------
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

  // ---------- 最近 ----------
  const recent = records.slice().sort((a, b) => (b.upd || b.ts || 0) - (a.upd || a.ts || 0)).slice(0, 5);
  const ready = cloudReady();
  const runSync = async () => {
    setSyncing(true);
    const r = await syncNow();
    setSyncing(false);
    toast(r.ok ? '同期しました' : r.error);
  };

  if (!records.length && !hasTeam) return (
    <div className="home">
      <section className="hp wide hero-empty">
        <h2>ようこそ</h2>
        <p>個体値チェッカーで判定して「保存する」を押すと、このホームに手持ちのまとめ・チームの成果・育成の次の一手が並びます。</p>
        <div className="btn-line"><Btn kind="primary" onClick={() => go('checker')}>個体値を判定する</Btn>{!ready && <Btn kind="soft" onClick={() => go('settings')}>ほかの端末と同期する</Btn>}</div>
      </section>
    </div>
  );

  return (
    <div className="home">
      <div className="kpis">
        <Kpi label="保存した個体" value={<>{records.length}<small>匹</small></>} sub={`育成中 ${statusCount.find(x => x[0] === '育成中')?.[1] || 0}匹`} />
        <Kpi label="Sランク以上" value={<>{topRanks}<small>匹</small></>} sub={records.length ? `全体の${Math.round(topRanks / records.length * 100)}%` : ''} tone="gold" />
        <Kpi label="平均の総合点" value={scored.length ? nf1(avg) : '－'} sub={scored.length ? `${E.toRank(avg)}ランク相当` : ''} />
        <Kpi label="チームの1日" value={hasTeam ? nf(teamTotal) : '－'} sub={hasTeam ? 'エナジー' : 'チーム未設定'} tone="brand" />
      </div>

      <div className="home-grid">
        {hist.pts.length > 0 && (
          <Panel title="厳選の記録" sub="保存した順の総合点" wide>
            <div className="hist-stats">
              <span>判定して保存<b>{hist.pts.length}</b>匹</span>
              <span>はじめてのS{hist.firstS ? <b>{hist.firstS.n}匹目</b> : <b>まだ</b>}</span>
              <span>Sランク以上<b>{hist.sCount}</b>匹</span>
              <span>ベスト更新<b>{hist.ups}</b>回</span>
            </div>
            <HistoryChart pts={hist.pts} onPick={open} />
            <p className="cap">●が1匹ずつの総合点（色＝ランク）、線はそれまでのベストです。点を押すとその個体のダッシュボードが開きます。</p>
          </Panel>
        )}
        <Panel title="手持ちのまとめ" sub={`${records.length}匹`} more="手持ち" onMore={() => go('box')}>
          {records.length > 0 ? <>
            <div className="rank-strip" aria-label="ランクの内訳">
              {M.ranks.map(r => rankCount[r.rank] ? <span key={r.rank} style={{ flex: rankCount[r.rank], background: RANK_COLOR[r.rank] }} title={`${r.rank}：${rankCount[r.rank]}匹`}>{r.rank} {rankCount[r.rank]}</span> : null)}
            </div>
            <div className="status-row">
              {statusCount.map(([k, n]) => <button type="button" key={k} onClick={() => { update('box', { status: k }); go('box'); }}><span>{k}</span><b>{n}</b></button>)}
            </div>
            <h3 className="hp-sub">ポケモン別のベスト</h3>
            <BarList max={100} rows={best.map(r => ({ label: <span className="cell-poke"><PokeAvatar p={E.pokeByName(r.pokemon)} size={20} />{r.pokemon}<small> {r.rank}</small></span>, v: Math.max(0, scoreOf(r)), text: scoreOf(r) + '点', color: RANK_COLOR[r.rank], onClick: () => open(r.id) }))} />
          </> : <p className="muted">まだ保存した個体がありません。</p>}
        </Panel>

        <Panel title="チームの成果" sub={hasTeam ? R.isl.name : ''} more="チーム" onMore={() => go('team')}>
          {hasTeam ? <>
            <div className="team-now">
              <Donut parts={[['きのみ', R.berryE, 'var(--berry)'], ['食材', R.ingE, 'var(--ing)'], ['スキル', R.skillE, 'var(--skill)']]} center={['1日', nf(teamTotal)]} />
              <div className="team-mem">
                {R.res.map((m, i) => m && <div key={i} className="tm"><PokeAvatar p={m.p} size={26} /><span>{m.p.name}<small>Lv{m.lv}</small></span></div>)}
              </div>
            </div>
            {F && <>
              <div className="week-line"><span>1週間の予測</span><b>{nf(F.total)}</b><Badge tone="dark">{M.extra.rankNames[F.idx]}</Badge></div>
              {F.next && <div className="progress"><span style={{ width: `${Math.min(100, (F.total - R.isl.th[F.idx]) / Math.max(1, F.next - R.isl.th[F.idx]) * 100)}%` }} /><small>次の{M.extra.rankNames[F.idx + 1]}まで あと{nf(F.next - F.total)}</small></div>}
            </>}
          </> : <><p className="muted">チームにポケモンを入れると、1日のエナジーと1週間の予測が出ます。</p><Btn small kind="primary" onClick={() => go('team')}>チームを組む</Btn></>}
        </Panel>

        <Panel title="育成の次の一手" sub={`かけら${nf(plan.budget)}で`} more="育成" onMore={() => go('grow')}>
          {steps.length > 0 ? (
            <ol className="next-steps">
              {steps.map((s, i) => <li key={i}><b>{s.name}</b>{s.memo && <small>｜{s.memo}</small>}<span>Lv{s.from}→{s.to}</span><em>+{nf(s.gain)}/日</em><small className="muted">かけら{nf(s.shards)}・アメ{nf(s.candies)}</small></li>)}
            </ol>
          ) : <p className="muted">{records.length ? '育成中・候補の個体で、上げると伸びるレベルがありません。手持ちで状態とレベルを入れてください。' : '個体を保存すると、ゆめのかけらを使う順番を提案します。'}</p>}
          {nextMs.length > 0 && <>
            <h3 className="hp-sub">もうすぐ解放（育成中）</h3>
            <ul className="ms-list">
              {nextMs.map(({ r, lv, ms }) => <li key={r.id} onClick={() => open(r.id)}><span>{r.pokemon}{r.memo && <small>｜{r.memo}</small>}</span><span>Lv{lv}→<b>{ms![0]}</b></span><small>{ms![1]}</small></li>)}
            </ul>
          </>}
        </Panel>

        <Panel title="目標" sub={goals.length ? `${goalRows.filter(x => x.done).length}／${goals.length} 達成` : ''}>
          {goalRows.length > 0 ? (
            <ul className="goals">
              {goalRows.map(({ g, need, top, v, done, n }) => (
                <li key={g.id} className={done ? 'done' : ''}>
                  <div className="gl-h">
                    <span className="gl-nm"><PokeAvatar p={E.pokeByName(g.pokemon)} size={22} />{g.pokemon}<b style={{ color: RANK_COLOR[g.rank] }}>{g.rank}以上</b></span>
                    <span className="gl-st">{done ? '✓ 達成' : v === null ? 'まだ0匹' : `あと${nf1(need - v)}点`}</span>
                    <button type="button" className="gl-del" aria-label="目標を消す" onClick={() => delGoal(g.id)}>×</button>
                  </div>
                  <div className="gl-bar"><span style={{ width: `${Math.max(2, Math.min(100, (v ?? 0) / Math.max(1, need) * 100))}%`, background: done ? 'var(--good)' : RANK_COLOR[g.rank] }} /></div>
                  <small className="muted">{top ? <>ベスト {v}点（{top.rank}）・{n}匹判定 <button type="button" className="link-btn" onClick={() => open(top.id)}>見る</button></> : '判定して保存すると進みます'}</small>
                </li>
              ))}
            </ul>
          ) : <p className="muted">「エルフーン S以上」のように目標を決めると、ベストの個体との差が出ます。</p>}
          <div className="goal-add">
            <select value={gPoke} onChange={e => setGPoke(e.target.value)} aria-label="目標のポケモン"><option value="">ポケモンを選ぶ</option>{sortedEvPokemon().map(p => <option key={p.name}>{p.name}</option>)}</select>
            <select value={gRank} onChange={e => setGRank(e.target.value)} aria-label="目指すランク">{['EX', 'SS', 'S', 'A', 'B'].map(r => <option key={r} value={r}>{r}以上</option>)}</select>
            <Btn small kind="primary" onClick={addGoal}>追加</Btn>
          </div>
        </Panel>

        <Panel title="今週のフィールド向け" sub={isl.name} more="フィールド" onMore={() => go('field')}>
          <div className="chip-row fav-row">{favs.length ? favs.map(b => <span key={b} className="chip"><BerryIcon name={b} size={14} />{b}</span>) : <span className="muted">好きなきのみが未設定です（チームのページで選べます）</span>}</div>
          {fieldPicks.length > 0 ? <>
            <BarList max={pickMax} rows={fieldPicks.map(x => ({ label: <span className="cell-poke"><PokeAvatar p={x.m.p} size={20} />{x.m.p.name}{x.fav && <small className="fav"> 好物</small>}<small> Lv{x.m.lv}</small></span>, v: x.v, text: nf(x.v), color: x.fav ? 'var(--berry)' : 'var(--brand)', onClick: x.m.rec ? () => open(x.m.rec!.id) : undefined }))} />
            <div className="btn-line"><Btn small kind="primary" onClick={applyPicks}>この{fieldPicks.length}匹をチームにする</Btn></div>
            <p className="cap">手持ち（控え以外）を1匹ずつ、このフィールドで1日に集めるエナジー（きのみ＋食材＋スキル評価値、好きなきのみは2倍）で並べています。おてつだいボーナスの重なりは含めていません。</p>
          </> : <p className="muted">個体を保存すると、このフィールドで強い順に並べます。</p>}
        </Panel>

        <Panel title="最近の判定" more="個体値" onMore={() => go('checker')}>
          {recent.length > 0 ? (
            <ul className="recent">
              {recent.map(r => (
                <li key={r.id} onClick={() => open(r.id)}>
                  <span className="rk" style={{ color: RANK_COLOR[r.rank] }}>{r.rank}</span>
                  <span className="nm">{r.pokemon}<small>{r.typeLabel || TYPE_SHORT[r.type || ''] || ''}・{r.nature}</small></span>
                  <span className="sc">{scoreOf(r)}点{r.topPct !== '' && r.topPct !== undefined && <small>上位{fmtTop(r.topPct)}</small>}</span>
                </li>
              ))}
            </ul>
          ) : <p className="muted">まだ判定した個体がありません。</p>}
          <div className="sync-line">
            {ready ? <>
              <span className={cloud.error ? 'bad' : 'good-t'}>{cloud.error ? '● 同期エラー：' + cloud.error : cloud.last ? `● 同期済み（${ago(cloud.last)}）` : '● まだ同期していません'}</span>
              <Btn small kind="soft" onClick={runSync} disabled={syncing}>{syncing ? '同期中…' : '今すぐ同期'}</Btn>
            </> : <><span className="muted">端末どうしの同期はオフ</span><Btn small kind="soft" onClick={() => go('settings')}>設定する</Btn></>}
          </div>
        </Panel>
      </div>
    </div>
  );
}
