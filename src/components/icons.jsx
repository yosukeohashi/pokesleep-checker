// アイコン：公式の絵は使わず、オリジナルの図形と一般的な絵文字で表す
import { TYPE_COLOR } from './ui.jsx';

export const ING_ICON = {
  'とくせんリンゴ': '🍎', 'あったかジンジャー': '🫚', 'とくせんエッグ': '🥚', 'ほっこりポテト': '🥔', 'ピュアなオイル': '🫒',
  'モーモーミルク': '🥛', 'マメミート': '🌭', 'あまいミツ': '🍯', 'げきからハーブ': '🌿', 'あんみんトマト': '🍅',
  'ワカクサ大豆': '🫘', 'ワカクサコーン': '🌽', 'めざましコーヒー': '☕', 'あじわいキノコ': '🍄', 'リラックスカカオ': '🍫',
  'ふといながねぎ': '🥬', 'おいしいシッポ': '🍖', 'ずっしりカボチャ': '🎃', 'つやつやアボカド': '🥑', 'ひとくちナッツ': '🥜'
};
export const ingIcon = n => ING_ICON[n] || '🍽️';

// きのみ → タイプと色
export const BERRY_TYPE = {
  'キーのみ': ['ノーマル', '#a8a77a'], 'ヒメリのみ': ['ほのお', '#ee8130'], 'オレンのみ': ['みず', '#6390f0'], 'ドリのみ': ['くさ', '#7ac74c'],
  'ウブのみ': ['でんき', '#e5c100'], 'チーゴのみ': ['こおり', '#7ec8c8'], 'クラボのみ': ['かくとう', '#c22e28'], 'カゴのみ': ['どく', '#a33ea1'],
  'フィラのみ': ['じめん', '#d0a050'], 'シーヤのみ': ['ひこう', '#a98ff3'], 'マゴのみ': ['エスパー', '#f95587'], 'ラムのみ': ['むし', '#a6b91a'],
  'オボンのみ': ['いわ', '#b6a136'], 'ブリーのみ': ['ゴースト', '#735797'], 'ヤチェのみ': ['ドラゴン', '#6f35fc'], 'ウイのみ': ['あく', '#705746'],
  'ベリブのみ': ['はがね', '#8f8fad'], 'モモンのみ': ['フェアリー', '#d685ad']
};

export function BerryIcon({ name, size = 18 }) {
  const c = (BERRY_TYPE[name] || ['', '#9aa5b1'])[1];
  return (
    <svg className="berry-ic" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 6c1-3 4-4 6-3-1 2-3 3-6 3z" fill="#5aa469" />
      <circle cx="12" cy="14" r="8" fill={c} />
      <circle cx="9" cy="11" r="2.2" fill="#fff" opacity=".45" />
    </svg>
  );
}

export function PokeAvatar({ p, size = 40 }) {
  if (!p) return null;
  const col = TYPE_COLOR[p.type] || '#5b6cff';
  const ch = p.name.replace(/^(ハロウィン|ホリデー|キャプテン|アローラ|パルデア|ヒスイ)/, '').charAt(0);
  return (
    <svg className="avatar" width={size} height={size} viewBox="0 0 56 56" aria-hidden="true">
      <circle cx="28" cy="28" r="27" fill={col} />
      <circle cx="28" cy="28" r="21" fill="#fff" opacity=".18" />
      <text x="28" y="37" textAnchor="middle" fontSize="26" fontWeight="900" fill="#fff">{ch}</text>
    </svg>
  );
}

export function SubDot({ rank }) {
  return <span className={`dot ${rank || ''}`} aria-hidden="true" />;
}
