// 端末どうしの同期（自分の Google スプレッドシートに置いた gas-sync/同期.gs を使う）
import { getState, setState, subscribe, type AppState, type TeamState } from './store.ts';
import type { SavedRecord } from './types.ts';

interface SyncReply { ok: boolean; error?: string; records: SavedRecord[]; tombs: Record<string, number>; team: TeamState | null }
export type SyncResult = { ok: true; count?: number; queued?: boolean } | { ok: false; error: string };

let timer: ReturnType<typeof setTimeout> | undefined, running = false, again = false, applying = false;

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
      body: JSON.stringify({ key: c.key.trim(), records: s.records.map(r => Object.assign({}, r, { upd: recUpd(r) })), tombs: s.tombs, team: s.team.upd ? s.team : null })
    });
    const j: SyncReply = await res.json();
    if (!j.ok) throw new Error(j.error === 'key' ? '同期キーがちがいます' : (j.error || '同期できませんでした'));
    applyRemote(j);
    setState({ cloudState: { last: new Date().toISOString(), error: '' } });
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
  applying = true;
  try { setState(patch); } finally { applying = false; }
}

function schedule(ms: number) {
  clearTimeout(timer);
  timer = setTimeout(() => { void syncNow(); }, ms);
}

// 起動時・画面にもどったとき・個体やチームを変えたときに自動で同期する
export function startAutoSync() {
  let prev = getState();
  subscribe(() => {
    const s = getState();
    if (!applying && cloudReady() && (s.records !== prev.records || s.tombs !== prev.tombs || s.team !== prev.team)) schedule(1500);
    prev = s;
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && cloudReady()) schedule(300); });
  }
  if (cloudReady()) schedule(500);
}
