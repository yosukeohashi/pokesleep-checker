// アイテムの使い先：ミント・サブスキルのたね・メインスキルのたね・進化で、どの個体がどれだけ伸びるか
import { M, E, XT } from './master.ts';
import type { EvalType, SavedRecord } from './types.ts';

export type ItemKind = 'mint' | 'sub' | 'skill' | 'evo';
export const KIND_NAME: Record<ItemKind, string> = { mint: 'まっしろミント', sub: 'サブスキルのたね', skill: 'メインスキルのたね', evo: '進化' };
export const KIND_SHORT: Record<ItemKind, string> = { mint: 'ミント', sub: 'サブのたね', skill: 'スキルのたね', evo: '進化' };

export interface Change { minted?: boolean; subs?: string[]; seeds?: number; evos?: number }
export interface ItemUse {
  key: string; rec: SavedRecord; kind: ItemKind; label: string; change: Change; mod: SavedRecord;
  lv: number; before: number; after: number; gain: number; pct: number; type: EvalType;
  /** サブスキルのたね：どれが上がるかはランダム。候補（2つ以上なら使った後に選んでもらう） */
  outcomes?: { label: string; mod: SavedRecord; gain: number }[]
}

const lvOf = (r: SavedRecord, def: number) => Number(r.curLv) || def;
const subsOf = (r: SavedRecord) => ([...(r.subs || []), '', '', '', '', ''] as string[]).slice(0, 5);
/** 個体の評価した型の1日の期待値（レベルlv） */
function valueOf(r: SavedRecord, lv: number): number | null {
  const e = XT.recEv(r, lv);
  return e ? e.metric[r.type || 'all'] : null;
}
/** 変更を当てた個体 */
export function applyChange(r: SavedRecord, c: Change): SavedRecord {
  return { ...r, minted: c.minted ?? r.minted, subs: c.subs ?? r.subs, seeds: c.seeds ?? r.seeds, evos: c.evos ?? r.evos };
}
/** まっしろミント：補正のある性格だけ。補正がなくなる */
export const canMint = (r: SavedRecord) => !r.minted && !!E.natureByName(r.nature).up;
/** サブスキルのたね：開いている枠のうち、上げた先をまだ持っていない（まだ開いていない枠もふくめて）ものが候補。どれが上がるかはランダム */
export function subSeedOptions(r: SavedRecord, lv: number) {
  const subs = subsOf(r);
  const owned = subs.filter(Boolean);
  const out: { i: number; from: string; to: string; subs: string[] }[] = [];
  subs.forEach((s, i) => {
    const to = s && M.subSeedUpgrade[s];
    if (!s || !to || M.levels[i].lv > lv || owned.includes(to)) return;
    const ns = subs.slice(); ns[i] = to;
    out.push({ i, from: s, to, subs: ns });
  });
  return out;
}
/** あと何回進化できるか（入力したすがたから最終進化まで） */
export function evosLeft(r: SavedRecord) {
  const p = E.pokeByName(r.pokemon);
  if (!p || !p.ev) return 0;
  const inp = r.inputName ? E.pokeByName(r.inputName) : null;
  const max = r.inputName ? Math.max(0, p.ev.evos - (inp && inp.ev ? inp.ev.evos : 0)) : 0;
  const done = r.evos === '' || r.evos === undefined ? 0 : Number(r.evos) || 0;
  return Math.max(0, max - done);
}
const sig = (r: SavedRecord) => `${r.id}:${r.upd || r.ts || 0}`;

/** 1個だけ使ったときの候補（個体ごと・アイテムごと） */
export function allUses(records: SavedRecord[], defLv = 50): ItemUse[] {
  const out: ItemUse[] = [];
  records.forEach(rec => {
    const p = E.pokeByName(rec.pokemon);
    if (!p || !p.ev) return;
    const lv = lvOf(rec, defLv);
    const b = XT.recBase(rec, lv);
    const v0 = valueOf(rec, lv);
    if (!b || !v0 || v0 <= 0) return;
    const t: EvalType = rec.type || 'all';
    const push = (kind: ItemKind, label: string, change: Change) => {
      const mod = applyChange(rec, change);
      const v1 = valueOf(mod, lv);
      if (v1 === null || v1 <= v0 * 1.003) return;
      out.push({ key: `${sig(rec)}:${kind}:${label}`, rec, kind, label, change, mod, lv, before: v0, after: v1, gain: v1 - v0, pct: (v1 / v0 - 1) * 100, type: t });
    };
    // まっしろミント：性格の補正をなくす
    if (canMint(rec)) push('mint', `${rec.nature}→補正なし`, { minted: true });
    // サブスキルのたね：候補の平均で比べる
    const opts = subSeedOptions(rec, lv);
    if (opts.length) {
      const outs = opts.map(o => { const mod = applyChange(rec, { subs: o.subs }); return { label: `${o.from}→${o.to}`, mod, gain: (valueOf(mod, lv) || v0) - v0 }; });
      const avg = outs.reduce((a, o) => a + o.gain, 0) / outs.length;
      if (avg > v0 * 0.003) {
        const rep = outs.slice().sort((a, b) => Math.abs(a.gain - avg) - Math.abs(b.gain - avg))[0];
        out.push({ key: `${sig(rec)}:sub`, rec, kind: 'sub', label: outs.length > 1 ? `${outs.map(o => o.label).join('／')}のどれか` : outs[0].label, change: {}, mod: rep.mod, lv, before: v0, after: v0 + avg, gain: avg, pct: avg / v0 * 100, type: t, outcomes: outs });
      }
    }
    // メインスキルのたね（+1）
    const seeds = Number(rec.seeds) || 0;
    const e0 = XT.recEv(rec, lv)!, e1 = XT.recEv(applyChange(rec, { seeds: seeds + 1 }), lv);
    if (e1 && e1.skillLv > e0.skillLv) push('skill', `スキルLv${e0.skillLv}→${e1.skillLv}`, { seeds: seeds + 1 });
    // 進化（+1）：入力したすがたから、まだ進化できるときだけ
    if (evosLeft(rec) > 0) push('evo', `進化${b.evos}回→${b.evos + 1}回`, { evos: b.evos + 1 });
  });
  return out;
}

