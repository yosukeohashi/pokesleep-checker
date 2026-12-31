// 判定結果
import { useMemo, useState, type ReactNode } from 'react';
import { M, E } from '../lib/master.ts';
import { TYPE_LABEL, RANK_COLOR, fmtTop, fmtTime, r1, nf, nf1, topText } from '../lib/engine.ts';
import { useStore, setState, setCk, saveRecord, replaceRecord, toast, defaultChecker, markJudgedSaved } from '../lib/store.ts';
import { normalizeTags } from '../lib/storage.ts';
import { Card, SecTitle, Btn, Modal, Note, TYPE_COLOR, copyText, RankBadge } from '../components/ui.tsx';
import { Gauge, DistChart, ShiftBar, DotRow, HBar } from '../components/charts.tsx';
import { SubDot } from '../components/icons.tsx';
import { keepAdvice, chances } from '../lib/insights.ts';
import Explain from '../components/Explain.tsx';
import type { Judged } from '../lib/store.ts';
import type { JudgeResult } from '../lib/engine.ts';
import type { Ctx, EvResult, RecordDraft, SavedRecord } from '../lib/types.ts';

type Pane = { r: JudgeResult; ctx: Ctx };

const TABS = [['overview', '概要'], ['ev', '期待値'], ['items', 'アイテム'], ['level', 'レベル'], ['ideal', '理想個体']];
const scoreOf = (r: Pick<SavedRecord, 'total' | 'main'>) => Number(r.total === '' || r.total === undefined ? r.main : r.total) || 0;

