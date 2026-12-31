// 判定・手持ち全体の分析（残す？逃がす？、厳選の確率、アイテムの使い先、進化、狙うべきポケモン、逆算）
import { M, E, XT } from './master.ts';
import { makeRecord } from './storage.ts';
import { defaultChecker } from './store.ts';
import type { Ctx, EvalType, EvPoke, Nature, RecordDraft, SavedRecord, SubSkill } from './types.ts';
import type { MemberResult, TeamResult } from './extras.ts';

export const scoreOf = (r: Pick<SavedRecord, 'total' | 'main'>) => Number(r.total === '' || r.total === undefined ? r.main : r.total) || 0;
const rankMin = (rank: string) => M.ranks.find(r => r.rank === rank)?.min ?? 0;
const lvOf = (r: SavedRecord, def = 50) => Number(r.curLv) || def;
/** 1日のエナジー（カビゴンに入る分の目安：きのみ＋食材＋スキルのエナジー） */
const dayEnergy = (m: MemberResult) => m.e.berryE + m.e.ingE + m.e.skillE;

// ---------- 残す？逃がす？ ----------
export interface KeepAdvice {
  kind: 'first' | 'best' | 'swap' | 'low';
  title: string;
  detail: string;
  place: number;         // 同じポケモンの中で何番目か（1から）
  count: number;         // 手持ちの同じポケモンの数
  gain: number | null;   // 入れ替える相手と比べた1日のエナジーの差
  vs: SavedRecord | null;
}
export function keepAdvice(draft: RecordDraft, records: SavedRecord[], keep = 2): KeepAdvice {
  const same = records.filter(r => r.pokemon === draft.pokemon).sort((a, b) => scoreOf(b) - scoreOf(a));
  const v = Number(draft.total) || 0;
  const place = same.filter(r => scoreOf(r) > v).length + 1;
  if (!same.length) return { kind: 'first', title: '残そう（はじめての1匹）', detail: `手持ちに${draft.pokemon}はいません。`, place: 1, count: 0, gain: null, vs: null };
  const temp = makeRecord(draft, []);
  const lv = Math.max(...same.map(r => lvOf(r)), 50);
  const en = (r: SavedRecord) => { const m = XT.memberCalc({ name: r.pokemon, lv, rec: r }, 0, new Set(), 'solo'); return m ? dayEnergy(m) : 0; };
  const mine = en(temp);
  if (place === 1) {
    const g = mine - en(same[0]);
    return { kind: 'best', title: '残そう（手持ちのベストを更新）', detail: `今のベスト（${scoreOf(same[0])}点${same[0].memo ? '・' + same[0].memo : ''}）より上です。`, place, count: same.length, gain: g, vs: same[0] };
  }
  if (place <= keep || place <= same.length) {
    const target = same[same.length - 1];
    const g = mine - en(target);
    if (place <= keep) return { kind: 'swap', title: `残そう（${same.length + 1}匹中${place}番目）`, detail: `${place - 1}番目までには入れませんが、上位${keep}匹に入ります。`, place, count: same.length, gain: g, vs: target };
    return { kind: 'swap', title: `入れ替え候補（${same.length + 1}匹中${place}番目）`, detail: `いちばん下の${target.memo || target.nature}（${scoreOf(target)}点）よりは上です。ボックスに余裕がなければ入れ替えを。`, place, count: same.length, gain: g, vs: target };
  }
  return { kind: 'low', title: '逃がしてOK', detail: `手持ちの${draft.pokemon}${same.length}匹すべてより下です。`, place, count: same.length, gain: null, vs: null };
}

// ---------- 厳選の確率 ----------
export interface Chance { rank: string; p: number; n50: number | null; n90: number | null }
const catches = (p: number, q: number) => p <= 0 ? null : p >= 1 ? 1 : Math.ceil(Math.log(1 - q) / Math.log(1 - p));
export function chances(tot: ArrayLike<number>, ranks = ['EX', 'SS', 'S', 'A']): Chance[] {
  const n = tot.length;
  return ranks.map(rank => {
    const min = rankMin(rank);
    let lo = 0, hi = n;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (tot[mid] < min - 1e-9) lo = mid + 1; else hi = mid; }
    const p = n ? (n - lo) / n : 0;
    return { rank, p, n50: catches(p, 0.5), n90: catches(p, 0.9) };
  });
}
/** ポケモンだけ決まっているとき（目標ボード用）の確率。重いので結果を覚えておく */
const goalCache: Record<string, Chance | null> = {};
export function goalChance(pokemon: string, rank: string): Chance | null {
  const key = pokemon + '|' + rank;
  if (key in goalCache) return goalCache[key];
  const pk = E.pokeByName(pokemon);
  if (!pk) return (goalCache[key] = null);
  const d = defaultChecker();
  const ctx: Ctx = {
    pk, inputPk: pk, type: pk.type, plan: 'auto', cap: d.cap, style: d.style, medal: 0, evos: pk.ev ? pk.ev.evos : 0, seeds: 0,
    energy: d.energy, skillAssume: d.skillAssume, opts: d.opts, nature: E.NEUTRAL(), subs: E.EMPTY, sel: [0, 0, 0], target: '', curLv: null, nick: ''
  };
  const dist = E.distribution(ctx, E.evalType(ctx), d.cap, Math.min(M.ev.samples, 6000));
  return (goalCache[key] = chances(dist.tot, [rank])[0]);
}

