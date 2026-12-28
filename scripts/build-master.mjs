// gas/コード.gs のデータ（getMaster）から src/data/master.json を作る
//   npm run data
// ポケモン・料理などのデータを直すときは gas/コード.gs を書きかえてから実行する
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const gs = fs.readFileSync(path.join(dir, '../gas/コード.gs'), 'utf8');
const PropertiesService = { getScriptProperties: () => ({ getProperty: () => null }) };
const out = new Function('PropertiesService', gs + ';return { M: getMaster(), KNOWN_EN: KNOWN_EN };')(PropertiesService);
const dataDir = path.join(dir, '../src/data');
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'master.json'), JSON.stringify(out.M));
fs.writeFileSync(path.join(dataDir, 'known-en.json'), JSON.stringify(out.KNOWN_EN));
if (!fs.existsSync(path.join(dataDir, 'added.json'))) fs.writeFileSync(path.join(dataDir, 'added.json'), '[]');
console.log(`master.json：ポケモン${out.M.pokemon.length}種・料理${out.M.extra.recipes.length}品`);
