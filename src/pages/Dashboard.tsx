// 個体ダッシュボード：保存した個体を図やグラフでくわしく表示する
import { useEffect, useMemo, useState, type ReactNode, useRef } from 'react';
import { M, E, XT } from '../lib/master.ts';
import { TYPE_SHORT, STAT_SHORT, RANK_COLOR, fmtTop, fmtTime, r1, nf, nf1, type JudgeResult } from '../lib/engine.ts';
import { useStore, setState, getState, addToTeam, openGrow, toast, replaceRecord } from '../lib/store.ts';
import { Card, Badge, Tiles, Note, SecTitle, Btn, Chip, copyText, Field, Seg, RankBadge, useDialog } from '../components/ui.tsx';
import { Gauge, Donut, GrowthChart, Radar, BarList } from '../components/charts.tsx';
import { PokeAvatar, BerryIcon, BERRY_TYPE, ingIcon, SubDot, OfficialLink } from '../components/icons.tsx';
import { scoreOf } from './SavedList.tsx';
import { loadRecordToChecker, judgeItemUse, saveItemUse } from './Checker.tsx';
import { shareUrl } from '../lib/insights.ts';
import { evosLeft } from '../lib/itemplan.ts';
import { getShot, delShot } from '../lib/shots.ts';
import Explain from '../components/Explain.tsx';
import type { GrowthRow } from '../components/charts.tsx';
import type { EvalType, EvResult, SavedRecord, StatKey } from '../lib/types.ts';

type Axis = [string, (x: EvResult) => number];
type FmtRow = [string, (x: EvResult) => string];