// ---------- アイテムの使い先 ----------
export interface ItemUse { rec: SavedRecord; kind: 'mint' | 'sub' | 'skill'; label: string; gain: number; pct: number; lv: number }
export function itemUses(records: SavedRecord[], defLv = 50): ItemUse[] {
  const out: ItemUse[] = [];
  records.forEach(rec => {
    const p = E.pokeByName(rec.pokemon);
    if (!p || !p.ev) return;
    const lv = lvOf(rec, defLv);
    const b = XT.recBase(rec, lv);
    if (!b) return;
    const t: EvalType = rec.type || 'all';
    const nat = E.natureByName(rec.nature);
    const subs = XT.recSubs(rec);
    const v0 = E.evOf(b, nat, subs).metric[t];
    if (v0 <= 0) return;
    const push = (kind: ItemUse['kind'], label: string, v: number) => { if (v > v0 * 1.005) out.push({ rec, kind, label, gain: v - v0, pct: (v / v0 - 1) * 100, lv }); };
    // ミント：いちばん伸びる性格
    let bestN: Nature | null = null, bestV = v0;
    M.natures.filter(n => n.up && n.name !== nat.name).forEach(n => { const v = E.evOf(b, n, subs).metric[t]; if (v > bestV) { bestV = v; bestN = n; } });
    if (bestN) push('mint', `ミント：${nat.name}→${(bestN as Nature).name}`, bestV);
    // サブスキルのたね：S→M など
    subs.forEach((s, i) => {
      const up = s && M.subSeedUpgrade[s.name];
      if (!s || !up || M.levels[i].lv > lv) return;
      const ns: (SubSkill | null)[] = subs.slice(); ns[i] = E.subByName(up);
      push('sub', `サブスキルのたね：${s.name}→${up}`, E.evOf(b, nat, ns).metric[t]);
    });
    // メインスキルのたね：スキルLv+1
    const sk = E.evOf(b, nat, subs);
    const sk1 = E.evOf(b, nat, subs, { seeds: (b.seeds || 0) + 1 });
    if (sk1.skillLv > sk.skillLv) push('skill', `メインスキルのたね：スキルLv${sk.skillLv}→${sk1.skillLv}`, sk1.metric[t]);
  });
  return out.sort((a, b) => b.pct - a.pct);
}

// ---------- 進化の伸び ----------
export interface EvoGain { rec: SavedRecord; from: number; to: number; gain: number; pct: number; lv: number }
export function evoGains(records: SavedRecord[], defLv = 50): EvoGain[] {
  const out: EvoGain[] = [];
  records.forEach(rec => {
    const p = E.pokeByName(rec.pokemon);
    if (!p || !p.ev) return;
    const lv = lvOf(rec, defLv);
    const b = XT.recBase(rec, lv);
    if (!b || b.evos >= p.ev.evos) return;
    const t: EvalType = rec.type || 'all';
    const v0 = XT.recEv(rec, lv)!.metric[t];
    const v1 = XT.recEv(rec, lv, { evos: b.evos + 1 })!.metric[t];
    if (v1 > v0 * 1.001) out.push({ rec, from: b.evos, to: b.evos + 1, gain: v1 - v0, pct: v0 > 0 ? (v1 / v0 - 1) * 100 : 0, lv });
  });
  return out.sort((a, b) => b.gain - a.gain);
}

// ---------- 狙うべきポケモン ----------
export interface Wanted { p: EvPoke; v: number; fav: boolean; mine: number | null; rec: SavedRecord | null }
export function wantedPokemon(records: SavedRecord[], favs: string[], mode: string, limit = 8): Wanted[] {
  const set = new Set(favs);
  const best: Record<string, { v: number; rec: SavedRecord }> = {};
  records.forEach(r => {
    const m = XT.memberCalc({ name: r.pokemon, lv: 50, rec: r }, 0, set, mode);
    if (!m) return;
    const v = m.e.berryE + m.e.ingE + m.e.skillRP;
    if (!best[r.pokemon] || v > best[r.pokemon].v) best[r.pokemon] = { v, rec: r };
  });
  return XT.dexRows(50).filter(r => XT.isFinal(r.p)).map(r => {
    const fav = set.has(r.p.ev.berry);
    const v = r.e.berryE * (fav ? M.extra.favoredBerry : 1) + r.e.ingE + r.e.skillRP;
    const b = best[r.p.name];
    return { p: r.p, v, fav, mine: b ? b.v : null, rec: b ? b.rec : null };
  }).filter(x => x.mine === null || x.mine < x.v).sort((a, b) => b.v - a.v).slice(0, limit);
}

