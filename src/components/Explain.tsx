// 計算の根拠：期待値がどの数字のかけ算でできているかを、上から順に見せる
import { nf, nf1 } from '../lib/engine.ts';
import type { EvResult } from '../lib/types.ts';

const pct = (p: number) => (Math.round(p * 1000) / 10) + '%';
const sec = (s: number) => { const m = Math.floor(s / 60), r = s % 60; return m ? `${m}分${r ? r + '秒' : ''}` : `${r}秒`; };

export default function Explain({ e, level, open }: { e: EvResult; level?: number; open?: boolean }) {
  const helps = e.helpsDay + e.helpsNight;
  const rows: [string, string, string][] = [
    ['おてつだい時間', sec(e.freq), `元の時間に、性格・おてつだいスピード・レベル${level ? `（Lv${level}）` : ''}の短縮をかけた値`],
    ['1日のおてつだい回数', `${nf1(helps)}回`, `起きている間 ${nf1(e.helpsDay)}回 ＋ 寝ている間 ${nf1(e.helpsNight)}回（げんき${Math.round(e.R)}%から計算）`],
    ['最大所持数', `${nf1(e.carry)}個`, `寝ている間に${nf1(e.nFull)}回で満タン${e.nightSneak > 0.05 ? `。あふれた${nf1(e.nightSneak)}回はきのみだけになる` : ''}`],
    ['食材確率', pct(e.ingP), '元の確率 × 性格 × 食材確率アップ'],
    ['きのみ', `${nf1(e.berries)}個 × ${nf(e.bp)}`, `1回に${e.perBerry}個・1個${nf(e.bp)}エナジー（レベルで増える）→ ${nf(e.berryE)}エナジー`],
    ['食材', `${nf1(e.ingCount)}個`, `回数 × 食材確率 × 1回の個数 → ${nf(e.ingE)}エナジー相当`],
    ['スキル確率', pct(e.skillP), '元の確率 × 性格 × スキル確率アップ（何回も外れると必ず出るしくみ込み）'],
    ['スキル', `${nf1(e.procs)}回 × Lv${e.skillLv}`, e.strPer > 0 ? `1回 ${nf(e.strPer)}エナジー → ${nf(e.skillE)}（スキル評価値 ${nf(e.skillRP)}）` : `エナジーでは表せないスキル。スキル評価値（1回${nf(e.rp)}）で ${nf(e.skillRP)}`]
  ];
  return (
    <details className="explain" open={open}>
      <summary>計算の根拠<small>この数字はどうやって出した？</small></summary>
      <ol className="ex-list">
        {rows.map(([k, v, d]) => <li key={k}><span className="ex-k">{k}</span><b>{v}</b><small>{d}</small></li>)}
      </ol>
      <div className="ex-sum">
        <span>きのみ型の値 <b>{nf(e.metric.berry)}</b><small>きのみ＋スキル</small></span>
        <span>食材型の値 <b>{nf(e.metric.ingredient)}</b><small>食材</small></span>
        <span>スキル型の値 <b>{nf(e.metric.skill)}</b><small>スキル評価値</small></span>
        <span>オールの値 <b>{nf(e.metric.all)}</b><small>きのみ＋食材＋スキル</small></span>
      </div>
      <p className="cap">式と係数は Neroli's Lab（旧SleepAPI）の公開データにもとづいています。1日あたりの期待値（平均）です。</p>
    </details>
  );
}