/** まっしろミントのまとめ：使うと伸びる個体・下がる個体 */
export function mintSummary(records: SavedRecord[], defLv = 50) {
  const up: { rec: SavedRecord; pct: number }[] = [], down: { rec: SavedRecord; pct: number }[] = [];
  records.forEach(rec => {
    if (!canMint(rec)) return;
    const lv = lvOf(rec, defLv);
    const v0 = valueOf(rec, lv), v1 = valueOf(applyChange(rec, { minted: true }), lv);
    if (!v0 || v0 <= 0 || v1 === null) return;
    const pct = (v1 / v0 - 1) * 100;
    if (pct > 0.3) up.push({ rec, pct }); else if (pct < -0.3) down.push({ rec, pct });
  });
  return { up: up.sort((a, b) => b.pct - a.pct), down: down.sort((a, b) => a.pct - b.pct) };
}

/** 持っている数で計画：伸び（1日の期待値）の合計がいちばん大きくなるように、1個ずつ割り当てる */
export interface PlanStep { rec: SavedRecord; kind: ItemKind; label: string; gain: number; pct: number; mod: SavedRecord }
export function planItems(records: SavedRecord[], inv: { mint: number; sub: number; skill: number }, defLv = 50): { steps: PlanStep[]; total: number } {
  const left = { ...inv };
  const cur = new Map<string, SavedRecord>(records.map(r => [r.id, r]));
  const usedMint = new Set<string>();
  const steps: PlanStep[] = [];
  for (let guard = 0; guard < 60 && (left.mint + left.sub + left.skill) > 0; guard++) {
    let best: PlanStep | null = null;
    records.forEach(orig => {
      const rec = cur.get(orig.id)!;
      const p = E.pokeByName(rec.pokemon);
      if (!p || !p.ev) return;
      const lv = lvOf(rec, defLv);
      const v0 = valueOf(rec, lv);
      if (!v0 || v0 <= 0) return;
      const tryOne = (kind: ItemKind, label: string, c: Change) => {
        const mod = applyChange(rec, c);
        const v1 = valueOf(mod, lv);
        if (v1 === null || v1 <= v0 * 1.003) return;
        const g = v1 - v0;
        if (!best || g > best.gain) best = { rec: orig, kind, label, gain: g, pct: (v1 / v0 - 1) * 100, mod };
      };
      if (left.mint > 0 && !usedMint.has(rec.id) && canMint(rec)) tryOne('mint', `${rec.nature}→補正なし`, { minted: true });
      if (left.sub > 0) {
        const opts = subSeedOptions(rec, lv);
        if (opts.length) {
          const outs = opts.map(o => { const mod = applyChange(rec, { subs: o.subs }); return { o, mod, g: (valueOf(mod, lv) || v0) - v0 }; });
          const avg = outs.reduce((a, x) => a + x.g, 0) / outs.length;
          const rep = outs.slice().sort((a, b) => Math.abs(a.g - avg) - Math.abs(b.g - avg))[0];
          if (avg > v0 * 0.003 && (!best || avg > (best as PlanStep).gain)) best = { rec: orig, kind: 'sub', label: outs.length > 1 ? `${outs.map(x => `${x.o.from}→${x.o.to}`).join('／')}のどれか` : `${rep.o.from}→${rep.o.to}`, gain: avg, pct: avg / v0 * 100, mod: rep.mod };
        }
      }
      if (left.skill > 0) {
        const seeds = Number(rec.seeds) || 0;
        const e0 = XT.recEv(rec, lv), e1 = XT.recEv(applyChange(rec, { seeds: seeds + 1 }), lv);
        if (e0 && e1 && e1.skillLv > e0.skillLv) tryOne('skill', `スキルLv${e0.skillLv}→${e1.skillLv}`, { seeds: seeds + 1 });
      }
    });
    if (!best) break;
    const b: PlanStep = best;
    steps.push(b);
    cur.set(b.rec.id, b.mod);
    if (b.kind === 'mint') { left.mint--; usedMint.add(b.rec.id); } else if (b.kind === 'sub') left.sub--; else left.skill--;
  }
  return { steps, total: steps.reduce((t, s) => t + s.gain, 0) };
}
