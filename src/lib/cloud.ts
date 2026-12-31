// 端末どうしの同期（自分の Google スプレッドシートに置いた gas-sync/同期.gs を使う）
import { getState, setState, subscribe, type AppState, type TeamState } from './store.ts';
import type { SavedRecord } from './types.ts';

interface KvItem { upd: number; data: unknown }
interface SyncReply { ok: boolean; error?: string; ver?: number; records: SavedRecord[]; tombs: Record<string, number>; team: TeamState | null; kv?: Record<string, KvItem> }

// 個体・チームのほかに同期するもの（APIキーや同期キーは入れない）
type Prefs = Pick<AppState['settings'], 'home' | 'reach' | 'week' | 'event'>;
const KV = {
  goals: { get: (s: AppState) => s.goals, set: (d: unknown): Partial<AppState> => ({ goals: d as AppState['goals'] }) },
  weeks: { get: (s: AppState) => s.weeks, set: (d: unknown): Partial<AppState> => ({ weeks: d as AppState['weeks'] }) },
  research: { get: (s: AppState) => s.research, set: (d: unknown): Partial<AppState> => ({ research: d as AppState['research'] }) },
  researchDel: { get: (s: AppState) => s.researchDel, set: (d: unknown): Partial<AppState> => ({ researchDel: d as string[] }) },
  badges: { get: (s: AppState) => s.badges, set: (d: unknown): Partial<AppState> => ({ badges: { ...(d as AppState['badges']), ...getState().badges } }) },
  prefs: {
    get: (s: AppState): Prefs => ({ home: s.settings.home, reach: s.settings.reach, week: s.settings.week, event: s.settings.event }),
    // 届いた中身は、同期してよい4つだけ使う（APIキー・同期先などは書きかえさせない）
    set: (d: unknown): Partial<AppState> => { const o = (d || {}) as Partial<Prefs>; const cur = getState().settings; return { settings: { ...cur, home: o.home && Array.isArray(o.home.order) ? o.home : cur.home, reach: typeof o.reach === 'number' ? o.reach : cur.reach, week: o.week && typeof o.week === 'object' ? o.week : cur.week, event: o.event && typeof o.event === 'object' ? o.event : cur.event } }; }
  }
} as const;
type KvName = keyof typeof KV;
// 同期をはじめる前から入っていたもの（変えた時刻がない）も、サーバーが空なら送る
const hasData = (k: KvName, s: AppState) => k === 'goals' ? s.goals.length > 0 : k === 'weeks' ? s.weeks.length > 0 : k === 'research' ? s.research.length > 0 : k === 'researchDel' ? s.researchDel.length > 0 : k === 'badges' ? Object.keys(s.badges).length > 0 : (s.settings.home.order.length > 0 || s.settings.home.hidden.length > 0 || s.settings.reach >= 0);
const KV_NAMES = Object.keys(KV) as KvName[];
const prefsChanged = (a: AppState, b: AppState) => a.settings.home !== b.settings.home || a.settings.reach !== b.settings.reach || a.settings.week !== b.settings.week || a.settings.event !== b.settings.event;
export type SyncResult = { ok: true; count?: number; queued?: boolean } | { ok: false; error: string };

let timer: ReturnType<typeof setTimeout> | undefined, running = false, again = false, applying = false;

// リサーチの記録は1日1回ほど増えていく。スプレッドシートの1つのセル（5万字まで）に入るよう、送るのは新しい400回分
const newest = (a: AppState['research'], n: number) => a.length <= n ? a : a.slice().sort((x, y) => y.date.localeCompare(x.date)).slice(0, n);
/** リサーチの記録は、端末ごとにつけた分を消さないよう、1回ずつ合わせる（消した記録は researchDel で伝える） */
export function mergeResearch(local: AppState['research'], remote: AppState['research'] | undefined, delA: string[], delB: string[] | undefined) {
  const del = new Set([...delA, ...(delB || [])]);
  const map = new Map<string, AppState['research'][number]>();
  [...(remote || []), ...local].forEach(r => { if (r && r.id && !del.has(r.id)) map.set(r.id, r); });
  const research = [...map.values()].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  return { research, researchDel: [...del] };
}
const recUpd = (r: SavedRecord) => Number(r.upd) || Number(r.ts) || 0;
export const cloudReady = () => { const c = getState().settings.cloud; return !!(c && c.url && c.key); };

export async function syncNow(): Promise<SyncResult> {
  const c = getState().settings.cloud;
  if (!c || !c.url || !c.key) return { ok: false, error: 'URLと同期キーを入れてください' };
  if (running) { again = true; return { ok: true, queued: true }; }
  running = true;
  try {
    const s = getState();
    const res = await fetch(c.url.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // 事前確認（プリフライト）なしで送る
      body: JSON.stringify({ key: c.key.trim(), records: s.records.map(r => Object.assign({}, r, { upd: recUpd(r) })), tombs: s.tombs, team: s.team.upd ? s.team : null, kv: Object.fromEntries(KV_NAMES.map(k => [k, { upd: s.kvUpd[k] || (hasData(k, s) ? 1 : 0), data: k === 'research' ? newest(s.research, 400) : k === 'researchDel' ? s.researchDel.slice(-600) : KV[k].get(s) }]).filter(([, v]) => (v as KvItem).upd)) })
    });
    const j: SyncReply = await res.json();
    if (!j.ok) throw new Error(j.error === 'key' ? '同期キーがちがいます' : (j.error || '同期できませんでした'));
    applyRemote(j);
    setState({ cloudState: { last: new Date().toISOString(), error: '', old: !j.ver } });
    return { ok: true, count: j.records.length };
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e));
    const msg = err.message === 'Failed to fetch' || err.name === 'TypeError' ? 'つながりませんでした（URL・ネット接続・ウェブアプリの公開設定を確認）' : err.message;
    setState(st => ({ cloudState: Object.assign({}, st.cloudState, { error: msg }) }));
    return { ok: false, error: msg };
  } finally {
    running = false;
    if (again) { again = false; schedule(500); }
  }
}