export default function Result({ judged, stale, onRecheck, busy }: { judged: Judged; stale: boolean; onRecheck: () => void; busy: boolean }) {
  const { r, ctx } = judged;
  const [tab, setTab] = useState('overview');
  const [img, setImg] = useState<string | null>(null);
  const ck = useStore(s => s.ck);
  const records = useStore(s => s.records);
  const L = r.record;
  const cur = r.cur;

  // 保存済みベストとの比較
  const same = records.filter(x => x.pokemon === L.pokemon && x.typeLabel === L.typeLabel);
  let compare: ReactNode = null;
  const Lt = Number(L.total) || 0;
  if (same.length) {
    const sorted = same.slice().sort((a, b) => scoreOf(b) - scoreOf(a));
    const diff = r1(Lt - scoreOf(sorted[0]));
    const pos = sorted.filter(x => scoreOf(x) > Lt).length + 1;
    compare = diff === 0 ? `保存済みベスト（${scoreOf(sorted[0])}点）と同点`
      : <>保存済みベスト（{scoreOf(sorted[0])}点）と比べて <b className={diff > 0 ? 'good-t' : 'bad-t'}>{diff > 0 ? '+' : ''}{diff}点</b>｜{same.length}匹中 {pos}位相当</>;
  }

  const tags = normalizeTags(ck.saveTags.concat(normalizeTags(ck.tagInput)));
  const editing = ck.editId ? records.find(r => r.id === ck.editId) || null : null;
  const saved = !!judged.saved;
  const save = () => {
    if (saved && !editing) return;
    saveRecord(L, tags);
    markJudgedSaved();
    setCk({ saveTags: [], tagInput: '', editId: '' });
    toast(editing ? '別の個体として保存しました' : '保存しました');
  };
  const overwrite = () => {
    if (!editing) return;
    replaceRecord(editing.id, L, tags, undefined, { shot: true });
    markJudgedSaved();
    setCk({ saveTags: [], tagInput: '', editId: '' });
    toast(`${editing.pokemon}${editing.memo ? '（' + editing.memo + '）' : ''}を上書きしました`);
  };
  const copy = async () => {
    const subText = L.subs.map((s: string, i: number) => `Lv${M.levels[i].lv}:${s || 'なし'}`).join(' / ');
    const sl = ctx.pk && ctx.pk.ev ? ctx.pk.ev.slots[0][ctx.sel[0]] || ctx.pk.ev.slots[0][0] : null;
    const text = `【${L.pokemon}${L.inputName ? '（' + L.inputName + '）' : ''}${L.memo ? '｜' + L.memo : ''}】\n` +
      `判定：${L.rank}（${L.typeLabel} 総合${L.total}点／${L.capLabel}）\n` +
      `採用判定：${L.verdict}（${L.styleLabel}・${L.medalLabel}）\n` +
      `総合 上位${fmtTop(L.topPct)}／重み付け 理想個体比${L.weightIdeal}%` +
      (L.evScore !== '' ? `／期待値 理想個体比${L.evScore}%（1日${Number(L.evValue).toLocaleString()}・進化${L.evos}回・たね${L.seeds}個・${L.energyLabel}）` : '') + '\n' +
      `性格：${L.nature}\nサブスキル：${subText}\n` +
      `食材：${sl ? sl.n + '×' + sl.a : ''}→${L.ing30}→${L.ing60}${L.target ? `（狙い：${L.target}）` : ''}\n` +
      `きのみ型${L.scores.berry}／食材型${L.scores.ingredient}／スキル型${L.scores.skill}${L.scores.all !== '' ? `／オール型${L.scores.all}` : ''}\n評価オプション：${L.optionText}`;
    toast(await copyText(text) ? 'コピーしました' : 'コピーできませんでした');
  };
  const reset = () => { setState({ judged: null }); setCk(defaultChecker()); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  return (
    <Card className={`result ${stale ? 'stale' : ''}`} id="result" title="判定結果">
      {stale && <div className="stale-note">入力が変わっています。下の結果は変更前の入力のものです。<Btn small kind="primary" onClick={onRecheck} disabled={busy}>再判定</Btn></div>}
      <div className="main-score">
        <Gauge total={r.total} />
        <div className="rank-big" style={{ color: RANK_COLOR[r.rankObj.rank] }}>{r.rankObj.rank}<small>{r.rankObj.label}</small></div>
        <div className="pt">{r.label}として 総合{r.total}点（{L.capLabel}で判定{cur.ev ? '・期待値込み' : '・重み付けのみ'}）</div>
        <div className="who">{L.pokemon}{L.inputName && `（${L.inputName}から進化）`}{L.memo && `｜${L.memo}`}{ctx.pk && ctx.pk.prov ? '｜暫定データで計算' : ''}</div>
      </div>
      <div className={`verdict ${r.vKey}`}>{r.style.label}の基準で<b>{r.verdict.label}</b>{r.verdict.note}</div>
      <div className="stats3">
        <div>総合 <b>{topText(r.topPct)}</b></div>
        {cur.evScore !== null && <div>期待値<b>{r1(cur.evScore)}%</b>理想個体比</div>}
        <div>重み付け<b>{r1(cur.wIdeal)}%</b>理想個体比</div>
      </div>
      {compare && <div className="compare">{compare}</div>}
      <KeepBox L={L} />
      <ChanceBox r={r} />
      <div className="res-tabs" role="tablist">
        {TABS.map(([k, l]) => <button type="button" role="tab" key={k} aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <div className="tab-pane">
        {tab === 'overview' && <Overview r={r} ctx={ctx} />}
        {tab === 'ev' && <EvPane r={r} ctx={ctx} />}
        {tab === 'items' && <Items r={r} />}
        {tab === 'level' && <Levels r={r} />}
        {tab === 'ideal' && <Ideal r={r} />}
      </div>
      <SecTitle>タグ（保存時に付ける）</SecTitle>
      <div className="tag-row">
        {M.tags.map(t => <button type="button" key={t} className={`tag ${ck.saveTags.includes(t) ? 'on' : ''}`} onClick={() => setCk({ saveTags: ck.saveTags.includes(t) ? ck.saveTags.filter(x => x !== t) : ck.saveTags.concat([t]) })}>{t}</button>)}
      </div>
      <input type="text" className="tag-input" placeholder="自由入力（読点・カンマ区切り）" value={ck.tagInput} onChange={e => setCk({ tagInput: e.target.value })} />
      <div className="btn-row">
        {editing ? <>
          <Btn kind="primary" onClick={overwrite} disabled={stale}>{stale ? '再判定してから保存' : '上書き保存'}</Btn>
          <Btn kind="soft" onClick={save} disabled={stale}>別の個体として保存</Btn>
        </> : <Btn kind="primary" onClick={save} disabled={stale || saved}>{stale ? '再判定してから保存' : saved ? '保存しました' : '保存する'}</Btn>}
      </div>
      <div className="btn-row three">
        <Btn kind="soft" onClick={copy}>結果をコピー</Btn>
        <Btn kind="soft" onClick={() => setImg(resultImage(L))}>画像で保存</Btn>
        <Btn kind="soft" onClick={reset}>リセット</Btn>
      </div>
      <Note>※スコアは独自の重み付けによる目安です。</Note>
      {img && (
        <Modal title="判定結果の画像" onClose={() => setImg(null)}>
          <Note>画像を長押し（パソコンは右クリック）して保存してください。</Note>
          <img src={img} alt="判定結果" className="result-img" />
          <div className="btn-row"><a className="btn primary" href={img} download={`${L.pokemon}_${L.rank}.png`}>ダウンロード</a></div>
        </Modal>
      )}
    </Card>
  );
}

// 残す？逃がす？
function KeepBox({ L }: { L: RecordDraft }) {
  const records = useStore(s => s.records);
  const same = (r: SavedRecord) => r.pokemon === L.pokemon && r.nature === L.nature && r.total === L.total && (r.subs || []).join() === [...(L.subs || []), '', '', '', '', ''].slice(0, 5).join();
  const others = records.filter(r => !same(r));
  const saved = others.length !== records.length;
  const a = useMemo(() => keepAdvice(L, others), [L, others.length]); // eslint-disable-line
  return (
    <div className={`keep ${a.kind}`}>
      <div className="keep-h"><b>{a.title}</b>{saved && <small>保存済み</small>}</div>
      <div className="keep-d">{a.detail}{a.gain !== null && Math.abs(a.gain) >= 1 && <> 1日のエナジーは{a.kind === 'best' ? 'ベスト' : '比べた個体'}より <b className={a.gain >= 0 ? 'good-t' : 'bad-t'}>{a.gain >= 0 ? '+' : ''}{nf(a.gain)}</b>。</>}</div>
    </div>
  );
}

// 厳選の確率（同じポケモン・同じ条件のランダムな個体から）
function ChanceBox({ r }: { r: JudgeResult }) {
  const list = useMemo(() => chances(r.dist.tot).filter(c => c.p > 0), [r]);
  if (!list.length) return null;
  const pc = (p: number) => p >= 0.1 ? Math.round(p * 100) + '%' : p >= 0.01 ? (Math.round(p * 1000) / 10) + '%' : (Math.round(p * 10000) / 100) + '%';
  return (
    <details className="chance">
      <summary>このポケモンの厳選の確率<small>何匹つかまえれば出る？</small></summary>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl small">
        <thead><tr><th>ランク</th><th>出る確率</th><th>50%で出るまで</th><th>90%で出るまで</th></tr></thead>
        <tbody>{list.map(c => <tr key={c.rank}><td><RankBadge rank={c.rank} size="sm" /> 以上</td><td>{pc(c.p)}</td><td>{c.n50 ?? '－'}匹</td><td>{c.n90 ?? '－'}匹</td></tr>)}</tbody>
      </table></div>
      <p className="cap">同じポケモン・同じ食材・同じ評価オプションで、性格とサブスキルをランダムに付けた{r.dist.tot.length.toLocaleString()}体から計算した目安です。</p>
    </details>
  );
}

function Overview({ r, ctx }: Pane) {
  return (
    <>
      <SecTitle>ランダムな個体の中での位置</SecTitle>
      <DistChart tot={r.dist.tot} curTotal={r.cur.total} topPct={r.topPct} />
      <SecTitle>型ごとの総合スコア</SecTitle>
      <div className="type-bars">
        {r.barTypes.map(t => (
          <div key={t} className={`tb ${t === r.et ? 'mine' : ''}`}>
            <div className="tb-h"><span>{E.comboLabel(t, ctx.type)}</span><span>{r.scores[t]}点（{E.toRank(r.scores[t] ?? 0)}）</span></div>
            <div className="tb-bg"><div className="tb-fill" style={{ width: `${Math.max(0, Math.min(100, r.scores[t] ?? 0))}%`, background: TYPE_COLOR[t] }} /></div>
          </div>
        ))}
      </div>
      <SecTitle>ポイント</SecTitle>
      <ul className="comments">{r.comments.map((c, i) => <li key={i} className={c.k}>{c.t}</li>)}</ul>
    </>
  );
}

type NumKey = { [K in keyof EvResult]: EvResult[K] extends number ? K : never }[keyof EvResult];
type Seg3 = [NumKey, string, string];
function EvPane({ r, ctx }: Pane) {
  const cur = r.cur, type = r.et, level = r.level;
  const data = useMemo(() => {
    if (!cur.ev || !cur.ideal) return null;
    const base = E.refBase(E.evBase(ctx, level));
    return { base, nE: E.evOf(base, E.NEUTRAL(), E.EMPTY, { seeds: 0 }), iE: E.evOf(base, cur.ideal.nature, cur.ideal.subs, { seeds: 0 }) };
  }, [r, ctx]);
  if (!data) return <Note>ポケモンを一覧から選ぶと、基礎データから1日あたりの期待値を計算します。</Note>;
  const { base, nE, iE } = data;
  const e = cur.ev!;
  const ideal = cur.ideal!;
  const C = TYPE_COLOR;
  let SEG: Seg3[] = ({
    berry: [['berryE', 'きのみ', C.berry], ['skillE', 'スキル', C.skill]],
    ingredient: [['ingE', '食材', C.ingredient]],
    skill: [['skillRP', 'スキル評価値', C.skill]],
    all: [['berryE', 'きのみ', C.berry], ['ingE', '食材', C.ingredient], ['skillRP', 'スキル評価値', C.skill]]
  } as Record<string, Seg3[]>)[type];
  const rows: { nm: string; sub?: string; e: EvResult; cls: string }[] = [{ nm: '基準', sub: '補正なし・サブなし', e: nE, cls: '' }, { nm: 'この個体', e, cls: 'mine' }, { nm: '理想個体', e: iE, cls: 'ideal' }];
  const tot = (x: EvResult) => x.metric[type];
  const mx = Math.max(...rows.map(x => tot(x.e)), 1);
  const s0 = SEG.filter(sg => rows.some(x => x.e[sg[0]] > 0.5));
  if (s0.length) SEG = s0;
  const n0 = tot(nE);
  const pc = (x: number) => (Math.round(x * 1000) / 10) + '%';
  const total = e.helpsDay + e.helpsNight || 1;
  const nightN = Math.max(0, e.helpsNight - e.nightSneak);
  const w = (x: number) => x / total * 100;
  const lbl = (x: number, t: string) => x / total > 0.12 ? `${t}${nf1(x)}` : (x / total > 0.06 ? nf1(x) : '');
  const itemsPer = e.nFull > 0 ? e.carry / e.nFull : 0;
  const nightItems = e.helpsNight * itemsPer;
  const over = nightItems > e.carry + 0.05;
  const fillPct = Math.min(100, nightItems / e.carry * 100);
  const pev = ctx.pk!.ev!;
  const mxLv = pev.sk.max;
  const energyLabel = E.energyLabel(ctx);
  return (
    <>
      <SecTitle>期待値（1日あたり）</SecTitle>
      <div className="legend">{SEG.map(s => <span key={s[0]}><i style={{ background: s[2] }} />{s[1]}</span>)}</div>
      {rows.map(x => {
        const t = tot(x.e), rel = n0 > 0 ? (t / n0 - 1) * 100 : 0;
        return (
          <div key={x.nm} className={`stack-row ${x.cls}`}>
            <div className="nm">{x.nm}{x.sub && <small>{x.sub}</small>}</div>
            <div className="trk">
              <div className="bar" style={{ width: `${t / mx * 100}%` }}>{SEG.map(s => <span key={s[0]} style={{ width: `${t > 0 ? x.e[s[0]] / t * 100 : 0}%`, background: s[2] }} title={`${s[1]} ${nf(x.e[s[0]])}`} />)}</div>
              <div className="v">{nf(t)}{x.cls && <small> 基準比{rel >= 0 ? '+' : ''}{r1(rel)}%</small>}{SEG.length > 1 && <small>（{SEG.map(s => `${s[1]}${nf(x.e[s[0]])}`).join('・')}）</small>}</div>
            </div>
          </div>
        );
      })}
      <p className="cap">理想個体・基準は進化{base.evos}回・たねなしで計算。この個体の棒が理想にどれだけ近いかが、期待値の理想個体比（{r1(cur.evScore ?? 0)}%）です。</p>

      <div className="evd">
        <div className="evd-h"><span>ステータス比較</span><small>右ほど良い｜<span className="good-t">●</span>基準より良い <span className="bad-t">●</span>悪い</small></div>
        <DotRow label="おてつだい時間" v={e.freq} n={nE.freq} i={iE.freq} fmt={fmtTime} lowerBetter />
        <DotRow label="食材確率" v={e.ingP} n={nE.ingP} i={iE.ingP} fmt={pc} />
        <DotRow label="スキル確率" v={e.skillP} n={nE.skillP} i={iE.skillP} fmt={pc} />
        <DotRow label="最大所持数" v={e.carry} n={nE.carry} i={iE.carry} fmt={(x: number) => x + '個'} />
        <p className="cap">基準＝補正なし・サブスキルなし、理想＝期待値が最大の個体（どちらも進化{base.evos}回・たねなし）。</p>
      </div>
      <div className="evd">
        <div className="evd-h"><span>1日のおてつだい</span><span className="num">{nf1(total)}<small>回</small></span></div>
        <HBar parts={[{ w: w(e.helpsDay), color: '#f0a73a', label: lbl(e.helpsDay, '日中 ') }, { w: w(nightN), color: '#4a5f9e', label: lbl(nightN, '夜 ') }, e.nightSneak > 0.05 && { w: w(e.nightSneak), cls: 'sneak', label: lbl(e.nightSneak, 'おやつ ') }].filter(x => !!x)} />
        <div className="hbar-cap"><span>☀ 日中 {nf1(e.helpsDay)}回</span><span>🌙 夜 {nf1(e.helpsNight)}回{e.nightSneak > 0.05 && `（うち${nf1(e.nightSneak)}回はこっそりおやつ）`}</span></div>
        <p className="cap">おてつだい時間 {fmtTime(e.freq)}（げんき補正前）。日中はげんきが高いほど早くなります。{energyLabel}で計算。</p>
      </div>
      <div className="evd">
        <div className="evd-h"><span>1回のおてつだいの中身</span></div>
        <HBar parts={[{ w: 100 - e.ingP * 100, color: C.berry, label: `きのみ ${pc(1 - e.ingP)}` }, { w: e.ingP * 100, color: C.ingredient, label: `${e.ingP * 100 >= 12 ? '食材 ' : ''}${pc(e.ingP)}` }]} />
        <div className="hbar-cap"><span>きのみ {e.perBerry}個（1個{e.bp}エナジー）</span><span>食材（天井込み）</span></div>
        <div style={{ marginTop: 8 }}><HBar parts={[{ w: Math.min(100, e.skillP * 500), color: C.skill, label: `${e.skillP * 500 >= 22 ? 'スキル ' : ''}${pc(e.skillP)}` }]} /></div>
        <div className="hbar-cap"><span>メインスキル発動（天井込み）</span><span>目盛り：0〜20%</span></div>
      </div>
      <div className="evd">
        <div className="evd-h"><span>夜の所持数</span><span className="num">{nf1(Math.min(nightItems, e.carry))}<small>/ {e.carry}個</small></span></div>
        <HBar parts={[{ w: over ? e.carry / nightItems * 100 : fillPct, color: '#4a5f9e', label: over ? '満タン' : Math.round(fillPct) + '%' }, over && { w: (1 - e.carry / nightItems) * 100, cls: 'sneak', label: `あふれ${nf1(nightItems - e.carry)}個分` }].filter(x => !!x)} />
        <div className="hbar-cap"><span>夜に集まる量 約{nf1(nightItems)}個</span><span>{over ? 'あふれた分はきのみだけ（食材・スキルなし）' : '朝まであふれない'}</span></div>
      </div>
      <div className="evd">
        <div className="evd-h"><span>1日の成果</span></div>
        <div className="tiles c3">
          <div><span className="k">きのみ</span><b>{nf1(e.berries)}</b><span className="s">{nf(e.berryE)}エナジー</span></div>
          <div><span className="k">食材</span><b>{nf1(e.ingCount)}</b><span className="s">{nf(e.ingE)}エナジー</span></div>
          <div><span className="k">スキル</span><b>{nf1(e.procs)}回</b><span className="s">Lv{e.skillLv} <span className="pips">{Array.from({ length: mxLv }, (_, i) => <span key={i} className={i < e.skillLv ? 'on' : 'off'}>●</span>)}</span></span></div>
        </div>
        {ctx.target && <p className="cap">狙い食材 {ctx.target}：1日 約{nf1(e.target)}個</p>}
      </div>
      <Explain e={e} level={level} />
      <details className="more">
        <summary>くわしい数値（表）</summary>
        <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="kv">
          <tbody>
            <tr><th>計算の前提</th><td>Lv{level}・進化{Math.min(ctx.evos, pev.evos)}回・スキルLv{e.skillLv}・{energyLabel}</td></tr>
            <tr><th>おてつだい回数</th><td>{nf1(total)}回<small>（日中{nf1(e.helpsDay)}・夜{nf1(e.helpsNight)}）</small></td></tr>
            <tr><th>食材確率／スキル確率</th><td>{nf1(e.ingP * 100)}%／{pc(e.skillP)}<small>（天井込み）</small></td></tr>
            <tr><th>きのみ</th><td>{nf1(e.berries)}個／{nf(e.berryE)}エナジー<small>（1個{e.bp}）</small></td></tr>
            <tr><th>食材</th><td>{nf1(e.ingCount)}個／{nf(e.ingE)}エナジー</td></tr>
            <tr><th>メインスキル</th><td>{nf1(e.procs)}回<small>（Lv{e.skillLv}・評価値{e.rp.toLocaleString()}{e.strPer ? `・1回${nf(e.strPer)}エナジー` : ''}）</small></td></tr>
            <tr className="key"><th>{TYPE_LABEL[type]}の期待値</th><td>{nf(e.metric[type])}<small>（無補正・サブなし比 {(() => { const v = ideal.neutral > 0 ? (e.metric[type] / ideal.neutral - 1) * 100 : 0; return (v >= 0 ? '+' : '') + r1(v); })()}%）</small></td></tr>
            <tr className="key"><th>理想個体比</th><td>{r1(cur.evScore ?? 0)}%<small>（理想{nf(ideal.value)}）</small></td></tr>
          </tbody>
        </table></div>
      </details>
    </>
  );
}

function Items({ r }: { r: JudgeResult }) {
  if (!r.items) return <Note>ポケモンを一覧から選ぶと計算できます。</Note>;
  const curT = r.total, topPct = r.topPct;
  const stars = (n: number) => n ? <span className="stars">{'★'.repeat(n)}<span className="off">{'★'.repeat(3 - n)}</span></span> : <span className="stars"><span className="off">使わない</span></span>;
  const chg = (x: { total: number; rank: string; gain: number; top: number }) => <>総合 <b>{curT}→{x.total}点</b>（{E.toRank(curT)}→{x.rank}）・期待値 <span className={x.gain >= 0 ? 'good-t' : 'bad-t'}>{x.gain >= 0 ? '+' : ''}{r1(x.gain)}%</span>・上位{fmtTop(topPct)}→{fmtTop(x.top)}</>;
  return (
    <>
      <SecTitle>アイテムを使った場合</SecTitle>
      {r.items.map(it => (
        <div key={it.key} className={`item ${it.no || !it.stars ? 'no' : ''}`}>
          <div className="ih"><span>{it.label}</span>{stars(it.stars)}</div>
          {(it.changes || []).map((c, i) => <div key={i}><div className="chg">{c.label}：{chg(c.r)}</div><ShiftBar from={curT} to={c.r.total} /></div>)}
          {it.avg && <><div className="chg">平均：総合 <b>{curT}→{it.avg.total}点</b>・期待値 <span className={it.avg.gain >= 0 ? 'good-t' : 'bad-t'}>{it.avg.gain >= 0 ? '+' : ''}{r1(it.avg.gain)}%</span></div><ShiftBar from={curT} to={it.avg.total} />
            <ul>{(it.outcomes || []).map((o, i) => <li key={i}>{o.pct}%で Lv{o.lv} {o.from}→{o.to}：{o.total}点（{o.rank}）・期待値{o.gain >= 0 ? '+' : ''}{r1(o.gain)}%・上位{fmtTop(o.top)}</li>)}</ul></>}
          <div className="why">{it.why}</div>
          <div className="sup">入手：{it.supply}</div>
        </div>
      ))}
    </>
  );
}

function Levels({ r }: { r: JudgeResult }) {
  return (
    <>
      <SecTitle>レベルごとの評価</SecTitle>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl">
        <thead><tr><th>Lv</th><th>増えるもの</th><th>総合</th><th>ランク</th><th>上位</th><th>期待値</th></tr></thead>
        <tbody>{r.levels.map(x => (
          <tr key={x.lv} className={x.lv === r.level ? 'cur' : ''}>
            <td>Lv{x.lv}</td><td className="wrap">{x.what}</td><td><b>{x.total}</b></td>
            <td><RankBadge rank={x.rank} size="sm" /></td><td>{fmtTop(x.top)}</td>
            <td>{x.value === null ? '－' : nf(x.value)}</td>
          </tr>
        ))}</tbody>
      </table></div>
      <Note>そのレベルまで育てたときの見込みです（上位％は{M.ev.levelTableSamples.toLocaleString()}体で計算）。</Note>
    </>
  );
}

function Ideal({ r }: { r: JudgeResult }) {
  const ex = r.examples;
  return (
    <>
      <SecTitle>理想個体と基準の個体</SecTitle>
      {ex.rows.map(row => (
        <div key={row.kind} className={`ex ${row.kind}`}>
          <div className="ex-h"><b>{row.title}</b><span>{row.value}</span></div>
          {row.subs && <div className="ex-subs">{row.subs.map((s, i) => s ? <span key={i} className="chip"><SubDot rank={s.rank} />Lv{M.levels[i].lv} {s.name}</span> : null)}</div>}
          {row.note && <p className="cap">{row.note}</p>}
        </div>
      ))}
      {ex.missing.length > 0 && <Note>この個体にない、期待値に効くサブスキル：{ex.missing.join('・')}</Note>}
    </>
  );
}

// 判定結果の画像（1080×1350）
function resultImage(L: RecordDraft) {
  const W = 1080, H = 1350, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const font = (w: number, s: number) => `${w} ${s}px "Hiragino Sans", "Noto Sans JP", sans-serif`;
  const rr = (x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  g.fillStyle = '#eef1fb'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff'; rr(50, 50, W - 100, H - 100, 40); g.fill();
  g.textAlign = 'center'; g.fillStyle = '#1d2440';
  g.font = font(700, 38); g.fillText('ポケスリ個体値チェッカー', W / 2, 130);
  g.font = font(900, 64); g.fillText(L.pokemon + (L.memo ? '（' + L.memo + '）' : ''), W / 2, 230);
  g.font = font(500, 34); g.fillStyle = '#5d6685'; g.fillText(L.typeLabel + '・' + L.capLabel, W / 2, 285);
  g.fillStyle = RANK_COLOR[L.rank] || '#1d2440'; g.font = font(900, 230); g.fillText(L.rank, W / 2, 530);
  g.fillStyle = '#1d2440'; g.font = font(900, 56); g.fillText(`総合 ${L.total}点`, W / 2, 620);
  g.font = font(700, 36); g.fillStyle = '#5d6685';
  g.fillText(`上位${fmtTop(L.topPct)}　期待値${L.evScore === '' ? '－' : L.evScore + '%'}　重み付け${L.weightIdeal}%`, W / 2, 680);
  g.fillStyle = '#c0264f'; g.font = font(900, 44); g.fillText(L.verdict, W / 2, 750);
  g.textAlign = 'left'; g.fillStyle = '#1d2440';
  let y = 840;
  g.font = font(700, 36); g.fillText('性格：' + L.nature, 120, y); y += 60;
  L.subs.forEach((s: string, i: number) => {
    if (!s) return;
    const sub = E.subByName(s);
    g.fillStyle = sub ? ({ gold: '#d4a017', blue: '#3b82c4', white: '#9aa5b1' } as const)[sub.rank] : '#9aa5b1';
    g.beginPath(); g.arc(134, y - 12, 12, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1d2440'; g.font = font(500, 34); g.fillText(`Lv${M.levels[i].lv}　${s}`, 160, y); y += 52;
  });
  y += 10;
  g.font = font(500, 32); g.fillText('食材：' + [L.ing30, L.ing60].filter(Boolean).join('／'), 120, y); y += 50;
  if (L.evValue !== '') g.fillText(`1日の期待値：${Number(L.evValue).toLocaleString()}`, 120, y);
  g.textAlign = 'right'; g.fillStyle = '#9aa5b1'; g.font = font(500, 28);
  g.fillText(new Date().toLocaleDateString('ja-JP'), W - 120, H - 90);
  return cv.toDataURL('image/png');
}

