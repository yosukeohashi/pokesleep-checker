// アイテムの使い先：ミント・サブスキルのたね・メインスキルのたね・進化で、どの個体がどれだけ伸びるか
import { M, E, XT } from './master.ts';
import type { EvalType, Nature, SavedRecord } from './types.ts';

export type ItemKind = 'mint' | 'sub' | 'skill' | 'evo';
export const KIND_NAME: Record<ItemKind, string> = { mint: 'ミント', sub: 'サブスキルのたね', skill: 'メインスキルのたね', evo: '進化' };
export const KIND_SHORT: Record<ItemKind, string> = { mint: 'ミント', sub: 'サブのたね', skill: 'スキルのたね', evo: '進化' };

export interface Change { nature?: string; subs?: string[]; seeds?: number; evos?: number }
export interface ItemUse {
  key: string; rec: SavedRecord; kind: ItemKind; label: string; change: Change; mod: SavedRecord;
  lv: number; before: number; after: number; gain: number; pct: number; type: EvalType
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
  return { ...r, nature: c.nature ?? r.nature, subs: c.subs ?? r.subs, seeds: c.seeds ?? r.seeds, evos: c.evos ?? r.evos };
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
    // ミント：いちばん伸びる性格
    let best: Nature | null = null, bestV = v0;
    M.natures.filter(n => n.up && n.name !== rec.nature).forEach(n => { const v = valueOf(applyChange(rec, { nature: n.name }), lv) || 0; if (v > bestV) { bestV = v; best = n; } });
    if (best) push('mint', `${rec.nature}→${(best as Nature).name}`, { nature: (best as Nature).name });
    // サブスキルのたね
    const subs = subsOf(rec);
    subs.forEach((s, i) => {
      const up = s && M.subSeedUpgrade[s];
      if (!s || !up || M.levels[i].lv > lv) return;
      const ns = subs.slice(); ns[i] = up;
      push('sub', `${s}→${up}`, { subs: ns });
    });
    // メインスキルのたね（+1）
    const seeds = Number(rec.seeds) || 0;
    const e0 = XT.recEv(rec, lv)!, e1 = XT.recEv(applyChange(rec, { seeds: seeds + 1 }), lv);
    if (e1 && e1.skillLv > e0.skillLv) push('skill', `スキルLv${e0.skillLv}→${e1.skillLv}`, { seeds: seeds + 1 });
    // 進化（+1）
    if (b.evos < p.ev.evos) push('evo', `進化${b.evos}回→${b.evos + 1}回`, { evos: b.evos + 1 });
  });
  return out;
}

/** ほしいミントの集計：ミントで伸びる個体を、変えたい性格ごとに数える */
export function mintDemand(uses: ItemUse[]) {
  const m: Record<string, { nature: string; n: number; gain: number; recs: SavedRecord[] }> = {};
  uses.filter(u => u.kind === 'mint').forEach(u => {
    const to = u.change.nature!;
    (m[to] ||= { nature: to, n: 0, gain: 0, recs: [] });
    m[to].n++; m[to].gain += u.pct; m[to].recs.push(u.rec);
  });
  return Object.values(m).sort((a, b) => b.n - a.n || b.gain - a.gain);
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
      if (left.mint > 0 && !usedMint.has(rec.id)) {
        let bn = '', bv = v0;
        M.natures.filter(n => n.up && n.name !== rec.nature).forEach(n => { const v = valueOf(applyChange(rec, { nature: n.name }), lv) || 0; if (v > bv) { bv = v; bn = n.name; } });
        if (bn) tryOne('mint', `${rec.nature}→${bn}`, { nature: bn });
      }
      if (left.sub > 0) {
        const subs = subsOf(rec);
        subs.forEach((s, i) => { const up = s && M.subSeedUpgrade[s]; if (!s || !up || M.levels[i].lv > lv) return; const ns = subs.slice(); ns[i] = up; tryOne('sub', `${s}→${up}`, { subs: ns }); });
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
