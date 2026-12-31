// 個体値チェッカー（入力）
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { M, E, judgePokemon, toKatakana } from '../lib/master.ts';
import { STAT_KEYS, STAT_LABEL, STAT_SHORT, TYPE_LABEL, TYPE_SHORT, RANK_JP, RANK_COLOR, fmtTime, fmtTop, type JudgeResult, topText } from '../lib/engine.ts';
import { keepAdvice, type KeepAdvice } from '../lib/insights.ts';
import { buzz } from '../lib/feel.ts';
import { useStore, setCk, setState, getState, toast, defaultChecker, go, saveRecord, replaceRecord, markJudgedSaved, type CheckerState } from '../lib/store.ts';
import type { Ctx, IngAmount, Pokemon, SavedRecord, Specialty, StatKey } from '../lib/types.ts';
import { runJudge } from '../lib/judgeClient.ts';
import { readScreenshot, shrinkImage, type ShotResult } from '../lib/ai.ts';
import { Card, Seg, Field, Switch, Btn, Note, Modal, Check, RankBadge } from '../components/ui.tsx';
import { normalizeTags } from '../lib/storage.ts';
import { capFor } from '../lib/unlock.ts';
import { setPendingShot } from '../lib/shots.ts';
import { parseSpoken } from '../lib/voice.ts';
import { PokeAvatar, OfficialLink } from '../components/icons.tsx';
import Result from './Result.tsx';
import LevelSim from './LevelSim.tsx';
import SavedList from './SavedList.tsx';
import Criteria from './Criteria.tsx';

// 入力 → 計算に渡す ctx
export function buildCtx(ck: CheckerState): Ctx {
  const inputPk = ck.poke ? E.pokeByName(ck.poke) : null;
  const pk = inputPk ? judgePokemon(ck.poke, ck.evoFinal) : null;
  const lv = parseInt(ck.curLv, 10);
  return {
    pk, inputPk, type: ck.type as Specialty, plan: ck.plan, cap: ck.cap, style: ck.style, medal: ck.medal,
    evos: ck.evos, seeds: ck.seeds, energy: ck.energy, skillAssume: ck.skillAssume, opts: ck.opts,
    nature: E.natureByName(ck.nature), subs: ck.subs.map(n => n ? E.subByName(n) : null),
    sel: ck.sel, target: ck.target, curLv: isNaN(lv) ? null : Math.max(1, Math.min(100, lv)), nick: ck.nick.trim()
  };
}
export const inputSig = (ck: CheckerState) => JSON.stringify([ck.poke, ck.evoFinal, ck.type, ck.plan, ck.cap, ck.style, ck.medal, ck.evos, ck.seeds,
  ck.energy, ck.skillAssume, ck.opts, ck.nature, ck.subs, ck.sel, ck.target, ck.curLv]);

export type Slot = { n: string; a: number | null };
export function slotsFor(ck: CheckerState): Slot[][] {
  const p = ck.poke ? judgePokemon(ck.poke, ck.evoFinal) : null;
  if (p && p.ev) return p.ev.slots;
  const ings = p ? p.ings : ['食材A', '食材B', '食材C'];
  return [[{ n: ings[0], a: null }], ings.slice(0, 2).map(n => ({ n, a: null })), ings.slice(0, 3).map(n => ({ n, a: null }))];
}
const slotText = (o: Slot) => o.a ? `${o.n}×${o.a}` : o.n;

// ポケモンを選んだときに、関係する入力をそろえる
export function pokemonPatch(name: string): Partial<CheckerState> {
  const p = name ? E.pokeByName(name) : null;
  if (!p) return { poke: '', evoFinal: '', type: '', evos: 0, seeds: 0, sel: [0, 0, 0], target: '' };
  const finals = M.evolution[p.name];
  return { poke: p.name, evoFinal: finals ? finals[0] : '', type: p.type, evos: 0, seeds: 0, sel: [0, 0, 0], target: '' };
}

