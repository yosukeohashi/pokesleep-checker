// 辞典（メインスキル・サブスキル・性格・用語）
import { useState } from 'react';
import { M, E, XT, evPokemon } from '../lib/master.ts';
import { TYPES, TYPE_LABEL, STAT_KEYS, STAT_LABEL, STAT_SHORT, nf } from '../lib/engine.ts';
import { Card, Seg, Note } from '../components/ui.tsx';
import { SubDot } from '../components/icons.tsx';
import type { Ctx, Pokemon, SkillData, StatKey } from '../lib/types.ts';

const SUB_DESC: Record<string, string> = {
  'きのみの数S': '1回のおてつだいで持ってくるきのみが1個増える',
  'おてつだいボーナス': 'チーム全員のおてつだい時間を5％短くする（複数あると重なる）',
  'スキルレベルアップM': 'メインスキルのレベルを2上げる',
  'スキルレベルアップS': 'メインスキルのレベルを1上げる',
  '睡眠EXPボーナス': 'チーム全員が睡眠で得るEXPが14％増える',
  'げんき回復ボーナス': '睡眠でのげんき回復量が14％増える',
  'ゆめのかけらボーナス': '睡眠リサーチで得るゆめのかけらが6％増える',
  'リサーチEXPボーナス': '睡眠リサーチで得るリサーチEXPが6％増える',
  'おてつだいスピードM': 'おてつだい時間を14％短くする',
  'おてつだいスピードS': 'おてつだい時間を7％短くする',
  '食材確率アップM': '食材を持ってくる確率を36％上げる（倍率）',
  '食材確率アップS': '食材を持ってくる確率を18％上げる（倍率）',
  'スキル確率アップM': 'メインスキルの発動確率を36％上げる（倍率）',
  'スキル確率アップS': 'メインスキルの発動確率を18％上げる（倍率）',
  '最大所持数アップL': '最大所持数を18増やす',
  '最大所持数アップM': '最大所持数を12増やす',
  '最大所持数アップS': '最大所持数を6増やす'
};
const RK = { gold: '金', blue: '青', white: '白' };

export default function Dict() {
  const [tab, setTab] = useState('skill');
  return (
    <Card title="辞典" wide>
      <Seg value={tab} onChange={setTab} options={[['skill', 'メインスキル'], ['sub', 'サブスキル'], ['nature', '性格'], ['word', '用語集']]} />
      {tab === 'skill' && <Skills />}
      {tab === 'sub' && <>
        <Note>解放レベル：{M.levels.map(l => 'Lv' + l.lv).join('・')}。重みは個体値チェッカーの評価（きのみ型／食材型／スキル型）。</Note>
        <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl">
          <thead><tr><th>サブスキル</th><th>効果</th><th>重み</th></tr></thead>
          <tbody>{M.subskills.map(s => <tr key={s.name}><td><SubDot rank={s.rank} />{s.name}<br /><small className="muted">{RK[s.rank]}{M.subSeedUpgrade[s.name] && `・たねで→${M.subSeedUpgrade[s.name]}`}</small></td><td className="wrap small">{SUB_DESC[s.name] || ''}</td><td>{s.w.join('/')}</td></tr>)}</tbody>
        </table></div>
      </>}
      {tab === 'nature' && <Natures />}
      {tab === 'word' && <dl className="gloss">{M.extra.glossary.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
    </Card>
  );
}

function Skills() {
  const groups: Record<string, { sk: SkillData; list: Pokemon[] }> = {};
  evPokemon().forEach(p => { (groups[p.skill] = groups[p.skill] || { sk: p.ev.sk, list: [] }).list.push(p); });
  return (
    <>
      <Note>「評価値」はスキル1回の効果をエナジーに換算した目安（Neroli's Lab）。エナジー系は獲得エナジーも表示します。</Note>
      <div className="list grid">
        {Object.keys(groups).sort((a, b) => a.localeCompare(b, 'ja')).map(name => {
          const { sk, list } = groups[name];
          const finals = list.filter(XT.isFinal);
          return (
            <div className="item-card" key={name}>
              <div className="hd"><span className="nm">{name}</span><span className="sub">最大Lv{sk.max}・{finals.length}匹</span></div>
              <details><summary>レベルごとの効果と持っているポケモン</summary>
                <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl small">
                  <tbody>
                    <tr><th>Lv</th>{sk.rp.map((_, i) => <th key={i}>{i + 1}</th>)}</tr>
                    <tr><td>評価値</td>{sk.rp.map((v, i) => <td key={i}>{nf(v)}</td>)}</tr>
                    {sk.str && <tr><td>エナジー</td>{sk.str.map((v, i) => <td key={i}>{nf(v)}</td>)}</tr>}
                    {sk.berry && <tr><td>きのみ数</td>{sk.berry.map((v, i) => <td key={i}>{v}</td>)}</tr>}
                  </tbody>
                </table></div>
                <div className="sub">{finals.map(p => p.name).join('・')}</div>
              </details>
            </div>
          );
        })}
      </div>
    </>
  );
}

function Natures() {
  const N = M.ev.nature;
  const eff: Record<StatKey, string> = { speed: `おてつだい時間×${N.speed[0]}／×${N.speed[1]}`, ing: `食材確率×${N.ing[0]}／×${N.ing[1]}`, skill: `スキル確率×${N.skill[0]}／×${N.skill[1]}`, energy: `げんき回復×${N.energy[0]}／×${N.energy[1]}`, exp: 'アメのEXP 約×1.18／×0.82' };
  const ctx = { opts: { side: true, exp: true } } as unknown as Ctx;
  const best = (t: (typeof TYPES)[number]) => M.natures.filter(n => n.up && E.natureScore(ctx, n, t) >= M.comment.natureGood).map(n => n.name);
  return (
    <>
      <Note>上がる能力（↑）と下がる能力（↓）の倍率：{STAT_KEYS.map(k => <span key={k}><br />{STAT_LABEL[k]}：{eff[k]}</span>)}</Note>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl">
        <thead><tr><th>性格</th><th>↑</th><th>↓</th></tr></thead>
        <tbody>{M.natures.map(n => <tr key={n.name}><td>{n.name}</td><td className="up">{n.up ? STAT_SHORT[n.up] : '－'}</td><td className="down">{n.down ? STAT_SHORT[n.down] : '－'}</td></tr>)}</tbody>
      </table></div>
      <h3 className="sec-title"><span>型ごとの相性が良い性格</span></h3>
      {TYPES.map(t => <Note key={t}><b>{TYPE_LABEL[t]}</b>：{best(t).join('・')}</Note>)}
    </>
  );
}
