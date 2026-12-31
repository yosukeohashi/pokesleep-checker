// アプリ全体の状態（小さなストア）。保存が必要なものはブラウザに書き込む
import { putShot, takePendingShot, delShot } from './shots.ts';
import { newlyOpened, missedSlots, SUB_LV } from './unlock.ts';
import { useSyncExternalStore } from 'react';
import { M, E } from './master.ts';
import { loadLocal, saveLocal, makeRecord, importCsv as parseImport } from './storage.ts';
import type { Ctx, EvEvent, Options, RecordDraft, SavedRecord, Specialty } from './types.ts';
import type { JudgeResult } from './engine.ts';
import type { AddedEntry } from './sync.ts';
import type { Goal } from './extras.ts';

export interface CheckerState {
  poke: string; evoFinal: string; type: Specialty | ''; plan: 'auto' | Specialty; cap: number; style: string; medal: number;
  evos: number; seeds: number; energy: string; skillAssume: string; opts: Options;
  nature: string; subs: (string | null)[]; activeSlot: number | null; sel: number[]; target: string;
  curLv: string; nick: string; saveTags: string[]; tagInput: string;
  editId?: string; // 修正中の保存した個体のID（なければ新しく保存）
}
export interface TeamMemberState { name: string; lv: number | ''; rec: string }
export interface TeamState { members: TeamMemberState[]; field: number; berries: string[]; mode: string; upd?: number }
export interface CookState { type: string; pot: number; camp: boolean; lv: number; stock: Record<string, number>; useTeam: boolean; onlyOk: boolean }
export interface GrowState { name: string; cur: number; target: number; type: number; nature: number; remain: number | ''; candies: number | '' }
export interface BoxState { status: string; q: string; sort: string; cmp: string[]; cmpLv: number; view?: string; cols?: string[] }
export interface PlanState { budget: number; status: string[]; defLv: number }
export interface AutoState { goal: Goal; recipe: string; status: string[]; defLv: number }
export interface Settings {
  theme: 'auto' | 'light' | 'dark';
  event: EvEvent & { on: boolean; name: string };
  week: { cat: string; great: boolean; stock: boolean };
  ai: { provider: 'gemini' | 'claude'; key: string; model: string; accurate?: boolean };
  cloud: { url: string; key: string };
  big: boolean; oneHand: boolean; lang: 'ja' | 'en';
  fontSize?: 's' | 'm' | 'l'; tabs?: string[]; hintsOff?: string[];
  boxCap?: number; keepShots?: boolean;
  home: { order: string[]; hidden: string[] };
  reach: number;
}
export interface ResearchLog { id: string; date: string; field: number; rank: string; mons: string[]; note?: string }
export interface WeekLog { id: string; date: string; field: number; energy: number; forecast: number | null }
export interface SimPreset { id: string; minted?: boolean; subs: string[]; seeds: number; evos: number }
export interface ErrLog { t: number; msg: string; where: string }
export interface ToastAct { label: string; run: () => void }
export interface GoalItem { id: string; pokemon: string; rank: string; ts: number }
export interface Judged { r: JudgeResult; ctx: Ctx; sig: string; saved?: boolean }
export interface AppState {
  page: string; ck: CheckerState; judged: Judged | null; dash: string | null; toast: string | null; toastAct: ToastAct | null; version: number;
  records: SavedRecord[]; team: TeamState; cook: CookState; grow: GrowState; box: BoxState; plan: PlanState; auto: AutoState;
  settings: Settings; synced: { added: AddedEntry[]; lastSync: string }; tombs: Record<string, number>; goals: GoalItem[]; weeks: WeekLog[]; research: ResearchLog[]; researchDel: string[]; badges: Record<string, number>; errors: ErrLog[]; shared: SavedRecord | null; simPreset: SimPreset | null;
  cloudState: { last: string; error: string; old?: boolean };
  kvUpd: Record<string, number>;
}
type PersistKey = 'records' | 'team' | 'cook' | 'settings' | 'synced' | 'box' | 'plan' | 'auto' | 'tombs' | 'cloudState' | 'goals' | 'weeks' | 'kvUpd' | 'badges' | 'errors' | 'research' | 'researchDel';
const PERSIST: PersistKey[] = ['records', 'team', 'cook', 'settings', 'synced', 'box', 'plan', 'auto', 'tombs', 'cloudState', 'goals', 'weeks', 'kvUpd', 'badges', 'errors', 'research', 'researchDel'];