// 保存した個体をチェッカーに読みこむ
/** 保存した個体を、チェッカーの入力の形にする（評価のしかたは base のまま） */
export function recordToCk(rec: SavedRecord, base: CheckerState = getState().ck): CheckerState | null {
  const name = rec.inputName || rec.pokemon;
  if (!E.pokeByName(name)) return null;
  const patch = pokemonPatch(name);
  if (rec.inputName) patch.evoFinal = rec.pokemon;
  const ck: CheckerState = { ...base, ...patch };
  const slots = slotsFor(ck);
  const find = (k: number, nm: string) => Math.max(0, (slots[k] || []).findIndex(o => nm && String(nm).indexOf(o.n) === 0));
  const style = M.playStyles.find(s => s.label === rec.styleLabel);
  const capM = String(rec.capLabel || '').match(/(\d+)/);
  Object.assign(ck, {
    plan: rec.type || 'auto',
    cap: capM && M.caps.some(c => c.lv === Number(capM[1])) ? Number(capM[1]) : ck.cap,
    style: style ? style.key : ck.style,
    sel: [0, find(1, rec.ing30), find(2, rec.ing60)],
    subs: ([...(rec.subs || []), null, null, null, null, null] as (string | null)[]).slice(0, 5).map(n => n && E.subByName(n) ? n : null),
    // まっしろミント済みは補正なしの性格で判定する（保存するときに元の名前とミント済みを戻す）
    nature: rec.minted ? NEUTRAL_NAME : M.natures.some(n => n.name === rec.nature) ? rec.nature : '',
    target: rec.target || '', curLv: rec.curLv === undefined ? '' : String(rec.curLv), nick: rec.memo || '',
    evos: rec.evos !== '' && rec.evos !== undefined ? Number(rec.evos) || 0 : ck.evos,
    seeds: rec.seeds !== '' && rec.seeds !== undefined ? Number(rec.seeds) || 0 : 0,
    editId: ''
  });
  return ck;
}
const NEUTRAL_NAME = (M.natures.find(n => !n.up) || M.natures[0]).name;
/** アイテムを使う前と後を、保存したときと同じ条件（型・上限・プレイスタイル）で判定し直す */
// 使う前の判定は、同じ個体なら1回だけ（アイテムのページで何十件も比べるとき速くなる）
const beforeCache = new Map<string, Promise<JudgeResult>>();
export async function judgeItemUse(rec: SavedRecord, mod: SavedRecord) {
  const base = defaultChecker();
  const c0 = recordToCk(rec, base), c1 = recordToCk(mod, base);
  if (!c0 || !c1) return null;
  const k = `${rec.id}:${rec.upd || rec.ts || 0}`;
  let pa = beforeCache.get(k);
  if (!pa) { pa = runJudge(buildCtx(c0)); beforeCache.set(k, pa); pa.catch(() => beforeCache.delete(k)); }
  const [a, b] = await Promise.all([pa, runJudge(buildCtx(c1))]);
  return { a, b };
}
/** アイテムを使った内容で上書き保存（ミント済みなら元の性格の名前とミント済みを残す） */
export function saveItemUse(rec: SavedRecord, mod: SavedRecord, b: JudgeResult) {
  return replaceRecord(rec.id, b.record, undefined, mod.minted ? { nature: rec.nature, minted: true } : undefined);
}
/** サブスキルが開いた個体を、今のレベルを含む上限で判定し直す（上書き保存できる状態で開く） */
export function reviewRecord(rec: SavedRecord) {
  loadRecordToChecker(rec, true);
  const lv = Number(rec.curLv) || 0;
  if (lv) setCk({ cap: capFor(lv) });
}
export function loadRecordToChecker(rec: SavedRecord, edit = false) {
  setPendingShot(null);
  const ck = recordToCk(rec);
  if (!ck) { toast('ポケモンが見つかりませんでした'); return; }
  setState({ ck: { ...ck, editId: edit ? rec.id : '' }, judged: null, dash: null });
  go('checker');
  toast(edit ? '修正したいところを直して「判定する」→「上書き保存」を押してください' : '保存した個体を読みこみました。「判定する」で最新の基準で判定できます');
}