export default function Dashboard({ id, shared }: { id?: string | null; shared?: SavedRecord | null }) {
  const records = useStore(s => s.records);
  const rec = shared || records.find(r => r.id === id);
  const owned = !!rec && records.some(r => shared ? r.pokemon === rec.pokemon && r.nature === rec.nature && (r.subs || []).join() === (rec.subs || []).join() : r.id === rec.id);
  const p = rec ? E.pokeByName(rec.pokemon) : null;
  const initLv = rec ? (Number(rec.curLv) || Math.min(60, Number((String(rec.capLabel || '').match(/\d+/) || [50])[0]) || 50)) : 50;
  const [lv, setLv] = useState(initLv);
  useEffect(() => { setLv(initLv); window.scrollTo({ top: 0 }); }, [id]); // eslint-disable-line
  const close = () => { if (shared) { setState({ shared: null }); try { history.replaceState(null, '', '#home'); } catch { /* 無視 */ } } else setState({ dash: null }); };
  const share = async () => { if (!rec) return; toast(await copyText(shareUrl(rec)) ? 'この個体を見せるリンクをコピーしました（メモは入りません）' : 'コピーできませんでした'); };
  const keepShared = () => { if (!rec) return; const now = Date.now(); const id2 = 'r' + now.toString(36) + Math.random().toString(36).slice(2, 7); const d = new Date(); setState(s => ({ records: [{ ...rec, id: id2, ts: now, upd: now, date: `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`, memo: 'もらった個体', tags: [], status: '候補' }, ...s.records], shared: null, dash: id2 })); toast('手持ちに保存しました'); };
  const dlg = useRef<HTMLDivElement>(null);
  useDialog(dlg, () => close());

  const growth = useMemo(() => {
    if (!rec || !p || !p.ev) return [];
    const out: GrowthRow[] = [];
    for (let l = 1; l <= 70; l++) { const e = XT.recEv(rec, l)!, n = XT.recNeutral(rec, l)!; out.push({ lv: l, b: e.berryE, i: e.ingE, s: e.skillRP, n: n.metric.all }); }
    return out;
  }, [rec, p]);
  const radar = useMemo(() => {
    if (!rec || !p || !p.ev) return null;
    const b = XT.recBase(rec, 60)!;
    const type = p.type;
    const ideal = E.evIdeal(b, type);
    const iE = E.evOf(E.refBase(b), ideal.nature, ideal.subs);
    const e = XT.recEv(rec, 60)!, n = XT.recNeutral(rec, 60)!;
    const axes: Axis[] = [['おてつだいの速さ', x => 1 / x.freq], ['食材確率', x => x.ingP], ['スキル確率', x => x.skillP], ['最大所持数', x => x.carry], ['スキルLv', x => x.skillLv], ['1日の期待値', x => x.metric[type]]];
    const vals = axes.map(([, f]) => { const a = f(n), z = f(iE), v = f(e); if (Math.abs(z - a) < 1e-12) return v > a + 1e-12 ? 1.1 : (v < a - 1e-12 ? -0.2 : 0.5); return Math.max(-0.3, Math.min(1.3, (v - a) / (z - a))); });
    return { axes: axes.map(a => a[0]), vals, e, n, iE, type };
  }, [rec, p]);

  if (!rec) return null;
  if (!p || !p.ev) return (
    <div className="dash"><div className="dash-bar"><button type="button" className="btn sm ghost" onClick={close}>← もどる</button><b>個体ダッシュボード</b><span /></div>
      <div className="dash-in"><Card><Note>このポケモンのデータがないため表示できません。</Note></Card></div></div>
  );
  const total = scoreOf(rec);
  const nat = rec.minted ? E.NEUTRAL() : E.natureByName(rec.nature);
  const bt = BERRY_TYPE[p.ev.berry] || ['', '#9aa5b1'];
  const subs = (rec.subs || []).map(n => n ? E.subByName(n) : null);
  const e = XT.recEv(rec, lv)!, n = XT.recNeutral(rec, lv)!;
  const parts: [string, number, string][] = [['きのみ', e.berryE, 'var(--berry)'], ['食材', e.ingE, 'var(--ing)'], ['スキル', e.skillRP, 'var(--skill)']];
  const sum = parts.reduce((t, x) => t + x[1], 0) || 1;
  const rel = n && n.metric.all > 0 ? (e.metric.all / n.metric.all - 1) * 100 : 0;
  const ings = Object.keys(e.ingBreak).filter(k => e.ingBreak[k] > 0.005).sort((a, b) => e.ingBreak[b] - e.ingBreak[a]);
  const same = records.filter(r => r.pokemon === rec.pokemon).sort((a, b) => scoreOf(b) - scoreOf(a));
  const pev = p.ev;
  const ingSlots = [0, 1, 2].map(k => {
    const nm = k === 0 ? (pev.slots[0][0] && pev.slots[0][0].n) : String([rec.ing30, rec.ing60][k - 1] || '').replace(/×.*/, '');
    return (pev.slots[k] || []).find(x => x.n === nm) || (pev.slots[k] || [])[0];
  });

  return (
    <div className="dash" role="dialog" aria-modal="true" aria-label="個体ダッシュボード" ref={dlg} tabIndex={-1}>
      <div className="dash-bar"><button type="button" className="btn sm ghost" onClick={close}>← もどる</button><b>{shared ? '見せてもらった個体' : '個体ダッシュボード'}</b><span /></div>
      <div className="dash-in">
        {shared && <div className="callout wide-note">リンクで見せてもらった個体です。{owned ? 'すでに手持ちにあります。' : '「手持ちに保存」で自分の手持ちに入れられます。'}</div>}
        {shared && <CompareMine rec={shared} />}
        <Card className="ds-hero">
          <div className="ds-head">
            <PokeAvatar p={p} size={64} />
            <div className="ds-name"><b>{rec.pokemon}</b>{rec.memo && <span>{rec.memo}</span>}
              <div className="chip-row"><Badge tone={p.type}>{TYPE_SHORT[p.type]}得意</Badge>{rec.status && <Badge tone="gray">{rec.status}</Badge>}{rec.verdict && <Badge tone="dark">{rec.verdict}</Badge>}</div>
              <OfficialLink name={rec.pokemon} small />
            </div>
            <div className="ds-rank"><RankBadge rank={rec.rank} size="lg" /></div>
          </div>
          <Gauge total={total} small />
          <Tiles cols={3} items={[
            { label: '総合', value: `${total}点`, sub: rec.typeLabel },
            { label: '上位', value: rec.topPct !== '' && rec.topPct !== undefined ? fmtTop(rec.topPct) : '－', sub: 'ランダムな個体の中で' },
            { label: '期待値', value: rec.evScore !== '' && rec.evScore !== undefined ? rec.evScore + '%' : '－', sub: '理想個体比' }
          ]} />
          <Note>保存日 {rec.date}{rec.capLabel && '・' + rec.capLabel}{rec.energyLabel && '・' + rec.energyLabel}</Note>
        </Card>

        <Card title="プロフィール">
          <div className="ds-prof">
            <div><span className="k">きのみ</span><span className="v"><BerryIcon name={p.ev.berry} /> {p.ev.berry}<small>（{bt[0]}）</small></span></div>
            <div><span className="k">メインスキル</span><span className="v">{p.skill}</span></div>
            <div><span className="k">性格</span><span className="v">{nat.name} {nat.up ? <><small className="up">↑{STAT_SHORT[nat.up as StatKey]}</small><small className="down">↓{STAT_SHORT[nat.down as StatKey]}</small></> : <small>補正なし</small>}</span></div>
            <div><span className="k">進化・たね</span><span className="v">進化{rec.evos === '' || rec.evos === undefined ? '－' : rec.evos}回・スキルのたね{rec.seeds || 0}個</span></div>
          </div>
          <SecTitle>食材（Lv1・30・60）</SecTitle>
          <div className="ds-ings">{ingSlots.map((o, i) => o && <div key={i} className={`ds-ing ${lv < [1, 30, 60][i] ? 'off' : ''}`} aria-label={lv < [1, 30, 60][i] ? `Lv${[1, 30, 60][i]}で解放（まだ）` : undefined}><span className="ic">{ingIcon(o.n)}</span><b>{o.n}</b><span>×{o.a}</span><small>Lv{[1, 30, 60][i]}</small></div>)}</div>
          <SecTitle>サブスキル（解放レベル）</SecTitle>
          <div className="ds-tl">{M.levels.map((l, i) => <div key={l.lv} className={`it ${lv >= l.lv ? 'on' : ''}`}><span className="lv">Lv{l.lv}</span><SubDot rank={subs[i]?.rank || ''} /><span className="nm">{subs[i]?.name || '－'}</span></div>)}</div>
        </Card>

        <Card title="レベルで見る">
          <div className="sim-lv"><span>レベル</span><b>Lv{lv}</b></div>
          <input type="range" className="range" min="1" max="70" value={lv} onChange={ev => setLv(Number(ev.target.value))} aria-label="レベル" />
          <div className="ds-now">
            <Donut parts={parts} center={['1日の合計', nf(sum)]} />
            <div className="ds-leg">
              {parts.map(([nm, v, col]) => <div key={nm}><i style={{ background: col }} />{nm}<b>{nf(v)}</b><small>{Math.round(v / sum * 100)}%</small></div>)}
              <div className="ds-rel">基準個体より <b className={rel >= 0 ? 'good-t' : 'bad-t'}>{rel >= 0 ? '+' : ''}{r1(rel)}%</b></div>
            </div>
          </div>
          <Tiles cols={3} items={[
            { label: 'きのみ', value: `${nf1(e.berries)}個`, sub: <><BerryIcon name={p.ev.berry} size={12} /> 1個{e.bp}</> },
            { label: '食材', value: `${nf1(e.ingCount)}個`, sub: `確率${Math.round(e.ingP * 1000) / 10}%` },
            { label: 'スキル', value: `${nf1(e.procs)}回`, sub: `Lv${e.skillLv}・確率${Math.round(e.skillP * 1000) / 10}%` },
            { label: 'おてつだい時間', value: fmtTime(e.freq), sub: 'げんき補正前' },
            { label: 'おてつだい', value: `${nf1(e.helpsDay + e.helpsNight)}回`, sub: '1日' },
            { label: '最大所持数', value: `${e.carry}個`, sub: e.nightSneak > 0.05 ? '夜にあふれる' : 'あふれない' }
          ]} />
          <Explain e={e} level={lv} />
          {ings.length > 0 && <><SecTitle>1日に集まる食材</SecTitle><BarList color="var(--ing)" rows={ings.map(k => ({ label: <>{ingIcon(k)} {k}</>, v: e.ingBreak[k], text: nf1(e.ingBreak[k]) + '個' }))} /></>}
        </Card>

        {!shared && <ItemSim rec={rec} lv={lv} />}
        {!shared && <ShotView id={rec.id} />}

        <Card title="レベルごとの1日の期待値" wide>
          <div className="legend"><span><i style={{ background: 'var(--berry)' }} />きのみ</span><span><i style={{ background: 'var(--ing)' }} />食材</span><span><i style={{ background: 'var(--skill)' }} />スキル（評価値）</span><span><i className="dash-i" />基準個体の合計</span></div>
          <GrowthChart rows={growth} cur={lv} />
          <Note>指でなぞると、そのレベルの数値が出ます。縦の点線はサブスキル・食材が増えるレベルです。</Note>
        </Card>

        {radar && (
          <Card title="能力のバランス" sub="Lv60">
            <Radar axes={radar.axes} values={radar.vals} />
            <div className="legend center"><span><i style={{ background: 'var(--brand)' }} />この個体</span><span><i className="ring gold" />理想個体＝100</span><span><i className="ring dashed" />基準個体＝0</span></div>
            <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl">
              <thead><tr><th>能力</th><th>この個体</th><th>基準</th><th>理想</th></tr></thead>
              <tbody>{([['おてつだい時間', x => fmtTime(x.freq)], ['食材確率', x => (Math.round(x.ingP * 1000) / 10) + '%'], ['スキル確率', x => (Math.round(x.skillP * 1000) / 10) + '%'], ['最大所持数', x => x.carry + '個'], ['スキルLv', x => 'Lv' + x.skillLv], ['1日の期待値', x => nf(x.metric[radar.type])]] as FmtRow[])
                .map(([k, f]) => <tr key={k}><td>{k}</td><td><b>{f(radar.e)}</b></td><td>{f(radar.n)}</td><td>{f(radar.iE)}</td></tr>)}</tbody>
            </table></div>
          </Card>
        )}

        <Card title="同じポケモンの保存個体">
          {same.length < 2 ? <Note>同じポケモンの保存個体はこの1匹だけです。</Note> : <>
            <BarList rows={same.map((r, i) => ({ me: r.id === rec.id, label: <>{i + 1}. {r.memo || r.nature}<small> {r.rank}</small></>, v: scoreOf(r), text: scoreOf(r) + '点', color: RANK_COLOR[r.rank], onClick: r.id !== rec.id ? () => setState({ dash: r.id }) : undefined }))} />
            <Note>ほかの個体を押すと、その個体のダッシュボードに切りかわります。</Note>
          </>}
          <div className="chip-row">{(rec.tags || []).map(t => <Chip key={t}>{t}</Chip>)}</div>
        </Card>

        <Card wide>
          <div className="btn-line center">
            {shared && !owned && <Btn kind="primary" onClick={keepShared}>手持ちに保存</Btn>}
            <Btn kind={shared ? 'soft' : 'primary'} onClick={() => { setState({ shared: null }); loadRecordToChecker(rec); }}>チェッカーに読みこむ</Btn>
            {!shared && <Btn kind="soft" onClick={() => { setState({ dash: null }); addToTeam(rec.pokemon, rec.id); }}>チームに入れる</Btn>}
            {!shared && <Btn kind="soft" onClick={() => { setState({ dash: null }); openGrow(rec.pokemon, Number(rec.curLv) || 1); }}>育成計算</Btn>}
            {!shared && <Btn kind="soft" onClick={() => loadRecordToChecker(rec, true)}>修正する</Btn>}
            {!shared && <Btn kind="soft" onClick={share}>リンクで見せる</Btn>}
          </div>
        </Card>
      </div>
    </div>
  );
}

