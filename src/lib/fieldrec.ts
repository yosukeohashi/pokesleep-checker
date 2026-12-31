// 今週のフィールドのおすすめ：今のチームで1週間寝たときの予測と、まだ持っていないポケモンに出会った記録から選ぶ
import { M, XT, cookCap } from './master.ts';
import type { AppState, ResearchLog } from './store.ts';
import type { SavedRecord } from './types.ts';

export interface FieldScore { i: number; name: string; total: number; rank: string; idx: number; fav: number; newMons: string[]; note: string }

/** そのポケモンを（進化前・進化後をふくめて）持っているか */
export function owns(records: SavedRecord[], name: string) {
  const have = new Set(records.map(r => r.pokemon));
  if (have.has(name)) return true;
  const finals = M.evolution[name] || [];
  return finals.some(n => have.has(n));
}

export function fieldScores(s: Pick<AppState, 'team' | 'records' | 'cook' | 'settings' | 'research'>): FieldScore[] {
  const members = s.team.members.map(m => ({ ...m, rec: m.rec ? s.records.find(r => r.id === m.rec) || null : null }));
  if (!members.some(m => m.name)) return [];
  const ev = s.settings.event && s.settings.event.on ? s.settings.event : null;
  const W = s.settings.week;
  return M.extra.islands.map((isl, i) => {
    // EXのフィールドはルールがちがうので、チームでEXを選んでいるときだけ比べる
    if ((isl as { expert?: boolean }).expert && i !== s.team.field) return null;
    const berries = isl.berries.length ? isl.berries : s.team.berries || [];
    const R = XT.teamResult(members, { field: i, berries, mode: s.team.mode, event: ev });
    const F = XT.weekForecast(R, { cat: W.cat, great: W.great, useStock: W.stock, stock: s.cook.stock, cap: cookCap(s.cook), lv: s.cook.lv, event: ev });
    const set = new Set(berries);
    const fav = members.filter(m => { const p = M.pokemon.find(x => x.name === m.name); return p && p.ev && set.has(p.ev.berry); }).length;
    const met = new Set(s.research.filter(r => r.field === i).flatMap(r => r.mons));
    const newMons = [...met].filter(n => !owns(s.records, n));
    const note = !isl.berries.length && !(s.team.berries || []).length ? '好きなきのみが週ごとに変わるので、チームのページで今週のきのみを選ぶと正確になります' : '';
    return { i, name: isl.name, total: F ? F.total : 0, idx: F ? F.idx : 0, rank: F ? M.extra.rankNames[F.idx] || '' : '', fav, newMons, note };
  }).filter((x): x is FieldScore => !!x && x.total > 0);
}

/** 一番のおすすめと理由 */
export function pickField(list: FieldScore[]) {
  if (!list.length) return null;
  const top = Math.max(...list.map(x => x.total));
  // 予測がいちばん高いところか、それに近く（95%以上）まだ持っていないポケモンに出会えたところ
  const near = list.filter(x => x.total >= top * 0.95);
  const best = near.slice().sort((a, b) => b.newMons.length - a.newMons.length || b.total - a.total)[0];
  const why: string[] = [];
  if (best.total === top) why.push('今のチームで1週間の予測がいちばん高い');
  else why.push(`予測はいちばん高いところの${Math.round(best.total / top * 100)}%`);
  if (best.fav) why.push(`好きなきのみのポケモンが${best.fav}匹`);
  if (best.newMons.length) why.push(`まだ持っていない${best.newMons.slice(0, 3).join('・')}${best.newMons.length > 3 ? 'など' : ''}に出会った記録がある`);
  return { best, why };
}

/** リサーチの記録から、ポケモンごとの出会いやすさ */
export function encounterStats(logs: ResearchLog[], name: string) {
  return M.extra.islands.map((isl, i) => {
    const at = logs.filter(r => r.field === i);
    const hit = at.reduce((a, r) => a + r.mons.filter(n => n === name).length, 0);
    return { i, name: isl.name, n: at.length, hit, rate: at.length ? hit / at.length : 0 };
  }).filter(x => x.n > 0);
}
