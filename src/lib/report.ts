// 週のふり返り画像（1080×1350）。直近7日の判定・ベスト・チームの予測・週の記録を1枚にまとめる
import { M } from './master.ts';
import { RANK_COLOR } from './engine.ts';
import { scoreOf } from './insights.ts';
import type { SavedRecord } from './types.ts';
import type { TeamResult } from './extras.ts';
import type { WeekLog } from './store.ts';

interface Forecast { total: number; idx: number; next?: number }
export function weeklyReport(o: { records: SavedRecord[]; F: Forecast | null; R: TeamResult; weeks: WeekLog[]; hasTeam: boolean }): string {
  const W = 1080, H = 1350, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const font = (w: number, s: number) => `${w} ${s}px "Hiragino Sans", "Noto Sans JP", sans-serif`;
  const rr = (x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const now = Date.now(), since = now - 7 * 864e5;
  const week = o.records.filter(r => (r.ts || 0) >= since);
  const sMin = M.ranks.find(r => r.rank === 'S')?.min ?? 70;
  // その週にベストを更新した個体
  const newBest = week.filter(r => !o.records.some(x => x.pokemon === r.pokemon && x.id !== r.id && (x.ts || 0) < (r.ts || 0) && scoreOf(x) >= scoreOf(r)));
  const top = week.slice().sort((a, b) => scoreOf(b) - scoreOf(a)).slice(0, 3);
  const d = (t: number) => { const x = new Date(t); return `${x.getMonth() + 1}/${x.getDate()}`; };

  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#5b6cff'); grad.addColorStop(1, '#3f48b8');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff'; g.textAlign = 'left';
  g.font = font(700, 34); g.fillText('ポケスリ個体値チェッカー', 70, 100);
  g.font = font(900, 64); g.fillText('今週のふり返り', 70, 180);
  g.font = font(500, 32); g.globalAlpha = .85; g.fillText(`${d(since)} 〜 ${d(now)}`, 70, 230); g.globalAlpha = 1;

  // 数字4つ
  const tiles: [string, string][] = [['判定して保存', `${week.length}匹`], ['Sランク以上', `${week.filter(r => scoreOf(r) >= sMin).length}匹`], ['ベスト更新', `${newBest.length}回`], ['手持ち', `${o.records.length}匹`]];
  tiles.forEach(([k, v], i) => {
    const x = 70 + (i % 2) * 475, y = 280 + Math.floor(i / 2) * 170;
    g.fillStyle = 'rgba(255,255,255,.14)'; rr(x, y, 445, 145, 28); g.fill();
    g.fillStyle = '#fff'; g.font = font(700, 28); g.globalAlpha = .85; g.fillText(k, x + 32, y + 52); g.globalAlpha = 1;
    g.font = font(900, 62); g.fillText(v, x + 32, y + 120);
  });

  // 今週のベスト3
  g.fillStyle = '#fff'; rr(70, 640, W - 140, 330, 32); g.fill();
  g.fillStyle = '#1d2440'; g.font = font(800, 34); g.fillText('今週判定したベスト', 110, 705);
  if (!top.length) { g.font = font(500, 30); g.fillStyle = '#5d6685'; g.fillText('この7日に保存した個体はありません', 110, 790); }
  top.forEach((r, i) => {
    const y = 775 + i * 70;
    g.fillStyle = RANK_COLOR[r.rank] || '#1d2440'; g.font = font(900, 46); g.fillText(r.rank, 110, y + 14);
    g.fillStyle = '#1d2440'; g.font = font(800, 36); g.fillText(r.pokemon, 220, y + 10);
    g.textAlign = 'right'; g.font = font(900, 38); g.fillText(`${scoreOf(r)}点`, W - 110, y + 12); g.textAlign = 'left';
  });

  // チームと週の記録
  g.fillStyle = 'rgba(255,255,255,.14)'; rr(70, 1000, W - 140, 250, 32); g.fill();
  g.fillStyle = '#fff'; g.font = font(800, 32); g.fillText('チーム', 110, 1060);
  const rn = M.extra.rankNames;
  if (o.hasTeam && o.F) {
    g.font = font(500, 28); g.globalAlpha = .9; g.fillText(o.R.isl.name + '・1週間の予測', 110, 1110); g.globalAlpha = 1;
    g.font = font(900, 56); g.fillText(`${Math.round(o.F.total).toLocaleString()}　${rn[o.F.idx]}`, 110, 1180);
    const names = o.R.res.filter(Boolean).map(m => m!.p.name).join('・');
    g.font = font(500, 24); g.globalAlpha = .85; g.fillText(names.length > 34 ? names.slice(0, 33) + '…' : names, 110, 1222); g.globalAlpha = 1;
  } else { g.font = font(500, 28); g.fillText('チームが未設定です', 110, 1120); }
  const last = o.weeks[o.weeks.length - 1];
  if (last) {
    g.textAlign = 'right'; g.font = font(500, 26); g.globalAlpha = .9; g.fillText(`記録 ${last.date.slice(5).replace('-', '/')}の週`, W - 110, 1110); g.globalAlpha = 1;
    g.font = font(900, 44); g.fillText(Math.round(last.energy).toLocaleString(), W - 110, 1170); g.textAlign = 'left';
  }
  g.textAlign = 'right'; g.font = font(500, 22); g.globalAlpha = .7; g.fillText('yosukeohashi.github.io/pokesleep-checker', W - 70, H - 40); g.globalAlpha = 1;
  return cv.toDataURL('image/png');
}
