// 英語表示（メニュー・ホーム・ポケモン名）。訳がない文は日本語のまま出す
import { useStore } from './store.ts';
import en from '../data/en.json';

const EN_NAMES = en as Record<string, string>;
const DICT: Record<string, string> = {
  'ホーム': 'Home', '個体値': 'Checker', '図鑑': 'Pokédex', 'チーム': 'Team', '料理': 'Cooking', '育成': 'Growth', '手持ち': 'Box', 'アイテム': 'Items', 'リサーチ': 'Research', 'フィールド': 'Field', '辞典': 'Guide', '設定': 'Settings', 'その他': 'More',
  'さがす': 'Search', 'ポケスリ個体値チェッカー': 'Pokémon Sleep IV Checker',
  '厳選の記録': 'Hunt history', '手持ちのまとめ': 'Box summary', '図鑑のうめ具合': 'Pokédex progress', 'チームの成果': 'Team output', 'カビゴン評価の目標': 'Snorlax rank goal',
  '目標': 'Goals', '育成の次の一手': 'Next growth step', 'アイテムの使い先': 'Best item use', '進化させたときの伸び': 'Evolution gains', '今週のフィールド向け': 'Best for this week',
  '狙うべきポケモン': 'Pokémon to catch', '週の記録': 'Weekly log', '実績': 'Achievements', '手持ちの年表': 'Timeline', '新しく増えたポケモン': 'New Pokémon', '最近の判定': 'Recent checks',
  '保存した個体': 'Saved', 'Sランク以上': 'S rank+', '平均の総合点': 'Average score', 'チームの1日': 'Team per day', '今日のひとこと': 'Today',
  '📸 週のふり返り画像': '📸 Weekly recap image', 'ホームを編集': 'Edit home', '編集を終える': 'Done', '初期の並びにもどす': 'Reset layout',
  'ようこそ': 'Welcome', '個体値を判定する': 'Check a Pokémon', 'ほかの端末と同期する': 'Sync devices', '表示する': 'Show', '隠す': 'Hide',
  '匹': '', 'エナジー': 'energy', 'チーム未設定': 'No team yet', '言語': 'Language'
};
export function useT() {
  const lang = useStore(s => s.settings.lang);
  const t = (ja: string) => lang === 'en' ? (DICT[ja] ?? ja) : ja;
  const pn = (name: string) => lang === 'en' ? (EN_NAMES[name] || name) : name;
  return { t, pn, lang };
}
