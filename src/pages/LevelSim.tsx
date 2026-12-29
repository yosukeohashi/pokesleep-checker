// レベルで見る（スライダーで1日の収穫が変わる）
import { useMemo, useState } from 'react';
import { M, E } from '../lib/master.ts';
import { fmtTime, r1, nf, nf1 } from '../lib/engine.ts';
import { Card, Seg, Empty, Tiles, Chip } from '../components/ui.tsx';
import { SubDot, ingIcon } from '../components/icons.tsx';
import { buildCtx, slotsFor } from './Checker.tsx';
import type { CheckerState } from '../lib/store.ts';
import type { Pokemon } from '../lib/types.ts';

const MARKS = [10, 25, 30, 50, 60, 70, 80];

export default function LevelSim({ ck, pk }: { ck: CheckerState; pk: Pokemon | null }) {
  const curLv = parseInt(ck.curLv, 10);
  const [lv, setLv] = useState<number | null>(null);
  const [week, setWeek] = useState(false);
  const level = lv === null ? (isNaN(curLv) ? 50 : Math.max(1, Math.min(80, curLv))) : lv;
  const ctx = useMemo(() => buildCtx(ck), [ck]);
  const out = useMemo(() => {
    if (!pk || !pk.ev) return null;
    const base = E.evBase(ctx, level);
    return { pk, base, e: E.evOf(base, ctx.nature, ctx.subs), n: E.evOf(E.refBase(base), E.NEUTRAL(), E.EMPTY) };
  }, [ctx, level, pk]);
  if (!out) return <Card id="cardSim" title="レベルで見る" sub="バーを動かすと1日の収穫が変わる" fold="ポケモンを選ぶと出ます"><Empty>ポケモンを選ぶと表示します</Empty></Card>;
  const { e, n, base } = out;
  const pkn = out.pk;
  const k = week ? 7 : 1, unit = week ? '1週間' : '1日';
  const total = e.berryE + e.ingE + e.skillE;
  const rel = n.metric.all > 0 ? (e.metric.all / n.metric.all - 1) * 100 : 0;
  const slots = slotsFor(ck);
  const slotLv = [1, 30, 60];
  return (
    <Card id="cardSim" title="レベルで見る" sub="バーを動かすと1日の収穫が変わる" fold={<>Lv{level}で1日 <b>{nf(total)}</b> エナジー</>}>
      <div className="sim-lv"><span>レベル</span><b>Lv{level}</b>{!ck.nature && <small>性格は補正なしで計算</small>}</div>
      <input type="range" className="range" min="1" max="80" value={level} onChange={ev => setLv(Number(ev.target.value))} aria-label="レベル" />
      <div className="ticks">{MARKS.map(l => <i key={l} className={l <= level ? 'on' : ''} style={{ left: `${((l - 1) / 79 * 100).toFixed(2)}%` }}>{l}</i>)}</div>
      <div className="quick">
        {[10, 25, 30, 50, 60, 70].map(l => <button type="button" key={l} className={level === l ? 'on' : ''} onClick={() => setLv(l)}>Lv{l}</button>)}
        <button type="button" onClick={() => setLv(isNaN(curLv) ? 50 : curLv)}>今のLv</button>
      </div>
      <Seg value={week ? 'week' : 'day'} onChange={v => setWeek(v === 'week')} options={[['day', '1日'], ['week', '1週間']]} size="sm" />
      <Tiles cols={3} items={[
        { big: true, label: `${unit}のエナジー（きのみ＋食材＋スキル）`, value: nf(total * k) },
        { label: 'きのみ', value: `${nf1(e.berries * k)}個`, sub: `${nf(e.berryE * k)}エナジー` },
        { label: '食材', value: `${nf1(e.ingCount * k)}個`, sub: `${nf(e.ingE * k)}エナジー` },
        { label: 'スキル', value: `${nf1(e.procs * k)}回`, sub: `Lv${e.skillLv}${e.skillE > 0 ? '・' + nf(e.skillE * k) : ''}` },
        { label: 'おてつだい時間', value: fmtTime(e.freq), sub: 'げんき補正前' },
        { label: 'おてつだい', value: `${nf1((e.helpsDay + e.helpsNight) * k)}回`, sub: unit },
        { label: '最大所持数', value: `${e.carry}個`, sub: e.nightSneak > 0.05 ? '夜にあふれる' : '夜はあふれない' }
      ]} />
      <div className="chip-row">
        {Object.keys(e.ingBreak).filter(x => e.ingBreak[x] > 0.005).map(x => <Chip key={x}>{ingIcon(x)} {x} <b>{nf1(e.ingBreak[x] * k)}</b></Chip>)}
      </div>
      <div className="chip-row">
        {[0, 1, 2].map(i => { const o = slots[i][ck.sel[i]] || slots[i][0]; return o ? <Chip key={'i' + i} tone={level >= slotLv[i] ? '' : 'off'}>Lv{slotLv[i]} {o.n}</Chip> : null; })}
        {M.levels.map((l, i) => { const sb = ctx.subs[i]; return sb ? <Chip key={'s' + i} tone={level >= l.lv ? '' : 'off'}><SubDot rank={sb.rank} />Lv{l.lv} {sb.name}</Chip> : null; })}
      </div>
      <p className="cap">{pkn.name}・進化{base.evos}回・{E.energyLabel(ctx)}。同じレベルの基準個体（補正なし・サブなし・最終進化）より{rel >= 0 ? '+' : ''}{r1(rel)}%。取り消し線は、まだ解放されていない食材・サブスキルです。</p>
    </Card>
  );
}