export function defaultChecker(): CheckerState {
  const opts: Options = {};
  M.options.forEach(o => { opts[o.key] = o.default; });
  return {
    poke: '', evoFinal: '', type: '', plan: 'auto', cap: M.defaultCap, style: M.defaultPlayStyle, medal: 0,
    evos: 0, seeds: 0, energy: M.defaultEnergyMode, skillAssume: M.defaultSkillAssume, opts,
    nature: '', subs: [null, null, null, null, null], activeSlot: null, sel: [0, 0, 0], target: '',
    curLv: '', nick: '', saveTags: [], tagInput: ''
  };
}

const initial: AppState = {
  page: 'home',
  ck: defaultChecker(),
  judged: null,          // { result, sig }
  dash: null,            // ダッシュボードで開いている個体のID
  toast: null,
  toastAct: null,
  version: 0,            // マスターデータを更新したら増やす
  records: [],
  team: { members: [], field: 0, berries: [], mode: 'solo' },
  cook: { type: '', pot: 15, camp: false, lv: 1, stock: {}, useTeam: false, onlyOk: false },
  grow: { name: '', cur: 1, target: 30, type: 1, nature: 0, remain: '', candies: '' },
  box: { status: '', q: '', sort: 'total', cmp: [], cmpLv: 0 },
  plan: { budget: 100000, status: ['育成中', '候補'], defLv: 30 },
  auto: { goal: 'all', recipe: '', status: ['育成中', '完成', '控え', '候補'], defLv: 50 },
  settings: {
    theme: 'auto',
    event: { on: false, name: '', ingPlus: 0, skillMult: 1, berryMult: 1, cookMult: 1 },
    week: { cat: 'auto', great: true, stock: false },
    ai: { provider: 'gemini', key: '', model: '' },
    cloud: { url: '', key: '' },
    big: false, oneHand: false, lang: 'ja',
    home: { order: [], hidden: [] },
    reach: -1
  },
  synced: { added: [], lastSync: '' },
  goals: [],             // 目標（ポケモンと目指すランク）
  weeks: [],             // カビゴン評価の週の記録
  research: [],          // 睡眠リサーチの記録（出会ったポケモン）
  researchDel: [],       // 消したリサーチの記録のid（ほかの端末に伝える）
  badges: {},            // 取った実績バッジ（ID → 取った時刻）
  errors: [],            // 起きたエラーの記録（この端末だけ）
  shared: null,          // 共有リンクで開いた個体
  simPreset: null,       // アイテムのページから開いたときの「使ったら」の中身
  tombs: {},             // 削除した個体のID → 削除した時刻（同期用）
  cloudState: { last: '', error: '' },
  kvUpd: {}
};

let state: AppState = initial;
PERSIST.forEach(k => {
  const v = loadLocal(k);
  if (v !== null && v !== undefined) state = Object.assign({}, state, { [k]: Array.isArray(v) ? v : Object.assign({}, initial[k], v) });
});
// 足りない項目をうめる
state.settings = Object.assign({}, initial.settings, state.settings, {
  event: Object.assign({}, initial.settings.event, state.settings.event),
  week: Object.assign({}, initial.settings.week, state.settings.week),
  ai: Object.assign({}, initial.settings.ai, state.settings.ai),
  cloud: Object.assign({}, initial.settings.cloud, state.settings.cloud)
});
while (state.team.members.length < 5) state.team.members = state.team.members.concat([{ name: '', lv: 50, rec: '' }]);
// 起動時のページ（#/dex など）
const HASH: Record<string, string> = { settings: 'config' };
const fromHash = (): string | undefined => { const h = (location.hash.match(/^#\/?([\w-]+)/) || [])[1]; return h === 'config' ? 'settings' : h; };
{ const h0 = typeof location !== 'undefined' ? fromHash() : undefined; if (h0) state.page = h0; }

type Patch = Partial<AppState>;
const listeners = new Set<() => void>();
export function getState(): AppState { return state; }
export function setState(patch: Patch | ((s: AppState) => Patch | null | undefined)) {
  const next = typeof patch === 'function' ? patch(state) : patch;
  if (!next) return;
  const prev = state;
  state = Object.assign({}, state, next);
  PERSIST.forEach(k => { if (k in next && prev[k] !== state[k]) saveLocal(k, state[k]); });
  listeners.forEach(l => l());
}
type Sliceable = 'ck' | 'team' | 'cook' | 'grow' | 'box' | 'plan' | 'auto' | 'settings' | 'synced' | 'cloudState';
export function update<K extends Sliceable>(key: K, patch: Partial<AppState[K]> | ((cur: AppState[K]) => Partial<AppState[K]>)) {
  // チームは同期のために変えた時刻を残す
  setState(s => ({ [key]: Object.assign({}, s[key], typeof patch === 'function' ? patch(s[key]) : patch, key === 'team' ? { upd: Date.now() } : {}) }) as Patch);
}
export function subscribe(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); }
export function useStore<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => sel(state));
}

