import { describe, it, expect } from 'vitest';
import { parseSpoken } from '../src/lib/voice.ts';

describe('声・文字の入力', () => {
  it('短い呼び方とS/M/Lを読み取る', () => {
    const p = parseSpoken('エルフーン さみしがり おてスピS 食材確率エス スキル確率M レベル30');
    expect(p.pokemon).toBe('エルフーン');
    expect(p.nature).toBe('さみしがり');
    expect(p.level).toBe(30);
    expect(p.subskills?.slice(0, 3)).toEqual(['おてつだいスピードS', '食材確率アップS', 'スキル確率アップM']);
  });
  it('ひらがな・漢字・空白なしでも読み取る', () => {
    const p = parseSpoken('ばたふりーいじっぱりおてつだいボーナスきのみの数最大所持数アップL');
    expect(p.pokemon).toBe('バタフリー');
    expect(p.nature).toBe('いじっぱり');
    expect(p.subskills?.slice(0, 3)).toEqual(['おてつだいボーナス', 'きのみの数S', '最大所持数アップL']);
  });
  it('全角のLvとげんき回復', () => {
    const p = parseSpoken('Ｌｖ５０ ピカチュウ ようき げんき回復ボーナス 睡眠EXPボーナス');
    expect(p.level).toBe(50);
    expect(p.pokemon).toBe('ピカチュウ');
    expect(p.subskills?.slice(0, 2)).toEqual(['げんき回復ボーナス', '睡眠EXPボーナス']);
  });
});
