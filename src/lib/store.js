// アプリ全体の状態（小さなストア）。保存が必要なものはブラウザに書き込む
import { useSyncExternalStore } from 'react';
import { M } from './master.js';
import { loadLocal, saveLocal, makeRecord, importCsv as parseImport } from './storage.js';

const PERSIST = ['records', 'team', 'cook', 'settings', 'synced', 'box', 'plan', 'auto', 'tombs', 'cloudState'];

export function defaultChecker() {
  const opts = {};
  M.options.forEach(o => { opts[o.key] = o.default; });
  return {
    poke: '', evoFinal: '', type: '', plan: 'auto', cap: M.defaultCap, style: M.defaultPlayStyle, medal: 0,
    evos: 0, seeds: 0, energy: M.defaultEnergyMode, skillAssume: M.defaultSkillAssume, opts,
    nature: '', subs: [null, null, null, null, null], activeSlot: null, sel: [0, 0, 0], target: '',
    curLv: '', nick: '', saveTags: [], tagInput: ''
  };
}

const initial = {
  page: 'checker',
  ck: defaultChecker(),
  judged: null,          // { result, sig }
  dash: null,            // ダッシュボードで開いている個体のID
  toast: null,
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
    cloud: { url: '', key: '' }
  },
  synced: { added: [], lastSync: '' },
  tombs: {},             // 削除した個体のID → 削除した時刻（同期用）
  cloudState: { last: '', error: '' }
};

let state = initial;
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
const HASH = { settings: 'config' };
const fromHash = () => { const h = (location.hash.match(/^#\/?([\w-]+)/) || [])[1]; return h === 'config' ? 'settings' : h; };
if (typeof location !== 'undefined' && fromHash()) state.page = fromHash();

const listeners = new Set();
export function getState() { return state; }
export function setState(patch) {
  const next = typeof patch === 'function' ? patch(state) : patch;
  if (!next) return;
  const prev = state;
  state = Object.assign({}, state, next);
  PERSIST.forEach(k => { if (k in next && prev[k] !== state[k]) saveLocal(k, state[k]); });
  listeners.forEach(l => l());
}
export function update(key, patch) {
  // チームは同期のために変えた時刻を残す
  setState(s => ({ [key]: Object.assign({}, s[key], typeof patch === 'function' ? patch(s[key]) : patch, key === 'team' ? { upd: Date.now() } : {}) }));
}
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function useStore(sel) {
  return useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => sel(state));
}

// ---------- 操作 ----------
let toastT = null;
export function toast(msg) {
  setState({ toast: msg });
  clearTimeout(toastT);
  toastT = setTimeout(() => setState({ toast: null }), 2400);
}
export function go(page) {
  setState({ page, dash: null });
  const h = '#' + (HASH[page] || page);
  try { if (location.hash !== h) history.replaceState(null, '', h); } catch (e) { /* 使えない環境では無視 */ }
  window.scrollTo({ top: 0 });
}
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => { const p = fromHash(); if (p && p !== state.page) setState({ page: p }); });

export const setCk = patch => update('ck', patch);

export function saveRecord(last, tags) {
  const rec = makeRecord(last, tags);
  setState(s => ({ records: [rec].concat(s.records) }));
  return rec;
}
export function updateRecord(id, patch) {
  setState(s => ({ records: s.records.map(r => r.id === id ? Object.assign({}, r, patch, { upd: Date.now() }) : r) }));
}
export function deleteRecord(id) {
  setState(s => ({ records: s.records.filter(r => r.id !== id), tombs: Object.assign({}, s.tombs, { [id]: Date.now() }), box: Object.assign({}, s.box, { cmp: s.box.cmp.filter(x => x !== id) }) }));
}
export function deleteRecords(ids) {
  const set = new Set(ids);
  const now = Date.now(), t = {};
  ids.forEach(id => { t[id] = now; });
  setState(s => ({ records: s.records.filter(r => !set.has(r.id)), tombs: Object.assign({}, s.tombs, t) }));
}
export function importRecords(text) {
  const { add, skipped } = parseImport(text, state.records);
  const now = Date.now();
  setState(s => ({ records: add.map(r => Object.assign(r, { upd: now })).concat(s.records) }));
  return { imported: add.length, skipped };
}
export function addToTeam(name, recId) {
  const T = state.team;
  let i = T.members.findIndex(m => !m.name);
  if (i < 0) i = 4;
  const rec = recId ? state.records.find(r => r.id === recId) : null;
  const members = T.members.slice();
  members[i] = { name, lv: rec && Number(rec.curLv) ? Number(rec.curLv) : 50, rec: recId || '' };
  update('team', { members });
  toast(`チームの${i + 1}枠目に${name}を入れました`);
  go('team');
}
export function openGrow(name, lv) {
  const cur = Math.max(1, Number(lv) || 1);
  update('grow', g => ({ name: name || '', cur, target: g.target <= cur ? Math.min(70, Math.max(cur + 1, 30)) : g.target, type: M.extra.expTypeAuto[name] || 1 }));
  go('grow');
}
