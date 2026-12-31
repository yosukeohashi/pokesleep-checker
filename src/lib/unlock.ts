// サブスキルの解放と、判定の上限（Lv50まで など）とのずれ
import { M } from './master.ts';
import type { SavedRecord } from './types.ts';

// サブスキルが開くレベル（Ver.3.6.0 から 10・25・50・70・80。計算のデータと同じものを使う）
export const SUB_LV = M.levels.map(l => l.lv);
export const capOf = (r: Pick<SavedRecord, 'capLabel'>) => { const m = String(r.capLabel || '').match(/(\d+)/); return m ? Number(m[1]) : M.defaultCap; };
/** レベルが old から now に上がって新しく開いた枠（0始まりの番号） */
export const newlyOpened = (old: number, now: number) => SUB_LV.map((l, i) => [l, i] as const).filter(([l]) => old < l && l <= now).map(([, i]) => i);
/** 今のレベルで開いているのに、判定の上限より後なので点数に入っていない枠 */
export function missedSlots(r: SavedRecord) {
  const lv = Number(r.curLv); if (!lv) return [];
  const cap = capOf(r);
  return SUB_LV.map((l, i) => [l, i] as const).filter(([l]) => l <= lv && l > cap).map(([l, i]) => ({ lv: l, i, sub: (r.subs || [])[i] || '' }));
}
/** 見直すときの判定の上限：今のレベルを含む一番小さい上限 */
export const capFor = (lv: number) => (M.caps.find(c => c.lv >= lv) || M.caps[M.caps.length - 1]).lv;
