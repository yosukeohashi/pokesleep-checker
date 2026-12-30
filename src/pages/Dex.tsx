// 図鑑（期待値ランキング・食材の逆引き）・フィールド
import { useMemo, useState } from 'react';
import { M, XT, ING_ORDER, toKatakana, allBerries } from '../lib/master.ts';
import { TYPE_SHORT, fmtTime, nf, nf1 } from '../lib/engine.ts';
import { setCk, go, addToTeam, openGrow, toast } from '../lib/store.ts';
import { Card, Seg, Check, Note, Empty, Badge, Meter, Chip, TYPE_COLOR } from '../components/ui.tsx';
import { PokeAvatar, BerryIcon, ingIcon, OfficialLink, IconLegend } from '../components/icons.tsx';
import { pokemonPatch } from './Checker.tsx';
import { FieldRecCard } from '../components/FieldRec.tsx';
import type { EvPoke } from '../lib/types.ts';

type SortKey = 'all' | 'berry' | 'ingredient' | 'skill' | 'freq';

export function PokeButtons({ name, grow = true }: { name: string; grow?: boolean }) {
  return (
    <div className="btn-line">
      <button type="button" className="btn sm primary" onClick={() => { setCk(pokemonPatch(name)); go('checker'); }}>個体値を判定</button>
      <button type="button" className="btn sm soft" onClick={() => addToTeam(name, '')}>チームに入れる</button>
      {grow && <button type="button" className="btn sm soft" onClick={() => openGrow(name, 1)}>育成計算</button>}
      <OfficialLink name={name} />
    </div>
  );
}
const slotNames = (p: EvPoke) => [0, 1, 2].map(k => (p.ev.slots[k] || []).map(o => `${o.n}×${o.a}`).join('／'));

