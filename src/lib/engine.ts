// 計算エンジン：重み付け評価・期待値（Neroli's Lab の式）・理想個体・上位％・判定
// 画面（React）からは「入力」をまとめた ctx を渡して使う。DOMには触れない。
//
// ctx = {
//   pk,        判定に使うポケモン（進化前を選んだときは最終進化形）
//   inputPk,   選んだポケモン
//   type,      得意（berry / ingredient / skill / all）
//   plan,      育成方針（auto または型）
//   cap,       判定するレベルの上限
//   style, medal, evos, seeds, energy, skillAssume, opts,
//   nature,    性格オブジェクト
//   subs,      サブスキル5枠（オブジェクトまたはnull）
//   sel,       食材の選択 [Lv1, Lv30, Lv60]
//   target,    狙い食材（''でなし）
//   curLv,     現在のレベル（nullで未入力）
//   nick       メモ
// }

import type { Master, Ctx, Pokemon, SubSkill, Nature, EvalType, StatKey, EvInput, EvBase, EvResult, Ideal, Evaluation, Dist, VerdictKey, RecordDraft, Rank, Options } from './types.ts';

export const TYPES: ('berry' | 'ingredient' | 'skill')[] = ['berry', 'ingredient', 'skill'];
export const TYPE_LABEL: Record<string, string> = { berry: 'きのみ型', ingredient: '食材型', skill: 'スキル型', all: 'オール型' };
export const TYPE_SHORT: Record<string, string> = { berry: 'きのみ', ingredient: '食材', skill: 'スキル', all: 'オール' };
export const TYPE_INDEX: Record<string, number> = { berry: 0, ingredient: 1, skill: 2 };
export const STAT_KEYS: StatKey[] = ['speed', 'ing', 'skill', 'energy', 'exp'];
export const STAT_LABEL: Record<string, string> = { speed: 'おてつだいスピード', ing: '食材発見率', skill: 'メインスキル発生率', energy: 'げんき回復量', exp: 'EXP獲得量' };
export const STAT_SHORT: Record<string, string> = { speed: 'おてスピ', ing: '食材', skill: 'スキル', energy: 'げんき', exp: 'EXP' };
export const RANK_JP: Record<string, string> = { gold: '金', blue: '青', white: '白' };
export const RANK_COLOR: Record<string, string> = { EX: '#7c3aed', SS: '#c2410c', S: '#d4a017', A: '#d0384b', B: '#1a7fbd', C: '#3f7a72', D: '#737f8a' };
export const SIDE_SUBS = ['睡眠EXPボーナス', 'げんき回復ボーナス'];
export const LEVEL_ROWS = [10, 25, 30, 50, 60, 70, 80];
export const G_MAX = 110;

export const r1 = (x: number) => Math.round(x * 10) / 10;

type OptCtx = { opts: Options };
type PkCtx = { pk: Pokemon | null; opts: Options };
type Subs = (SubSkill | null)[];
export interface ItemChange { total: number; rank: string; top: number; gain: number }
export interface ItemAdvice {
  key: 'main' | 'sub' | 'mint'; label: string; stars: number; no?: boolean; why: string; supply: string;
  changes?: { label: string; r: ItemChange }[];
  avg?: { total: number; gain: number; rank: string };
  outcomes?: { pct: number; lv: number; from: string; to: string; total: number; rank: string; gain: number; top: number }[];
}
export interface LevelRow { lv: number; what: string; total: number; rank: string; top: number; evScore: number | null; value: number | null }
export interface ExampleRow { kind: 'best' | 'worst'; title: string; value: string; subs: Subs | null; note?: string }
export interface Comment { k: 'good' | 'bad' | 'info'; t: string }
export interface JudgeResult {
  et: EvalType; level: number; label: string; cur: Evaluation; evals: Partial<Record<EvalType, Evaluation>>;
  scores: Partial<Record<EvalType, number>>; barTypes: EvalType[]; dist: Dist; topPct: number; evTop: number | null;
  total: number; rankObj: Rank; vKey: VerdictKey; verdict: { label: string; note: string };
  style: { key: string; label: string; adopt: number; compromise: number }; record: RecordDraft;
  items: ItemAdvice[] | null; levels: LevelRow[]; examples: { rows: ExampleRow[]; missing: string[] }; comments: Comment[];
}