export default function Checker() {
  const ck = useStore(s => s.ck);
  const judged = useStore(s => s.judged);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [peek, setPeek] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const editing = useStore(s => ck.editId ? s.records.find(r => r.id === ck.editId) || null : null);
  const inputPk = ck.poke ? E.pokeByName(ck.poke) : null;
  const pk = inputPk ? judgePokemon(ck.poke, ck.evoFinal) : null;
  const et = ck.plan !== 'auto' ? ck.plan : ck.type;
  const sig = inputSig(ck);
  const stale = !!judged && judged.sig !== sig;

  const check = async () => {
    setErr('');
    if (!ck.type) { setErr('得意（きのみ・食材・スキル・オール）を選んでください。'); return; }
    if (!ck.nature) { setErr('性格を選んでください。'); return; }
    setBusy(true);
    try {
      const ctx = buildCtx(ck);
      const r = await runJudge(ctx);
      setState({ judged: { r, ctx, sig } });
      buzz(r.rankObj.rank === 'EX' || r.rankObj.rank === 'SS' ? [15, 60, 15, 60, 30] : 12);
      // 広い画面は横の結果へ。スマホは下から結果の板を出す（スクロールしなくても結果が見える）
      if (window.matchMedia && window.matchMedia('(max-width: 1023px)').matches) setPeek(true);
      else setTimeout(() => resultRef.current && resultRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    } catch (e) {
      setErr('判定中にエラーが発生しました：' + (e instanceof Error ? e.message : String(e)));
    } finally { setBusy(false); }
  };

  // 入力の進み具合
  const capIdx = M.levels.map((l, i) => i).filter(i => M.levels[i].lv <= ck.cap);
  const filled = capIdx.filter(i => ck.subs[i]).length;
  const steps: [string, string, boolean, string, boolean?][] = [
    ['cardPoke', 'ポケモン', !!ck.type, ck.type ? (pk ? pk.name : TYPE_SHORT[ck.type] + '得意') : '得意を選択'],
    ['cardIng', '食材', !!pk, pk ? slotsFor(ck)[1][ck.sel[1]]?.n || '選択済み' : '任意'],
    ['cardSub', 'サブ', capIdx.length > 0 && filled === capIdx.length, `${filled}/${capIdx.length}`, filled > 0],
    ['cardNature', '性格', !!ck.nature, ck.nature || '未選択'],
    ['checkBtn', '判定', !!judged && !stale, judged ? (stale ? '要再判定' : judged.r.rankObj.rank + 'ランク') : '', stale]
  ];

  return (
    <div className="checker">
      <div className="ck-main">
        {editing && <div className="edit-banner" role="status">
          <span>✏️ <b>{editing.pokemon}{editing.memo ? `（${editing.memo}）` : ''}</b> を修正中。直したら「判定する」→「上書き保存」</span>
          <button type="button" className="btn sm ghost" onClick={() => setCk({ editId: '' })}>修正をやめる</button>
        </div>}
        <nav className="steps" aria-label="入力の進み具合">
          {steps.map(([id, label, done, sub, warn], i) => (
            <button type="button" key={id} className={done ? 'done' : (warn ? 'warn' : '')}
              onClick={() => { const el = document.getElementById(id); if (el) { el.dispatchEvent(new Event('unfold')); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }}>
              <i>{done ? '✓' : i + 1}</i>{label}<span>{sub}</span>
            </button>
          ))}
        </nav>
        <PokemonCard ck={ck} pk={pk} inputPk={inputPk} />
        <IngCard ck={ck} pk={pk} />
        <SubCard ck={ck} />
        <NatureCard ck={ck} et={et} />
        <LevelSim ck={ck} pk={pk} />
        <OptionsCard ck={ck} />
        {err && <div className="error" role="alert">{err}</div>}
        <button type="button" className="btn primary big" id="checkBtn" onClick={() => { if (!busy) check(); }} aria-disabled={busy} aria-busy={busy}>{busy ? '計算中…' : '判定する'}</button>
      </div>
      <div className="ck-side" ref={resultRef}>
        {judged && <Result judged={judged} stale={stale} onRecheck={check} busy={busy} />}
        <SavedList pk={pk} />
        <Criteria />
      </div>
      <div className="onehand-bar">
        <Btn kind="primary" onClick={check} disabled={busy}>{busy ? '計算中…' : stale ? 'もう一度判定する' : '判定する'}</Btn>
        {judged && <Btn kind="soft" onClick={() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>結果へ</Btn>}
      </div>
      {peek && judged && !stale && <ResultPeek judged={judged} editing={!!editing} onClose={() => setPeek(false)}
        onMore={() => { setPeek(false); resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} />}
      {stale && <button type="button" className="stale-bar" onClick={check}>入力が変わりました。<b>もう一度判定する</b></button>}
    </div>
  );
}

// 判定のあと下から出る結果の板。結果のカードが画面に入ったら自動で閉じる
function ResultPeek({ judged, editing, onClose, onMore }: { judged: NonNullable<ReturnType<typeof getState>['judged']>; editing: boolean; onClose: () => void; onMore: () => void }) {
  const r = judged.r;
  const ck = useStore(s => s.ck);
  // 出たら板にフォーカスし（読み上げで結果が分かるように）、Esc で閉じる
  const peekRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    peekRef.current?.focus({ preventScroll: true });
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.modal, .pal, .dash')) onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  // スクロールして結果のランクが見えたら閉じる（判定した直後は閉じない）
  useEffect(() => {
    const el = document.querySelector('#result .main-score');
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(es => { if (es.some(e => e.intersectionRatio >= 0.9)) onClose(); }, { threshold: [0.9] });
    let armed = false;
    const arm = () => { if (armed) return; armed = true; io.observe(el); };
    const t = setTimeout(() => window.addEventListener('scroll', arm, { passive: true }), 700);
    return () => { clearTimeout(t); window.removeEventListener('scroll', arm); io.disconnect(); };
  }, [onClose]);
  const saved = !!judged.saved;
  const save = () => {
    if (saved) return;
    saveRecord(r.record, normalizeTags(ck.saveTags.concat(normalizeTags(ck.tagInput))));
    markJudgedSaved();
    setCk({ saveTags: [], tagInput: '' });
  };
  return (
    <div className="peek" role="dialog" aria-label="判定結果" ref={peekRef} tabIndex={-1}>
      <button type="button" className="peek-x" onClick={onClose} aria-label="結果の板を閉じる">×</button>
      <div className="peek-main">
        <RankBadge rank={r.rankObj.rank} size="lg" />
        <div className="peek-t"><b>{r.record.pokemon}</b><span><span className="num-m">{r.total}</span>点・<span className="num-m">{topText(r.topPct)}</span></span><small>{r.style.label}の基準で{r.verdict.label}</small></div>
      </div>
      <div className="peek-btns">
        <Btn kind="soft" onClick={onMore}>くわしく見る</Btn>
        {!editing && <Btn kind="primary" onClick={save} disabled={saved}>{saved ? '保存しました' : 'この個体を保存'}</Btn>}
      </div>
    </div>
  );
}

type CkProps = { ck: CheckerState; pk: Pokemon | null };
type Shot = { busy?: boolean; msg?: ReactNode; error?: string };
function PokemonCard({ ck, pk, inputPk }: CkProps & { inputPk: Pokemon | null }) {
  const [q, setQ] = useState('');
  const ai = useStore(s => s.settings.ai);
  const [shot, setShot] = useState<Shot | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const groups = useMemo(() => {
    const kq = toKatakana(q.trim());
    return (['berry', 'ingredient', 'skill', 'all'] as const).map(t => [t, M.pokemon.filter(p => p.type === t && (!kq || p.name.includes(kq)))] as const).filter(g => g[1].length);
  }, [q]);
  const pick = (name: string) => { setPendingShot(null); setCk(pokemonPatch(name)); };
  const [voice, setVoice] = useState(false);
  const finals = inputPk ? M.evolution[inputPk.name] : null;
  const kq0 = toKatakana(q.trim());
  const qHits = kq0 ? M.pokemon.filter(p => p.name.includes(kq0)).sort((a, b) => (a.name === kq0 ? -1 : b.name === kq0 ? 1 : a.name.indexOf(kq0) - b.name.indexOf(kq0) || a.name.length - b.name.length)) : [];
  const maxEvos = pk && pk.ev ? pk.ev.evos : 0;
  const maxSeed = pk && pk.ev ? pk.ev.sk.max - 1 : 0;
  const cat = M.skillCats[pk ? pk.cat : 'other'];
  const fmtCat = (v: number) => v === 1 ? '標準' : (v > 1 ? `×${v}（重視）` : `×${v}（控えめ）`);
  const stat = (x: Pokemon & { ev: NonNullable<Pokemon['ev']> }, nm: string) => <><b>{nm}</b>：おてつだい時間 {fmtTime(x.ev.freq)}／食材確率 {x.ev.ing}%／スキル確率 {x.ev.skill}%／最大所持数 {x.ev.carry}／{x.ev.berry}{x.skill !== pk?.skill ? `／${x.skill}` : ''}</>;

  const [batch, setBatch] = useState<File[] | null>(null);
  const onShot = async (file: File | undefined) => {
    if (!file) return;
    setShot({ busy: true });
    try {
      const img = await shrinkImage(file);
      const r = await readScreenshot(ai, img.b64, img.mime);
      setShot({ msg: applyScreenshot(r) });
      setPendingShot(`data:${img.mime};base64,${img.b64}`);
    } catch (e) { setShot({ error: e instanceof Error ? e.message : String(e) }); }
  };

  return (
    <Card id="cardPoke" title="ポケモン" actions={<><Btn small kind="soft" onClick={() => setVoice(true)}>🎤 声・文字で</Btn><Btn small kind="soft" onClick={() => ai.key ? fileRef.current?.click() : (toast('設定タブでAIのAPIキーを入れると使えます'), go('settings'))}>📷 スクショから入力</Btn></>}>
      {voice && <VoiceInput onClose={() => setVoice(false)} onDone={msg => { setVoice(false); setShot({ msg }); }} />}
      <input type="file" ref={fileRef} accept="image/*" multiple hidden onChange={e => { const fs = [...(e.target.files || [])]; e.target.value = ''; if (fs.length > 1) setBatch(fs); else onShot(fs[0]); }} />
      {batch && <BatchShots files={batch} onClose={() => setBatch(null)} />}
      {shot && (shot.busy ? <Note><span className="spin" />画像を読み取り中…（10〜20秒ほどかかります）</Note>
        : shot.error ? <div className="error">{shot.error}</div> : <div className="callout">{shot.msg}</div>)}
      <div className="poke-pick">
        {pk && <PokeAvatar p={pk} size={44} />}
        <div className="grow">
          <input type="search" placeholder="名前で絞り込み（例：ぴか）" value={q} aria-label="ポケモンを名前で絞り込み"
            onChange={e => {
              setQ(e.target.value);
              const kq = toKatakana(e.target.value.trim());
              const hit = kq ? M.pokemon.filter(p => p.name.includes(kq)) : [];
              // 1匹だけ、または名前がぴったり同じなら、そのポケモンを選ぶ
              const exact = hit.find(p => p.name === kq);
              if (exact) pick(exact.name); else if (hit.length === 1) pick(hit[0].name);
            }} />
          {qHits.length > 1 && qHits.length <= 12 && !qHits.some(p => p.name === ck.poke) && <div className="chip-row q-hits" role="group" aria-label="名前が合うポケモン">
            {qHits.map(p => <button type="button" key={p.name} className="chip" onClick={() => pick(p.name)}><PokeAvatar p={p} size={18} />{p.name}</button>)}
          </div>}
          {q.trim() && !qHits.length && <p className="cap">見つかりません。おてつだいをするポケモンだけ選べます（ひらがな・カタカナどちらでも探せます）。</p>}
          <select value={ck.poke} onChange={e => pick(e.target.value)} aria-label="ポケモン">
            <option value="">{groups.length ? '（その他・得意を手動で選ぶ）' : '該当なし'}</option>
            {groups.map(([t, list]) => (
              <optgroup key={t} label={`${TYPE_SHORT[t]}（${list.length}）`}>
                {list.map(p => <option key={p.name} value={p.name}>{p.name}{p.prov ? '（暫定）' : ''}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
      </div>
      {finals && (
        <div className="evo-box">
          <Field label="最終進化形として判定">
            <select value={ck.evoFinal} onChange={e => setCk({ evoFinal: e.target.value, evos: 0, seeds: 0, sel: [0, 0, 0] })}>
              {finals.map(n => <option key={n}>{n}</option>)}
            </select>
          </Field>
          <Note>正確に比べるため、進化前のポケモンは最終進化形のメインスキルで判定し、最終進化形の名前で保存します。</Note>
        </div>
      )}
      <div className="lbl">得意</div>
      <Seg value={ck.type} onChange={v => setCk({ type: v })} options={[['berry', 'きのみ'], ['ingredient', '食材'], ['skill', 'スキル'], ['all', 'オール']]} />
      <div className="lbl">育成方針（どの型で評価するか）</div>
      <Seg value={ck.plan} onChange={v => setCk({ plan: v })} options={[['auto', '得意どおり'], ['berry', 'きのみ型'], ['ingredient', '食材型'], ['skill', 'スキル型']]} />
      {pk && (
        <div className="info-box">
          メインスキル：<b>{pk.skill}</b>{pk.ev && `（最大Lv${pk.ev.sk.max}）`}　<OfficialLink name={(inputPk || pk).name} small /><br />
          分類：{cat.label}｜スキル確率系 {fmtCat(cat.rate)}／スキルレベル系 {fmtCat(cat.level)}<br />
          {pk.ev && <>基礎値：<br />
            {inputPk && inputPk.name !== pk.name && inputPk.ev && <>{stat(inputPk as Parameters<typeof stat>[0], inputPk.name + '（今の姿）')}<br /></>}
            {stat(pk as Parameters<typeof stat>[0], pk.name + (inputPk && inputPk.name !== pk.name ? '（判定に使う最終進化形）' : ''))}<br /></>}
          {pk.prov && <span className="prov">暫定データ：{pk.prov}<br /></span>}
          <span className="muted">{cat.note}</span>
        </div>
      )}
      <div className="row">
        <Field label="進化回数">
          <select value={Math.min(ck.evos, maxEvos)} onChange={e => setCk({ evos: Number(e.target.value) })}>
            {Array.from({ length: maxEvos + 1 }, (_, i) => <option key={i} value={i}>{i}回{i === maxEvos && i > 0 ? '（最終進化まで）' : ''}</option>)}
          </select>
        </Field>
        <Field label="使ったメインスキルのたね">
          <select value={Math.min(ck.seeds, maxSeed)} onChange={e => setCk({ seeds: Number(e.target.value) })}>
            {Array.from({ length: maxSeed + 1 }, (_, i) => <option key={i} value={i}>{i}個</option>)}
          </select>
        </Field>
      </div>
      <Note>進化1回ごとにメインスキルLv+1・最大所持数+5になります。進化済みの個体を捕まえた場合は、自分で進化させた回数を選んでください。</Note>
      <div className="row">
        <Field label="現在のレベル"><input type="number" inputMode="numeric" min="1" max="100" placeholder="未入力可" value={ck.curLv} onChange={e => setCk({ curLv: e.target.value })} /></Field>
        <Field label="メモ" grow={2}><input type="text" placeholder="例：2匹目" value={ck.nick} onChange={e => setCk({ nick: e.target.value })} /></Field>
      </div>
    </Card>
  );
}

// AIで読み取った内容を入力に反映し、結果のメッセージを返す
export function shotPatch(base: CheckerState, r: ShotResult) {
  const got: string[] = [], miss: string[] = [];
  let ck = base;
  const patch: Partial<CheckerState> = {};
  if (r.pokemon) {
    if (E.pokeByName(r.pokemon)) { Object.assign(patch, pokemonPatch(r.pokemon)); got.push('ポケモン：' + r.pokemon); }
    else miss.push(`ポケモン「${r.pokemon}」`);
  }
  if (r.level) { patch.curLv = String(r.level); got.push('Lv' + r.level); }
  ck = { ...ck, ...patch };
  if (Array.isArray(r.ingredients)) {
    const slots = slotsFor(ck);
    const sel = ck.sel.slice();
    [0, 1, 2].forEach(k => {
      const n = r.ingredients![k];
      if (!n || !slots[k]) return;
      const i = slots[k].findIndex(o => o.n === n);
      if (i >= 0) sel[k] = i; else miss.push(`${['Lv1', 'Lv30', 'Lv60'][k]}食材「${n}」`);
    });
    patch.sel = sel;
    got.push('食材');
  }
  if (Array.isArray(r.subskills)) {
    patch.subs = [0, 1, 2, 3, 4].map(i => {
      const n = r.subskills![i];
      if (!n) return null;
      if (!E.subByName(n)) { miss.push(`サブスキル「${n}」`); return null; }
      return n;
    });
    got.push(`サブスキル${(patch.subs || []).filter(Boolean).length}個`);
  }
  if (r.nature) {
    if (M.natures.some(n => n.name === r.nature)) { patch.nature = r.nature; got.push('性格：' + r.nature); }
    else miss.push(`性格「${r.nature}」`);
  }
  return { patch, got, miss };
}
// 声や文字で入力：「エルフーン さみしがり おてスピS 食材S」のように言うだけ
type SR = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
function getSR(): (new () => SR) | null {
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}
function VoiceInput({ onClose, onDone }: { onClose: () => void; onDone: (msg: ReactNode) => void }) {
  const [text, setText] = useState('');
  const [live, setLive] = useState(false);
  const [err, setErr] = useState('');
  const srRef = useRef<SR | null>(null);
  const can = !!getSR();
  useEffect(() => () => { srRef.current?.stop(); }, []);
  const listen = () => {
    const C = getSR(); if (!C) return;
    if (live) { srRef.current?.stop(); return; }
    const sr = new C();
    sr.lang = 'ja-JP'; sr.interimResults = true; sr.continuous = true;
    const base = text ? text + ' ' : '';
    sr.onresult = e => { let s = ''; for (let i = 0; i < e.results.length; i++) s += e.results[i][0].transcript; setText(base + s); };
    sr.onend = () => setLive(false);
    sr.onerror = e => { setLive(false); setErr(e.error === 'not-allowed' ? 'マイクが使えません。ブラウザの設定でマイクを許可してください' : '聞き取れませんでした。もう一度試すか、下の欄に打ってください'); };
    srRef.current = sr; setErr(''); setLive(true); sr.start();
  };
  const p = useMemo(() => parseSpoken(text), [text]);
  const apply = () => {
    srRef.current?.stop();
    const { patch, got, miss } = shotPatch(getState().ck, p);
    setPendingShot(null);
    setCk(patch);
    onDone(<>入れました：{got.join('・') || 'なし'}{miss.length > 0 && <><br /><span className="bad">入らなかった項目：{miss.join('・')}</span></>}<br />食材・進化回数は自分で確かめてから「判定する」を押してください。</>);
  };
  return (
    <Modal title="声・文字で入力" onClose={onClose}>
      <p className="cap">例：「エルフーン さみしがり おてスピS 食材S スキル確率M レベル30」。サブスキルは解放の順（Lv10・25・50…）に言ってください。</p>
      {can && <Btn kind={live ? 'danger' : 'primary'} onClick={listen}>{live ? '■ 止める' : '🎤 話す'}</Btn>}
      {!can && <Note>このブラウザは声の入力に対応していません。キーボードのマイク（音声入力）で下の欄に入れても使えます。</Note>}
      {err && <div className="error">{err}</div>}
      <textarea className="voice-text" rows={3} value={text} onChange={e => setText(e.target.value)} placeholder="ここに話した言葉が入ります（打ってもOK）" aria-label="声・文字の入力" />
      <div className="voice-parse">
        <div><span>ポケモン</span><b>{p.pokemon || '—'}</b></div>
        <div><span>性格</span><b>{p.nature || '—'}</b></div>
        <div><span>レベル</span><b>{p.level || '—'}</b></div>
        <div className="wide"><span>サブスキル</span><b>{(p.subskills || []).filter(Boolean).join('・') || '—'}</b></div>
      </div>
      <div className="row-btns"><Btn kind="ghost" onClick={onClose}>やめる</Btn><Btn kind="primary" disabled={!p.pokemon && !p.nature && !p.subskills} onClick={apply}>入力欄に入れる</Btn></div>
    </Modal>
  );
}

function applyScreenshot(r: ShotResult) {
  const { patch, got, miss } = shotPatch(getState().ck, r);
  setCk(patch);
  return <>読み取りました（{r.provider}）：{got.join('・') || 'なし'}{miss.length > 0 && <><br /><span className="bad">読み取れなかった項目：{miss.join('・')}</span></>}<br />まちがいがないか確認してから「判定する」を押してください。進化回数とメインスキルのたねは画面から分からないので、自分で選んでください。</>;
}

function IngCard({ ck }: CkProps) {
  const slots = slotsFor(ck);
  const lv = parseInt(ck.curLv, 10);
  const locked = (l: number) => !isNaN(lv) && lv < l;
  const names: string[] = [];
  slots.forEach(l => l.forEach(o => { if (!names.includes(o.n)) names.push(o.n); }));
  const setSel = (k: number, i: number) => { const sel = ck.sel.slice(); sel[k] = i; setCk({ sel }); };
  const ei = (() => {
    if (!ck.target) return 1;
    const nm = (k: number) => (slots[k][ck.sel[k]] || slots[k][0])?.n;
    const hits = (nm(1) === ck.target ? 1 : 0) + (nm(2) === ck.target ? 1 : 0);
    return hits === 2 ? 0 : (hits === 1 ? 1 : 2);
  })();
  const e = M.ingredientEval[ei];
  return (
    <Card id="cardIng" title="食材構成" fold={<>{[0, 1, 2].map(k => (slots[k][ck.sel[k]] || slots[k][0])?.n).filter(Boolean).join('・')}{ck.target ? `｜狙い：${ck.target}` : ''}</>}>
      <div className="row">
        <Field label="Lv1">
          {slots[0].length <= 1 ? <div className="fixed">{slots[0][0] ? slotText(slots[0][0]) : ''}</div>
            : <select value={ck.sel[0]} onChange={ev => setSel(0, Number(ev.target.value))}>{slots[0].map((o, i) => <option key={i} value={i}>{slotText(o)}</option>)}</select>}
        </Field>
        <Field label={<>Lv30 {locked(30) && <span className="lock">（未解放）</span>}</>}>
          <select value={ck.sel[1]} onChange={ev => setSel(1, Number(ev.target.value))}>{slots[1].map((o, i) => <option key={i} value={i}>{slotText(o)}</option>)}</select>
        </Field>
        <Field label={<>Lv60 {locked(60) && <span className="lock">（未解放）</span>}</>}>
          <select value={ck.sel[2]} onChange={ev => setSel(2, Number(ev.target.value))}>{slots[2].map((o, i) => <option key={i} value={i}>{slotText(o)}</option>)}</select>
        </Field>
      </div>
      <Field label="狙い食材">
        <select value={ck.target} onChange={ev => setCk({ target: ev.target.value })}>
          <option value="">なし</option>
          {names.map(n => <option key={n}>{n}</option>)}
        </select>
      </Field>
      <div className={`ing-eval e${ei}`}>{ck.target ? `評価：${e.label}（${e.rule}）` : '評価：ふつう（狙い食材を選ぶと自動で判定します）'}</div>
    </Card>
  );
}

// 保存した個体でよく出てくるもの（入力の近道）
function useFrequent(pick: (r: SavedRecord) => (string | null | undefined)[], n: number) {
  const records = useStore(s => s.records);
  return useMemo(() => {
    const c: Record<string, number> = {};
    records.forEach(r => pick(r).forEach(x => { if (x) c[x] = (c[x] || 0) + 1; }));
    return Object.entries(c).filter(([, v]) => v >= 2).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
  }, [records]); // eslint-disable-line react-hooks/exhaustive-deps
}
function SubCard({ ck }: { ck: CheckerState }) {
  const quickSubs = useFrequent(r => r.subs || [], 8);
  const lv = parseInt(ck.curLv, 10);
  const tapSlot = (i: number) => {
    if (ck.subs[i]) { const subs = ck.subs.slice(); subs[i] = null; setCk({ subs, activeSlot: i }); }
    else setCk({ activeSlot: ck.activeSlot === i ? null : i });
  };
  const tapChip = (name: string) => {
    let t = ck.activeSlot;
    if (t === null || ck.subs[t]) t = ck.subs.indexOf(null);
    if (t === null || t < 0) { toast('5枠すべて埋まっています'); return; }
    const subs = ck.subs.slice(); subs[t!] = name;
    setCk({ subs, activeSlot: null });
  };
  return (
    <Card id="cardSub" title="サブスキル" sub="タップで空き枠に入る"
      actions={<Btn small kind="ghost" onClick={() => { if (ck.subs.some(Boolean)) { setCk({ subs: [null, null, null, null, null], activeSlot: null }); toast('サブスキルをクリアしました'); } }}>全クリア</Btn>}>
      <div className="lbl">判定するレベル</div>
      <Seg value={ck.cap} onChange={v => setCk({ cap: v })} options={M.caps.map(c => [c.lv, c.label])} />
      <div className="slots">
        {M.levels.map((l, i) => {
          const sn = ck.subs[i]; const s = sn ? E.subByName(sn) : null;
          const st = l.lv > ck.cap ? 'excluded' : (!isNaN(lv) && lv < l.lv ? 'locked' : '');
          return (
            <div key={l.lv} className={`slot ${st}`}>
              <span className="lv">Lv{l.lv}</span>
              <button type="button" className={`val ${s ? s.rank : 'empty'} ${ck.activeSlot === i ? 'active' : ''}`} onClick={() => tapSlot(i)}>
                {s ? <><span>{s.name}</span><span className="x" aria-label="外す">×</span></> : 'タップで選択'}
              </button>
            </div>
          );
        })}
      </div>
      {quickSubs.length > 0 && <div className="quick-row"><span className="grp">よく使う</span>{quickSubs.map(nm => { const sb = E.subByName(nm); return <button type="button" key={nm} className={`subchip quick ${sb ? sb.rank : ''}`} disabled={ck.subs.includes(nm)} onClick={() => tapChip(nm)}>{nm}</button>; })}</div>}
      <div className="sub-chips">
        {(['gold', 'blue', 'white'] as const).map(r => (
          <div key={r} className="sub-group">
            <span className={`grp ${r}`}>{RANK_JP[r]}</span>
            {M.subskills.filter(s => s.rank === r).map(s => (
              <button type="button" key={s.name} className={`subchip ${r}`} disabled={ck.subs.includes(s.name)} onClick={() => tapChip(s.name)}>{s.name}</button>
            ))}
          </div>
        ))}
      </div>
      <Note>入っている枠をタップすると外せます。選んだ枠に入れたいときは、空き枠をタップしてからサブスキルを選んでください。灰色の枠は判定するレベルより後、点線の枠はまだ解放されていない枠です。</Note>
    </Card>
  );
}

function NatureCard({ ck, et }: { ck: CheckerState; et: Specialty | '' }) {
  const quickNat = useFrequent(r => [r.nature], 6);
  const ctx = useMemo(() => ({ opts: ck.opts }) as Ctx, [ck.opts]);
  const neutrals = M.natures.filter(n => !n.up);
  const C = M.comment;
  const n = ck.nature ? E.natureByName(ck.nature) : null;
  return (
    <Card id="cardNature" title="性格" sub="行＝上がる／列＝下がる">
      {quickNat.length > 0 && <div className="quick-row"><span className="grp">よく使う</span>{quickNat.map(nm => <button type="button" key={nm} className={`chip ${ck.nature === nm ? 'on' : ''}`} aria-pressed={ck.nature === nm} onClick={() => setCk({ nature: nm })}>{nm}</button>)}</div>}
      <div className="nature-wrap">
        <table className="nature-grid">
          <thead><tr><th />{STAT_KEYS.map(k => <th key={k} className="down">{STAT_SHORT[k]}↓</th>)}</tr></thead>
          <tbody>
            {STAT_KEYS.map((up, r) => (
              <tr key={up}>
                <th className="up">{STAT_SHORT[up]}↑</th>
                {STAT_KEYS.map(down => {
                  const nat = up === down ? neutrals[r] : M.natures.find(x => x.up === up && x.down === down);
                  if (!nat) return <td key={down} />;
                  const sc = et && nat.up ? E.natureScore(ctx, nat, et) : 0;
                  const cls = [!nat.up ? 'neutral' : '', ck.nature === nat.name ? 'on' : '', et && nat.up && sc >= C.natureGood ? 'good' : '', et && nat.up && sc <= C.natureBad ? 'bad' : ''].join(' ');
                  return <td key={down}><button type="button" className={cls} aria-pressed={ck.nature === nat.name} onClick={() => setCk({ nature: nat.name })}>{nat.name}</button></td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Note>{et ? <>{TYPE_LABEL[et]}で評価：<span className="good-t">緑＝相性が良い</span>／<span className="bad-t">赤＝相性が悪い</span></> : '得意を選ぶと、相性の良い性格・悪い性格に色が付きます。'}</Note>
      {n && <div className="nature-info"><b>{n.name}</b>　{n.up ? <><span className="up">↑ {STAT_LABEL[n.up as StatKey]}</span>　<span className="down">↓ {STAT_LABEL[n.down as StatKey]}</span></> : '補正なし'}</div>}
    </Card>
  );
}

function OptionsCard({ ck }: { ck: CheckerState }) {
  const st = M.playStyles.find(p => p.key === ck.style) || M.playStyles[0];
  const en = M.energyModes.find(x => x.key === ck.energy);
  const medal = M.medals.find(x => x.slots === ck.medal);
  return (
    <details className="card opt-card" id="cardOpt">
      <summary><span>評価オプション</span><small>{st.label}・{en ? en.label : ''}・{ck.medal ? '金確定' + (medal?.label || '') : '金確定なし'}</small></summary>
      <div className="lbl">プレイスタイル（採用判定の厳しさ）</div>
      <Seg value={ck.style} onChange={v => setCk({ style: v })} options={M.playStyles.map(p => [p.key, p.label])} />
      <div className="lbl">げんきの計算（期待値に使用）</div>
      <Seg value={ck.energy} onChange={v => setCk({ energy: v })} options={M.energyModes.map(m => [m.key, m.label, m.desc])} />
      <div className="lbl">メインスキルLvの前提（期待値に使用）</div>
      <Seg value={ck.skillAssume} onChange={v => setCk({ skillAssume: v })} options={M.skillAssumes.map(m => [m.key, m.label, m.desc])} />
      <div className="lbl">フレンドメダルの金確定枠（上位％の計算に使用）</div>
      <Seg value={ck.medal} onChange={v => setCk({ medal: v })} options={M.medals.map(m => [m.slots, m.label])} />
      <div className="opt-list">
        {M.options.map(o => <Switch key={o.key} label={o.label} desc={o.desc} checked={ck.opts[o.key]} onChange={v => setCk({ opts: Object.assign({}, ck.opts, { [o.key]: v }) })} />)}
      </div>
      <Btn small kind="ghost" onClick={() => { const d = defaultChecker(); setCk({ style: d.style, energy: d.energy, skillAssume: d.skillAssume, medal: 0, opts: d.opts }); }}>初期設定にもどす</Btn>
    </details>
  );
}

// 何枚かのスクショをまとめて読み取り・判定して、残すものだけ保存する
interface BatchRow { name: string; url: string; img?: string; status: 'wait' | 'busy' | 'ok' | 'ng'; msg?: string; ck?: CheckerState; res?: JudgeResult; advice?: KeepAdvice; keep: boolean }
function BatchShots({ files, onClose }: { files: File[]; onClose: () => void }) {
  const ai = useStore(s => s.settings.ai);
  const [rows, setRows] = useState<BatchRow[]>(() => files.map(f => ({ name: f.name, url: URL.createObjectURL(f), status: 'wait', keep: false })));
  const [running, setRunning] = useState(false);
  const started = useRef(false);
  const stopped = useRef(false);
  const urls = useRef<string[]>([]);
  const patchRow = (i: number, p: Partial<BatchRow>) => { if (!stopped.current) setRows(rs => rs.map((r, k) => k === i ? { ...r, ...p } : r)); };
  // 閉じたら残りの読み取りを止めて、画像のURLを片づける
  useEffect(() => {
    urls.current = rows.map(r => r.url);
    return () => { stopped.current = true; urls.current.forEach(u => URL.revokeObjectURL(u)); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async () => {
    if (started.current) return;
    started.current = true;
    setRunning(true);
    const cur = getState().ck;
    const base: CheckerState = { ...defaultChecker(), style: cur.style, energy: cur.energy, skillAssume: cur.skillAssume, medal: cur.medal, opts: cur.opts, cap: cur.cap };
    for (let i = 0; i < files.length; i++) {
      if (stopped.current) return;
      patchRow(i, { status: 'busy' });
      try {
        const img = await shrinkImage(files[i]);
        const r = await readScreenshot(ai, img.b64, img.mime);
        const { patch, miss } = shotPatch(base, r);
        const ck: CheckerState = { ...base, ...patch };
        if (!ck.type) throw new Error('ポケモンが読み取れませんでした');
        if (!ck.nature) throw new Error('性格が読み取れませんでした');
        const res = await runJudge(buildCtx(ck));
        const advice = keepAdvice(res.record, getState().records);
        patchRow(i, { status: 'ok', img: `data:${img.mime};base64,${img.b64}`, ck, res, advice, keep: advice.kind !== 'low', msg: miss.length ? '読み取れなかった項目：' + miss.join('・') : '' });
      } catch (e) {
        patchRow(i, { status: 'ng', msg: e instanceof Error ? e.message : String(e) });
      }
    }
    setRunning(false);
  };
  useEffect(() => { void run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const okRows = rows.filter(r => r.status === 'ok');
  const save = () => {
    const pick = rows.filter(r => r.status === 'ok' && r.keep && r.res);
    pick.forEach(r => { setPendingShot(r.img || null); saveRecord(r.res!.record, []); });
    toast(`${pick.length}匹を保存しました`);
    onClose();
  };
  const open = (r: BatchRow) => { if (r.ck) { setCk(r.ck); setState({ judged: null }); onClose(); toast('チェッカーに入れました。「判定する」で結果をくわしく見られます'); } };
  return (
    <Modal title={`スクショ${files.length}枚をまとめて判定`} onClose={onClose}>
      <Note>{running ? <><span className="spin" />読み取り中…（1枚10〜20秒）</> : '読み取りが終わりました。残す個体にチェックを入れて保存してください。'} 進化回数とメインスキルのたねは0として判定しています。</Note>
      <div className="batch">
        {rows.map((r, i) => (
          <div key={i} className={`batch-row ${r.status}`}>
            <img src={r.url} alt="" />
            <div className="b-body">
              {r.status === 'ok' && r.res ? <>
                <div className="b-h"><RankBadge rank={r.res.rankObj.rank} size="sm" /><span>{r.res.record.pokemon}</span><span className="b-sc">{r.res.total}点・{topText(r.res.topPct)}</span></div>
                <div className="b-sub">{r.ck?.nature}・{(r.ck?.subs || []).filter(Boolean).join('／')}</div>
                {r.advice && <div className={`b-adv ${r.advice.kind}`}>{r.advice.title}</div>}
                {r.msg && <div className="b-sub bad">{r.msg}</div>}
                <div className="b-act">
                  <Check checked={r.keep} onChange={v => patchRow(i, { keep: v })}>保存する</Check>
                  {!running && <button type="button" className="link-btn blue" onClick={() => open(r)}>チェッカーで開く</button>}
                </div>
              </> : r.status === 'ng' ? <div className="b-sub bad">{r.name}：{r.msg}</div>
                : <div className="b-sub">{r.status === 'busy' ? <><span className="spin" />読み取り中…</> : '順番待ち'}</div>}
            </div>
          </div>
        ))}
      </div>
      <div className="btn-row">
        <Btn kind="primary" disabled={running || !okRows.some(r => r.keep)} onClick={save}>チェックした{okRows.filter(r => r.keep).length}匹を保存</Btn>
        <Btn kind="ghost" onClick={onClose}>{running ? '止めて閉じる' : '閉じる'}</Btn>
      </div>
    </Modal>
  );
}
