// スクショから入力（AIで画像を読み取る）。APIキーはこの端末のブラウザにだけ保存する
import { M, dexNo } from './master.ts';

export type AiProvider = 'gemini' | 'claude';
export interface AiSettings { provider: AiProvider; key: string; model: string; accurate?: boolean }
export interface ShotResult { pokemon?: string | null; level?: number | null; nature?: string | null; subskills?: (string | null)[] | null; ingredients?: (string | null)[] | null; skillLevel?: number | null; provider: string }

// 「考える時間」の指定に対応していないモデル（一度断られたら覚えておく）
const noThink = new Set<string>();
// 返事を待つ長さ（これより遅いモデルは、この画面を開いている間は後回しにする）
const SLOW_MS = 14000;
const slow = new Set<string>();

// 混み合っているときに順に試すモデル
// 無料枠の回数はモデルごとに別なので、上限に届いたら次のモデルへ
const GEMINI_FALLBACK = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest'];
// 速さ優先（ふだん）：軽いモデルから。画像つきでも1〜2秒で返ってくる
const GEMINI_FAST = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.6-flash', 'gemini-3.8-flash'];

export const AI_PROVIDERS: Record<AiProvider, { label: string; model: string }> = {
  gemini: { label: 'Gemini（Google AI Studio）', model: 'gemini-3.5-flash-lite' },
  claude: { label: 'Claude（Claude Console）', model: 'claude-sonnet-5' }
};

export function shrinkImage(file: File): Promise<{ b64: string; mime: string }> {
  return new Promise((resolve, reject) => {
    const rd = new FileReader();
    rd.onerror = () => reject(new Error('画像を読み込めませんでした'));
    rd.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('画像を読み込めませんでした'));
      img.onload = () => {
        const k = Math.min(1, 1400 / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        const g = cv.getContext('2d');
        if (!g) { reject(new Error('画像を処理できませんでした')); return; }
        g.drawImage(img, 0, 0, cv.width, cv.height);
        resolve({ b64: cv.toDataURL('image/jpeg', 0.85).split(',')[1], mime: 'image/jpeg' });
      };
      img.src = String(rd.result);
    };
    rd.readAsDataURL(file);
  });
}

function prompt() {
  return [
    'これはスマホゲーム「ポケモンスリープ」のポケモンの詳細画面のスクリーンショットです。',
    '画面から次の情報を読み取り、JSONだけを返してください（説明文やコードブロックは不要）。',
    '{"pokemon":"ポケモン名","level":数値またはnull,"nature":"性格名","subskills":["Lv10の枠","Lv25の枠","Lv50の枠","Lv70の枠","Lv80の枠"],"ingredients":["Lv1の食材名","Lv30の食材名","Lv60の食材名"],"skillLevel":数値またはnull}',
    '読めない項目はnullにしてください。サブスキルは画面の並び順（解放レベル順）で、未解放でも名前が見えれば入れてください。',
    '名前は必ず次の候補の中から選んでください。',
    'ポケモン：' + M.pokemon.map(x => x.name).join('、'),
    '性格：' + M.natures.map(x => x.name).join('、'),
    'サブスキル：' + M.subskills.map(x => x.name).join('、'),
    '食材：' + Object.keys(M.ev.ingEnergy).join('、')
  ].join('\n');
}

export async function readScreenshot(ai: AiSettings, b64: string, mime: string): Promise<ShotResult> {
  const { out, provider } = await askVision(ai, prompt(), b64, mime);
  return { ...(out as unknown as ShotResult), provider };
}

