// チーム編成・おすすめ編成・1週間の予測
import { useMemo, useRef, useState } from 'react';
import { M, E, XT, sortedEvPokemon, allBerries, eventOf, cookCap } from '../lib/master.ts';
import { TYPE_SHORT, nf, nf1 } from '../lib/engine.ts';
import { useStore, update, go, toast } from '../lib/store.ts';
import { Card, Seg, Check, Note, Empty, Badge, Chip, Tiles, NumInput, Btn, SecTitle, TYPE_COLOR, Modal } from '../components/ui.tsx';
import { PokeAvatar, BerryIcon, ingIcon } from '../components/icons.tsx';
import { HBar } from '../components/charts.tsx';
import { shrinkImage, readTeamShot } from '../lib/ai.ts';
import type { TeamMemberState } from '../lib/store.ts';
import type { Goal, Member, TeamOpt, TeamResult } from '../lib/extras.ts';
import type { SavedRecord } from '../lib/types.ts';

const GOALS: [Goal, string, string][] = [
  ['all', '総合', 'きのみ＋食材＋スキル評価値の合計が最大'],
  ['berry', 'きのみ', 'きのみと、エナジー系スキルのエナジーが最大（好きなきのみ2倍込み）'],
  ['ing', '食材', '食材のエナジーが最大'],
  ['recipe', '料理', '選んだ料理を1週間で作れる回数が最大']
];
const withRec = (members: TeamMemberState[], records: SavedRecord[]): Member[] => members.map(m => ({ ...m, rec: m.rec ? records.find(r => r.id === m.rec) || null : null }));
export function useTeamResult() {
  const team = useStore(s => s.team);
  const records = useStore(s => s.records);
  const ev = useStore(s => s.settings.event);
  const opt: TeamOpt = { field: team.field, berries: team.berries, mode: team.mode, event: ev.on ? ev : null };
  const R = useMemo(() => XT.teamResult(withRec(team.members, records), opt), [team, records, ev]); // eslint-disable-line
  return { R, opt, team, records };
}

export default function Team() {
  const { R, opt, team, records } = useTeamResult();
  const pokes = sortedEvPokemon();
  const isl = M.extra.islands[team.field];
  const setMember = (i: number, patch: Partial<TeamMemberState>) => { const members = team.members.slice(); members[i] = Object.assign({}, members[i], patch); update('team', { members }); };
  return (
    <div className="page-grid">
      <AutoTeam opt={opt} R={R} records={records} />
      <Card title="チーム編成" sub="5匹の1日の合計" actions={<TeamShotButton />}>
        <div className="ctrl">
          <select value={team.field} onChange={e => update('team', { field: Number(e.target.value) })} aria-label="フィールド">{M.extra.islands.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}</select>
          <select value={team.mode} onChange={e => update('team', { mode: e.target.value })} aria-label="げんきの計算">{M.energyModes.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}</select>
        </div>
        {isl.berries.length ? <Note>好きなきのみ：{isl.berries.join('・')}（エナジー2倍）</Note> : (
          <>
            <Note>{isl.note}。今週の好きなきのみを3つまで選んでください。</Note>
            <div className="chip-row">{allBerries().map(b => <Chip key={b} on={team.berries.includes(b)} onClick={() => {
              if (team.berries.includes(b)) update('team', { berries: team.berries.filter(x => x !== b) });
              else if (team.berries.length < 3) update('team', { berries: team.berries.concat([b]) });
              else toast('好きなきのみは3つまでです');
            }}><BerryIcon name={b} size={14} />{b}</Chip>)}</div>
          </>
        )}
        <div className="members">
          {team.members.map((m, i) => (
            <div className="member" key={i}>
              <div className="mh"><span>{i + 1}匹目</span>{m.name && <button type="button" className="link-btn" onClick={() => setMember(i, { name: '', lv: 50, rec: '' })}>✕ 外す</button>}</div>
              <div className="row tight">
                <select value={m.name} onChange={e => setMember(i, { name: e.target.value, rec: '' })} aria-label={`${i + 1}匹目のポケモン`}>
                  <option value="">（空き）</option>{pokes.map(p => <option key={p.name}>{p.name}</option>)}
                </select>
                <NumInput value={m.lv} min={1} max={100} width={70} label={`${i + 1}匹目のレベル`} onChange={v => setMember(i, { lv: v })} />
              </div>
              {m.name && (
                <select value={m.rec} onChange={e => { const r = records.find(x => x.id === e.target.value); setMember(i, { rec: e.target.value, lv: r && Number(r.curLv) ? Number(r.curLv) : m.lv }); }} aria-label="個体">
                  <option value="">補正なし・サブスキルなし</option>
                  {records.filter(r => r.pokemon === m.name).map(r => <option key={r.id} value={r.id}>{r.rank} {[r.nature, (r.subs || []).filter(Boolean).slice(0, 2).join('／')].filter(Boolean).join('・')}{r.memo ? '｜' + r.memo : ''}</option>)}
                </select>
              )}
            </div>
          ))}
        </div>
        <Note>個体は「保存した個体」から選べます。選ばないときは補正なし・サブスキルなしで計算します。数字はレベルです。</Note>
      </Card>
      <TeamOut R={R} />
      <Week R={R} />
    </div>
  );
}

