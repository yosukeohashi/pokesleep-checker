// 計算エンジンの確認：GAS版（Index.html）で確かめた値と一致するか
import { describe, expect, it } from 'vitest';
import { createEngine } from '../src/lib/engine.ts';
import { createExtras } from '../src/lib/extras.ts';
import master from '../src/data/master.json';
import type { Ctx, Master, Options } from '../src/lib/types.ts';

const M = structuredClone(master) as unknown as Master;
const E = createEngine(M);
const XT = createExtras(E);
const opts: Options = {};
M.options.forEach(o => { opts[o.key] = o.default; });

function ctx(name: string, nat: string, subs: string[], sel: number[], cap: number, evos: number): Ctx {
  const pk = M.pokemon.find(p => p.name === name)!;
  return {
    pk, inputPk: pk, type: pk.type, plan: 'auto', cap, style: M.defaultPlayStyle, medal: 0, evos, seeds: 0,
    energy: M.defaultEnergyMode, skillAssume: M.defaultSkillAssume, opts, nature: E.natureByName(nat),
    subs: [...subs, '', '', '', '', ''].slice(0, 5).map(s => s ? E.subByName(s) : null), sel, target: '', curLv: null, nick: ''
  };
}

const cases: [Parameters<typeof ctx>, number, string, number][] = [
  [['バタフリー', 'ひかえめ', ['おてつだいスピードM', 'スキル確率アップS'], [0, 0, 0], 80, 2], 2.4, 'D', 91.1],
  [['エルフーン', 'ひかえめ', ['食材確率アップM', 'おてつだいスピードM', 'おてつだいボーナス', '最大所持数アップS', '食材確率アップS'], [0, 1, 1], 60, 1], 80.9, 'S', 0.3],
  [['モスノウ', 'おだやか', ['スキル確率アップM'], [0, 0, 0], 80, 0], 15.2, 'C', 85.3]
];

describe('GAS版と同じ判定になる', () => {
  it.each(cases)('%s', (a, total, rank, top) => {
    const r = E.judge(ctx(...a));
    expect(r.total).toBe(total);
    expect(r.rankObj.rank).toBe(rank);
    expect(r.topPct).toBe(top);
  });
});

describe('図鑑', () => {
  it('期待値つきのポケモンが並ぶ', () => {
    expect(XT.dexRows(50).length).toBeGreaterThan(200);
  });
});
