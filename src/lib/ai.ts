// スクショから入力（AIで画像を読み取る）。APIキーはこの端末のブラウザにだけ保存する
import { M } from './master.ts';

export type AiProvider = 'gemini' | 'claude';
export interface AiSettings { provider: AiProvider; key: string; model: string }
export interface ShotResult { pokemon?: string | null; level?: number | null; nature?: string | null; subskills?: (string | null)[] | null; ingredients?: (string | null)[] | null; skillLevel?: number | null; provider: string }

// 混み合っているときに順に試すモデル
// 無料枠の回数はモデルごとに別なので、上限に届いたら次のモデルへ
const GEMINI_FALLBACK = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest'];

export const AI_PROVIDERS: Record<AiProvider, { label: string; model: string }> = {
  gemini: { label: 'Gemini（Google AI Studio）', model: 'gemini-3.8-flash' },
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
async function askVision(ai: AiSettings, promptText: string, b64: string, mime: string): Promise<{ out: Record<string, unknown>; provider: string }> {
  if (!ai.key) throw new Error('APIキーが未設定です。設定タブで入力してください。');
  const model = ai.model || AI_PROVIDERS[ai.provider].model;
  let text = '';
  let usedModel = '';
  if (ai.provider === 'gemini') {
    // 混み合っているときは少し待ってやり直し、それでもだめなら別のモデルに切りかえる
    const models = [...new Set([model, ...GEMINI_FALLBACK])];
    let lastErr = '';
    const quotaHit: string[] = [];
    outer: for (const md of models) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(md)}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': ai.key },
          body: JSON.stringify({
            contents: [{ parts: [{ text: promptText }, { inline_data: { mime_type: mime, data: b64 } }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0 }
          })
        });
        const json = await res.json().catch(() => ({ error: { message: `HTTP ${res.status}` } }));
        if (!json.error) {
          text = (json.candidates && json.candidates[0] && json.candidates[0].content.parts.map((x: { text?: string }) => x.text || '').join('')) || '';
          usedModel = md;
          break outer;
        }
        lastErr = json.error.message || `HTTP ${res.status}`;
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
        messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: mime, data: b64 } }, { type: 'text', text: promptText }] }]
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
export interface TeamShot { members: { pokemon: string | null; level: number | null; nickname: string | null }[]; provider: string }
function teamPrompt() {
  return [
    'これはスマホゲーム「ポケモンスリープ」のチーム（メンバー編成）の画面のスクリーンショットです。',
    'チームに入っているポケモン（最大5匹）を、画面の左上から順に読み取り、JSONだけを返してください（説明文やコードブロックは不要）。',
    '{"members":[{"pokemon":"ポケモンの種類の名前","level":数値またはnull,"nickname":"画面に出ている名前（ニックネーム）またはnull"}]}',
    'ニックネームが付いていて種類名が書かれていないときは、絵を見てポケモンの種類を判断してください。わからないときはpokemonをnullにしてください。',
    'pokemon は必ず次の候補の中から選んでください（進化前・進化後をまちがえないように）。',
    'ポケモン：' + M.pokemon.map(x => x.name).join('、')
  ].join('\n');
}
export async function readTeamShot(ai: AiSettings, b64: string, mime: string): Promise<TeamShot> {
  const { out, provider } = await askVision(ai, teamPrompt(), b64, mime);
  const list = Array.isArray(out.members) ? out.members as TeamShot['members'] : [];
  return { members: list.slice(0, 5), provider };
}