export function createEngine(M: Master) {
  // オール型の性格の重み（3観点の平均）
  if (!M.natureWeight.all) {
    const all = {} as Record<StatKey, number>;
    STAT_KEYS.forEach(k => { all[k] = TYPES.reduce((s, t) => s + M.natureWeight[t][k], 0) / 3; });
    M.natureWeight.all = all;
  }
  const NEUTRAL = (): Nature => M.natures.find(n => !n.up) as Nature;
  const EMPTY: Subs = [null, null, null, null, null];
  const subByName = (n: string) => M.subskills.find(s => s.name === n) || null;
  const natureByName = (n: string): Nature => M.natures.find(x => x.name === n) || NEUTRAL();
  const pokeByName = (n: string): Pokemon | null => M.pokemon.find(p => p.name === n) || null;

  // ---------- 基本 ----------
  const evalType = (ctx: Pick<Ctx, 'plan' | 'type'>): EvalType => ctx.plan !== 'auto' ? ctx.plan : ctx.type;
  const comboLabel = (t: string, specialty: string) => {
    const sp = TYPE_SHORT[specialty] + '得意';
    return t === specialty ? sp : TYPE_LABEL[t] + sp;
  };
  const catOf = (ctx: { pk: Pokemon | null }) => M.skillCats[ctx.pk ? ctx.pk.cat : 'other'] || { rate: 1, level: 1, label: 'その他', note: '' };
  const inCap = (ctx: { cap: number }, i: number) => M.levels[i].lv <= ctx.cap;
  const capLabel = (cap: number) => { const c = M.caps.find(x => x.lv === cap); return c ? c.label : `Lv${cap}まで`; };
  const currentStyle = (ctx: { style: string }) => M.playStyles.find(p => p.key === ctx.style) || M.playStyles[0];
  const medalLabel = (medal: number) => { const m = M.medals.find(x => x.slots === medal); return medal && m ? `金確定${m.label}` : '金確定なし'; };
  const energyLabel = (ctx: { energy: string; skillAssume: string }) => {
    const m = M.energyModes.find(x => x.key === ctx.energy);
    const k = M.skillAssumes.find(x => x.key === ctx.skillAssume);
    return (m ? m.label : '') + (k && k.key !== 'seeds' ? '・スキル' + k.label : '');
  };
  const optionText = (ctx: OptCtx) => M.options.map(o => `${o.label}${ctx.opts[o.key] ? 'ON' : 'OFF'}`).join('・');
  const verdictKey = (ctx: { style: string }, topPct: number): VerdictKey => {
    const st = currentStyle(ctx);
    if (topPct <= st.adopt) return 'adopt';
    if (topPct <= st.compromise) return 'compromise';
    return 'reselect';
  };
  const slotsOf = (pk: Pokemon | null) => pk && pk.ev ? pk.ev.slots : [[], [], []];
  const selName = (ctx: Pick<Ctx, 'pk' | 'sel'>, k: number) => { const sl = slotsOf(ctx.pk)[k] || []; const o = sl[ctx.sel[k]] || sl[0]; return o ? o.n : ''; };
  const selText = (ctx: Pick<Ctx, 'pk' | 'sel'>, k: number) => { const sl = slotsOf(ctx.pk)[k] || []; const o = sl[ctx.sel[k]] || sl[0]; return o ? `${o.n}×${o.a}` : ''; };
  const ingEvalIndex = (ctx: Pick<Ctx, 'pk' | 'sel' | 'target'>) => {
    if (!ctx.target) return 1;
    const hits = (selName(ctx, 1) === ctx.target ? 1 : 0) + (selName(ctx, 2) === ctx.target ? 1 : 0);
    return hits === 2 ? 0 : (hits === 1 ? 1 : 2);
  };

  // ---------- 重み付け評価 ----------
  function subWeight(ctx: PkCtx, s: SubSkill, type: EvalType) {
    if (!ctx.opts.side && SIDE_SUBS.includes(s.name)) return 0;
    const cat = catOf(ctx);
    const mult = s.tag === 'rate' ? cat.rate : (s.tag === 'level' ? cat.level : 1);
    const base = type === 'all' ? (s.w[0] + s.w[1] + s.w[2]) / 3 : s.w[TYPE_INDEX[type]];
    let w = base * mult;
    if (ctx.opts.gold && s.tag === 'level') w += /M$/.test(s.name) ? M.goldBonus.M : M.goldBonus.S;
    return Math.round(w * 100) / 100;
  }
  function natureWeightOf(ctx: OptCtx, type: EvalType, key: StatKey) {
    if (key === 'energy' && !ctx.opts.side) return 0;
    if (key === 'exp' && !ctx.opts.exp) return 0;
    return M.natureWeight[type][key];
  }
  function natureScore(ctx: OptCtx, nature: Nature, type: EvalType) {
    if (!nature.up || !nature.down) return 0;
    return natureWeightOf(ctx, type, nature.up) - natureWeightOf(ctx, type, nature.down);
  }
  function ingWeight(ctx: Ctx, type: EvalType, idx?: number) {
    const e = M.ingredientEval[idx === undefined ? ingEvalIndex(ctx) : idx];
    return type === 'all' ? (e.w[0] + e.w[1] + e.w[2]) / 3 : e.w[TYPE_INDEX[type]];
  }
  function calcRaw(ctx: Ctx, type: EvalType, nature: Nature, subs: Subs, ingIdx?: number) {
    let subSum = 0;
    subs.forEach((s, i) => { if (s && inCap(ctx, i)) subSum += subWeight(ctx, s, type) * M.levels[i].mult; });
    const f = M.formula;
    return f.base + subSum * f.subMult + natureScore(ctx, nature, type) * f.natureMult + ingWeight(ctx, type, ingIdx);
  }
  const clampScore = (raw: number) => Math.max(0, Math.min(100, Math.round(raw)));
  function toRankObj(score: number): Rank { for (const r of M.ranks) if (score >= r.min) return r; return M.ranks[M.ranks.length - 1]; }
  const toRank = (score: number) => toRankObj(score).rank;
  function extremes(ctx: Ctx, type: EvalType, ingIdx?: number) {
    const mults = M.levels.map((l, i) => inCap(ctx, i) ? l.mult : 0).sort((a, b) => b - a);
    const ws = M.subskills.map(s => subWeight(ctx, s, type));
    const desc = ws.slice().sort((a, b) => b - a);
    const asc = ws.slice().sort((a, b) => a - b);
    const nats = M.natures.map(n => natureScore(ctx, n, type));
    const f = M.formula;
    const ing = ingWeight(ctx, type, ingIdx);
    const sumTop = mults.reduce((t, m, i) => t + m * desc[i], 0);
    const sumLow = mults.reduce((t, m, i) => t + m * asc[i], 0);
    return { max: f.base + sumTop * f.subMult + Math.max(...nats) * f.natureMult + ing, min: f.base + sumLow * f.subMult + Math.min(...nats) * f.natureMult + ing };
  }
  function exampleIndividuals(ctx: Ctx, type: EvalType) {
    const slots = M.levels.map((l, i) => i).filter(i => inCap(ctx, i));
    const ranked = M.subskills.map(s => ({ s, w: subWeight(ctx, s, type) }));
    const desc = ranked.slice().sort((a, b) => b.w - a.w);
    const asc = ranked.slice().sort((a, b) => a.w - b.w);
    const build = (list: { s: SubSkill }[]) => { const subs: Subs = [null, null, null, null, null]; slots.forEach((si, k) => { subs[si] = list[k].s; }); return subs; };
    const withUp = M.natures.filter(n => n.up);
    const bestN = withUp.reduce((a, b) => natureScore(ctx, b, type) > natureScore(ctx, a, type) ? b : a);
    const worstN = withUp.reduce((a, b) => natureScore(ctx, b, type) < natureScore(ctx, a, type) ? b : a);
    const bn = natureScore(ctx, bestN, type) > 0 ? bestN : NEUTRAL(), bs = build(desc);
    const wn = natureScore(ctx, worstN, type) < 0 ? worstN : NEUTRAL(), ws = build(asc);
    const best = { nature: bn, subs: bs, score: clampScore(calcRaw(ctx, type, bn, bs)) };
    const worst = { nature: wn, subs: ws, score: clampScore(calcRaw(ctx, type, wn, ws)) };
    return { best, worst };
  }
  function relativePower(ctx: Ctx, type: EvalType, nature: Nature, subs: Subs) {
    const base = calcRaw(ctx, type, NEUTRAL(), EMPTY, 1);
    return Math.round((calcRaw(ctx, type, nature, subs) - base) * 10) / 10;
  }

  // ---------- 期待値（1日あたり）：Neroli's Lab（Apache License 2.0）の式に準拠 ----------
  const berryPower = (val: number, lv: number) => Math.round(Math.max(val + (lv - 1), val * Math.pow(1.025, lv - 1)));
  const energyFactor = (en: number) => { for (const b of M.ev.energyBands) if (en >= b.min) return b.factor; return 1; };
  const windowCache: Record<string, { day: number; night: number }> = {};
  function energyWindows(R: number, mode: string) {
    const key = R.toFixed(3) + '|' + mode;
    if (windowCache[key]) return windowCache[key];
    const E = M.ev, daySteps = E.dayMinutes / 10, steps = (E.dayMinutes + E.sleepMinutes) / 10;
    let day = 0, night = 0;
    for (let k = 0; k < steps; k++) {
      const isDay = k < daySteps;
      const en = mode === 'team' ? (isDay ? 100 : Math.max(0, 100 - (k - daySteps))) : Math.max(0, R - k);
      const w = 10 / energyFactor(en);
      if (isDay) day += w; else night += w;
    }
    return (windowCache[key] = { day, night });
  }
  function natureMult(n: Nature, side: boolean) {
    const T = M.ev.nature;
    const pick = (key: 'speed' | 'ing' | 'skill' | 'energy') => n.up === key ? T[key][0] : (n.down === key ? T[key][1] : 1);
    return { freq: pick('speed'), ing: pick('ing'), skill: pick('skill'), energy: side ? pick('energy') : 1 };
  }
  function namesAt(subs: Subs, level: number) {
    const set = new Set<string>();
    subs.forEach((s, i) => { if (s && M.levels[i].lv <= level) set.add(s.name); });
    return set;
  }
  // c: { pk, level, nature, names(Set), evos, sel, seeds, mode, target, maxSkill, side, teamHB, berryMult, event }
  function evCalc(c: EvInput): EvResult {
    const E = M.ev, S = E.sub, ev = c.pk.ev!, has = (n: string) => c.names.has(n);
    const side = c.side !== false;
    const r2 = (x: number) => Math.round(x * 100) / 100, r4 = (x: number) => Math.round(x * 10000) / 10000;
    const nm = natureMult(c.nature, side);
    const helpSub = r2(Math.max(E.speedFloor, 1
      - (has('おてつだいスピードM') ? S['おてつだいスピードM'] : 0)
      - (has('おてつだいスピードS') ? S['おてつだいスピードS'] : 0)
      - (has('おてつだいボーナス') ? S['おてつだいボーナス'] : 0)
      - (c.teamHB || 0) * S['おてつだいボーナス']));
    const freq = Math.floor(r4(nm.freq * helpSub * (1 - E.levelSpeed * (c.level - 1))) * ev.freq);
    const ingMul = r2(1 + (has('食材確率アップM') ? S['食材確率アップM'] : 0) + (has('食材確率アップS') ? S['食材確率アップS'] : 0));
    const ingP = Math.min(1, ev.ing / 100 * nm.ing * ingMul);
    const trig = r2(1 + (has('スキル確率アップM') ? S['スキル確率アップM'] : 0) + (has('スキル確率アップS') ? S['スキル確率アップS'] : 0));
    const evt = c.event || null;
    const p0 = Math.min(1, ev.skill / 100 * trig * nm.skill * (evt ? evt.skillMult : 1));
    const skillP = p0 >= 1 ? 1 : p0 / (1 - Math.pow(1 - p0, ev.pity + 1));
    const spec = c.pk.type;
    const perBerry = (spec === 'berry' || spec === 'all' ? 2 : 1) + (has('きのみの数S') ? S['きのみの数S'] : 0);
    const drops = [0, 1, 2].filter(k => k === 0 || c.level >= (k === 1 ? 30 : 60))
      .map(k => ev.slots[k][c.sel[k]] || ev.slots[k][0]).filter(Boolean)
      .map(o => evt && evt.ingPlus ? { n: o.n, a: o.a + evt.ingPlus } : o);
    const avg = (f: (o: { n: string; a: number }) => number) => drops.reduce((t, o) => t + f(o), 0) / drops.length;
    const avgAmt = avg(o => o.a);
    const avgE = avg(o => o.a * (E.ingEnergy[o.n] || 0));
    const avgT = avg(o => o.n === c.target ? o.a : 0);
    const erb = side && has('げんき回復ボーナス') ? 1 + S['げんき回復ボーナス'] : 1;
    const R = Math.min(100, 100 * nm.energy * erb);
    const W = energyWindows(R, c.mode);
    const helpsDay = W.day / (freq / 60), helpsNight = W.night / (freq / 60);
    const items = (1 - ingP) * perBerry + ingP * avgAmt;
    const inv = (has('最大所持数アップS') ? S['最大所持数アップS'] : 0) + (has('最大所持数アップM') ? S['最大所持数アップM'] : 0) + (has('最大所持数アップL') ? S['最大所持数アップL'] : 0);
    const carry = ev.carry + E.carryPerEvolution * c.evos + inv;
    const nFull = carry / items;
    const nightNormal = Math.min(helpsNight, nFull), nightSneak = Math.max(0, helpsNight - nFull);
    const normal = helpsDay + nightNormal;
    const berries = normal * (1 - ingP) * perBerry + nightSneak * perBerry;
    const ingCount = normal * ingP * avgAmt;
    const ingE = normal * ingP * avgE;
    const target = normal * ingP * avgT;
    const stock = spec === 'skill' || spec === 'all' ? 2 : 1;
    const q = 1 - skillP, n = nightNormal;
    const nightProcs = stock === 1 ? 1 - Math.pow(q, n) : 2 - 2 * Math.pow(q, n) - n * skillP * Math.pow(q, Math.max(0, n - 1));
    const procs = helpsDay * skillP + Math.max(0, nightProcs);
    const skillLv = c.maxSkill ? ev.sk.max : Math.max(1, Math.min(ev.sk.max, 1 + c.evos
      + (has('スキルレベルアップS') ? S['スキルレベルアップS'] : 0)
      + (has('スキルレベルアップM') ? S['スキルレベルアップM'] : 0) + (c.seeds || 0)));
    const bp = berryPower(ev.berryVal, c.level);
    const rp = ev.sk.rp[skillLv - 1];
    const strPer = ev.sk.str ? ev.sk.str[skillLv - 1] : (ev.sk.berry ? ev.sk.berry[skillLv - 1] * bp : 0);
    const berryE = berries * bp * (c.berryMult || 1) * (evt ? evt.berryMult : 1), skillE = procs * strPer, skillRP = procs * rp;
    const ingBreak: Record<string, number> = {};
    drops.forEach(o => { ingBreak[o.n] = (ingBreak[o.n] || 0) + normal * ingP * o.a / drops.length; });
    return {
      freq, helpsDay, helpsNight, ingP, skillP, carry, nFull, nightSneak, perBerry, bp,
      berries, berryE, ingCount, ingE, target, procs, skillLv, rp, strPer, skillE, skillRP, R, ingBreak,
      metric: { berry: berryE + skillE, ingredient: ingE, skill: skillRP, all: berryE + ingE + skillRP }
    };
  }
  const evBase = (ctx: Ctx, level: number): EvBase => ({ pk: ctx.pk!, level, evos: Math.min(ctx.evos || 0, ctx.pk!.ev!.evos), sel: ctx.sel, seeds: ctx.seeds || 0, mode: ctx.energy, target: ctx.target, maxSkill: ctx.skillAssume === 'max', side: !!ctx.opts.side });
  const evOf = (base: EvBase, nature: Nature, subs: Subs, extra?: Partial<EvInput>) => evCalc(Object.assign({}, base, { nature, names: namesAt(subs, base.level) }, extra || {}));
  const refBase = (base: EvBase): EvBase => Object.assign({}, base, { evos: base.pk.ev!.evos, seeds: 0 });
  const idealCache: Record<string, Ideal> = {};
  function evIdeal(base0: EvBase, type: EvalType): Ideal {
    const base = refBase(base0);
    const key = [base.pk.name, type, base.level, base.evos, base.sel.join(','), base.mode, base.side, base.maxSkill].join('|');
    if (idealCache[key]) return idealCache[key];
    const slots = M.levels.filter(l => l.lv <= base.level).length;
    const pool = M.subskills.filter(s => M.ev.sub[s.name] !== undefined);
    const fillers = M.subskills.filter(s => M.ev.sub[s.name] === undefined);
    const k = Math.min(slots, pool.length);
    let best: { v: number; list: SubSkill[]; nature: Nature } = { v: -Infinity, list: [], nature: NEUTRAL() };
    const pick: SubSkill[] = [];
    const walk = (start: number) => {
      if (pick.length === k) {
        const names = new Set(pick.map(s => s.name));
        for (const n of M.natures) {
          const v = evCalc(Object.assign({}, base, { nature: n, names, seeds: 0 })).metric[type];
          if (v > best.v + 1e-9) best = { v, nature: n, list: pick.slice() };
        }
        return;
      }
      for (let i = start; i < pool.length; i++) { pick.push(pool[i]); walk(i + 1); pick.pop(); }
    };
    walk(0);
    const scored = best.list.map(s => {
      const without = new Set(best.list.filter(x => x !== s).map(x => x.name));
      const v = evCalc(Object.assign({}, base, { nature: best.nature, names: without, seeds: 0 })).metric[type];
      return { s, gain: best.v - v };
    }).sort((a, b) => b.gain - a.gain).map(o => o.s);
    const subs: Subs = [null, null, null, null, null];
    let f = 0;
    M.levels.forEach((l, i) => { if (l.lv <= base.level) subs[i] = scored.shift() || fillers[f++] || null; });
    const neutral = evCalc(Object.assign({}, base, { nature: NEUTRAL(), names: new Set<string>(), seeds: 0 })).metric[type];
    return (idealCache[key] = { value: best.v, nature: best.nature, subs, neutral });
  }
  const evScoreOf = (value: number, ideal: Ideal) => ideal.value - ideal.neutral <= 1e-9 ? 100 : (value - ideal.neutral) / (ideal.value - ideal.neutral) * 100;
  function weightIdealPct(ctx: Ctx, type: EvalType, nature: Nature, subs: Subs, ingIdx?: number) {
    const idx = ingIdx === undefined ? ingEvalIndex(ctx) : ingIdx;
    const e = extremes(ctx, type, idx);
    const neutral = calcRaw(ctx, type, NEUTRAL(), EMPTY, idx);
    if (e.max - neutral <= 1e-9) return 100;
    return (calcRaw(ctx, type, nature, subs, idx) - neutral) / (e.max - neutral) * 100;
  }
  const totalScore = (wIdeal: number, evScore: number | null | undefined) => evScore === null || evScore === undefined ? wIdeal : M.blend.weight * wIdeal + M.blend.ev * evScore;
  const hasEv = (ctx: { pk: Pokemon | null }) => !!(ctx.pk && ctx.pk.ev);

  function evaluate(ctx0: Ctx, type: EvalType, nature: Nature, subs: Subs, level: number, extra?: Partial<EvInput>): Evaluation {
    const ctx = Object.assign({}, ctx0, { cap: level });
    const wIdeal = weightIdealPct(ctx, type, nature, subs);
    const wRaw = calcRaw(ctx, type, nature, subs);
    let ev = null, evScore = null, ideal = null;
    if (hasEv(ctx)) {
      const base = Object.assign(evBase(ctx, level), extra || {});
      ev = evOf(base, nature, subs);
      ideal = evIdeal(base, type);
      evScore = evScoreOf(ev.metric[type], ideal);
    }
    return { type, level, wIdeal, wRaw, ev, evScore, ideal, total: totalScore(wIdeal, evScore) };
  }

  // ---------- ランダムな個体と分布 ----------
  function seededRandom(seedText: string) {
    let h = 2166136261;
    for (let i = 0; i < seedText.length; i++) { h ^= seedText.charCodeAt(i); h = Math.imul(h, 16777619); }
    let a = h >>> 0;
    return () => {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const sampleCache: Record<string, { nature: Nature; subs: SubSkill[] }[]> = {};
  function samples(N: number, medal: number) {
    const key = N + '|' + medal;
    if (sampleCache[key]) return sampleCache[key];
    const rnd = seededRandom('samples|' + key);
    const R = M.simulation.rarity;
    const pool = M.subskills.map((s, i) => ({ i, w: R[s.rank] || 1 }));
    const list = [];
    for (let n = 0; n < N; n++) {
      const nature = M.natures[Math.floor(rnd() * M.natures.length)];
      const avail = pool.slice();
      const subs = [];
      for (let k = 0; k < 5; k++) {
        const cand = k < medal ? avail.filter(o => M.subskills[o.i].rank === 'gold') : avail;
        const total = cand.reduce((t, o) => t + o.w, 0);
        let r = rnd() * total, j = 0;
        while (j < cand.length - 1 && (r -= cand[j].w) > 0) j++;
        const picked = cand[j];
        subs.push(M.subskills[picked.i]);
        avail.splice(avail.indexOf(picked), 1);
      }
      list.push({ nature, subs });
    }
    return (sampleCache[key] = list);
  }
  const distCache: Record<string, Dist> = {};
  function distribution(ctx0: Ctx, type: EvalType, level: number, N: number): Dist {
    const ctx = Object.assign({}, ctx0, { cap: level });
    const key = [ctx.pk ? ctx.pk.name : '-', ctx.type, type, level, N, ctx.medal, ingEvalIndex(ctx), ctx.sel.join(','), ctx.energy, ctx.skillAssume, JSON.stringify(ctx.opts), ctx.target].join('|');
    if (distCache[key]) return distCache[key];
    const idx = ingEvalIndex(ctx);
    const e = extremes(ctx, type, idx);
    const wNeutral = calcRaw(ctx, type, NEUTRAL(), EMPTY, idx);
    const wDen = Math.max(1e-9, e.max - wNeutral);
    const useEv = hasEv(ctx);
    const base = useEv ? refBase(evBase(ctx, level)) : null;
    const ideal = base ? evIdeal(base, type) : null;
    const list = samples(N, ctx.medal);
    const tot = new Float64Array(list.length), evs = new Float64Array(list.length);
    list.forEach((smp, i) => {
      const w = (calcRaw(ctx, type, smp.nature, smp.subs, idx) - wNeutral) / wDen * 100;
      let es: number | null = null;
      if (useEv) {
        const v = evCalc(Object.assign({}, base!, { nature: smp.nature, names: namesAt(smp.subs, level) })).metric[type];
        es = evScoreOf(v, ideal!);
        evs[i] = es;
      }
      tot[i] = totalScore(w, es);
    });
    tot.sort(); evs.sort();
    return (distCache[key] = { tot, evs: useEv ? evs : null });
  }
  function pctAbove(arr: Float64Array, v: number) {
    let lo = 0, hi = arr.length;
    const x = v + 1e-9;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < x) lo = mid + 1; else hi = mid; }
    return Math.round((arr.length - lo) / arr.length * 1000) / 10;
  }

  // ---------- アイテム（たね・ミント） ----------
  function itemAdvice(ctx: Ctx, type: EvalType, nature: Nature, subs: Subs, cur: Evaluation, topPct: number, vKey: VerdictKey): ItemAdvice[] | null {
    if (!cur.ev) return null;
    const level = ctx.cap;
    const dist = distribution(ctx, type, level, M.ev.samples);
    const v0 = cur.ev.metric[type];
    const result = (ev: Evaluation): ItemChange => { const t = r1(ev.total); return { total: t, rank: toRank(t), top: pctAbove(dist.tot, ev.total), gain: v0 > 0 && ev.ev ? (ev.ev.metric[type] / v0 - 1) * 100 : 0 }; };
    const stars = (key: 'main' | 'sub' | 'mint', gain: number) => {
      const A = M.itemAdvice[key];
      let n = gain >= A.star3 ? 3 : gain >= A.star2 ? 2 : gain > 0.05 ? 1 : 0;
      if (vKey === 'reselect') n = Math.min(n, 1); else if (vKey === 'compromise') n = Math.min(n, 2);
      return n;
    };
    const verdictNote = vKey === 'reselect' ? '個体の評価が低いので、アイテムより厳選を続けるほうが先です。' : (vKey === 'compromise' ? '妥協ラインの個体なので、使うのはより良い個体が出ないと判断してからがおすすめです。' : '');
    const out: ItemAdvice[] = [];
    const pk = ctx.pk!, curLv = ctx.curLv;
    // メインスキルのたね
    {
      const A = M.itemAdvice.main;
      const lv = cur.ev.skillLv, max = pk.ev!.sk.max;
      if (ctx.skillAssume === 'max') out.push({ key: 'main', label: A.label, stars: 0, no: true, why: '「最大Lvまで上げる前提」で評価しているため、たねを使った後の状態で判定済みです。前提を「たねの数どおり」にすると効果を比べられます。', supply: A.supply });
      else if (lv >= max) out.push({ key: 'main', label: A.label, stars: 0, no: true, why: `スキルLvが最大（Lv${max}）なので使えません。`, supply: A.supply });
      else {
        const one = result(evaluate(ctx, type, nature, subs, level, { seeds: (ctx.seeds || 0) + 1 }));
        const need = max - lv;
        const full = need > 1 ? result(evaluate(ctx, type, nature, subs, level, { seeds: (ctx.seeds || 0) + need })) : null;
        const lockedSLU = curLv !== null && subs.some((s, i) => s && /スキルレベルアップ/.test(s.name) && M.levels[i].lv > curLv && M.levels[i].lv <= level);
        const why = (one.gain < 0.05 ? `このポケモンのメインスキル（${pk.skill}）は${TYPE_LABEL[type]}の期待値に入らないため、この型では効果がありません。` : (type === 'skill' ? 'スキル型はスキルレベルがそのまま期待値に効きます。' : 'スキルで得るエナジーが増える分だけ期待値が伸びます。'))
          + (lockedSLU ? `Lv${ctx.curLv}の時点ではまだ解放されていないスキルレベルアップがあるので、解放後のスキルLvを確認してから使うと無駄がありません。` : '') + (one.gain >= 0.05 ? verdictNote : '');
        out.push({ key: 'main', label: A.label + '（1個）', stars: stars('main', one.gain), supply: A.supply, why,
          changes: [{ label: `スキルLv${lv}→${lv + 1}`, r: one }, ...(full ? [{ label: `最大Lv${max}まで（あと${need}個）`, r: full }] : [])] });
      }
    }
    // サブスキルのたね
    {
      const A = M.itemAdvice.sub;
      const openLv = Math.min(ctx.curLv || level, level);
      const owned = subs.filter((x): x is SubSkill => !!x).map(s => s.name);
      const cand: { i: number; from: string; to: string }[] = [];
      subs.forEach((s, i) => {
        if (!s || M.levels[i].lv > openLv) return;
        const to = M.subSeedUpgrade[s.name];
        if (to && !owned.includes(to)) cand.push({ i, from: s.name, to });
      });
      if (!cand.length) out.push({ key: 'sub', label: A.label, stars: 0, no: true, why: `Lv${openLv}までに解放済みのサブスキルに、レア度を上げられるもの（おてつだいスピードS・食材確率アップS・スキル確率アップS・スキルレベルアップS・最大所持数アップS/M）がありません。`, supply: A.supply });
      else {
        const outs = cand.map(c => { const ns = subs.slice(); ns[c.i] = subByName(c.to); return Object.assign({ c }, result(evaluate(ctx, type, nature, ns, level))); });
        const avgGain = outs.reduce((t, o) => t + o.gain, 0) / outs.length;
        const avgTotal = r1(outs.reduce((t, o) => t + o.total, 0) / outs.length);
        out.push({ key: 'sub', label: A.label + '（1個）', stars: stars('sub', avgGain), supply: A.supply,
          avg: { total: avgTotal, gain: avgGain, rank: toRank(avgTotal) },
          outcomes: outs.map(o => ({ pct: Math.round(100 / outs.length), lv: M.levels[o.c.i].lv, from: o.c.from, to: o.c.to, total: o.total, rank: o.rank, gain: o.gain, top: o.top })),
          why: (outs.length > 1 ? '対象が複数あるので、どれが上がるかはランダムです。' : '対象が1つだけなので、確実にこのサブスキルが上がります。') + (avgGain < 0.05 ? `上がるサブスキルが${TYPE_LABEL[type]}の期待値に影響しないため、期待値は変わりません（重み付け評価だけ上がります）。` : verdictNote) });
      }
    }
    // まっしろミント
    {
      const A = M.itemAdvice.mint;
      if (!nature.up) out.push({ key: 'mint', label: A.label, stars: 0, no: true, why: 'すでに補正なしの性格なので、使っても変わりません。', supply: A.supply });
      else {
        const r = result(evaluate(ctx, type, NEUTRAL(), subs, level));
        const n = r.gain > 0.05 ? stars('mint', r.gain) : 0;
        out.push({ key: 'mint', label: A.label + '（1個）', stars: n, no: !n, supply: A.supply, changes: [{ label: `${nature.name}→補正なし`, r }],
          why: (r.gain > 0.05 ? `下がっている${STAT_LABEL[nature.down || '']}が元に戻る効果のほうが大きい性格です。` : (r.gain < -0.05 ? `上がっている${STAT_LABEL[nature.up]}の効果を失うので、使わないほうが良い性格です。` : `この性格の補正は${TYPE_LABEL[type]}の期待値にほとんど影響しないので、使う意味がありません。`)) + (n ? verdictNote : '') });
      }
    }
    return out;
  }

  // ---------- レベルごと・理想個体・コメント ----------
  function levelRows(ctx: Ctx, type: EvalType, nature: Nature, subs: Subs): LevelRow[] {
    return LEVEL_ROWS.map(lv => {
      const ev = evaluate(ctx, type, nature, subs, lv);
      const dist = distribution(ctx, type, lv, M.ev.levelTableSamples);
      const t = r1(ev.total);
      const si = M.levels.findIndex(l => l.lv === lv);
      const ss = si >= 0 ? subs[si] : null;
      const what = si >= 0 ? (ss ? ss.name : '（サブスキル未入力）') : (lv === 30 ? '食材2枠目' : '食材3枠目');
      return { lv, what, total: t, rank: toRank(t), top: pctAbove(dist.tot, ev.total), evScore: ev.evScore, value: ev.ev ? ev.ev.metric[type] : null };
    });
  }
  function examples(ctx: Ctx, type: EvalType, subs: Subs, cur: Evaluation | null) {
    let rows: ExampleRow[], idealSubs: Subs;
    if (cur && cur.ideal) {
      const id = cur.ideal;
      idealSubs = id.subs;
      rows = [
        { kind: 'best', title: `理想個体（${id.nature.name}）`, value: `期待値 ${Math.round(id.value).toLocaleString()}`, subs: id.subs, note: `期待値が最大になる性格×サブスキルを総当たりで探した結果（${capLabel(ctx.cap)}・メインスキルのたねなし）` },
        { kind: 'worst', title: `基準の個体（${NEUTRAL().name}・サブスキルなし）`, value: `期待値 ${Math.round(id.neutral).toLocaleString()}`, subs: null, note: '理想個体比0%の基準です' }
      ];
    } else {
      const ex = exampleIndividuals(ctx, type);
      idealSubs = ex.best.subs;
      rows = [
        { kind: 'best', title: `理想個体（${ex.best.nature.name}）`, value: `重み${ex.best.score}点`, subs: ex.best.subs },
        { kind: 'worst', title: `最低個体（${ex.worst.nature.name}）`, value: `重み${ex.worst.score}点`, subs: ex.worst.subs }
      ];
    }
    const have = subs.filter((s, i): s is SubSkill => !!s && inCap(ctx, i)).map(s => s.name);
    const missing = idealSubs.filter((s): s is SubSkill => !!s && M.ev.sub[s.name] !== undefined && !have.includes(s.name)).map(s => s.name);
    return { rows, missing };
  }
  function comments(ctx: Ctx, nature: Nature, subs: Subs, scores: Partial<Record<EvalType, number>>, cur: Evaluation | null, topPct: number): Comment[] {
    const out: Comment[] = [];
    const type = evalType(ctx);
    const C = M.comment;
    const p = ctx.pk;
    const ns = natureScore(ctx, nature, type);
    if (!nature.up) out.push({ k: 'info', t: `性格「${nature.name}」は補正なし。可もなく不可もなし。` });
    else if (ns >= C.natureGood) out.push({ k: 'good', t: `性格「${nature.name}」は${TYPE_LABEL[type]}と好相性（${STAT_LABEL[nature.up]}↑）。` });
    else if (ns <= C.natureBad) out.push({ k: 'bad', t: `性格「${nature.name}」は${STAT_LABEL[nature.down || '']}↓で${TYPE_LABEL[type]}には痛い。` });
    else out.push({ k: 'info', t: `性格「${nature.name}」の影響は小さめ。` });
    if (ctx.plan !== 'auto' && type !== ctx.type) out.push({ k: 'info', t: `得意（${TYPE_SHORT[ctx.type]}）とは違う${TYPE_LABEL[type]}として評価しています。比べる相手（理想個体）も同じ型で計算しています。` });
    const valued: string[] = [], weak: string[] = [];
    subs.forEach((s, i) => {
      if (!s || !inCap(ctx, i)) return;
      const w = subWeight(ctx, s, type);
      if (w >= C.hi) valued.push(`Lv${M.levels[i].lv}${s.name}`);
      if (w <= C.lo && i <= 1) weak.push(`Lv${M.levels[i].lv}${s.name}`);
    });
    if (valued.length) out.push({ k: 'good', t: `注目サブスキル：${valued.join('、')}` });
    else out.push({ k: 'bad', t: `${TYPE_LABEL[type]}向けの強いサブスキルがない。` });
    if (weak.length) out.push({ k: 'bad', t: `序盤枠が活きにくい：${weak.join('、')}` });
    const golds = subs.filter((s, i) => s && inCap(ctx, i) && s.rank === 'gold').length;
    if (golds >= 2) out.push({ k: 'good', t: `金サブスキルが${golds}個。` });
    if (p) {
      const cat = catOf(ctx);
      if (subs.some(s => s && s.tag) && (cat.rate !== 1 || cat.level !== 1)) out.push({ k: 'info', t: `メインスキル（${cat.label}）に合わせて、スキル系サブスキルの評価を補正済み。` });
    }
    const ei = ingEvalIndex(ctx);
    if (ctx.target && (type === 'ingredient' || type === 'all')) {
      if (ei === 0) out.push({ k: 'good', t: `食材構成が当たり（狙いの${ctx.target}を2枠で拾う）。` });
      if (ei === 2) out.push({ k: 'bad', t: `狙いの${ctx.target}を拾わない食材構成。` });
    }
    const notGold = subs.slice(0, ctx.medal).map((s, i) => (!s || s.rank !== 'gold') ? `Lv${M.levels[i].lv}` : null).filter(Boolean);
    if (ctx.medal && notGold.length) out.push({ k: 'info', t: `金確定枠に設定した${notGold.join('・')}が金サブスキルではありません。フレンドメダルの設定を確認してください。` });
    const excluded = subs.filter((s, i) => s && !inCap(ctx, i)).length;
    if (excluded) out.push({ k: 'info', t: `${capLabel(ctx.cap)}で判定しているため、それより後のサブスキル${excluded}個は点数に含めていません。` });
    if (topPct <= 5) out.push({ k: 'good', t: `同じ条件のランダムな個体の上位${fmtTop(topPct)}。かなりの当たり個体です。` });
    else if (topPct >= 50) out.push({ k: 'bad', t: `同じ条件のランダムな個体の中では下半分（上位${fmtTop(topPct)}）です。` });
    if (ctx.inputPk && p && ctx.inputPk.name !== p.name) out.push({ k: 'info', t: `${ctx.inputPk.name}を最終進化形の${p.name}（${p.skill}）として判定。` });
    const changed = M.options.filter(o => ctx.opts[o.key] !== o.default);
    if (changed.length) out.push({ k: 'info', t: `評価オプションを変更中：${changed.map(o => o.label + (ctx.opts[o.key] ? 'ON' : 'OFF')).join('、')}` });
    if (ctx.curLv !== null && ctx.curLv !== undefined) {
      const cl = ctx.curLv;
      const open = M.levels.filter(l => l.lv <= cl).length;
      out.push({ k: 'info', t: `現在Lv${ctx.curLv}：サブスキルは${open}／5枠が解放済み。点数は${capLabel(ctx.cap)}まで育てたときの見込みです。` });
    }
    if (cur && cur.ev) {
      const e = cur.ev;
      if (e.nightSneak > 3) out.push({ k: 'info', t: `夜のあいだに最大所持数（${e.carry}個）に達し、約${Math.round(e.nightSneak)}回はきのみだけになります（こっそりおやつ）。${type === 'berry' ? 'きのみ型なら問題ありません。' : '最大所持数アップがあると食材・スキルの取りこぼしが減ります。'}` });
      if (cur.evScore !== null && cur.evScore < 0) out.push({ k: 'bad', t: '期待値が無補正・サブスキルなしの個体より低くなっています（性格の下降補正が大きい）。' });
      if (cur.evScore !== null && Math.abs(cur.evScore - cur.wIdeal) >= 25) out.push({ k: 'info', t: `重み付け評価（${r1(cur.wIdeal)}%）と期待値評価（${r1(cur.evScore)}%）の差が大きい個体です。期待値のほうが実際の生産量に近い値です。` });
    }
    const sc = (t: EvalType) => scores[t] ?? 0;
    const best = TYPES.reduce((a, b) => sc(a) >= sc(b) ? a : b);
    if (type !== 'all' && best !== type && sc(best) - sc(type) >= C.otherTypeGap) out.push({ k: 'info', t: `個体としては${comboLabel(best, ctx.type)}の評価が高め（${scores[best]}点）。育成方針で切り替えられます。` });
    return out;
  }

  // ---------- 判定（チェッカーの「判定する」） ----------
  function judge(ctx: Ctx): JudgeResult {
    const nature = ctx.nature;
    const subs = ctx.subs;
    const et = evalType(ctx);
    const level = ctx.cap;
    const barTypes: EvalType[] = ctx.type === 'all' ? ['all', ...TYPES] : [...TYPES];
    const evals: Partial<Record<EvalType, Evaluation>> = {};
    barTypes.forEach(t => { evals[t] = evaluate(ctx, t, nature, subs, level); });
    const cur = evals[et] ?? (evals[et] = evaluate(ctx, et, nature, subs, level));
    const dist = distribution(ctx, et, level, M.ev.samples);
    const topPct = pctAbove(dist.tot, cur.total);
    const evTop = dist.evs && cur.evScore !== null ? pctAbove(dist.evs, cur.evScore) : null;
    const total = r1(cur.total);
    const rankObj = toRankObj(total);
    const vKey = verdictKey(ctx, topPct);
    const vd = M.verdicts[vKey];
    const scores: Partial<Record<EvalType, number>> = {};
    barTypes.forEach(t => { scores[t] = r1(evals[t]!.total); });
    const pName = ctx.pk ? ctx.pk.name : '（未指定）';
    const label = comboLabel(et, ctx.type);
    const record: RecordDraft = {
      pokemon: pName,
      inputName: ctx.inputPk && ctx.pk && ctx.inputPk.name !== ctx.pk.name ? ctx.inputPk.name : '',
      memo: ctx.nick || '', type: et, typeLabel: label, specialtyLabel: TYPE_SHORT[ctx.type] + '得意',
      optionText: optionText(ctx), capLabel: capLabel(level), topPct, idealPct: r1(cur.wIdeal),
      relative: relativePower(ctx, et, nature, subs), styleLabel: currentStyle(ctx).label, verdict: vd.label,
      medalLabel: medalLabel(ctx.medal), nature: nature.name, subs: subs.map(s => s ? s.name : ''),
      ing30: selText(ctx, 1), ing60: selText(ctx, 2), target: ctx.target || '',
      scores: { berry: scores.berry ?? '', ingredient: scores.ingredient ?? '', skill: scores.skill ?? '', all: scores.all ?? '' },
      main: total, rank: rankObj.rank, total, evScore: cur.evScore === null ? '' : r1(cur.evScore), weightIdeal: r1(cur.wIdeal),
      evValue: cur.ev ? Math.round(cur.ev.metric[et]) : '', evTop: evTop === null ? '' : evTop,
      evos: ctx.pk && ctx.pk.ev ? Math.min(ctx.evos || 0, ctx.pk.ev.evos) : '', seeds: hasEv(ctx) ? (ctx.seeds || 0) : '',
      energyLabel: energyLabel(ctx), curLv: ctx.curLv === null || ctx.curLv === undefined ? '' : ctx.curLv
    };
    return {
      et, level, label, cur, evals, scores, barTypes, dist, topPct, evTop, total, rankObj, vKey, verdict: vd,
      style: currentStyle(ctx), record,
      items: itemAdvice(ctx, et, nature, subs, cur, topPct, vKey),
      levels: levelRows(ctx, et, nature, subs),
      examples: examples(ctx, et, subs, cur),
      comments: comments(ctx, nature, subs, scores, cur, topPct)
    };
  }

  return {
    M, NEUTRAL, EMPTY, subByName, natureByName, pokeByName, evalType, comboLabel, catOf, capLabel, currentStyle, medalLabel, energyLabel,
    subWeight, natureScore, calcRaw, toRank, toRankObj, evCalc, evBase, evOf, refBase, evIdeal, evScoreOf, namesAt, berryPower,
    evaluate, distribution, pctAbove, judge, selName, selText, ingEvalIndex
  };
}

export function fmtTop(p: number | string | null | undefined) {
  if (p === '' || p === undefined || p === null) return '';
  return Number(p) < 0.1 ? '0.1%未満' : `${p}%`;
}
/** 上位％を、ふつうの人が読み違えない言い方に。半分より下は「下位◯%」と書く（99.2% → 下位0.8%） */
export function topText(p: number | string | null | undefined) {
  if (p === '' || p === undefined || p === null || isNaN(Number(p))) return '';
  const n = Number(p);
  return n <= 50 ? `上位${fmtTop(n)}` : `下位${Math.max(0.1, Math.round((100 - n) * 10) / 10)}%`;
}
export function fmtTime(sec: number) {
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = Math.round(sec % 60);
  return h ? `${h}時間${m}分${String(s).padStart(2, '0')}秒` : `${m}分${String(s).padStart(2, '0')}秒`;
}
// 数字の区切り（毎回作らずに使い回す）
const NF = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 1 });
export const nf = (x: number) => NF.format(Math.round(x));
export const nf1 = (x: number) => NF.format(Math.round(x * 10) / 10);
