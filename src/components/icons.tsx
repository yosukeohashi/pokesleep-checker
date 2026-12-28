// アイコン：公式の絵は使わず、オリジナルの図形と一般的な絵文字で表す
import { TYPE_COLOR } from './ui.tsx';
import type { ReactElement } from 'react';
import { dexNo, officialZukanUrl } from '../lib/master.ts';
import type { Specialty } from '../lib/types.ts';

export const ING_ICON: Record<string, string> = {
  'とくせんリンゴ': '🍎', 'あったかジンジャー': '🫚', 'とくせんエッグ': '🥚', 'ほっこりポテト': '🥔', 'ピュアなオイル': '🫒',
  'モーモーミルク': '🥛', 'マメミート': '🌭', 'あまいミツ': '🍯', 'げきからハーブ': '🌿', 'あんみんトマト': '🍅',
  'ワカクサ大豆': '🫘', 'ワカクサコーン': '🌽', 'めざましコーヒー': '☕', 'あじわいキノコ': '🍄', 'リラックスカカオ': '🍫',
  'ふといながねぎ': '🥬', 'おいしいシッポ': '🍖', 'ずっしりカボチャ': '🎃', 'つやつやアボカド': '🥑', 'ひとくちナッツ': '🥜'
};
export const ingIcon = (n: string) => ING_ICON[n] || '🍽️';

// きのみ → タイプと色
export const BERRY_TYPE: Record<string, [string, string]> = {
  'キーのみ': ['ノーマル', '#a8a77a'], 'ヒメリのみ': ['ほのお', '#ee8130'], 'オレンのみ': ['みず', '#6390f0'], 'ドリのみ': ['くさ', '#7ac74c'],
  'ウブのみ': ['でんき', '#e5c100'], 'チーゴのみ': ['こおり', '#7ec8c8'], 'クラボのみ': ['かくとう', '#c22e28'], 'カゴのみ': ['どく', '#a33ea1'],
  'フィラのみ': ['じめん', '#d0a050'], 'シーヤのみ': ['ひこう', '#a98ff3'], 'マゴのみ': ['エスパー', '#f95587'], 'ラムのみ': ['むし', '#a6b91a'],
  'オボンのみ': ['いわ', '#b6a136'], 'ブリーのみ': ['ゴースト', '#735797'], 'ヤチェのみ': ['ドラゴン', '#6f35fc'], 'ウイのみ': ['あく', '#705746'],
  'ベリブのみ': ['はがね', '#8f8fad'], 'モモンのみ': ['フェアリー', '#d685ad']
};

export function BerryIcon({ name, size = 18 }: { name: string; size?: number }) {
  const c = (BERRY_TYPE[name] || ['', '#9aa5b1'])[1];
  return (
    <svg className="berry-ic" width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={`${name}（${(BERRY_TYPE[name] || ['?'])[0]}タイプ）`}>
      <title>{`${name}（${(BERRY_TYPE[name] || ['?'])[0]}タイプ）`}</title>
      <path d="M12 6c1-3 4-4 6-3-1 2-3 3-6 3z" fill="#5aa469" />
      <circle cx="12" cy="14" r="8" fill={c} />
      <circle cx="9" cy="11" r="2.2" fill="#fff" opacity=".45" />
    </svg>
  );
}

// 得意ごとの形（きのみ＝丸、食材＝角丸の四角、スキル＝六角形、オール＝八角形）
const SHAPE: Record<string, (r: number) => ReactElement> = {
  berry: r => <circle cx="28" cy="28" r={r} />,
  ingredient: r => <rect x={28 - r} y={28 - r} width={r * 2} height={r * 2} rx={r * 0.36} />,
  skill: r => <polygon points={hexPts(r, 6, -Math.PI / 2)} />,
  all: r => <polygon points={hexPts(r, 8, Math.PI / 8)} />
};
function hexPts(r: number, n: number, a0: number) {
  return Array.from({ length: n }, (_, i) => { const t = a0 + i * Math.PI * 2 / n; return `${(28 + r * Math.cos(t)).toFixed(1)},${(28 + r * Math.sin(t)).toFixed(1)}`; }).join(' ');
}
const VARIANT = [['ハロウィン', 'ハ'], ['ホリデー', 'ホ'], ['キャプテン', 'キ'], ['アローラ', 'ア'], ['パルデア', 'パ'], ['ヒスイ', 'ヒ']];

// ポケモンのアイコン：形＝得意、外側の輪＝きのみのタイプの色、中の字＝名前の頭文字、右上＝特別なすがた
export interface AvatarPoke { name: string; type: Specialty | string; ev?: { berry: string } | null }
export function PokeAvatar({ p, size = 40 }: { p: AvatarPoke | null | undefined; size?: number }) {
  if (!p) return null;
  const col = TYPE_COLOR[p.type] || '#5b6cff';
  const ring = p.ev ? (BERRY_TYPE[p.ev.berry] || ['', '#9aa5b1'])[1] : '#9aa5b1';
  const v = VARIANT.find(([w]) => p.name.startsWith(w));
  const ch = (v ? p.name.slice(v[0].length) : p.name).charAt(0);
  const shape = SHAPE[p.type] || SHAPE.berry;
  return (
    <svg className="avatar" width={size} height={size} viewBox="0 0 56 56" role="img" aria-label={`${p.name}（${({ berry: 'きのみ', ingredient: '食材', skill: 'スキル', all: 'オール' } as Record<string, string>)[p.type] || ''}得意${p.ev ? '・' + p.ev.berry : ''}）`}>
      <g fill={ring}>{shape(27)}</g>
      <g fill="#fff">{shape(22.5)}</g>
      <g fill={col}>{shape(20.5)}</g>
      <text x="28" y="36.5" textAnchor="middle" fontSize="23" fontWeight="900" fill="#fff">{ch}</text>
      {v && <g><circle cx="46" cy="10" r="9" fill="#1d2440" stroke="#fff" strokeWidth="2" /><text x="46" y="14" textAnchor="middle" fontSize="11" fontWeight="900" fill="#fff">{v[1]}</text></g>}
    </svg>
  );
}

// アイコンの見かた
export function IconLegend() {
  const demo = (t: string): AvatarPoke => ({ name: ' ', type: t, ev: { berry: '' } });
  return (
    <div className="icon-legend">
      {[['berry', 'きのみ得意'], ['ingredient', '食材得意'], ['skill', 'スキル得意'], ['all', 'オール得意']].map(([t, l]) => (
        <span key={t}><PokeAvatar p={demo(t)} size={22} />{l}</span>
      ))}
      <span className="muted">外側の輪の色＝きのみのタイプ／右上の字＝ハロウィン・ホリデーなど特別なすがた</span>
    </div>
  );
}

// 公式のポケモンずかんへのリンク（絵や説明は公式で見てもらう）
export function OfficialLink({ name, small }: { name: string; small?: boolean }) {
  const n = dexNo(name);
  if (!n) return null;
  return (
    <a className={`official ${small ? 'sm' : ''}`} href={officialZukanUrl(n)} target="_blank" rel="noopener noreferrer" title={`${name}をポケモン公式の「ポケモンずかん」で見る（新しいタブ）`}>
      公式ずかん No.{String(n).padStart(4, '0')} ↗
    </a>
  );
}

export function SubDot({ rank }: { rank?: string }) {
  return <span className={`dot ${rank || ''}`} aria-hidden="true" />;
}
