// アイテム：ミント・たね・進化を、誰に使うと一番伸びるか。持っている数での計画と、ほしいミントの集計も
import { useEffect, useMemo, useState } from 'react';
import { E, XT } from '../lib/master.ts';
import { RANK_COLOR, fmtTop, nf, nf1, type JudgeResult } from '../lib/engine.ts';
import { useStore, setState, toast, replaceRecord } from '../lib/store.ts';
import { allUses, mintSummary, planItems, KIND_SHORT, KIND_NAME, type ItemKind, type ItemUse, type PlanStep } from '../lib/itemplan.ts';
import { judgeItemUse, saveItemUse } from './Checker.tsx';
import { useTeamResult } from './Team.tsx';
import { Card, Seg, Check, Btn, Empty, NumInput, Note, RankBadge, RecName } from '../components/ui.tsx';
import { PokeAvatar } from '../components/icons.tsx';
import type { SavedRecord } from '../lib/types.ts';

type Tab = 'all' | ItemKind;
type Scope = 'all' | 'team' | 'grow';
interface RankChange { a: JudgeResult; b: JudgeResult }

// 判定し直した結果を覚えておく（同じ個体・同じ変更なら計算し直さない）。計算中のものは Promise を持って待つ
const judged = new Map<string, Promise<RankChange | 'ng'>>();
function judgeOnce(x: { key: string; rec: SavedRecord; mod: SavedRecord }) {
  let p = judged.get(x.key);
  if (!p) {
    p = judgeItemUse(x.rec, x.mod).then(r => r || ('ng' as const), () => 'ng' as const);
    judged.set(x.key, p);
  }
  return p;
}
// 上から順に、少しずつ裏で計算する（結果は画面の状態に持たせて、描き直されるようにする）
function useRankChanges(list: { key: string; rec: SavedRecord; mod: SavedRecord }[]) {
  const [done, setDone] = useState<Record<string, RankChange | 'ng'>>({});
  const keys = list.map(x => x.key).join('|');
  useEffect(() => {
    let alive = true;
    (async () => {
      for (const x of list) {
        if (!alive) return;
        const r = await judgeOnce(x);
        if (alive) setDone(d => d[x.key] === r ? d : { ...d, [x.key]: r });
      }
    })();
    return () => { alive = false; };
  }, [keys]); // eslint-disable-line react-hooks/exhaustive-deps
  return (key: string): RankChange | 'busy' | null => { const v = done[key]; return v === undefined ? 'busy' : v === 'ng' ? null : v; };
}

const rankUp = (c: RankChange) => c.b.rankObj.rank !== c.a.rankObj.rank && c.b.total > c.a.total;

