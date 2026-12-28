// マスターデータ（ポケモン・サブスキル・料理など）と計算エンジンの準備
import base from '../data/master.json';
import builtAdded from '../data/added.json';
import knownEn from '../data/known-en.json';
import dexNumbers from '../data/dex.json';
import { createEngine } from './engine.ts';
import { createExtras } from './extras.ts';
import { mergeAdded } from './sync.ts';
import { loadLocal } from './storage.ts';
import type { Master, Pokemon, EvEvent , EvPoke } from './types.ts';
import type { AddedEntry } from './sync.ts';

const built = builtAdded as unknown as AddedEntry[];
export const M = structuredClone(base) as unknown as Master;
mergeAdded(M, built);
const local = loadLocal<{ added?: AddedEntry[] }>('synced');
if (local && Array.isArray(local.added)) mergeAdded(M, local.added);

export const E = createEngine(M);
export const XT = createExtras(E);
export const KNOWN_EN: string[] = (knownEn as string[]).concat(built.map(a => a.en));
export const BUILT_ADDED = built;
const DEX = dexNumbers as Record<string, number>;

export const ING_ORDER = () => Object.keys(M.ev.ingEnergy);
export const evPokemon = () => M.pokemon.filter((p): p is EvPoke => !!p.ev);
export const sortedEvPokemon = () => evPokemon().slice().sort((a, b) => a.name.localeCompare(b.name, 'ja'));
export const allBerries = () => [...new Set(evPokemon().map(p => p.ev.berry))].sort((a, b) => a.localeCompare(b, 'ja'));
export const toKatakana = (s: string) => String(s || '').replace(/[\u3041-\u3096]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
export const eventOf = (settings: { event: EvEvent }) => settings.event && settings.event.on ? settings.event : null;
export const cookCap = (cook: { pot: number; camp: boolean }) => Math.floor(cook.pot * (cook.camp ? M.extra.pot.campTicket : 1));
export const recordStatus = () => M.extra.recordStatus;

// 判定に使うポケモン（進化前なら最終進化形）
export function judgePokemon(name: string, evoFinal?: string): Pokemon | null {
  const p = name ? E.pokeByName(name) : null;
  if (!p) return null;
  if (evoFinal) { const f = E.pokeByName(evoFinal); if (f) return f; }
  const finals = M.evolution[p.name];
  if (finals && finals.length) { const f = E.pokeByName(finals[0]); if (f) return f; }
  return p;
}

// 全国図鑑の番号（公式のポケモンずかんへのリンク用）
export function dexNo(name: string): number {
  const p = name ? E.pokeByName(name) : null;
  return (p && p.dex) || DEX[name] || 0;
}
export const officialZukanUrl = (n: number) => `https://zukan.pokemon.co.jp/detail/${String(n).padStart(4, '0')}`;
