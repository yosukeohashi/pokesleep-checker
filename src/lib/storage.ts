// ブラウザへの保存（使えない環境ではメモリに置く）と、保存した個体のCSV
import type { SavedRecord, RecordDraft, Num } from './types.ts';

const PREFIX = 'pks2_';
const memory: Record<string, unknown> = {};
let available: boolean | null = null;

export function storageAvailable(): boolean {
  if (available !== null) return available;
  try {
    const k = PREFIX + '__test';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    available = true;
  } catch (e) { available = false; }
  return available;
}
export function saveLocal(key: string, val: unknown) {
  memory[key] = val;
  if (!storageAvailable()) return;
  try { window.localStorage.setItem(PREFIX + key, JSON.stringify(val)); } catch (e) { /* 容量不足などは無視 */ }
}
export function loadLocal<T = unknown>(key: string): T | null {
  if (key in memory) return memory[key] as T;
  if (!storageAvailable()) return null;
  try { const v = window.localStorage.getItem(PREFIX + key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
}

// ---------- 保存した個体 ----------
// GAS版のスプレッドシートと同じ列（CSVをそのまま行き来できる）
export const HEADERS = ['ID', '保存日時', 'ポケモン', 'メモ', '判定型', '性格',
  'Lv10', 'Lv25', 'Lv50', 'Lv70', 'Lv80', 'Lv30食材', 'Lv60食材', '狙い食材',
  'きのみ型', '食材型', 'スキル型', 'オール型', '判定点', 'ランク',
  '得意', '入力時ポケモン', 'オプション', '判定上限', '上位%', '理想個体比', '相対力',
  'プレイスタイル', '採用判定', '金確定枠', 'タグ',
  '総合点', '期待値点', '重み理想比', '期待値(1日)', '期待値上位%', '進化回数', 'メインスキルのたね', 'げんき計算',
  '育成Lv', '状態'];

export function normalizeTags(tags: string[] | string | undefined): string[] {
  const list = Array.isArray(tags) ? tags : String(tags || '').split(/[,、，\s]+/);
  const out: string[] = [];
  list.forEach(t => { t = String(t).trim().slice(0, 20); if (t && !out.includes(t)) out.push(t); });
  return out.slice(0, 10);
}
const v = (x: unknown) => x === undefined || x === null ? '' : x;
const num = (x: unknown): Num => {
  if (x === '' || x === undefined || x === null) return '';
  const n = Number(String(x).replace(/,/g, ''));
  return isNaN(n) ? '' : n;
};
function stamp(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function newId() {
  try { return crypto.randomUUID().slice(0, 8); } catch (e) { return Math.random().toString(16).slice(2, 10); }
}

// 判定結果（engine.judge の record）→ 保存する個体
export function makeRecord(last: RecordDraft, tags: string[]): SavedRecord {
  const now = new Date();
  return Object.assign({}, last, {
    id: newId(), date: stamp(now), ts: now.getTime(), upd: now.getTime(), tags: normalizeTags(tags),
    subs: (last.subs || []).concat(['', '', '', '', '']).slice(0, 5), status: '候補'
  });
}

function toRow(r: SavedRecord): unknown[] {
  const s = (r.subs || []).concat(['', '', '', '', '']).slice(0, 5);
  const sc = r.scores || {};
  return [r.id, r.date, r.pokemon, r.memo || '', r.typeLabel || '', r.nature || '', s[0], s[1], s[2], s[3], s[4],
    r.ing30 || '', r.ing60 || '', r.target || '', v(sc.berry), v(sc.ingredient), v(sc.skill), v(sc.all), v(r.main), r.rank || '',
    r.specialtyLabel || '', r.inputName || '', r.optionText || '', r.capLabel || '', v(r.topPct), v(r.idealPct), v(r.relative),
    r.styleLabel || '', r.verdict || '', r.medalLabel || '', (r.tags || []).join(','),
    v(r.total), v(r.evScore), v(r.weightIdeal), v(r.evValue), v(r.evTop), v(r.evos), v(r.seeds), r.energyLabel || '',
    v(r.curLv), r.status || '候補'];
}
function fromRow(c: string[]): SavedRecord {
  return {
    id: String(c[0]), date: String(c[1] || ''), ts: Date.parse(String(c[1] || '').replace(/\//g, '-')) || 0,
    pokemon: c[2], memo: c[3] || '', typeLabel: c[4] || '', nature: c[5] || '',
    subs: [c[6], c[7], c[8], c[9], c[10]].map(x => x || ''),
    ing30: c[11] || '', ing60: c[12] || '', target: c[13] || '',
    scores: { berry: num(c[14]), ingredient: num(c[15]), skill: num(c[16]), all: num(c[17]) },
    main: num(c[18]), rank: c[19] || '', specialtyLabel: c[20] || '', inputName: c[21] || '', optionText: c[22] || '',
    capLabel: c[23] || '', topPct: num(c[24]), idealPct: num(c[25]), relative: num(c[26]),
    styleLabel: c[27] || '', verdict: c[28] || '', medalLabel: c[29] || '', tags: normalizeTags(c[30] || ''),
    total: num(c[31]), evScore: num(c[32]), weightIdeal: num(c[33]), evValue: num(c[34]), evTop: num(c[35]),
    evos: num(c[36]), seeds: num(c[37]), energyLabel: c[38] || '', curLv: num(c[39]), status: c[40] || '候補'
  };
}

// 表計算ソフトで式として動かないよう、= + @ や「-文字」で始まる文字には ' を付ける（数字のマイナスはそのまま）
const cell = (x: unknown) => { let s = String(x); if (/^[=+@\t\r]/.test(s) || /^-[^\d.]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export function recordsToCsv(records: SavedRecord[]) {
  return ([HEADERS] as unknown[][]).concat(records.map(toRow)).map(r => r.map(cell).join(',')).join('\n') + '\n';
}
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], f = '', q = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(f); f = ''; rows.push(row); row = [];
    } else f += ch;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x !== ''));
}
// CSV → 個体（GAS版の「CSVを書き出す」の形式も読める）。同じIDはとばす
export function importCsv(text: string, existing: SavedRecord[]) {
  const rows = parseCsv(text);
  if (!rows.length || rows[0][0] !== 'ID') throw new Error('1行目が見出し（ID,保存日時,…）のCSVを貼り付けてください');
  const head = rows[0];
  const have = new Set(existing.map(r => r.id));
  const add: SavedRecord[] = [];
  let skipped = 0;
  rows.slice(1).forEach(r => {
    if (!r[0]) return;
    if (have.has(String(r[0]))) { skipped++; return; }
    add.push(fromRow(HEADERS.map(h => { const i = head.indexOf(h); return i >= 0 ? r[i] : ''; })));
    have.add(String(r[0]));
  });
  return { add, skipped };
}