// ---------- 操作 ----------
let toastT: ReturnType<typeof setTimeout> | undefined;
let actUntil = 0;
let waiting: { msg: string; act?: ToastAct } | null = null;
export function toast(msg: string, act?: ToastAct) {
  // 「元に戻す」などのボタンつきのお知らせが出ているあいだは、ボタンなしのお知らせで消さない（あとで出す）
  if (!act && state.toastAct && Date.now() < actUntil) { waiting = { msg }; return; }
  setState({ toast: msg, toastAct: act || null });
  clearTimeout(toastT);
  if (act) actUntil = Date.now() + 6000;
  toastT = setTimeout(() => {
    setState({ toast: null, toastAct: null });
    actUntil = 0;
    if (waiting) { const w = waiting; waiting = null; toast(w.msg, w.act); }
  }, act ? 6000 : 2400);
}
// ページの切りかえをなめらかに（対応ブラウザだけ）
const smooth = (fn: () => void) => {
  const d = typeof document !== 'undefined' ? document as Document & { startViewTransition?: (cb: () => void) => unknown } : null;
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (d && d.startViewTransition && !reduce) d.startViewTransition(fn); else fn();
};
export function go(page: string) {
  smooth(() => setState({ page, dash: null }));
  const h = '#' + (HASH[page] || page);
  try { if (location.hash !== h) history.replaceState(null, '', h); } catch (e) { /* 使えない環境では無視 */ }
  window.scrollTo({ top: 0 });
}
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => { const p = fromHash(); if (p && p !== state.page) setState({ page: p }); });

export const setCk = (patch: Partial<CheckerState>) => update('ck', patch);