function TeamOut({ R }: { R: TeamResult }) {
  if (!R.res.some(Boolean)) return <Card title="チームの1日の合計"><Empty>ポケモンを選ぶと、チームの1日の合計を計算します</Empty></Card>;
  const ings = Object.keys(R.ing).sort((a, b) => R.ing[b] - R.ing[a]);
  const totalE = R.berryE + R.ingE + R.skillE || 1;
  return (
    <Card title="チームの1日の合計">
      <Tiles cols={3} items={[{ label: 'きのみ', value: nf(R.berryE), sub: 'エナジー' }, { label: '食材', value: nf1(R.ingCount), sub: '個' }, { label: 'スキル', value: nf1(R.procs), sub: '回' }]} />
      <HBar parts={[{ w: R.berryE / totalE * 100, color: TYPE_COLOR.berry, label: 'きのみ' }, { w: R.ingE / totalE * 100, color: TYPE_COLOR.ingredient, label: '食材' }, { w: R.skillE / totalE * 100, color: TYPE_COLOR.skill, label: R.skillE / totalE > 0.1 ? 'スキル' : '' }]} />
      <p className="cap">エナジーの内訳（スキルはエナジーを生むスキルだけ）</p>
      <Note>おてつだいボーナス {R.hb}個（チーム全員のおてつだい時間 −{R.hb * 5}％）｜好きなきのみ：{R.berrySet.size ? [...R.berrySet].join('・') : '未設定'}</Note>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl">
        <thead><tr><th>ポケモン</th><th>Lv</th><th>きのみ</th><th>食材</th><th>スキル</th></tr></thead>
        <tbody>
          {R.res.filter(x => !!x).map((r, i) => (
            <tr key={i}><td className="wrap"><span className="cell-poke"><PokeAvatar p={r.p} size={22} />{r.p.name}{R.berrySet.has(r.p.ev.berry) && <Badge tone="berry">好物</Badge>}</span><small className="muted">{r.label}</small></td>
              <td>{r.lv}</td><td>{nf(r.e.berryE)}</td><td>{nf1(r.e.ingCount)}個</td><td>{nf1(r.e.procs)}回</td></tr>
          ))}
          <tr className="total"><td>合計</td><td /><td>{nf(R.berryE)}</td><td>{nf1(R.ingCount)}個</td><td>{nf1(R.procs)}回</td></tr>
        </tbody>
      </table></div>
      <SecTitle>集まる食材（1日／1週間）</SecTitle>
      <div className="chip-row">{ings.map(n => <Chip key={n}>{ingIcon(n)} {n} <b>{nf1(R.ing[n])}</b>／{nf(R.ing[n] * 7)}</Chip>)}</div>
      <SecTitle>メインスキル（1日）</SecTitle>
      <div className="chip-row">{R.res.filter(x => !!x).map((r, i) => <Chip key={i}>{r.p.name}：{r.p.skill} Lv{r.e.skillLv} <b>{nf1(r.e.procs)}</b>回</Chip>)}</div>
      <div className="btn-line"><Btn small kind="primary" onClick={() => { update('cook', { useTeam: true }); go('cook'); }}>この食材で作れる料理を見る</Btn></div>
      <Note>期待値の計算は個体値チェッカーと同じ式です。料理のエナジー、メインスキルの効果（げんき回復など）によるおてつだいの変化は含めていません。</Note>
    </Card>
  );
}