// 比べっこ：見せてもらった個体と、自分の同じポケモンのベストを並べる
function CompareMine({ rec }: { rec: SavedRecord }) {
  const records = useStore(s => s.records);
  const mine = records.filter(r => r.pokemon === rec.pokemon && r.id !== rec.id).sort((a, b) => sc(b) - sc(a))[0];
  if (!mine) return <div className="callout wide-note">自分の手持ちには{rec.pokemon}がいません。</div>;
  const en = (r: SavedRecord) => { const m = XT.memberCalc({ name: r.pokemon, lv: 50, rec: r }, 0, new Set(), 'solo'); return m ? m.e.berryE + m.e.ingE + m.e.skillE : 0; };
  const a = en(rec), b = en(mine);
  const rows: [string, ReactNode, ReactNode, number][] = [
    ['総合点', `${sc(rec)}点`, `${sc(mine)}点`, sc(rec) - sc(mine)],
    ['ランク', rec.rank, mine.rank, 0],
    ['1日のエナジー（Lv50）', nf(a), nf(b), a - b],
    ['性格', rec.nature, mine.nature, 0],
    ['サブスキル', (rec.subs || []).filter(Boolean).join('／') || '－', (mine.subs || []).filter(Boolean).join('／') || '－', 0]
  ];
  return (
    <Card wide title="自分のベストと比べる" sub={mine.memo || ''}>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl cmp-tbl">
        <thead><tr><th /><th>見せてもらった個体</th><th>自分のベスト</th></tr></thead>
        <tbody>{rows.map(([k, x, y, d]) => <tr key={k}><th>{k}</th><td className={d > 0 ? 'win' : ''}>{x}</td><td className={d < 0 ? 'win' : ''}>{y}</td></tr>)}</tbody>
      </table></div>
      <p className="cap">{sc(rec) > sc(mine) ? `見せてもらった個体のほうが${r1(sc(rec) - sc(mine))}点高いです。` : sc(rec) < sc(mine) ? `自分のベストのほうが${r1(sc(mine) - sc(rec))}点高いです。` : '同じ点数です。'}1日のエナジーは補正なし・Lv50でくらべています。</p>
    </Card>
  );
}
const sc = (r: SavedRecord) => Number(r.total === '' ? r.main : r.total) || 0;

