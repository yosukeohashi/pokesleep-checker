// Neroli's Lab（旧Sleep API）に新しいポケモンが出たら、このアプリの形式に変換して取り込む
// ブラウザ（設定タブ）と Node（scripts/sync-neroli.mjs・GitHub Actions）の両方で使う
export const SLEEPAPI_BASE = 'https://api.sleepapi.net/api';

export const EN_ING = {
  Apple: 'とくせんリンゴ', Ginger: 'あったかジンジャー', Egg: 'とくせんエッグ', Potato: 'ほっこりポテト', Oil: 'ピュアなオイル',
  Milk: 'モーモーミルク', Sausage: 'マメミート', Honey: 'あまいミツ', Herb: 'げきからハーブ', Tomato: 'あんみんトマト', Soybean: 'ワカクサ大豆',
  Corn: 'ワカクサコーン', Coffee: 'めざましコーヒー', Mushroom: 'あじわいキノコ', Cacao: 'リラックスカカオ', Leek: 'ふといながねぎ',
  Tail: 'おいしいシッポ', Pumpkin: 'ずっしりカボチャ', Avocado: 'つやつやアボカド', Nut: 'ひとくちナッツ'
};
export const EN_BERRY = {
  ORAN: 'オレンのみ', PAMTRE: 'シーヤのみ', PECHA: 'モモンのみ', FIGY: 'フィラのみ', LEPPA: 'ヒメリのみ', SITRUS: 'オボンのみ',
  PERSIM: 'キーのみ', RAWST: 'チーゴのみ', WIKI: 'ウイのみ', CHERI: 'クラボのみ', DURIN: 'ドリのみ', MAGO: 'マゴのみ',
  BELUE: 'ベリブのみ', BLUK: 'ブリーのみ', GREPA: 'ウブのみ', CHESTO: 'カゴのみ', LUM: 'ラムのみ', YACHE: 'ヤチェのみ'
};
const EN_VARIANT = { HALLOWEEN: 'ハロウィン', HOLIDAY: 'ホリデー', ALOLAN: 'アローラ', PALDEAN: 'パルデア', CAPTAIN: 'キャプテン', HISUIAN: 'ヒスイ' };
const SPEC = { berry: 'berry', ingredient: 'ingredient', skill: 'skill', all: 'all' };
const SKILL_RULES = [
  ['スキルコピー', 'copy'], ['ゆびをふる', 'metronome'], ['きのみバースト', 'berry_burst'], ['きのみゾーン', 'energy'],
  ['おてつだいブースト', 'help_boost'], ['おてつだいサポート', 'help_support'], ['おてつだいカバー', 'help_support'],
  ['げんきオール', 'heal_all'], ['げんきエール', 'heal_cheer'], ['げんきチャージ', 'heal_self'],
  ['料理パワーアップ', 'cook_power'], ['料理アシスト', 'cook_power'], ['料理アドバンス', 'cook_power'], ['料理チャンス', 'cook_chance'],
  ['食材セレクト', 'ing_select'], ['食材ゲット', 'ing_get'], ['ゆめのかけらゲット', 'shard'], ['エナジーチャージ', 'energy']
];
export function skillCategory(skill) {
  for (const [w, k] of SKILL_RULES) if (String(skill).includes(w)) return k;
  return 'other';
}

async function jpNameFromDex(fetchJson, dex) {
  try {
    const sp = await fetchJson(`https://pokeapi.co/api/v2/pokemon-species/${dex}/`);
    const n = (sp.names || []).find(x => x.language && x.language.name === 'ja-Hrkt') || (sp.names || []).find(x => x.language && x.language.name === 'ja');
    return n ? n.name : null;
  } catch (e) { return null; }
}
async function jpNameOf(fetchJson, p, knownNames) {
  const base = (await jpNameFromDex(fetchJson, p.pokedexNumber)) || p.displayName || p.name;
  const parts = String(p.name).split('_').slice(1);
  const pre = parts.map(s => EN_VARIANT[s] || '').join('');
  let name = pre + base;
  const rest = parts.filter(s => !EN_VARIANT[s]);
  if (knownNames.has(name) && rest.length) name += '(' + rest.join(' ').toLowerCase() + ')';
  return name;
}

