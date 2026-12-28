// マスターデータ（ポケモン・サブスキル・料理など）と計算エンジンの準備
import base from '../data/master.json';
import builtAdded from '../data/added.json';
import knownEn from '../data/known-en.json';
import dexNumbers from '../data/dex.json';
import { createEngine } from './engine.js';
import { createExtras } from './extras.js';
import { mergeAdded } from './sync.js';
import { loadLocal } from './storage.js';

export const M = structuredClone(base);
mergeAdded(M, builtAdded);
const local = loadLocal('synced');
if (local && Array.isArray(local.added)) mergeAdded(M, local.added);

export const E = createEngine(M);
export const XT = createExtras(E);
export const KNOWN_EN = knownEn.concat(builtAdded.map(a => a.en));
export const BUILT_ADDED = builtAdded;

export const ING_ORDER = () => Object.keys(M.ev.ingEnergy);
export const evPokemon = () => M.pokemon.filter(p => p.ev);
export const sortedEvPokemon = () => evPokemon().slice().sort((a, b) => a.name.localeCompare(b.name, 'ja'));
export const allBerries = () => [...new Set(evPokemon().map(p => p.ev.berry))].sort((a, b) => a.localeCompare(b, 'ja'));
export const toKatakana = s => String(s || '').replace(/[\u3041-\u3096]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
export const eventOf = settings => settings.event && settings.event.on ? settings.event : null;
export const cookCap = cook => Math.floor(cook.pot * (cook.camp ? M.extra.pot.campTicket : 1));
export const recordStatus = () => M.extra.recordStatus;

// 判定に使うポケモン（進化前なら最終進化形）
export function judgePokemon(name, evoFinal) {
  const p = name ? E.pokeByName(name) : null;
  if (!p) return null;
  if (evoFinal) { const f = E.pokeByName(evoFinal); if (f) return f; }
  const finals = M.evolution[p.name];
  if (finals && finals.length) { const f = E.pokeByName(finals[0]); if (f) return f; }
  return p;
}

// 全国図鑑の番号（公式のポケモンずかんへのリンク用）
export function dexNo(name) {
  const p = name ? E.pokeByName(name) : null;
  return (p && p.dex) || dexNumbers[name] || 0;
}
export const officialZukanUrl = n => `https://zukan.pokemon.co.jp/detail/${String(n).padStart(4, '0')}`;