// サーバーの内容と手元をまぜる（新しいほうを残す）
function applyRemote(j: SyncReply) {
  const s = getState();
  const map: Record<string, SavedRecord> = {};
  s.records.forEach(r => { map[r.id] = r; });
  (j.records || []).forEach(r => { const cur = map[r.id]; if (!cur || recUpd(r) > recUpd(cur)) map[r.id] = r; });
  const tombs = Object.assign({}, s.tombs);
  Object.keys(j.tombs || {}).forEach(id => { tombs[id] = Math.max(tombs[id] || 0, j.tombs[id]); });
  Object.keys(tombs).forEach(id => { if (map[id] && recUpd(map[id]) <= tombs[id]) delete map[id]; });
  const records = Object.values(map).sort((a, b) => (b.ts || 0) - (a.ts || 0) || String(b.date).localeCompare(String(a.date)));
  const patch: Partial<AppState> = { records, tombs };
  if (j.team && (j.team.upd || 0) > (s.team.upd || 0)) patch.team = j.team;
  const kvUpd = { ...s.kvUpd };
  KV_NAMES.forEach(k => {
    if (k === 'research' || k === 'researchDel') return;
    const v = j.kv && j.kv[k];
    if (v && v.upd > (s.kvUpd[k] || 0)) { Object.assign(patch, KV[k].set(v.data)); kvUpd[k] = v.upd; }
  });
  // リサーチは合わせる。サーバーに足りない分があれば、次の同期で送り直す
  const rr = j.kv && j.kv.research, rd = j.kv && j.kv.researchDel;
  if (rr || rd) {
    const m = mergeResearch(s.research, rr && Array.isArray(rr.data) ? rr.data as AppState['research'] : undefined, s.researchDel, rd && Array.isArray(rd.data) ? rd.data as string[] : undefined);
    const now = Date.now();
    const sameAs = (a: { id: string }[] | undefined) => !!a && a.length === m.research.length && a.every((x, i) => x.id === m.research[i].id);
    patch.research = sameAs(s.research) ? s.research : m.research;
    patch.researchDel = m.researchDel.length === s.researchDel.length ? s.researchDel : m.researchDel;
    kvUpd.research = sameAs(rr && rr.data as { id: string }[]) ? Math.max(kvUpd.research || 0, rr ? rr.upd : 0) : now;
    kvUpd.researchDel = rd && Array.isArray(rd.data) && rd.data.length === m.researchDel.length ? Math.max(kvUpd.researchDel || 0, rd.upd) : m.researchDel.length ? now : (kvUpd.researchDel || 0);
  }
  patch.kvUpd = kvUpd;
  applying = true;
  try { setState(patch); } finally { applying = false; }
}

function schedule(ms: number) {
  clearTimeout(timer);
  timer = setTimeout(() => { void syncNow(); }, ms);
}

// 起動時・画面にもどったとき・個体やチームを変えたときに自動で同期する
/** 最後に同期したあとで変えた・増やした・消したものの数（まだサーバーに届いていない分） */
export function pendingCount(s: AppState = getState()) {
  const last = s.cloudState.last ? Date.parse(s.cloudState.last) : 0;
  return s.records.filter(r => recUpd(r) > last).length
    + Object.values(s.tombs).filter(t => t > last).length
    + KV_NAMES.filter(k => (s.kvUpd[k] || 0) > last).length
    + ((s.team.upd || 0) > last ? 1 : 0);
}

export function startAutoSync() {
  let prev = getState();
  subscribe(() => {
    const s = getState();
    const p = prev;
    prev = s;
    if (applying) return;
    // 目標などが変わったら、変えた時刻を残す（同期で新しいほうを選ぶため）
    const touched = KV_NAMES.filter(k => k === 'prefs' ? prefsChanged(s, p) : KV[k].get(s) !== KV[k].get(p));
    if (touched.length) {
      const now = Date.now();
      applying = true;
      try { setState(st => ({ kvUpd: { ...st.kvUpd, ...Object.fromEntries(touched.map(k => [k, now])) } })); } finally { applying = false; }
      prev = getState();
    }
    if (cloudReady() && (touched.length || s.records !== p.records || s.tombs !== p.tombs || s.team !== p.team)) schedule(1500);
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && cloudReady()) schedule(300); });
    // 電波がもどったら、まだ送っていない分を自動で送る
    window.addEventListener('online', () => { if (cloudReady()) schedule(800); });
  }
  if (cloudReady()) schedule(500);
}
