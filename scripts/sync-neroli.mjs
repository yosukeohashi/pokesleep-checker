// Neroli's Lab に新しいポケモンが出ていたら src/data/added.json に追加する
//   npm run sync
// GitHub Actions（.github/workflows/deploy.yml）で毎日自動実行し、増えていればサイトを作り直す
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { syncNew, mergeAdded } from '../src/lib/sync.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const read = f => JSON.parse(fs.readFileSync(path.join(dir, '../src/data', f), 'utf8'));
const M = read('master.json');
const known = read('known-en.json');
const done = read('added.json');
mergeAdded(M, done);
const fetchJson = async url => {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res.json();
};
const r = await syncNew(M, fetchJson, known, done);
if (r.error) { console.error('エラー：' + r.error); process.exit(1); }
if (!r.added.length) { console.log('新しいポケモンはありませんでした'); process.exit(0); }
fs.writeFileSync(path.join(dir, '../src/data/added.json'), JSON.stringify(done.concat(r.added), null, 1));
console.log('追加：' + r.added.map(a => a.jp).join('・'));
