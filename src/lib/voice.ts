// 話した言葉・打った文から、ポケモン・性格・サブスキル・レベルを取り出す（AIを使わず端末の中だけで）
import { M, toKatakana } from './master.ts';
import type { ShotResult } from './ai.ts';

// 全角英数→半角、ひらがな→カタカナ、大文字に、記号と空白を取る
export function norm(s: string) {
  return toKatakana(String(s || ''))
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .toUpperCase()
    .replace(/[\s、。・,.／/「」『』()（）!！?？ー-]/g, m => (m === 'ー' || m === '-') ? 'ー' : '');
}

// サブスキルの言い方（短い呼び方・漢字・かな）→ 名前の頭
const SUB_ALIASES: [string, string[]][] = [
  ['おてつだいスピード', ['おてつだいスピード', 'お手伝いスピード', 'おてスピ', 'てスピ', 'スピード']],
  ['食材確率アップ', ['食材確率アップ', '食材確率', 'しょくざいかくりつ', '食材確', 'しょっかく', '食確']],
  ['スキル確率アップ', ['スキル確率アップ', 'スキル確率', 'スキルかくりつ', 'スキ確', 'スキかく']],
  ['スキルレベルアップ', ['スキルレベルアップ', 'スキルレベル', 'スキレ', 'スキルレベ']],
  ['最大所持数アップ', ['最大所持数アップ', '最大所持数', 'さいだいしょじすう', '所持数', 'しょじすう', '所持']],
  ['きのみの数', ['きのみの数', '木の実の数', 'きのみのかず', 'きのみ', '木の実']],
  ['おてつだいボーナス', ['おてつだいボーナス', 'お手伝いボーナス', 'おてボ', 'てボ']],
  ['睡眠EXPボーナス', ['睡眠EXPボーナス', '睡眠EXP', 'すいみんEXP', '睡眠経験値', 'すいみんけいけんち', '睡眠']],
  ['げんき回復ボーナス', ['げんき回復ボーナス', '元気回復ボーナス', 'げんき回復', '元気回復', 'げんきかいふく', 'げんき', '元気']],
  ['ゆめのかけらボーナス', ['ゆめのかけらボーナス', '夢のかけらボーナス', 'ゆめのかけら', '夢のかけら', 'かけら']],
  ['リサーチEXPボーナス', ['リサーチEXPボーナス', 'リサーチEXP', 'リサーチ経験値', 'リサーチ']]
];
// S/M/L の言い方
const GRADE: [RegExp, string][] = [[/^(S|エス)/, 'S'], [/^(M|エム)/, 'M'], [/^(L|エル)/, 'L']];

export interface Parsed extends ShotResult { rest: string }

export function parseSpoken(text: string): Parsed {
  let s = norm(text);
  // 1) サブスキル（出てきた順）
  const subs: { at: number; name: string }[] = [];
  const alias = SUB_ALIASES.flatMap(([base, list]) => list.map(a => ({ base, a: norm(a) }))).sort((x, y) => y.a.length - x.a.length);
  for (const { base, a } of alias) {
    let i = s.indexOf(a);
    while (i >= 0) {
      let after = s.slice(i + a.length), grade = '', used = 0;
      for (const [re, g] of GRADE) { const m = after.match(re); if (m) { grade = g; used = m[0].length; break; } }
      const cands = M.subskills.map(x => x.name).filter(n => n.startsWith(base));
      const name = cands.find(n => n === base + grade) || (cands.length === 1 ? cands[0] : cands.find(n => n.endsWith('S')) || '');
      if (name) subs.push({ at: i, name });
      const len = a.length + (name && name.endsWith(grade) && grade ? used : 0);
      s = s.slice(0, i) + '□'.repeat(len) + s.slice(i + len);
      after = '';
      i = s.indexOf(a, i + len);
    }
  }
  subs.sort((a, b) => a.at - b.at);
  // 2) レベル
  let level: number | null = null;
  const lm = s.match(/(?:LV|レベル|LEVEL)(\d{1,3})/) || s.match(/(\d{1,3})(?:LV|レベル)/);
  if (lm) { level = Number(lm[1]); s = s.replace(lm[0], '□'); }
  // 3) 性格（長い名前から）
  let nature: string | null = null;
  for (const n of M.natures.map(x => x.name).sort((a, b) => b.length - a.length)) {
    const k = norm(n);
    const i = s.indexOf(k);
    if (i >= 0) { nature = n; s = s.slice(0, i) + '□'.repeat(k.length) + s.slice(i + k.length); break; }
  }
  // 4) ポケモン（長い名前から）
  let pokemon: string | null = null;
  for (const p of M.pokemon.map(x => x.name).sort((a, b) => b.length - a.length)) {
    const i = s.indexOf(norm(p));
    if (i >= 0) { pokemon = p; s = s.slice(0, i) + s.slice(i + norm(p).length); break; }
  }
  return {
    pokemon, level, nature,
    subskills: subs.length ? [0, 1, 2, 3, 4].map(k => subs[k] ? subs[k].name : null) : null,
    ingredients: null, skillLevel: null, provider: '声・文字',
    rest: s.replace(/□+/g, ' ').trim()
  };
}
