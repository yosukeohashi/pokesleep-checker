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

describe('声・文字の入力（点検で見つかった言い方）', () => {
  it('「食材S」だけでも入る', () => {
    expect(parseSpoken('エルフーン さみしがり おてスピS 食材S').subskills?.slice(0, 2)).toEqual(['おてつだいスピードS', '食材確率アップS']);
  });
  it('「所持 エルフーン」でエルをLと読まない', () => {
    const p = parseSpoken('さみしがり 所持 エルフーン');
    expect(p.pokemon).toBe('エルフーン');
    expect(p.subskills?.[0]).toBe('最大所持数アップS');
  });
  it('「所持数 Lv50」のLをレア度と読まない', () => {
    const p = parseSpoken('カビゴン 所持数 Lv50');
    expect(p.level).toBe(50);
    expect(p.subskills?.[0]).toBe('最大所持数アップS');
  });
  it('レベルの言い方いろいろ・範囲外は入れない', () => {
    expect(parseSpoken('30レベ ピカチュウ').level).toBe(30);
    expect(parseSpoken('レベル三十 ピカチュウ').level).toBe(30);
    expect(parseSpoken('Lv.25 ピカチュウ').level).toBe(25);
    expect(parseSpoken('レベル130 ピカチュウ').level).toBeNull();
  });
});
