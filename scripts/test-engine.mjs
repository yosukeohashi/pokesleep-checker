// 計算エンジンの確認（npm test）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../src/lib/engine.js';
import { createExtras } from '../src/lib/extras.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const M = JSON.parse(fs.readFileSync(path.join(dir, '../src/data/master.json'), 'utf8'));
const E = createEngine(M);
const XT = createExtras(E);
const opts = {}; M.options.forEach(o => { opts[o.key] = o.default; });
const ctx = (name, nat, subs, sel, cap, evos) => {
  const pk = M.pokemon.find(p => p.name === name);
  return { pk, inputPk: pk, type: pk.type, plan: 'auto', cap, style: M.defaultPlayStyle, medal: 0, evos, seeds: 0,
    energy: M.defaultEnergyMode, skillAssume: M.defaultSkillAssume, opts, nature: E.natureByName(nat),
    subs: subs.concat(['', '', '', '', '']).slice(0, 5).map(s => s ? E.subByName(s) : null), sel, target: '', curLv: null, nick: '' };
};
// GAS版（Index.html）で確かめた値
const cases = [
  [['バタフリー', 'ひかえめ', ['おてつだいスピードM', 'スキル確率アップS'], [0, 0, 0], 80, 2], 2.4, 'D', 91.1],
  [['エルフーン', 'ひかえめ', ['食材確率アップM', 'おてつだいスピードM', 'おてつだいボーナス', '最大所持数アップS', '食材確率アップS'], [0, 1, 1], 60, 1], 80.9, 'S', 0.3],
  [['モスノウ', 'おだやか', ['スキル確率アップM'], [0, 0, 0], 80, 0], 15.2, 'C', 85.3]
];
let ng = 0;
cases.forEach(([a, total, rank, top]) => {
  const r = E.judge(ctx(...a));
  const ok = r.total === total && r.rankObj.rank === rank && r.topPct === top;
  if (!ok) ng++;
  console.log(ok ? 'OK ' : 'NG ', a[0], r.total, r.rankObj.rank, '上位' + r.topPct + '%');
});
const dex = XT.dexRows(50);
console.log('図鑑', dex.length, '匹');
if (ng) process.exit(1);