export default function Items() {
  const records = useStore(s => s.records);
  const defLv = useStore(s => s.auto.defLv);
  const { R } = useTeamResult();
  const [tab, setTab] = useState<Tab>('all');
  const [scope, setScope] = useState<Scope>('all');
  const [onlyUp, setOnlyUp] = useState(false);
  const [sort, setSort] = useState<'pct' | 'gain'>('pct');
  const [inv, setInv] = useState({ mint: 1, sub: 1, skill: 1 });
  const [plan, setPlan] = useState<{ steps: PlanStep[]; total: number } | null>(null);

  const uses = useMemo(() => allUses(records, defLv), [records, defLv]);
  const teamIds = new Set(R.res.filter(Boolean).map(m => m!.rec?.id).filter(Boolean) as string[]);
  const list = uses
    .filter(u => tab === 'all' || u.kind === tab)
    .filter(u => scope === 'all' || (scope === 'team' ? teamIds.has(u.rec.id) : (u.rec.status || '候補') === '育成中'))
    .sort((a, b) => sort === 'pct' ? b.pct - a.pct : b.gain - a.gain);
  const head = list.slice(0, 40);
  const rc = useRankChanges(head);
  const shown = onlyUp ? head.filter(u => { const c = rc(u.key); return c && c !== 'busy' && rankUp(c); }) : head;
  const counting = head.some(u => rc(u.key) === 'busy');
  const mints = useMemo(() => mintSummary(records, defLv), [records, defLv]);

  // チームの中の個体なら、チームでの1日の伸び
  const teamGain = (u: ItemUse) => {
    if (!teamIds.has(u.rec.id)) return null;
    const m = R.res.find(x => x && x.rec && x.rec.id === u.rec.id);
    if (!m) return null;
    const a = XT.memberCalc({ name: m.p.name, lv: m.lv, rec: u.rec }, R.hb - m.hb, R.berrySet, 'solo');
    const b = XT.memberCalc({ name: m.p.name, lv: m.lv, rec: u.mod }, R.hb - m.hb, R.berrySet, 'solo');
    return a && b ? (b.e.berryE + b.e.ingE + b.e.skillE) - (a.e.berryE + a.e.ingE + a.e.skillE) : null;
  };
  const openSim = (u: { rec: SavedRecord; mod: SavedRecord }) => setState({ simPreset: { id: u.rec.id, minted: !!u.mod.minted, subs: (u.mod.subs || []) as string[], seeds: Number(u.mod.seeds) || 0, evos: Number(u.mod.evos) || 0 }, dash: u.rec.id });
  const used = async (u: { rec: SavedRecord; mod: SavedRecord; label: string; kind: ItemKind; outcomes?: ItemUse['outcomes'] }) => {
    // サブスキルのたねは、どれが上がったかを選んでもらう
    if (u.kind === 'sub' && u.outcomes && u.outcomes.length > 1) {
      openSim(u);
      toast('どのサブスキルが上がったかを選んで、上書き保存してください');
      return;
    }
    const r = await judgeItemUse(u.rec, u.mod);
    if (!r) { toast('計算できませんでした'); return; }
    saveItemUse(u.rec, u.mod, r.b);
    setPlan(p => p && { ...p, steps: p.steps.filter(s => !(s.rec.id === u.rec.id && s.label === u.label)) });
    toast(`${u.rec.pokemon}に${KIND_SHORT[u.kind]}を使った内容で保存しました`);
  };

  if (!records.length) return <div className="page-grid"><Card title="アイテムの使い先"><Empty>個体を保存すると、ミントやたねを誰に使うと一番伸びるかが出ます。</Empty></Card></div>;

  return (
    <div className="page-grid">
      <Card wide title="アイテムの使い先" sub={`${list.length}件`}>
        <div className="sticky-ctrl items-tabs">
          <Seg value={tab} onChange={v => setTab(v)} options={[['all', 'すべて'], ['mint', 'ミント'], ['sub', 'サブのたね'], ['skill', 'スキルのたね'], ['evo', '進化']] as const} />
        </div>
        <div className="ctrl items-ctrl">
          <Seg value={scope} onChange={v => setScope(v)} options={[['all', '手持ち全員'], ['team', 'チーム'], ['grow', '育成中']] as const} size="sm" />
          <select value={sort} onChange={e => setSort(e.target.value as 'pct' | 'gain')} aria-label="並べかえ"><option value="pct">伸び率の順</option><option value="gain">1日の伸びの順</option></select>
          <Check checked={onlyUp} onChange={setOnlyUp}>ランクが上がるものだけ</Check>
        </div>
        {counting && <p className="cap"><span className="spin" />ランクの変化を計算中…（上から順に出ます）</p>}
        {shown.length ? (
          <div className="use-list">
            {shown.map(u => {
              const c = rc(u.key), tg = teamGain(u);
              return (
                <div key={u.key} className="use-row">
                  <button type="button" className="use-main" onClick={() => openSim(u)}>
                    <PokeAvatar p={E.pokeByName(u.rec.pokemon)} size={34} />
                    <span className="use-who"><b><RecName r={u.rec} /></b><small>{u.rec.memo ? u.rec.memo + '・' : ''}Lv{u.lv}・{u.rec.rank} {u.rec.total === '' ? u.rec.main : u.rec.total}点</small></span>
                    <span className="use-what"><span className={`use-k ${u.kind}`}>{KIND_SHORT[u.kind]}</span><small>{u.label}</small></span>
                    <span className="use-g">+{nf1(u.pct)}%<small>+{nf(u.gain)}/日</small>{tg !== null && Math.abs(tg) >= 1 && <small className="good-t">チーム +{nf(tg)}/日</small>}</span>
                    <span className="use-rank">{c === 'busy' ? <span className="muted">…</span> : c ? <><span className="rk-pair"><RankBadge rank={c.a.rankObj.rank} size="sm" />→<RankBadge rank={c.b.rankObj.rank} size="sm" /></span><small>{nf1(c.a.total)}→{nf1(c.b.total)}点・上位{fmtTop(c.b.topPct)}</small></> : '－'}</span>
                  </button>
                  <Btn small kind="soft" onClick={() => used(u)}>使った</Btn>
                </div>
              );
            })}
          </div>
        ) : <Empty>{onlyUp ? (counting ? '計算が終わるとここに出ます。' : 'ランクが上がる使い方はありません。') : 'この条件で伸びる個体はありません。'}</Empty>}
        <p className="cap">伸びは、評価した型の1日の期待値（今のレベル、レベル未入力はLv{defLv}）。ランクと上位％は判定と同じ基準で計算し直しています。行を押すと、その個体の「アイテムを使ったら」がこの中身で開きます。「使った」はゲームで使ったあとに押してください（上書き保存されます）。</p>
      </Card>

      <Card title="持っている数で計画" sub="伸びの合計がいちばん大きくなる使い方">
        <div className="inv">
          {(['mint', 'sub', 'skill'] as const).map(k => (
            <label key={k}><span>{KIND_NAME[k]}</span><NumInput value={inv[k]} min={0} max={k === 'mint' ? 2 : 30} width={70} label={`${KIND_NAME[k]}の数`} onChange={v => { setInv({ ...inv, [k]: v }); setPlan(null); }} /><small>個</small></label>
          ))}
        </div>
        <div className="btn-line"><Btn kind="primary" small onClick={() => setPlan(planItems(records, inv, defLv))}>計画を作る</Btn></div>
        {plan && (plan.steps.length ? <>
          <ol className="next-steps">
            {plan.steps.map((s, i) => (
              <li key={i}><b>{s.rec.pokemon}{s.rec.memo && <small>｜{s.rec.memo}</small>}</b><span>{KIND_SHORT[s.kind]}</span><em>+{nf1(s.pct)}%</em><small className="muted">{s.label}・+{nf(s.gain)}/日 <button type="button" className="link-btn blue" onClick={() => used({ rec: records.find(r => r.id === s.rec.id) || s.rec, mod: s.mod, label: s.label, kind: s.kind })}>使った</button></small></li>
            ))}
          </ol>
          <p className="cap">合計 +{nf(plan.total)}/日。同じ個体に重ねて使うと伸びるときは、続けて出します（2つ目は1つ目を使ったあとの伸び）。</p>
        </> : <Note>この数で伸びる使い方はありません。</Note>)}
      </Card>

      <Card title="まっしろミントのまとめ" sub={mints.up.length ? `${mints.up.length}匹が伸びる` : ''}>
        {mints.up.length ? (
          <div className="demand">
            <div className="dm-row"><b>使うと伸びる</b><span className="dm-n">{mints.up.length}匹</span>
              <span className="dm-who">{mints.up.slice(0, 8).map(({ rec: r, pct }) => <button type="button" key={r.id} title={`${r.pokemon}（${r.nature}）+${nf1(pct)}%`} aria-label={`${r.pokemon}（${r.nature}）を開く`} onClick={() => setState({ dash: r.id })}><PokeAvatar p={E.pokeByName(r.pokemon)} size={20} /></button>)}{mints.up.length > 8 && <small>…</small>}</span></div>
            {mints.down.length > 0 && <div className="dm-row"><b>使うと下がる</b><span className="dm-n">{mints.down.length}匹</span>
              <span className="dm-who">{mints.down.slice(0, 8).map(({ rec: r, pct }) => <button type="button" key={r.id} title={`${r.pokemon}（${r.nature}）${nf1(pct)}%`} aria-label={`${r.pokemon}（${r.nature}）を開く`} onClick={() => setState({ dash: r.id })}><PokeAvatar p={E.pokeByName(r.pokemon)} size={20} /></button>)}{mints.down.length > 8 && <small>…</small>}</span></div>}
          </div>
        ) : <p className="muted">まっしろミントで伸びる個体はありません。</p>}
        <p className="cap">まっしろミントは、性格の上がる・下がる効果をどちらもなくすアイテムです（好きな性格には変えられません）。下がっている能力のほうが大事な個体ほど伸びます。持てるのは2個までです。</p>
      </Card>
    </div>
  );
}
