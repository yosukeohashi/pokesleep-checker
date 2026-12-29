// 実績バッジ：条件と、いまの進み具合
import { M, XT } from './master.ts';
import { scoreOf } from './insights.ts';
import type { SavedRecord } from './types.ts';
import type { GoalItem, WeekLog } from './store.ts';

export interface BadgeCtx { records: SavedRecord[]; goals: GoalItem[]; weeks: WeekLog[]; teamSize: number }
export interface BadgeDef { id: string; icon: string; name: string; desc: string; prog: (c: BadgeCtx) => [number, number] }

const rankAt = (r: string) => M.ranks.find(x => x.rank === r)?.min ?? 999;
const count = (c: BadgeCtx, min: number) => c.records.filter(r => scoreOf(r) >= min).length;
const maxSame = (c: BadgeCtx) => { const m: Record<string, number> = {}; c.records.forEach(r => { m[r.pokemon] = (m[r.pokemon] || 0) + 1; }); return Math.max(0, ...Object.values(m)); };
const dexPct = (c: BadgeCtx) => { const f = M.pokemon.filter(p => p.ev && XT.isFinal(p)); const own = new Set(c.records.map(r => r.pokemon)); return f.length ? f.filter(p => own.has(p.name)).length / f.length * 100 : 0; };
const goalsDone = (c: BadgeCtx) => c.goals.filter(g => c.records.some(r => r.pokemon === g.pokemon && scoreOf(r) >= rankAt(g.rank))).length;
const master = (c: BadgeCtx) => c.weeks.some(w => { const isl = M.extra.islands[w.field]; if (!isl) return false; const i = isl.th.reduce((t, x, k) => w.energy >= x ? k : t, 0); return (M.extra.rankNames[i] || '').startsWith('マスター'); });

export const BADGES: BadgeDef[] = [
  { id: 'first', icon: '🔍', name: 'はじめての判定', desc: '個体を1匹保存する', prog: c => [Math.min(1, c.records.length), 1] },
  { id: 'r10', icon: '📦', name: '10匹しらべた', desc: '個体を10匹保存する', prog: c => [Math.min(10, c.records.length), 10] },
  { id: 'r50', icon: '🗃️', name: '50匹しらべた', desc: '個体を50匹保存する', prog: c => [Math.min(50, c.records.length), 50] },
  { id: 'r100', icon: '🏛️', name: '100匹しらべた', desc: '個体を100匹保存する', prog: c => [Math.min(100, c.records.length), 100] },
  { id: 'S', icon: '⭐', name: 'はじめてのS', desc: 'Sランク以上の個体を保存する', prog: c => [Math.min(1, count(c, rankAt('S'))), 1] },
  { id: 'SS', icon: '🌟', name: 'はじめてのSS', desc: 'SSランク以上の個体を保存する', prog: c => [Math.min(1, count(c, rankAt('SS'))), 1] },
  { id: 'EX', icon: '👑', name: 'EXランク', desc: 'EXランクの個体を保存する', prog: c => [Math.min(1, count(c, rankAt('EX'))), 1] },
  { id: 'S10', icon: '✨', name: 'Sが10匹', desc: 'Sランク以上を10匹そろえる', prog: c => [Math.min(10, count(c, rankAt('S'))), 10] },
  { id: 'same10', icon: '🎯', name: 'こだわり厳選', desc: '同じポケモンを10匹しらべる', prog: c => [Math.min(10, maxSame(c)), 10] },
  { id: 'dex25', icon: '📗', name: '図鑑25%', desc: '最終進化の25%を持つ', prog: c => [Math.min(25, Math.floor(dexPct(c))), 25] },
  { id: 'dex50', icon: '📘', name: '図鑑50%', desc: '最終進化の50%を持つ', prog: c => [Math.min(50, Math.floor(dexPct(c))), 50] },
  { id: 'goal1', icon: '🏁', name: '目標たっせい', desc: '目標を1つ達成する', prog: c => [Math.min(1, goalsDone(c)), 1] },
  { id: 'goal5', icon: '🏆', name: '目標5つ', desc: '目標を5つ達成する', prog: c => [Math.min(5, goalsDone(c)), 5] },
  { id: 'done1', icon: '🌱', name: '育てきった', desc: '状態を「完成」にした個体がいる', prog: c => [Math.min(1, c.records.filter(r => r.status === '完成').length), 1] },
  { id: 'team5', icon: '🤝', name: 'フルメンバー', desc: 'チームに5匹そろえる', prog: c => [Math.min(5, c.teamSize), 5] },
  { id: 'week1', icon: '📅', name: 'はじめての記録', desc: '週の記録を1回入れる', prog: c => [Math.min(1, c.weeks.length), 1] },
  { id: 'week4', icon: '🗓️', name: '4週の記録', desc: '週の記録を4回入れる', prog: c => [Math.min(4, c.weeks.length), 4] },
  { id: 'master', icon: '💎', name: 'マスター到達', desc: '週の記録でマスター帯に届く', prog: c => [master(c) ? 1 : 0, 1] }
];
export const earnedNow = (c: BadgeCtx) => BADGES.filter(b => { const [v, n] = b.prog(c); return v >= n; }).map(b => b.id);