// アイテムを使ったら：ミント・サブスキルのたね・メインスキルのたね・進化で、期待値と評価がどう変わるか
function ItemSim({ rec, lv }: { rec: SavedRecord; lv: number }) {
  const p = E.pokeByName(rec.pokemon);
  const b0 = XT.recBase(rec, lv);
  const subs0 = ([...(rec.subs || []), '', '', '', '', ''] as string[]).slice(0, 5);
  const [minted, setMinted] = useState(!!rec.minted);
  const [subs, setSubs] = useState<string[]>(subs0);
  const [seeds, setSeeds] = useState(0);
  const [evos, setEvos] = useState(0);
  const [res, setRes] = useState<{ a: JudgeResult; b: JudgeResult } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // アイテムのページから開いたときは、その中身を選んだ状態にする
    const pre = getState().simPreset;
    if (pre && pre.id === rec.id) {
      setMinted(!!rec.minted || !!pre.minted); setSubs(([...pre.subs, '', '', '', '', '']).slice(0, 5));
      setSeeds(Math.max(0, pre.seeds - (Number(rec.seeds) || 0))); setEvos(Math.max(0, pre.evos - (Number(rec.evos) || 0)));
      setState({ simPreset: null });
      setTimeout(() => document.getElementById('item-sim')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
    } else { setMinted(!!rec.minted); setSubs(subs0); setSeeds(0); setEvos(0); }
  }, [rec.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const baseSeeds = Number(rec.seeds) || 0, baseEvos = b0 ? b0.evos : Number(rec.evos) || 0;
  const maxEvos = evosLeft(rec);
  const mod: SavedRecord = { ...rec, minted, subs, seeds: baseSeeds + seeds, evos: baseEvos + evos };
  const changed = minted !== !!rec.minted || subs.join() !== subs0.join() || seeds > 0 || evos > 0;
  // 評価（総合点・ランク）は判定し直して比べる（少し待ってから計算）
  useEffect(() => {
    if (!changed) { setRes(null); return; }
    let alive = true;
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const r = await judgeItemUse(rec, mod);
        if (alive) setRes(r);
      } finally { if (alive) setBusy(false); }
    }, 350);
    return () => { alive = false; clearTimeout(t); };
  }, [rec.id, minted, subs.join(), seeds, evos]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p || !p.ev || !b0) return null;
  const t: EvalType = rec.type || 'all';
  const e0 = XT.recEv(rec, lv)!, e1 = XT.recEv(mod, lv)!;
  const row = (k: string, a: number, b: number, fmt = nf) => { const d = b - a; return <tr key={k}><th>{k}</th><td>{fmt(a)}</td><td><b>{fmt(b)}</b></td><td className={d > 0.05 ? 'good-t' : d < -0.05 ? 'bad-t' : 'muted'}>{Math.abs(d) < 0.05 ? '±0' : (d > 0 ? '+' : '') + fmt(d)}{a > 0 && Math.abs(d) >= 0.05 ? <small> ({d > 0 ? '+' : ''}{nf1(d / a * 100)}%)</small> : null}</td></tr>; };
  const reset = () => { setMinted(!!rec.minted); setSubs(subs0); setSeeds(0); setEvos(0); };
  const save = () => { if (!res) return; saveItemUse(rec, mod, res.b); toast('アイテムを使った内容で上書きしました'); reset(); };
  const nat0 = E.natureByName(rec.nature);
  const owned = subs0.filter(Boolean);
  return (
    <Card title="アイテムを使ったら" sub={`Lv${lv}で比べる`} wide id="item-sim">
      <div className="sim-ctrl">
        <Field label="まっしろミント（性格の補正をなくす）">{rec.minted ? <span className="muted">使用ずみ（{rec.nature}の補正なし）</span> : nat0.up ? <Seg value={minted ? 1 : 0} options={[[0, `使わない（${rec.nature}）`], [1, '使う（補正なし）']] as const} onChange={v => setMinted(!!v)} /> : <span className="muted">{rec.nature}は補正なしの性格なので変わりません</span>}</Field>
        <Field label={`メインスキルのたね（スキルLv${e0.skillLv}→${e1.skillLv}）`}><Seg value={seeds} options={[0, 1, 2, 3].map(n => [n, n ? `+${n}個` : 'なし'] as const)} onChange={setSeeds} /></Field>
        {maxEvos > 0 && <Field label={`進化（あと${maxEvos}回できる）`}><Seg value={evos} options={Array.from({ length: maxEvos + 1 }, (_, n) => [n, n ? `+${n}回` : 'しない'] as const)} onChange={setEvos} /></Field>}
        <div className="sim-subs">
          <span className="lbl">サブスキルのたね（上げられる枠が2つ以上あるときは、どれが上がるかはランダム。上がったものを選んでください）</span>
          {subs0.map((s0, i) => {
            const up0 = s0 && M.subSeedUpgrade[s0];
            const up = up0 && !owned.includes(up0) ? up0 : '';
            if (!s0) return null;
            return (
              <label key={i} className="sim-sub">
                <small>Lv{M.levels[i].lv}</small>
                <select value={subs[i]} onChange={e => setSubs(ss => ss.map((x, k) => k === i ? e.target.value : x))} aria-label={`Lv${M.levels[i].lv}のサブスキル`}>
                  <option value={s0}>{s0}（今）</option>
                  {up && <option value={up}>{up}（たねで変える）</option>}
                </select>
              </label>
            );
          })}
        </div>
      </div>
      {changed ? <>
        <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl sim-tbl">
          <thead><tr><th /><th>今</th><th>使ったら</th><th>変化</th></tr></thead>
          <tbody>
            {res ? <>
              {row('総合点', res.a.total, res.b.total, nf1)}
              <tr><th>ランク</th><td>{res.a.rankObj.rank}</td><td><b style={{ color: RANK_COLOR[res.b.rankObj.rank] }}>{res.b.rankObj.rank}</b></td><td>{res.a.rankObj.rank === res.b.rankObj.rank ? 'そのまま' : res.b.total > res.a.total ? <span className="good-t">↑ 上がる</span> : <span className="bad-t">↓ 下がる</span>}</td></tr>
              <tr><th>上位</th><td>{fmtTop(res.a.topPct)}</td><td><b>{fmtTop(res.b.topPct)}</b></td><td /></tr>
            </> : <tr><td colSpan={4} className="muted">{busy ? '評価を計算中…' : ''}</td></tr>}
            {row(`1日の期待値（${({ berry: 'きのみ型', ingredient: '食材型', skill: 'スキル型', all: 'オール' } as Record<string, string>)[t]}）`, e0.metric[t], e1.metric[t])}
            {row('きのみのエナジー', e0.berryE, e1.berryE)}
            {row('食材の数', e0.ingCount, e1.ingCount, nf1)}
            {row('スキルの回数', e0.procs, e1.procs, nf1)}
            {row('スキル評価値', e0.skillRP, e1.skillRP)}
            {row('最大所持数', e0.carry, e1.carry, nf1)}
          </tbody>
        </table></div>
        <div className="btn-row">
          <Btn small kind="primary" disabled={!res || busy} onClick={save}>この内容で上書き保存</Btn>
          <Btn small kind="ghost" onClick={reset}>もとにもどす</Btn>
        </div>
        <p className="cap">期待値はLv{lv}（上のスライダー）で、総合点・ランクは判定と同じ基準で計算しています。上書き保存は、実際にアイテムを使ったあとに押してください。</p>
      </> : <p className="muted">まっしろミント・たね・進化を選ぶと、今の個体とくらべてどれだけ変わるかが出ます。</p>}
    </Card>
  );
}

// 読み取りに使ったスクショ（端末に残っていれば）
function ShotView({ id }: { id: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  useEffect(() => {
    let on = true;
    void getShot(id).then(s => { if (on) setUrl(s ? s.url : null); });
    return () => { on = false; };
  }, [id]);
  if (!url) return null;
  return (
    <Card title="読み取りに使った画像" sub="この端末だけに保存">
      <button type="button" className={`shot-thumb ${big ? 'big' : ''}`} onClick={() => setBig(!big)} aria-label={big ? '画像を小さくする' : '画像を大きくする'}><img src={url} alt="保存したときのスクショ" /></button>
      <div className="btn-line"><Btn small kind="ghost" onClick={() => { void delShot(id).then(() => { setUrl(null); toast('画像を消しました'); }); }}>この画像を消す</Btn></div>
    </Card>
  );
}