export default function Dex() {
  const [mode, setMode] = useState('poke');
  const [type, setType] = useState('');
  const [sort, setSort] = useState<SortKey>('all');
  const [level, setLevel] = useState(50);
  const [finalOnly, setFinal] = useState(true);
  const [q, setQ] = useState('');
  const [ing, setIng] = useState('');
  const [limit, setLimit] = useState(60);

  const rows = useMemo(() => {
    if (mode !== 'poke') return [];
    const kq = toKatakana(q.trim());
    const list = XT.dexRows(level).filter(r => (!finalOnly || XT.isFinal(r.p)) && (!type || r.p.type === type) && (!kq || r.p.name.includes(kq)));
    return list.sort((a, b) => sort === 'freq' ? a.freq - b.freq : b[sort] - a[sort]);
  }, [mode, q, level, finalOnly, type, sort]);
  const ingRows = useMemo(() => mode === 'ing' && ing ? XT.ingredientHolders(ing, level, finalOnly) : [], [mode, ing, level, finalOnly]);

  const lvSel = <select value={level} onChange={e => setLevel(Number(e.target.value))} aria-label="レベル">{[30, 50, 60, 70].map(l => <option key={l} value={l}>Lv{l}</option>)}</select>;
  const max = Math.max(...rows.map(r => sort === 'freq' ? 1 / r.freq : r[sort]), 1e-9);
  const unit = ({ all: 'きのみ＋食材＋スキル評価値', berry: 'きのみ＋スキルのエナジー', ingredient: '食材エナジー', skill: 'スキル評価値', freq: 'おてつだい時間（短い順）' } as const)[sort];
  const color = sort === 'freq' ? 'var(--brand)' : (TYPE_COLOR[sort] || 'var(--brand)');

  return (
    <Card title="ポケモン図鑑" sub="期待値ランキング・食材の逆引き" wide>
      <Seg value={mode} onChange={setMode} options={[['poke', 'ポケモン'], ['ing', '食材から探す']]} />
      {mode === 'poke' ? (
        <>
          <div className="ctrl">
            <input type="search" placeholder="名前で絞り込み" value={q} onChange={e => setQ(e.target.value)} aria-label="名前で絞り込み" />
            {lvSel}
            <Check checked={finalOnly} onChange={setFinal}>最終進化形だけ</Check>
          </div>
          <Seg value={type} onChange={setType} size="sm" options={[['', 'すべて'], ['berry', 'きのみ'], ['ingredient', '食材'], ['skill', 'スキル'], ['all', 'オール']]} />
          <Seg value={sort} onChange={setSort} size="sm" options={[['all', '総合順'], ['berry', 'きのみ順'], ['ingredient', '食材順'], ['skill', 'スキル順'], ['freq', 'おてつだい時間順']]} />
          <IconLegend />
          <Note>{rows.length}匹｜Lv{level}・補正なし・サブスキルなし・最終進化まで進化済み・ソロでの1日の{unit}。個体の差を除いた「種族としての強さ」の目安です。</Note>
          {!rows.length ? <Empty>該当するポケモンがいません</Empty> : (
            <div className="list grid">
              {rows.slice(0, limit).map((r, i) => (
                <div className="item-card" key={r.p.name}>
                  <div className="hd"><span className="no">{i + 1}</span><PokeAvatar p={r.p} size={30} />
                    <span className="nm">{r.p.name} <Badge tone={r.p.type}>{TYPE_SHORT[r.p.type]}</Badge>{r.p.prov && <Badge tone="warn">暫定</Badge>}</span>
                    <span className="val">{sort === 'freq' ? fmtTime(r.freq) : nf(r[sort])}</span></div>
                  <Meter pct={(sort === 'freq' ? (1 / r.freq) / max : r[sort] / max) * 100} color={color} />
                  <div className="sub"><BerryIcon name={r.p.ev.berry} size={14} />{r.p.ev.berry}・{r.p.skill}・おてつだい{fmtTime(r.p.ev.freq)}・所持{r.p.ev.carry}</div>
                  <details><summary>くわしく</summary>
                    <div className="sub">{['Lv1', 'Lv30', 'Lv60'].map((l, k) => <div key={l}>{l}：{slotNames(r.p)[k]}</div>)}</div>
                    <div className="sub">食材確率{r.p.ev.ing}%・スキル確率{r.p.ev.skill}%｜Lv{level}：きのみ{nf(r.e.berryE)}・食材{nf1(r.e.ingCount)}個（{nf(r.e.ingE)}）・スキル{nf1(r.e.procs)}回</div>
                    <PokeButtons name={r.p.name} />
                  </details>
                </div>
              ))}
            </div>
          )}
          {rows.length > limit && <button type="button" className="btn soft more-btn" onClick={() => setLimit(limit + 60)}>もっと見る（あと{rows.length - limit}匹）</button>}
        </>
      ) : (
        <>
          <div className="chip-row">{ING_ORDER().map(n => <Chip key={n} on={ing === n} onClick={() => setIng(n)}>{ingIcon(n)} {n}</Chip>)}</div>
          <div className="ctrl">{lvSel}<Check checked={finalOnly} onChange={setFinal}>最終進化形だけ</Check></div>
          {!ing ? <Empty>食材を選ぶと、その食材を持ってくるポケモンが表示されます</Empty> : (
            <>
              <Note>{ing}を持ってくるポケモン {ingRows.length}匹｜Lv{level}・補正なし・サブスキルなしで、選べる枠はすべて{ing}にしたときの1日の個数（多い順）。</Note>
              <div className="list grid">
                {ingRows.map((r, i) => (
                  <div className="item-card" key={r.p.name}>
                    <div className="hd"><span className="no">{i + 1}</span><PokeAvatar p={r.p} size={30} /><span className="nm">{r.p.name} <Badge tone={r.p.type}>{TYPE_SHORT[r.p.type]}</Badge></span><span className="val">{nf1(r.e.target)}個</span></div>
                    <Meter pct={r.e.target / Math.max(...ingRows.map(x => x.e.target), 1e-9) * 100} color="var(--ing)" />
                    <div className="sub">{['Lv1', 'Lv30', 'Lv60'].map((l, k) => r.where[k] >= 0 ? `${l}：${r.amt[k]}個` : `${l}：－`).join('　')}</div>
                    <PokeButtons name={r.p.name} grow={false} />
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </Card>
  );
}

export function Field() {
  const [idx, setIdx] = useState(0);
  const [picks, setPicks] = useState<string[]>([]);
  const isl = M.extra.islands[idx];
  const berries = isl.berries.length ? isl.berries : picks;
  const set = new Set(berries);
  const rows = XT.dexRows(50).filter(r => XT.isFinal(r.p) && set.has(r.p.ev.berry)).sort((a, b) => b.e.berryE - a.e.berryE);
  const cls = (n: string) => n.startsWith('ノーマル') ? 'r-normal' : n.startsWith('スーパー') ? 'r-super' : n.startsWith('ハイパー') ? 'r-hyper' : 'r-master';
  return (
    <>
    <FieldRecCard />
    <Card title="フィールド情報" wide>
      <select value={idx} onChange={e => setIdx(Number(e.target.value))} aria-label="フィールド">{M.extra.islands.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}</select>
      <h3 className="sec-title"><span>好きなきのみ（エナジー2倍）</span></h3>
      {isl.berries.length ? <div className="chip-row">{isl.berries.map(b => <Chip key={b}><BerryIcon name={b} size={14} />{b}</Chip>)}</div> : (
        <>
          <Note>{isl.note}。調べたいきのみを3つまで選んでください。</Note>
          <div className="chip-row">{allBerries().map(b => <Chip key={b} on={picks.includes(b)} onClick={() => {
            if (picks.includes(b)) setPicks(picks.filter(x => x !== b));
            else if (picks.length < 3) setPicks(picks.concat([b]));
            else toast('3つまで選べます');
          }}><BerryIcon name={b} size={14} />{b}</Chip>)}</div>
        </>
      )}
      <h3 className="sec-title"><span>好きなきのみを持つポケモン（最終進化形・Lv50のきのみエナジー順）</span></h3>
      {!rows.length ? <Empty>{berries.length ? '該当するポケモンがいません' : 'きのみを選んでください'}</Empty> : (
        <div className="list grid">
          {rows.map(r => (
            <div className="item-card" key={r.p.name}>
              <div className="hd"><PokeAvatar p={r.p} size={30} /><span className="nm">{r.p.name} <Badge tone={r.p.type}>{TYPE_SHORT[r.p.type]}</Badge></span><span className="val">{nf(r.e.berryE * M.extra.favoredBerry)}</span></div>
              <div className="sub"><BerryIcon name={r.p.ev.berry} size={14} />{r.p.ev.berry}・{r.p.skill}・おてつだい{fmtTime(r.p.ev.freq)}</div>
              <PokeButtons name={r.p.name} grow={false} />
            </div>
          ))}
        </div>
      )}
      <h3 className="sec-title"><span>カビゴンの評価に必要なエナジー</span></h3>
      <div className="rank-grid">{isl.th.map((v, i) => { const n = M.extra.rankNames[i]; return <div key={i} className={cls(n)}><b>{n}</b>{nf(v)}</div>; })}</div>
      <Note>出典：Neroli's Lab（旧Sleep API）。1週間の睡眠リサーチでカビゴンに集めたエナジーの合計です。</Note>
    </Card>
    </>
  );
}
