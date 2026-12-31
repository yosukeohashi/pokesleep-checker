// 料理計算機・育成計算機
import { useMemo, useState } from 'react';
import { M, E, XT, ING_ORDER, sortedEvPokemon, cookCap, eventOf } from '../lib/master.ts';
import { nf } from '../lib/engine.ts';
import { useStore, update } from '../lib/store.ts';
import { Card, Seg, Check, Note, Empty, Badge, Chip, Tiles, NumInput, Btn, Field } from '../components/ui.tsx';
import { ingIcon } from '../components/icons.tsx';
import { useTeamResult } from './Team.tsx';
import type { CookState, GrowState, PlanState } from '../lib/store.ts';
import type { PlanStep } from '../lib/extras.ts';

export default function Cook() {
  const C = useStore(s => s.cook);
  const settings = useStore(s => s.settings);
  const { R } = useTeamResult();
  const ev = eventOf(settings);
  const cap = cookCap(C);
  const bonus = XT.recipeBonus(C.lv);
  const hasStock = Object.keys(C.stock).length > 0;
  const week = C.useTeam && R.res.some(Boolean) ? Object.fromEntries(Object.keys(R.ing).map(n => [n, R.ing[n] * 7])) : null;
  const set = (patch: Partial<CookState>) => update('cook', patch);
  let list = M.extra.recipes.filter(r => !C.type || r.type === C.type).map(r => {
    const total = r.ings.reduce((t, i) => t + i.a, 0);
    const can = hasStock ? Math.min(...r.ings.map(i => Math.floor((C.stock[i.n] || 0) / i.a))) : null;
    const weekly = week ? Math.min(...r.ings.map(i => (week[i.n] || 0) / i.a)) : null;
    return { r, total, energy: XT.recipeEnergy(r, C.lv, ev), fits: total <= cap, can, weekly };
  });
  if (C.onlyOk) list = list.filter(o => o.fits && (!hasStock || (o.can ?? 0) > 0));
  type Row = (typeof list)[number];
  const okW = (o: Row) => o.weekly !== null && o.weekly >= 1 ? 1 : 0, okS = (o: Row) => o.can !== null && o.can > 0 ? 1 : 0;
  list.sort((a, b) => (Number(b.fits) - Number(a.fits)) || (okS(b) - okS(a)) || (okW(b) - okW(a)) || (b.energy - a.energy));
  return (
    <div className="page-grid">
      <Card title="料理計算機" sub="必要な食材とエナジー" wide>
        <Seg value={C.type} onChange={v => set({ type: v })} options={[['', 'すべて'] as const, ...M.extra.recipeTypes.map(t => [t, t] as const)]} />
        <div className="ctrl">
          <span className="inline">なべ</span><NumInput value={C.pot} min={1} max={300} width={70} label="なべの大きさ" onChange={v => set({ pot: v })} />
          <span className="inline">レシピLv</span><NumInput value={C.lv} min={1} max={M.extra.recipeBonus.length} width={64} label="レシピのレベル" onChange={v => set({ lv: v })} />
          <Check checked={C.camp} onChange={v => set({ camp: v })}>いいキャンプチケット</Check>
        </div>
        <div className="ctrl">
          <Check checked={C.useTeam} onChange={v => set({ useTeam: v })}>チームの1週間の食材で計算</Check>
          <Check checked={C.onlyOk} onChange={v => set({ onlyOk: v })}>今作れる料理だけ</Check>
        </div>
        <details className="stock" open={hasStock || undefined}>
          <summary>手持ちの食材を入力する</summary>
          <div className="stock-grid">
            {ING_ORDER().map(n => (
              <label key={n}><span>{ingIcon(n)} {n}</span>
                <NumInput value={C.stock[n] || ''} min={0} allowEmpty label={`${n}の数`} onChange={v => { const st = Object.assign({}, C.stock); if (v) st[n] = v; else delete st[n]; set({ stock: st }); }} />
              </label>
            ))}
          </div>
          <Btn small kind="ghost" onClick={() => set({ stock: {} })}>手持ちをクリア</Btn>
        </details>
        <Note>なべ {cap}個まで｜レシピLv{C.lv}（×{bonus}）{ev && '｜イベント補正あり'}。エナジーは料理1回の目安（大成功・フィールドボーナスは含めない）。{week ? '「1週間」はチームが1週間で集める食材で何回作れるかです。' : ''}{C.useTeam && !week ? 'チーム編成でポケモンを選ぶと、1週間で作れる回数を表示します。' : ''}</Note>
        {!list.length ? <Empty>条件に合う料理がありません</Empty> : (
          <div className="list grid">
            {list.map(o => {
              const r = o.r;
              const lack = hasStock && o.can === 0 ? r.ings.filter(i => (C.stock[i.n] || 0) < i.a).map(i => `${i.n}あと${i.a - (C.stock[i.n] || 0)}`).join('・') : '';
              return (
                <div className={`item-card ${o.fits ? '' : 'dim'}`} key={r.name}>
                  <div className="hd"><span className="nm">{r.name}</span><span className="val">{nf(o.energy)}</span></div>
                  <div className="sub">{r.type}・食材{o.total}個 {!o.fits && <Badge tone="gray">なべ不足</Badge>}
                    {o.can !== null && (o.can > 0 ? <Badge tone="ok">{o.can}回作れる</Badge> : <Badge tone="ng">食材不足</Badge>)}
                    {o.weekly !== null && <Badge color={o.weekly >= 1 ? '#8a5cd1' : '#9aa5b1'}>1週間で{Math.floor(o.weekly)}回</Badge>}</div>
                  <div className="chip-row">{r.ings.map(i => <Chip key={i.n} tone={hasStock ? ((C.stock[i.n] || 0) >= i.a ? 'ok' : 'ng') : ''}>{ingIcon(i.n)} {i.n} <b>{i.a}</b>{hasStock && <small>（{C.stock[i.n] || 0}）</small>}</Chip>)}</div>
                  {lack && <div className="sub bad">足りない：{lack}</div>}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

const MILESTONE: Record<number, string> = { 10: 'サブスキル1つ目', 25: 'サブスキル2つ目', 30: '食材2つ目', 50: 'サブスキル3つ目', 60: '食材3つ目', 70: 'サブスキル4つ目' };

export function Grow() {
  const G = useStore(s => s.grow);
  const set = (patch: Partial<GrowState>) => update('grow', patch);
  const cur = Math.max(1, Math.min(69, Number(G.cur) || 1));
  const target = Math.max(cur + 1, Math.min(70, Number(G.target) || cur + 1));
  const s = XT.growSim({ cur, target, type: G.type, nature: G.nature, remain: G.remain });
  const totalC = s.candies + (s.over ? s.over.candies : 0);
  const have = Number(G.candies) || 0;
  return (
    <div className="page-grid">
      <Card title="育成計算機" sub="必要なアメとゆめのかけら">
        <Field label="ポケモン（経験値タイプの自動選択用・任意）">
          <select value={G.name} onChange={e => set({ name: e.target.value, type: M.extra.expTypeAuto[e.target.value] || 1 })}>
            <option value="">（指定しない）</option>{sortedEvPokemon().map(p => <option key={p.name}>{p.name}</option>)}
          </select>
        </Field>
        <div className="row">
          <Field label="今のレベル"><NumInput value={G.cur} min={1} max={69} onChange={v => set({ cur: v })} /></Field>
          <Field label="目標のレベル"><NumInput value={G.target} min={2} max={70} onChange={v => set({ target: v })} /></Field>
        </div>
        <div className="lbl">経験値タイプ</div>
        <Seg value={G.type} onChange={v => set({ type: v })} options={M.extra.expTypes.map(t => [t.key, t.label])} size="sm" />
        <div className="lbl">性格のEXP補正</div>
        <Seg value={G.nature} onChange={v => set({ nature: v })} options={[[1, 'EXP↑'], [0, '補正なし'], [-1, 'EXP↓']]} size="sm" />
        <div className="row">
          <Field label="残りEXP（任意）"><NumInput value={G.remain} min={0} allowEmpty placeholder="未入力＝0から" onChange={v => set({ remain: v })} /></Field>
          <Field label="持っているアメ（任意）"><NumInput value={G.candies} min={0} allowEmpty onChange={v => set({ candies: v })} /></Field>
        </div>
      </Card>
      <Card title={`Lv${cur} → Lv${target}`}>
        <Tiles cols={3} items={[
          { label: 'アメ', value: nf(totalC), sub: s.over ? '個（一部推定）' : '個' },
          { label: 'ゆめのかけら', value: nf(s.shards), sub: s.over ? `Lv${s.over.from}まで` : '' },
          have > 0 && { label: have >= totalC ? '足りています' : 'あと', value: have >= totalC ? '✓' : nf(totalC - have), sub: have >= totalC ? '' : '個', color: have >= totalC ? 'var(--good)' : 'var(--bad)' }
        ]} />
        {s.steps.length > 0 && (
          <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl">
            <thead><tr><th>到達Lv</th><th>アメ（累計）</th><th>かけら（累計）</th><th>できること</th></tr></thead>
            <tbody>{s.steps.map(t => <tr key={t.lv}><td>Lv{t.lv}</td><td>{nf(t.candies)}</td><td>{nf(t.shards)}</td><td className="wrap">{MILESTONE[t.lv] || ''}</td></tr>)}</tbody>
          </table></div>
        )}
        {s.over && <Note>Lv{s.over.from}→{s.over.to}：アメ約{nf(s.over.candies)}個（推定）。Lv66以降のレベルごとの経験値とゆめのかけらは公開データがないため、Game8の「Lv65→70でアメ632個（通常）」から按分しています。ゆめのかけらはLv65までの合計です。</Note>}
        <Note>アメ1個の経験値：Lv25未満{XT.candyExp(1, G.nature)}・Lv25〜29は{XT.candyExp(25, G.nature)}・Lv30以上{XT.candyExp(30, G.nature)}（Ver.3.6.0以降の値）。ミニアメブースト・イベントの補正は含めません。</Note>
      </Card>
      <GrowList />
      <Plan />
    </div>
  );
}

// 育成中の個体をまとめて：目標レベルまでのかけら・アメの合計と、エナジーが早く増える順
const STOP_OPTS: [string, string][] = [['next', '次の区切り'], ['30', 'Lv30'], ['40', 'Lv40'], ['50', 'Lv50'], ['55', 'Lv55'], ['60', 'Lv60']];
const STOPS = [10, 25, 30, 40, 50, 55, 60, 65];
function GrowList() {
  const records = useStore(s => s.records);
  const [to, setTo] = useState('next');
  const rows = useMemo(() => records.filter(r => (r.status || '候補') === '育成中').map(r => {
    const p = E.pokeByName(r.pokemon);
    if (!p || !p.ev) return null;
    const cur = Number(r.curLv) || 0;
    if (!cur) return { r, p, cur, target: 0, candies: 0, shards: 0, gain: 0, eff: 0 };
    const target = to === 'next' ? (STOPS.find(s => s > cur) || 0) : Number(to);
    if (!target || target <= cur) return { r, p, cur, target: 0, candies: 0, shards: 0, gain: 0, eff: 0 };
    const nat = E.natureByName(r.nature);
    const s = XT.growSim({ cur, target: Math.min(70, target), type: M.extra.expTypeAuto[r.pokemon] || 1, nature: nat.up === 'exp' ? 1 : nat.down === 'exp' ? -1 : 0 });
    const val = (lv: number) => { const m = XT.memberCalc({ name: r.pokemon, lv, rec: r }, 0, new Set(), 'solo'); return m ? m.e.metric.all : 0; };
    const gain = val(target) - val(cur);
    return { r, p, cur, target, candies: s.candies + (s.over ? s.over.candies : 0), shards: s.shards, gain, eff: gain / Math.max(1, s.shards) };
  }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => b.eff - a.eff), [records, to]);
  const go = rows.filter(x => x.target);
  const noLv = rows.filter(x => !x.cur);
  const sum = go.reduce((a, x) => ({ c: a.c + x.candies, s: a.s + x.shards, g: a.g + x.gain }), { c: 0, s: 0, g: 0 });
  return (
    <Card title="育成中のまとめ" sub="上げる順番と、必要なかけら・アメの合計">
      {!rows.length ? <Empty>手持ちで「育成中」にした個体がここに並びます。</Empty> : <>
        <Field label="目標のレベル"><Seg value={to} onChange={v => setTo(v)} options={STOP_OPTS} size="sm" /></Field>
        <div className="grow-sum">
          <div><span>ゆめのかけら</span><b>{nf(sum.s)}</b></div>
          <div><span>アメ</span><b>{nf(sum.c)}個</b></div>
          <div><span>1日のエナジー</span><b className="good-t">+{nf(sum.g)}</b></div>
        </div>
        <ol className="grow-order">
          {go.map((x, i) => (
            <li key={x.r.id}>
              <span className="go-n">{i + 1}</span>
              <span className="go-who"><b>{x.r.pokemon}</b>{x.r.memo && <small>｜{x.r.memo}</small>}<small>Lv{x.cur}→{x.target}・アメ{nf(x.candies)}個・かけら{nf(x.shards)}</small></span>
              <span className="go-g"><b className="good-t">+{nf(x.gain)}</b><small>かけら1万で+{nf(x.eff * 10000)}</small></span>
            </li>
          ))}
        </ol>
        {noLv.length > 0 && <Note>レベルが入っていない個体（{noLv.map(x => x.r.memo || x.r.pokemon).join('・')}）は計算に入れていません。手持ちでレベルを入れてください。</Note>}
        <p className="cap">かけら1あたりで1日のエナジー（ソロ・補正なし）が多く増える順に並べています。アメはふつうのアメで数えています。</p>
      </>}
    </Card>
  );
}

function Plan() {
  const P = useStore(s => s.plan);
  const records = useStore(s => s.records);
  const [res, setRes] = useState<{ steps: PlanStep[]; left: number; n: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<PlanState>) => { update('plan', patch); setRes(null); };
  const used = res && res.steps ? res.steps.reduce((t, s) => t + s.shards, 0) : 0;
  const gainMax = res && res.steps ? Math.max(...res.steps.map(s => s.gain), 1) : 1;
  return (
    <Card title="育成の優先順位" sub="手持ち×ゆめのかけら">
      <div className="ctrl"><span className="inline">使えるゆめのかけら</span><NumInput value={P.budget} min={0} width={120} label="使えるゆめのかけら" onChange={v => set({ budget: v })} /></div>
      <div className="ctrl">{M.extra.recordStatus.map(k => <Check key={k} checked={P.status.includes(k)} onChange={v => set({ status: v ? P.status.concat([k]) : P.status.filter(x => x !== k) })}>{k}</Check>)}</div>
      <div className="ctrl"><span className="inline">レベル未入力の個体はLv</span><NumInput value={P.defLv} min={1} max={65} width={60} label="レベル未入力の個体のレベル" onChange={v => set({ defLv: v })} /><span className="inline">とする</span></div>
      <Btn kind="primary" disabled={busy} onClick={() => { setBusy(true); setTimeout(() => { try { setRes(XT.planGrowth(records, P)); } finally { setBusy(false); } }, 30); }}>{busy ? '計算中…' : '育てる順番を提案する'}</Btn>
      {res && (!res.n ? <Empty>対象の個体がありません。手持ちタブで状態とレベルを設定してください。</Empty>
        : !res.steps.length ? <Empty>このゆめのかけらで上げられるレベルがありません</Empty> : (
          <>
            <Tiles cols={2} items={[{ label: '使うかけら', value: nf(used), sub: `残り${nf(res.left)}` }, { label: '1日の期待値', value: '+' + nf(res.steps.reduce((t, s) => t + s.gain, 0)), sub: '合計の増え方' }]} />
            <div className="list">
              {res.steps.map((s, i) => (
                <div className="item-card" key={i}>
                  <div className="hd"><span className="no">{i + 1}</span><span className="nm">{s.name}{s.memo && <small>｜{s.memo}</small>}</span><span className="val">Lv{s.from}→{s.to}</span></div>
                  <div className="meter"><span style={{ width: `${s.gain / gainMax * 100}%`, background: 'var(--brand)' }} /></div>
                  <div className="sub">期待値 +{nf(s.gain)}/日・ゆめのかけら{nf(s.shards)}・アメ{nf(s.candies)}個{MILESTONE[s.to] && [25, 30, 50, 60].includes(s.to) ? `・${MILESTONE[s.to]}` : ''}</div>
                </div>
              ))}
            </div>
            <Note>「ゆめのかけら1あたりの期待値の伸び」が大きい順に、区切りのレベル（25・30・50・60など）まで上げる提案です。アメはポケモンごとに別なので、足りるかどうかは各自で確認してください。</Note>
          </>
        ))}
    </Card>
  );
}