type Found = { team: Member[]; R: TeamResult; n: number };
function AutoTeam({ opt, R: cur, records }: { opt: TeamOpt; R: TeamResult; records: SavedRecord[] }) {
  const A = useStore(s => s.auto);
  const [res, setRes] = useState<Found | 'none' | null>(null);
  const [busy, setBusy] = useState(false);
  const cands = records.filter(r => A.status.includes(r.status || '候補')).filter(r => { const p = M.pokemon.find(x => x.name === r.pokemon); return p && p.ev; })
    .map((r): Member => ({ name: r.pokemon, lv: Number(r.curLv) || A.defLv, rec: r }));
  const goal = GOALS.find(g => g[0] === A.goal) || GOALS[0];
  const run = () => {
    if (A.goal === 'recipe' && !A.recipe) { toast('料理を選んでください'); return; }
    setBusy(true);
    setTimeout(() => { try { setRes(XT.searchTeam(cands, opt, A.goal, A.recipe) || 'none'); } finally { setBusy(false); } }, 30);
  };
  const set = (patch: Partial<typeof A>) => { update('auto', patch); setRes(null); };
  const rc = M.extra.recipes.find(x => x.name === A.recipe);
  const show = (o: TeamResult) => A.goal === 'recipe' && rc ? `${nf1(Math.min(...rc.ings.map(i => (o.ing[i.n] || 0) * 7 / i.a)))}回／週`
    : A.goal === 'berry' ? nf(o.berryE + o.skillE) : A.goal === 'ing' ? nf(o.ingE) : nf(o.berryE + o.ingE + o.skillRP);
  const curHas = cur.res.some(Boolean);
  return (
    <Card title="おすすめ編成" sub="手持ちから5匹を選ぶ">
      <div className="lbl">目的</div>
      <Seg value={A.goal} onChange={v => set({ goal: v })} options={GOALS.map(g => [g[0], g[1]])} />
      <Note>{goal[2]}。フィールドと好きなきのみはチーム編成の設定を使います。</Note>
      {A.goal === 'recipe' && <select value={A.recipe} onChange={e => set({ recipe: e.target.value })} aria-label="料理"><option value="">料理を選ぶ</option>{M.extra.recipes.slice().sort((a, b) => b.value - a.value).map(r => <option key={r.name}>{r.name}</option>)}</select>}
      <div className="lbl">使う個体の状態</div>
      <div className="ctrl">{M.extra.recordStatus.map(k => <Check key={k} checked={A.status.includes(k)} onChange={v => set({ status: v ? A.status.concat([k]) : A.status.filter(x => x !== k) })}>{k}</Check>)}</div>
      <div className="ctrl"><span className="inline">レベル未入力の個体はLv</span><NumInput value={A.defLv} min={1} max={100} width={64} label="レベル未入力の個体のレベル" onChange={v => set({ defLv: v })} /><span className="inline">で計算</span></div>
      <Btn kind="primary" onClick={run} disabled={busy}>{busy ? '計算中…' : 'おすすめ編成を探す'}</Btn>
      {!res && <Note>対象の個体：{cands.length}匹（{A.status.join('・') || 'なし'}）</Note>}
      {res === 'none' && <Empty>対象の個体がありません。個体値チェッカーで判定して保存するか、状態のチェックを増やしてください。</Empty>}
      {res && res !== 'none' && (() => {
        const { team, R, n } = res;
        const vNew = XT.autoScore(R, A.goal, A.recipe), vCur = curHas ? XT.autoScore(cur, A.goal, A.recipe) : 0;
        return (
          <>
            <SecTitle>おすすめの5匹（{n}匹の中から）</SecTitle>
            <div className="list">
              {R.res.map((r, i) => r && (
                <div className="item-card" key={i}>
                  <div className="hd"><span className="no">{i + 1}</span><PokeAvatar p={r.p} size={28} /><span className="nm">{r.p.name} <Badge tone={r.p.type}>{TYPE_SHORT[r.p.type]}</Badge>{R.berrySet.has(r.p.ev.berry) && <Badge tone="berry">好物</Badge>}{r.hb > 0 && <Badge color="#b88a00">おてボ</Badge>}</span><span className="sub">Lv{r.lv}</span></div>
                  <div className="sub">{r.label}</div>
                  <div className="sub">{A.goal === 'berry' ? `きのみ${nf(r.e.berryE)}・スキル${nf(r.e.skillE)}` : A.goal === 'ing' ? `食材${nf1(r.e.ingCount)}個（${nf(r.e.ingE)}）` : A.goal === 'recipe' ? Object.keys(r.e.ingBreak).map(k => `${k}${nf1(r.e.ingBreak[k] * 7)}`).join('・') + '（1週間）' : `きのみ${nf(r.e.berryE)}・食材${nf1(r.e.ingCount)}個・スキル${nf1(r.e.procs)}回`}</div>
                </div>
              ))}
            </div>
            <Tiles cols={3} items={[{ label: 'おすすめ編成', value: show(R), sub: goal[1] }, curHas && { label: '今のチーム', value: show(cur), sub: vNew > vCur ? `+${nf1((vNew / Math.max(vCur, 1e-9) - 1) * 100)}%` : '同等以上', color: undefined }, { label: '食材', value: nf1(R.ingCount), sub: '個/日' }]} />
            {A.goal === 'recipe' && rc && <div className="chip-row">{rc.ings.map(i => { const w = (R.ing[i.n] || 0) * 7; return <Chip key={i.n} tone={w >= i.a ? 'ok' : 'ng'}>{ingIcon(i.n)} {i.n} {nf(w)}／{i.a}</Chip>; })}</div>}
            <div className="btn-line"><Btn small kind="primary" onClick={() => { update('team', { members: team.map(m => ({ name: m.name, lv: m.lv, rec: m.rec ? m.rec.id : '' })) }); toast('チームに反映しました'); }}>この編成をチームに反映</Btn></div>
            <Note>全員の組み合わせを試すと時間がかかるため、1匹ずつ一番よくなる個体を足し、そのあと入れ替えて改善する方法で探しています。</Note>
          </>
        );
      })()}
    </Card>
  );
}