// APIのポケモン1匹 → このアプリのポケモンのデータ
function convert(p, jp, M) {
  const skillName = p.skill && p.skill.name ? p.skill.name : '';
  const same = M.pokemon.find(x => x.ev && x.ev.sk && x.ev.sk.name === skillName);
  let sk, skillJp;
  if (same) { sk = same.ev.sk; skillJp = same.skill; }
  else {
    const act = (p.skill && p.skill.activations) || {};
    sk = { name: skillName, max: (p.skill.RP || []).length || 1, rp: p.skill.RP || [0] };
    if (act.strength && act.strength.amounts) sk.str = act.strength.amounts;
    skillJp = skillName + '（未翻訳）';
  }
  const ingName = o => EN_ING[o.ingredient.name] || o.ingredient.longName || o.ingredient.name;
  const slot = list => (list || []).map(o => ({ n: ingName(o), a: Number(o.amount) }));
  const first = [];
  [p.ingredient0, p.ingredient30, p.ingredient60].forEach(l => (l || []).forEach(o => { const n = ingName(o); if (!first.includes(n)) first.push(n); }));
  return {
    prov: '自動追加したデータです（名前・スキル名は自動で変換しています）',
    name: jp, dex: Number(p.pokedexNumber) || 0, type: SPEC[p.specialty] || 'berry', ings: first, skill: skillJp, cat: skillCategory(skillJp),
    ev: {
      freq: Number(p.frequency), ing: Number(p.ingredientPercentage), skill: Number(p.skillPercentage),
      carry: Number(p.carrySize), evos: Number(p.previousEvolutions) || 0,
      berry: EN_BERRY[p.berry.name] || p.berry.name, berryVal: Number(p.berry.value), pity: Number(p.pityProcThreshold),
      sk, slots: [slot(p.ingredient0), slot(p.ingredient30), slot(p.ingredient60)]
    }
  };
}

// 新しいポケモンを探して変換する
// fetchJson(url) → Promise<JSON>、knownEn：取り込み済みの英語名、done：前回までに取り込んだ { en, jp, pokemon, evo }
export async function syncNew(M, fetchJson, knownEn, done = []) {
  const result = { added: [], error: '' };
  try {
    const names = await fetchJson(`${SLEEPAPI_BASE}/pokemon`);
    const doneEn = new Set(done.map(a => a.en));
    const knownNames = new Set(M.pokemon.map(p => p.name).concat(done.map(a => a.jp)));
    const fresh = names.filter(n => !knownEn.includes(n) && !doneEn.has(n));
    const jpOf = {};
    for (const en of fresh) {
      const p = await fetchJson(`${SLEEPAPI_BASE}/pokemon/${encodeURIComponent(en)}`);
      const jp = await jpNameOf(fetchJson, p, knownNames);
      jpOf[en] = jp;
      if (knownNames.has(jp)) continue;
      let evo = '';
      if (p.evolvesFrom) {
        evo = jpOf[p.evolvesFrom] || '';
        if (!evo) { try { evo = await jpNameOf(fetchJson, await fetchJson(`${SLEEPAPI_BASE}/pokemon/${encodeURIComponent(p.evolvesFrom)}`), new Set()); } catch (e) { evo = ''; } }
      }
      knownNames.add(jp);
      result.added.push({ en, jp, evo, pokemon: convert(p, jp, M), date: new Date().toISOString() });
    }
  } catch (e) {
    result.error = String(e && e.message ? e.message : e);
  }
  return result;
}

// 取り込んだポケモンをマスターデータに入れる（M を直接書きかえる）
export function mergeAdded(M, added) {
  (added || []).forEach(a => {
    if (!a || !a.pokemon || M.pokemon.some(p => p.name === a.jp)) return;
    M.pokemon.push(a.pokemon);
    if (a.evo) {
      // 進化前 → 最終進化形の対応を付けかえる
      Object.keys(M.evolution).forEach(k => {
        const i = M.evolution[k].indexOf(a.evo);
        if (i >= 0) M.evolution[k].splice(i, 1, a.jp);
      });
      M.evolution[a.evo] = (M.evolution[a.evo] || []).filter(n => n !== a.evo).concat([a.jp]).filter((n, i, arr) => arr.indexOf(n) === i);
    }
  });
  return M;
}