// ---------- カビゴン評価の目標から逆算 ----------
export interface PlanAction { kind: 'swap' | 'level'; text: string; sub: string; week: number; rec: SavedRecord | null }
export function reachPlan(R: TeamResult, records: SavedRecord[], mode: string, defLv = 50): PlanAction[] {
  const set = R.berrySet;
  const members = R.res.filter((m): m is MemberResult => !!m);
  const acts: PlanAction[] = [];
  // 入れ替え：チームの外の個体と、いちばん弱いメンバー
  if (members.length) {
    const inTeam = new Set(members.map(m => m.rec ? m.rec.id : 'p:' + m.p.name));
    const weakest = members.slice().sort((a, b) => dayEnergy(a) - dayEnergy(b))[0];
    const outs = records.filter(r => !inTeam.has(r.id) && (r.status || '候補') !== '控え')
      .map(r => XT.memberCalc({ name: r.pokemon, lv: lvOf(r, defLv), rec: r }, R.hb, set, mode))
      .filter((m): m is MemberResult => !!m)
      .sort((a, b) => dayEnergy(b) - dayEnergy(a));
    const empty = 5 - members.length;
    outs.slice(0, Math.max(1, empty) + 1).forEach((m, i) => {
      const g = i < empty ? dayEnergy(m) : dayEnergy(m) - dayEnergy(weakest);
      if (g <= 0) return;
      acts.push({ kind: 'swap', rec: m.rec, week: g * 7, text: i < empty ? `${m.p.name}をチームに入れる` : `${weakest.p.name}→${m.p.name}に入れ替え`, sub: `Lv${m.lv}${m.rec && m.rec.memo ? '・' + m.rec.memo : ''}` });
    });
  }
  // レベル上げ：チームのメンバーを次の区切りまで
  const STOPS = [10, 25, 30, 40, 50, 55, 60, 65];
  members.forEach(m => {
    const to = STOPS.find(s => s > m.lv);
    if (!to) return;
    const up = XT.memberCalc({ name: m.p.name, lv: to, rec: m.rec }, R.hb - m.hb, set, mode);
    if (!up) return;
    const g = dayEnergy(up) - dayEnergy(m);
    if (g <= 0) return;
    const s = XT.growSim({ cur: m.lv, target: to, type: M.extra.expTypeAuto[m.p.name] || 1, nature: 0 });
    acts.push({ kind: 'level', rec: m.rec, week: g * 7, text: `${m.p.name}をLv${m.lv}→${to}`, sub: `かけら${Math.round(s.shards).toLocaleString()}・アメ${s.candies}` });
  });
  return acts.sort((a, b) => b.week - a.week);
}

// ---------- 共有リンク ----------
const SHARE_KEYS: (keyof SavedRecord)[] = ['pokemon', 'inputName', 'memo', 'type', 'typeLabel', 'specialtyLabel', 'optionText', 'capLabel', 'topPct', 'idealPct', 'relative',
  'styleLabel', 'verdict', 'medalLabel', 'nature', 'subs', 'ing30', 'ing60', 'target', 'scores', 'main', 'rank', 'total', 'evScore', 'weightIdeal', 'evValue', 'evTop', 'evos', 'seeds', 'energyLabel', 'curLv'];
const b64url = (bytes: Uint8Array) => { let s = ''; bytes.forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64url = (t: string) => { const s = atob(t.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, c => c.charCodeAt(0)); };
export function shareUrl(rec: SavedRecord) {
  const o: Record<string, unknown> = {};
  SHARE_KEYS.forEach(k => { if (rec[k] !== undefined && rec[k] !== '') o[k] = rec[k]; });
  delete o.memo; // メモは自分用なので入れない
  const data = b64url(new TextEncoder().encode(JSON.stringify(o)));
  return location.origin + location.pathname + '#share=' + data;
}
export function parseShare(hash: string): SavedRecord | null {
  const m = hash.match(/^#share=([\w-]+)/);
  if (!m) return null;
  try {
    const o = JSON.parse(new TextDecoder().decode(unb64url(m[1])));
    if (!o || typeof o !== 'object' || typeof o.pokemon !== 'string' || !E.pokeByName(o.pokemon)) return null;
    // 決まった項目だけを、決まった形で受け取る（メモ・タグ・状態などは入れさせない）
    const pick: Record<string, unknown> = {};
    SHARE_KEYS.forEach(k => {
      const v = (o as Record<string, unknown>)[k];
      if (k === 'memo' || v === undefined || v === null) return;
      if (k === 'subs') { if (Array.isArray(v)) pick.subs = v.slice(0, 5).map(x => typeof x === 'string' ? x.slice(0, 40) : ''); return; }
      if (k === 'scores') { if (typeof v === 'object') { const sc = v as Record<string, unknown>; pick.scores = Object.fromEntries(['berry', 'ingredient', 'skill', 'all'].map(n => [n, typeof sc[n] === 'number' ? sc[n] : ''])); } return; }
      if (typeof v === 'number' || (typeof v === 'string' && v.length <= 80)) pick[k] = v;
    });
    return { id: 'shared', date: '', ts: 0, memo: '', inputName: '', tags: [], status: '候補', subs: [], scores: { berry: '', ingredient: '', skill: '', all: '' }, ...pick } as unknown as SavedRecord;
  } catch { return null; }
}