function Week({ R }: { R: TeamResult }) {
  const W = useStore(s => s.settings.week);
  const settings = useStore(s => s.settings);
  const cook = useStore(s => s.cook);
  const ev = eventOf(settings);
  const setW = (patch: Partial<typeof W>) => update('settings', { week: { ...W, ...patch } });
  const F = useMemo(() => XT.weekForecast(R, { cat: W.cat, great: W.great, useStock: W.stock, stock: cook.stock, cap: cookCap(cook), lv: cook.lv, event: ev }), [R, W, cook, ev]);
  const rn = M.extra.rankNames;
  return (
    <Card title="1週間の予測" sub="エナジーとカビゴンの評価">
      <div className="ctrl">
        <select value={W.cat} onChange={e => setW({ cat: e.target.value })} aria-label="料理の種類">{[['auto', '料理の種類：自動で選ぶ'], ...M.extra.recipeTypes.map(t => [t, t])].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <Check checked={W.great} onChange={v => setW({ great: v })}>大成功の期待値を入れる</Check>
        <Check checked={W.stock} onChange={v => setW({ stock: v })}>手持ちの食材も使う</Check>
      </div>
      <Note>なべ{cookCap(cook)}個・レシピLv{cook.lv}（料理タブの設定）{ev && `｜イベント補正：${ev.name || 'あり'}`}</Note>
      {!F ? <Empty>チームにポケモンを入れると予測します</Empty> : (() => {
        const cnt: Record<string, { n: number; e: number; mixed?: boolean }> = {};
        F.plan.meals.forEach(m => { cnt[m.name] = cnt[m.name] || { n: 0, e: m.e, mixed: m.mixed }; cnt[m.name].n++; });
        const left = Object.keys(F.plan.left).filter(n => F.plan.left[n] >= 1);
        const lo = R.isl.th[F.idx], hi = F.next || lo;
        return (
          <>
            <Tiles cols={2} items={[{ label: '1週間の合計', value: nf(F.total), sub: 'エナジー' }, { label: R.isl.name, value: rn[F.idx], sub: F.next ? `次まであと${nf(F.next - F.total)}` : '最高ランク' }]} />
            {F.next && <div className="progress"><span style={{ width: `${Math.min(100, (F.total - lo) / Math.max(1, hi - lo) * 100)}%` }} /><small>{rn[F.idx]} → {rn[F.idx + 1]}</small></div>}
            <HBar parts={[{ w: F.berry / F.total * 100, color: TYPE_COLOR.berry, label: 'きのみ' }, { w: F.skill / F.total * 100, color: TYPE_COLOR.skill, label: F.skill / F.total > 0.1 ? 'スキル' : '' }, { w: F.cook / F.total * 100, color: '#8a5cd1', label: '料理' }]} />
            <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl team-week"><tbody>
              <tr><td>きのみ（1日{nf(R.berryE)}×7）</td><td>{nf(F.berry)}</td></tr>
              <tr><td>スキルのエナジー</td><td>{nf(F.skill)}</td></tr>
              <tr><td>料理 21回（{F.plan.cat}{W.great ? '・大成功込み' : ''}）</td><td>{nf(F.cook)}</td></tr>
              <tr className="total"><td>合計</td><td>{nf(F.total)}</td></tr>
            </tbody></table></div>
            {F.plans.length > 1 && <Note>料理の種類ごとの21回の合計：{F.plans.map(p => `${p.cat} ${nf(p.total)}`).join('／')}</Note>}
            <SecTitle>おすすめの献立（{F.plan.cat}・21回）</SecTitle>
            <div className="list">
              {Object.keys(cnt).map(k => <div className="item-card" key={k}><div className="hd"><span className="nm">{k}{cnt[k].mixed && <Badge tone="gray">食材不足</Badge>}</span><span className="val">×{cnt[k].n}</span></div><div className="sub">1回 約{nf(cnt[k].e)}エナジー</div></div>)}
            </div>
            {left.length > 0 && <Note>使い切れない食材：{left.map(n => `${n}${Math.floor(F.plan.left[n])}`).join('・')}</Note>}
            <Note>エナジーの大きい料理から、1週間分の食材がある限り作る方法で献立を決めています。曜日ごとの食材の増え方、料理のフィールドボーナスは含めない目安です。</Note>
          </>
        );
      })()}
    </Card>
  );
}

// チーム編成の画面のスクショから、5匹とレベルを読み取ってチームに入れる
interface ShotRow { pokemon: string; level: number; nickname: string; rec: string; how: string; conf: number; alts: string[]; crop: string | null; note: string }
function matchRecord(records: SavedRecord[], pokemon: string, level: number, nickname: string): [string, string] {
  const same = records.filter(r => r.pokemon === pokemon);
  if (!same.length) return ['', '保存した個体なし'];
  const nick = nickname.trim();
  const byNick = nick ? same.filter(r => r.memo && (r.memo.includes(nick) || nick.includes(r.memo))) : [];
  if (byNick.length === 1) return [byNick[0].id, 'メモが一致'];
  const pool = byNick.length ? byNick : same;
  const byLv = pool.filter(r => Number(r.curLv) === level);
  if (byLv.length === 1) return [byLv[0].id, 'レベルが一致'];
  const best = (byLv.length ? byLv : pool).slice().sort((a, b) => (Number(b.total) || 0) - (Number(a.total) || 0))[0];
  return [best.id, byLv.length ? 'レベルが一致（いちばん点数が高い個体）' : 'いちばん点数が高い個体'];
}
function TeamShotButton() {
  const ai = useStore(s => s.settings.ai);
  const records = useStore(s => s.records);
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<ShotRow[] | null>(null);
  const [info, setInfo] = useState('');
  const [step, setStep] = useState('');
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const img = await shrinkImage(f);
      const r = await readTeamShot(ai, img.b64, img.mime, setStep);
      const list: ShotRow[] = r.members.map(m => {
        const level = Math.max(1, Math.min(100, Number(m.level) || 50));
        const pk = m.pokemon && E.pokeByName(m.pokemon) ? m.pokemon : '';
        const [rec, how] = pk ? matchRecord(records, pk, level, m.nickname || '') : ['', ''];
        return { pokemon: pk, level, nickname: m.nickname || '', rec, how, conf: m.confidence, alts: m.alts, crop: m.crop, note: m.note };
      });
      if (!list.length) throw new Error('ポケモンを読み取れませんでした。チーム編成の画面のスクショか確かめてください。');
      const check = list.filter(x => !x.pokemon || x.conf < 0.8).length;
      setInfo(`読み取りました（${r.provider}・${r.calls}回）。${check ? `${check}匹は自信が低いので、絵を見て確かめてください。` : 'どれも絵で確かめました。'}`);
      setRows(list);
    } catch (e) { toast(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); setStep(''); }
  };
  const apply = () => {
    if (!rows) return;
    if (rows.some(r => !r.pokemon)) { toast('種類が決まっていないポケモンがあります'); return; }
    const members = rows.map(r => ({ name: r.pokemon, lv: r.level, rec: r.rec }));
    while (members.length < 5) members.push({ name: '', lv: 50, rec: '' });
    update('team', { members });
    setRows(null);
    toast('読み取ったチームを入れました');
  };
  const edit = (i: number, p: Partial<ShotRow>) => setRows(rs => rs && rs.map((r, k) => k === i ? { ...r, ...p } : r));
  return <>
    <Btn small kind="soft" disabled={busy} onClick={() => ai.key ? file.current?.click() : toast('設定タブでAIのAPIキーを入れると使えます')}>{busy ? <><span className="spin" />{step || '読み取り中…'}</> : '📷 写真から入れる'}</Btn>
    <input type="file" ref={file} accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void onFile(f); }} />
    {rows && (
      <Modal title="読み取ったチーム" onClose={() => setRows(null)}>
        <Note>{info} 左の絵（スクショから切り出したもの）と見くらべて、ちがうところは直してから「このチームにする」を押してください。</Note>
        <div className="shot-team">
          {rows.map((r, i) => {
            const cands = records.filter(x => x.pokemon === r.pokemon);
            return (
              <div key={i} className={`st-row ${!r.pokemon || r.conf < 0.8 ? 'unsure' : ''}`}>
                {r.crop ? <img className="st-crop" src={r.crop} alt={`${i + 1}匹目の絵`} /> : <PokeAvatar p={E.pokeByName(r.pokemon)} size={34} />}
                <div className="st-body">
                  <div className="st-h">
                    <select value={r.pokemon} aria-label={`${i + 1}匹目のポケモン`} onChange={e => { const [rec, how] = matchRecord(records, e.target.value, r.level, r.nickname); edit(i, { pokemon: e.target.value, rec, how, conf: 1 }); }}>
                      {!r.pokemon && <option value="">種類を選んでください</option>}
                      {sortedEvPokemon().map(p => <option key={p.name}>{p.name}</option>)}
                    </select>
                    <span className="inline">Lv</span><NumInput value={r.level} min={1} max={100} width={64} label={`${i + 1}匹目のレベル`} onChange={v => edit(i, { level: v })} />
                  </div>
                  <div className="st-meta">
                    {!r.pokemon ? <Badge tone="ng">種類がわかりません</Badge> : r.conf < 0.8 ? <Badge tone="warn">要確認</Badge> : <Badge tone="ok">絵で確認</Badge>}
                    {r.nickname && <small className="muted">画面の名前：{r.nickname}</small>}
                    {r.note && <small className="muted">・{r.note}</small>}
                  </div>
                  {r.alts.length > 0 && <div className="st-alts"><small className="muted">もしかして</small>{r.alts.map(a => <button type="button" key={a} className="chip" onClick={() => { const [rec, how] = matchRecord(records, a, r.level, r.nickname); edit(i, { pokemon: a, rec, how, conf: 1, alts: [r.pokemon, ...r.alts.filter(x => x !== a)].filter(Boolean) }); }}><PokeAvatar p={E.pokeByName(a)} size={16} />{a}</button>)}</div>}
                  <select value={r.rec} aria-label={`${i + 1}匹目に使う保存した個体`} onChange={e => edit(i, { rec: e.target.value, how: e.target.value ? '自分で選んだ' : '使わない' })}>
                    <option value="">保存した個体を使わない（基準の個体で計算）</option>
                    {cands.map(c => <option key={c.id} value={c.id}>{c.rank} {c.total === '' ? c.main : c.total}点・{c.nature}{c.memo ? '・' + c.memo : ''}{c.curLv !== '' && c.curLv !== undefined ? `・Lv${c.curLv}` : ''}</option>)}
                  </select>
                  <small className="muted">{r.how}</small>
                </div>
                <button type="button" className="gl-del" aria-label={`${i + 1}匹目を外す`} onClick={() => setRows(rs => rs && rs.filter((_, k) => k !== i))}>×</button>
              </div>
            );
          })}
        </div>
        <div className="btn-row">
          <Btn kind="primary" onClick={apply}>このチームにする</Btn>
          <Btn kind="ghost" onClick={() => setRows(null)}>やめる</Btn>
        </div>
        <p className="cap">フィールドと好きなきのみは画面に出ないので、今の設定のままです。</p>
      </Modal>
    )}
  </>;
}