function attachShot(id: string) {
  const url = takePendingShot();
  if (url && state.settings.keepShots !== false) putShot(id, url);
}
export function saveRecord(last: RecordDraft, tags: string[], opt: { shot?: boolean } = {}) {
  const rec = makeRecord(last, tags);
  setState(s => ({ records: [rec].concat(s.records) }));
  if (opt.shot !== false) attachShot(rec.id);
  return rec;
}
/** 保存した個体を、判定し直した結果で置きかえる（ID・保存した日・状態・タグはそのまま） */
export function replaceRecord(id: string, last: RecordDraft, tags?: string[], extra?: Partial<SavedRecord>, opt: { shot?: boolean } = {}) {
  const old = state.records.find(r => r.id === id);
  if (!old) return saveRecord(last, tags || [], opt);
  const fresh = makeRecord(last, tags && tags.length ? tags : old.tags || []);
  // まっしろミント済みの個体は、補正なしで判定し直しても元の性格の名前とミント済みを残す
  const keepMint = old.minted && !E.natureByName(fresh.nature).up ? { nature: old.nature, minted: true } : {};
  const rec: SavedRecord = { ...fresh, ...keepMint, ...(extra || {}), id: old.id, ts: old.ts, status: old.status, memo: fresh.memo, curLv: fresh.curLv === '' || fresh.curLv === undefined ? old.curLv : fresh.curLv, upd: Date.now() };
  setState(s => ({ records: s.records.map(r => r.id === id ? rec : r) }));
  if (opt.shot) attachShot(rec.id);
  return rec;
}
export function updateRecord(id: string, patch: Partial<SavedRecord>) {
  const old = state.records.find(r => r.id === id);
  setState(s => ({ records: s.records.map(r => r.id === id ? Object.assign({}, r, patch, { upd: Date.now() }) : r) }));
  // レベルが上がって新しいサブスキルが開いたら知らせる（打ち終わってから、打ちはじめる前のレベルと比べる）
  if (old && 'curLv' in patch) {
    if (!(id in lvBase)) lvBase[id] = Number(old.curLv) || 0;
    clearTimeout(lvTimer[id]);
    lvTimer[id] = setTimeout(() => {
      const from = lvBase[id]; delete lvBase[id];
      const rec = state.records.find(r => r.id === id);
      if (!rec || !from) return; // はじめてレベルを入れたときは知らせない
      const opened = newlyOpened(from, Number(rec.curLv) || 0);
      if (!opened.length) return;
      const i = opened[opened.length - 1];
      const sub = (rec.subs || [])[i];
      const over = missedSlots(rec).length > 0;
      const msg = `${rec.memo || rec.pokemon}：Lv${SUB_LV[i]}で${i + 1}つ目のサブスキル${sub ? `「${sub}」` : ''}が開きました${over ? '。判定し直すと点数が変わります' : ''}`;
      toast(msg, over ? { label: '見直す', run: () => { void import('../pages/Checker.tsx').then(m => m.reviewRecord(rec)); } } : undefined);
    }, 1200);
  }
}
const lvBase: Record<string, number> = {};
const lvTimer: Record<string, ReturnType<typeof setTimeout>> = {};
/** 睡眠リサーチの記録 */
export function addResearch(log: Omit<ResearchLog, 'id'>) {
  const id = 'rs' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().slice(0, 13) : Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
  setState(s => ({ research: [{ ...log, id }, ...s.research].sort((a, b) => b.date.localeCompare(a.date)) }));
}
export function deleteResearch(id: string) {
  const gone = state.research.filter(r => r.id === id);
  setState(s => ({ research: s.research.filter(r => r.id !== id), researchDel: [...s.researchDel, id] }));
  if (gone.length) toast('記録を消しました', { label: '元に戻す', run: () => setState(s => ({ research: [...gone, ...s.research].sort((a, b) => b.date.localeCompare(a.date)), researchDel: s.researchDel.filter(x => x !== id) })) });
}
// 削除した個体をもどす（同期でも新しいほうが残るよう、更新時刻を今にする）
function restore(list: SavedRecord[]) {
  const now = Date.now();
  setState(s => {
    const tombs = { ...s.tombs };
    list.forEach(r => { delete tombs[r.id]; });
    const have = new Set(s.records.map(r => r.id));
    const back = list.filter(r => !have.has(r.id)).map(r => ({ ...r, upd: now }));
    return { tombs, records: [...back, ...s.records].sort((a, b) => (b.ts || 0) - (a.ts || 0)) };
  });
  toast(`${list.length}匹をもとにもどしました`);
}
export function deleteRecord(id: string) {
  const gone = state.records.filter(r => r.id === id);
  setState(s => ({ records: s.records.filter(r => r.id !== id), tombs: Object.assign({}, s.tombs, { [id]: Date.now() }), box: Object.assign({}, s.box, { cmp: s.box.cmp.filter(x => x !== id) }) }));
  if (gone.length) { toast('削除しました', { label: '元に戻す', run: () => restore(gone) }); dropShotsLater([id]); }
}
// 元に戻せる時間が過ぎても消えたままなら、残していた画像も消す
function dropShotsLater(ids: string[]) {
  setTimeout(() => { ids.forEach(id => { if (!state.records.some(r => r.id === id)) void delShot(id); }); }, 15000);
}
export function deleteRecords(ids: string[]) {
  const set = new Set(ids);
  const gone = state.records.filter(r => set.has(r.id));
  const now = Date.now(), t: Record<string, number> = {};
  ids.forEach(id => { t[id] = now; });
  setState(s => ({ records: s.records.filter(r => !set.has(r.id)), tombs: Object.assign({}, s.tombs, t) }));
  if (gone.length) { toast(`${gone.length}匹を削除しました`, { label: '元に戻す', run: () => restore(gone) }); dropShotsLater(ids); }
}
export function importRecords(text: string) {
  const { add, skipped } = parseImport(text, state.records);
  const now = Date.now();
  setState(s => ({ records: [...add.map(r => ({ ...r, upd: now })), ...s.records] }));
  return { imported: add.length, skipped };
}
export function addToTeam(name: string, recId: string, stay = false) {
  const T = state.team;
  let i = T.members.findIndex(m => !m.name);
  if (i < 0) i = 4;
  const rec = recId ? state.records.find(r => r.id === recId) : null;
  const members = T.members.slice();
  members[i] = { name, lv: rec && Number(rec.curLv) ? Number(rec.curLv) : 50, rec: recId || '' };
  update('team', { members });
  if (stay) { toast(`チームの${i + 1}枠目に${name}を入れました`, { label: 'チームを見る', run: () => go('team') }); return; }
  toast(`チームの${i + 1}枠目に${name}を入れました`);
  go('team');
}
export function openGrow(name: string, lv: number) {
  const cur = Math.max(1, Number(lv) || 1);
  update('grow', g => ({ name: name || '', cur, target: g.target <= cur ? Math.min(70, Math.max(cur + 1, 30)) : g.target, type: M.extra.expTypeAuto[name] || 1 }));
  go('grow');
}

/** 今の判定結果を保存した印（同じ結果を2回保存しないように） */
export const markJudgedSaved = () => setState(s => ({ judged: s.judged ? { ...s.judged, saved: true } : s.judged }));