// 画像と指示をAIに送り、返ってきたJSONを取り出す（個体の詳細・チーム編成で共通）
interface AskOpt { fast?: boolean; timeout?: number; single?: boolean }
async function askVision(ai: AiSettings, promptText: string, b64: string | string[], mime: string, opt: AskOpt = {}): Promise<{ out: Record<string, unknown>; provider: string }> {
  const fast = opt.fast ?? true;
  const imgs = Array.isArray(b64) ? b64 : [b64];
  if (!ai.key) throw new Error('APIキーが未設定です。設定タブで入力してください。');
  const model = ai.model || (ai.provider === 'gemini' && ai.accurate ? GEMINI_FALLBACK[0] : AI_PROVIDERS[ai.provider].model);
  let text = '';
  let usedModel = '';
  if (ai.provider === 'gemini') {
    // 混み合っているときは少し待ってやり直し、それでもだめなら別のモデルに切りかえる
    const all = opt.single ? [model] : [...new Set([model, ...(ai.accurate ? GEMINI_FALLBACK : GEMINI_FAST)])];
    const models = [...all.filter(m => !slow.has(m)), ...all.filter(m => slow.has(m))];
    let lastErr = '';
    const quotaHit: string[] = [];
    outer: for (const md of models) {
      for (let attempt = 0; attempt < 2; attempt++) {
        // 速さ優先のときは「考える時間」を短くする（対応していないモデルなら、外してやり直す）
        const think = fast && !noThink.has(md) ? { thinkingConfig: { thinkingLevel: 'low' } } : {};
        // 混んでいて返事がおそいモデルは待たずに次へ（最後のモデルだけはゆっくり待つ）
        const ctl = new AbortController();
        const last = md === models[models.length - 1];
        const timer = setTimeout(() => ctl.abort(), opt.timeout ?? (last ? 60000 : ai.accurate ? SLOW_MS : 6000));
        let res: Response;
        try {
          res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(md)}:generateContent`, {
          signal: ctl.signal,
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': ai.key },
          body: JSON.stringify({
            contents: [{ parts: [{ text: promptText }, ...imgs.map(d => ({ inline_data: { mime_type: mime, data: d } }))] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0, ...think }
          })
          });
        } catch (err) {
          clearTimeout(timer);
          if (ctl.signal.aborted) { lastErr = 'timeout'; slow.add(md); continue outer; }
          throw new Error('Gemini：つながりませんでした（ネット接続を確かめてください）');
        }
        clearTimeout(timer);
        const json = await res.json().catch(() => ({ error: { message: `HTTP ${res.status}` } }));
        if (!json.error) {
          text = (json.candidates && json.candidates[0] && json.candidates[0].content.parts.map((x: { text?: string }) => x.text || '').join('')) || '';
          usedModel = md;
          break outer;
        }
        lastErr = json.error.message || `HTTP ${res.status}`;
        if (res.status === 400 && /think/i.test(lastErr) && !noThink.has(md)) { noThink.add(md); attempt--; continue; }
        const busy = res.status === 503 || res.status === 429 || res.status === 500 || /high demand|overloaded|unavailable|try again/i.test(lastErr);
        const gone = res.status === 404 || /not found|not supported|no longer available/i.test(lastErr);
        const quota = /quota|exceeded|limit/i.test(lastErr);
        if (gone || quota) { if (quota) quotaHit.push(md); continue outer; }
        if (!busy) throw new Error('Gemini：' + lastErr);
        if (attempt === 0) await new Promise(r => setTimeout(r, 1500));
      }
    }
    if (!usedModel) {
      if (quotaHit.length === models.length) throw new Error('Gemini：今日の無料枠をすべてのモデルで使い切りました。日本時間の夕方（太平洋時間の0時）に回数がもどります。');
      throw new Error('Gemini：混み合っているか回数の上限で、読み取れませんでした。少し時間をおいてもう一度試してください。');
    }
  } else {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': ai.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({
        model, max_tokens: 1024,
        messages: [{ role: 'user', content: [...imgs.map(d => ({ type: 'image', source: { type: 'base64', media_type: mime, data: d } })), { type: 'text', text: promptText }] }]
      })
    });
    const json = await res.json();
    if (json.error) throw new Error('Claude：' + json.error.message);
    text = (json.content || []).map((x: { text?: string }) => x.text || '').join('');
  }
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) throw new Error('読み取り結果を解釈できませんでした');
  const out = JSON.parse(m[0]);
  return { out, provider: ai.provider === 'gemini' ? 'Gemini' + (usedModel && usedModel !== model ? `（${usedModel}）` : '') : 'Claude' };
}

// ---------- チーム編成のスクショ ----------
// 名前はニックネームのことがあるので信用しない。1回目で位置と種類を出し、自信のないものは切り出してもう一度絵だけで判断する
export interface TeamMember { pokemon: string | null; level: number | null; nickname: string | null; confidence: number; alts: string[]; crop: string | null; note: string }
export interface TeamShot { members: TeamMember[]; provider: string; calls: number }
interface RawMember { pokemon?: string | null; dex?: number | null; level?: number | null; nickname?: string | null; box_2d?: number[] | null; confidence?: number | null; candidates?: string[] | null }

const names = () => M.pokemon.filter(x => x.ev).map(x => x.name);
function teamPrompt() {
  return [
    'これはスマホゲーム「ポケモンスリープ」のチーム（メンバー編成）の画面のスクリーンショットです。',
    'チームに入っているポケモン（最大5匹）を、画面の左上から順に読み取り、JSONだけを返してください（説明文やコードブロックは不要）。',
    '{"members":[{"pokemon":"種類の名前","dex":全国図鑑番号,"level":数値またはnull,"nickname":"画面に出ている名前","box_2d":[ymin,xmin,ymax,xmax],"confidence":0から1,"candidates":["2番目に近い種類","3番目に近い種類"]}]}',
    '大事：画面に出ている名前はプレイヤーが自由に付けたニックネームのことが多く、種類と関係ありません。種類は名前ではなく、必ずポケモンの絵（形・色・模様・大きさ）だけで判断してください。',
    '進化前と進化後（例：ピチュー／ピカチュウ／ライチュウ、イーブイと各進化）は形がちがうので、よく見て区別してください。',
    'box_2d はそのポケモンの絵を囲む四角で、画像全体を0〜1000とした座標です。',
    'confidence は種類の判断にどれだけ自信があるか（0〜1）です。迷うときは低くしてください。',
    '種類の名前は必ず次の候補の中から選んでください。',
    'ポケモン：' + names().join('、')
  ].join('\n');
}
function checkPrompt(n: number) {
  return [
    `ここに${n}枚の画像があります。どれもスマホゲーム「ポケモンスリープ」に出てくるポケモン1匹の絵です。`,
    '1枚ずつ、絵の形・色・模様だけを見て、どのポケモンかを答えてください。文字は無視してください。JSONだけを返してください。',
    '{"results":[{"pokemon":"種類の名前","dex":全国図鑑番号,"confidence":0から1,"candidates":["2番目に近い種類","3番目に近い種類"]}]}（画像の順番どおり、ちょうど' + n + '個）',
    '進化前・進化後をまちがえないように注意してください。種類の名前は必ず次の候補から選んでください。',
    'ポケモン：' + names().join('、')
  ].join('\n');
}
/** 画像の一部（0〜1000の座標）を切り出して、少し大きくした画像にする */
function cropImage(b64: string, mime: string, box: number[]): Promise<{ b64: string; url: string } | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.onerror = () => resolve(null);
    img.onload = () => {
      const [y0, x0, y1, x1] = box.map(v => Math.max(0, Math.min(1000, Number(v) || 0)) / 1000);
      if (!(x1 > x0 && y1 > y0)) { resolve(null); return; }
      const pad = 0.12, w = (x1 - x0), h = (y1 - y0);
      const sx = Math.max(0, (x0 - w * pad)) * img.width, sy = Math.max(0, (y0 - h * pad)) * img.height;
      const sw = Math.min(img.width - sx, w * (1 + pad * 2) * img.width), sh = Math.min(img.height - sy, h * (1 + pad * 2) * img.height);
      const k = Math.max(1, 384 / Math.max(sw, sh));
      const cv = document.createElement('canvas');
      cv.width = Math.round(sw * k); cv.height = Math.round(sh * k);
      const g = cv.getContext('2d');
      if (!g) { resolve(null); return; }
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
      const url = cv.toDataURL('image/jpeg', 0.9);
      resolve({ b64: url.split(',')[1], url });
    };
    img.src = `data:${mime};base64,${b64}`;
  });
}
/** 名前と図鑑番号が食いちがっていないか（食いちがうなら自信を下げる） */
function checkDex(pokemon: string | null | undefined, dex: number | null | undefined) {
  if (!pokemon || !dex) return true;
  const n = dexNo(pokemon);
  return !n || n === Number(dex);
}
const valid = (n: string | null | undefined) => !!n && !!M.pokemon.find(p => p.name === n && p.ev);

export async function readTeamShot(ai: AiSettings, b64: string, mime: string, onStep?: (msg: string) => void): Promise<TeamShot> {
  onStep?.('チーム全体を読み取り中…');
  const t0 = Date.now();
  const first = await askVision(ai, teamPrompt(), b64, mime, { timeout: ai.accurate ? undefined : 7000 });
  let calls = 1;
  const raw = (Array.isArray(first.out.members) ? first.out.members as RawMember[] : []).slice(0, 5);
  const crops = await Promise.all(raw.map(m => Array.isArray(m.box_2d) && m.box_2d.length === 4 ? cropImage(b64, mime, m.box_2d) : Promise.resolve(null)));
  const out: TeamMember[] = raw.map((m, i) => {
    let conf = Math.max(0, Math.min(1, Number(m.confidence) || 0));
    const pokemon = valid(m.pokemon) ? m.pokemon! : null;
    if (!checkDex(m.pokemon, m.dex)) conf = Math.min(conf, 0.5);
    if (m.nickname && valid(m.nickname) && m.nickname === pokemon) conf = Math.max(conf, 0.95);
    return { pokemon, level: m.level ? Number(m.level) : null, nickname: m.nickname || null, confidence: conf, alts: (m.candidates || []).filter(valid), crop: crops[i] ? crops[i]!.url : null, note: '' };
  });
  // 自信がないもの・名前がニックネームのものだけ、切り出した絵をまとめて1回でもう一度見る
  const need = out.map((m, i) => ({ m, i })).filter(({ m, i }) => crops[i] && (m.confidence < 0.9 || !m.pokemon || (raw[i].nickname && raw[i].nickname !== m.pokemon)));
  // 速さ優先では全体を10秒以内にする：残り時間があるときだけ、短い時間で見直す
  const left = 9500 - (Date.now() - t0);
  if (need.length && (ai.accurate || left > 2500)) {
    onStep?.(`${need.length}匹の絵をくわしく確認中…`);
    try {
      const second = await askVision(ai, checkPrompt(need.length), need.map(({ i }) => crops[i]!.b64), 'image/jpeg', ai.accurate ? {} : { timeout: left, single: true });
      calls++;
      const res = Array.isArray(second.out.results) ? second.out.results as RawMember[] : [];
      need.forEach(({ m }, k) => {
        const o = res[k];
        if (!o || !valid(o.pokemon)) return;
        let c2 = Math.max(0, Math.min(1, Number(o.confidence) || 0));
        if (!checkDex(o.pokemon, o.dex)) c2 = Math.min(c2, 0.5);
        if (o.pokemon === m.pokemon) { m.confidence = Math.max(m.confidence, c2, 0.9); m.note = '2回見て同じ答え'; }
        else if (c2 >= m.confidence) { m.alts = [m.pokemon, ...m.alts].filter((x): x is string => !!x); m.pokemon = o.pokemon!; m.confidence = c2 * 0.9; m.note = '絵だけで見直して変えました'; }
        else { m.alts = [o.pokemon!, ...m.alts]; m.note = '見直しでは別の答えも出ました'; m.confidence = Math.min(m.confidence, 0.7); }
        m.alts = [...m.alts, ...((o.candidates || []).filter(valid))];
      });
    } catch { /* 2回目が失敗しても1回目の答えを使う */ }
  }
  out.forEach(m => { m.alts = [...new Set(m.alts)].filter(x => x !== m.pokemon).slice(0, 3); });
  return { members: out, provider: first.provider, calls };
}
