// 評価基準（しくみの説明）
import { M } from '../lib/master.ts';
import { TYPES, TYPE_SHORT, STAT_KEYS, STAT_LABEL } from '../lib/engine.ts';
import { E } from '../lib/master.ts';
import { SubDot } from '../components/icons.tsx';

const head = <><th>きのみ型</th><th>食材型</th><th>スキル型</th></>;
const wCls = (v: number) => v >= M.comment.hi ? 'w-hi' : (v <= M.comment.lo ? 'w-lo' : '');

export default function Criteria() {
  const f = M.formula, EV = M.ev, R = M.simulation.rarity, C = M.comment;
  const ex = M.natureWeight.skill.skill - M.natureWeight.skill.ing;
  return (
    <details className="card criteria">
      <summary><span>評価基準</span><small>判定のしくみ・計算式・出典</small></summary>
      <h3>判定のしくみ（全体）</h3>
      <div className="formula">総合スコア ＝ 重み付け評価の理想個体比 × {M.blend.weight}<br />＋ 期待値評価の理想個体比 × {M.blend.ev}</div>
      <p>どちらの評価も「無補正の性格・サブスキルなしの個体を0%、理想個体を100%」とした割合（理想個体の何％を満たしているか）です。比べる相手（理想個体・基準の個体・上位％を出すランダムな個体）は、最終進化まで自分で進化させ、メインスキルのたねを使っていない状態で計算します。そのため、進化済みで捕まえた個体は点数が下がり、たねを使うと点数が上がります。期待値は実際の生産量にもとづく値、重み付けはサブスキルの価値を目安の点数で表した値で、両方を半分ずつ使います。一覧にないポケモン（得意を手動で選んだ場合）は重み付け評価だけで判定します。</p>
      <h3>ランク</h3>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl"><thead><tr><th>ランク</th><th>総合スコア</th><th>育成の目安</th></tr></thead><tbody>
        {M.ranks.map((r, i) => <tr key={r.rank}><td><b>{r.rank}</b></td><td>{[r.min < -1e8 ? '' : `${Math.ceil(r.min)}%以上`, i === 0 ? '' : `${Math.ceil(M.ranks[i - 1].min) - 1}%以下`].filter(Boolean).join('〜')}</td><td className="wrap">{r.label}</td></tr>)}
      </tbody></table></div>
      <p>区分は、だいふく氏の個体値チェッカーが公開している「理想個体の何％」のランク区分（SS 85%超・S 55%超・A 40%超・B 25%超・C 10%超）に合わせています。100%を超えるのは、メインスキルのたねなどで理想個体（たねなし）を上回った場合です。</p>
      <h3>期待値（1日あたり）の計算式</h3>
      <p>Neroli's Lab（旧Sleep API）の計算式と基礎データ（おてつだい時間・食材確率・スキル確率・最大所持数など）で計算します。</p>
      <div className="formula">おてつだい時間 ＝ 基本時間 × 性格 × サブスキル × レベル補正（切り捨て）<br />
        ・性格：おてつだいスピード↑×{EV.nature.speed[0]}／↓×{EV.nature.speed[1]}<br />
        ・サブスキル：1 − おてスピM {EV.sub['おてつだいスピードM']} − おてスピS {EV.sub['おてつだいスピードS']} − おてボ {EV.sub['おてつだいボーナス']}（下限{EV.speedFloor}）<br />
        ・レベル補正：1 − {EV.levelSpeed} ×（レベル − 1）</div>
      <div className="formula">食材確率 ＝ 基本 × 性格（↑×{EV.nature.ing[0]}／↓×{EV.nature.ing[1]}）×（1 ＋ 食材確率アップM {EV.sub['食材確率アップM']} ＋ S {EV.sub['食材確率アップS']}）<br />
        スキル確率 ＝ 基本 × 性格（↑×{EV.nature.skill[0]}／↓×{EV.nature.skill[1]}）×（1 ＋ スキル確率アップM {EV.sub['スキル確率アップM']} ＋ S {EV.sub['スキル確率アップS']}）<br />
        ・一定回数スキルが出ないと確定で発動する仕組み（天井）を含めて計算</div>
      <div className="formula">げんき：睡眠{EV.sleepMinutes / 60}時間で最大100回復（性格↑×{EV.nature.energy[0]}／↓×{EV.nature.energy[1]}、げんき回復ボーナス×{1 + EV.sub['げんき回復ボーナス']}）、10分に1ずつ減少<br />
        ・{EV.energyBands.slice(0, 4).map(b => `げんき${b.min}以上：おてつだい時間×${b.factor}`).join('／')}／0：×{EV.energyBands[4].factor}</div>
      <div className="formula">きのみ：1回2個（きのみ得意・オール）／1個＋きのみの数S 1個、1個のエナジーはレベルとともに増加<br />
        食材：解放済みの枠（Lv1・Lv30・Lv60）から等確率で選ばれる。エナジーは食材の基本値<br />
        夜：最大所持数（基本＋進化1回ごとに{EV.carryPerEvolution}＋最大所持数アップ）に達すると、きのみだけを拾う（こっそりおやつ）<br />
        スキル：日中は毎回発動、夜はためておける回数（スキル得意・オール2回、その他1回）まで<br />
        スキルLv ＝ 1 ＋ 進化回数 ＋ スキルレベルアップ ＋ メインスキルのたね（上限あり）</div>
      <p>メインスキルLvの前提は「{M.skillAssumes.map(m => `${m.label}：${m.desc}`).join('」「')}」から選べます。</p>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl"><thead><tr><th>型</th><th>期待値として使う値</th></tr></thead><tbody>
        <tr><td>きのみ型</td><td className="wrap">きのみエナジー ＋ スキルで得るエナジー（エナジーチャージ・きのみバーストなど）</td></tr>
        <tr><td>食材型</td><td className="wrap">食材エナジー（個数 × 食材の基本エナジー）</td></tr>
        <tr><td>スキル型</td><td className="wrap">スキル発動回数 × スキル評価値（スキルの種類が違っても比べられる値）</td></tr>
        <tr><td>オール型</td><td className="wrap">きのみエナジー ＋ 食材エナジー ＋ スキル評価値×回数</td></tr>
      </tbody></table></div>
      <p>理想個体は、判定上限のレベルで解放される枠数ぶんのサブスキルと性格の全組み合わせから、期待値が最大になるものを探します（メインスキルのたねなし）。げんきの計算は「{M.energyModes.map(m => `${m.label}：${m.desc}`).join('」「')}」から選べます。料理・フィールドの好きなきのみ・いいキャンプチケット・チームのおてつだいボーナスは含めません。</p>
      <h3>アイテムのおすすめ度</h3>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl"><thead><tr><th>アイテム</th><th>★★★</th><th>★★</th><th>入手のしやすさ</th></tr></thead><tbody>
        {(Object.keys(M.itemAdvice) as (keyof typeof M.itemAdvice)[]).map(k => { const A = M.itemAdvice[k]; return <tr key={k}><td>{A.label}</td><td>+{A.star3}%以上</td><td>+{A.star2}%以上</td><td className="wrap">{A.supply}</td></tr>; })}
      </tbody></table></div>
      <p>★1は伸びがそれより小さい場合、「使わない」は伸びがない・マイナス・使えない場合です。採用判定が「妥協」の個体は★2まで、「再厳選」の個体は★1までにしています。</p>
      <h3>重み付け評価の計算式</h3>
      <div className="formula">重み付け点 ＝ {f.base}<br />＋ サブスキル合計 × {f.subMult}<br />＋ 性格補正 × {f.natureMult}<br />＋ 食材評価</div>
      <h3>得意×型の判定</h3>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl"><thead><tr><th>得意＼型</th>{head}</tr></thead><tbody>
        {TYPES.map(sp => <tr key={sp}><td>{TYPE_SHORT[sp]}得意</td>{TYPES.map(t => <td key={t}>{E.comboLabel(t, sp)}</td>)}</tr>)}
      </tbody></table></div>
      <h3>上位％</h3>
      <p>同じポケモン・同じ型・同じ判定条件で、性格とサブスキルがランダムな個体を{EV.samples.toLocaleString()}通り作り、今の個体より総合スコアが高い個体の割合を出します（レベルごとの評価表では{EV.levelTableSamples.toLocaleString()}通り）。サブスキルの出現率は、1種類あたり金{R.gold}%・青{R.blue}%・白{R.white}%として計算しています（推定値。公式発表ではありません）。</p>
      <h3>プレイスタイル別の採用判定</h3>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl"><thead><tr><th>スタイル</th><th>採用推奨</th><th>妥協</th><th>再厳選</th></tr></thead><tbody>
        {M.playStyles.map(p => <tr key={p.key}><td>{p.label}</td><td>上位{p.adopt}%以内</td><td>上位{p.compromise}%以内</td><td>それ以外</td></tr>)}
      </tbody></table></div>
      <h3>性格補正</h3>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl"><thead><tr><th>項目</th>{head}</tr></thead><tbody>
        {STAT_KEYS.map(k => <tr key={k}><td>{STAT_LABEL[k]}</td>{TYPES.map(t => <td key={t}>{M.natureWeight[t][k]}</td>)}</tr>)}
      </tbody></table></div>
      <p>例：スキル型で「しんちょう」（スキル↑・食材↓）なら {M.natureWeight.skill.skill} － {M.natureWeight.skill.ing} ＝ {ex}、スコアへの影響は {ex * f.natureMult}点。</p>
      <h3>サブスキルの重み</h3>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl"><thead><tr><th>サブスキル</th>{head}</tr></thead><tbody>
        {M.subskills.map(s => <tr key={s.name}><td><SubDot rank={s.rank} />{s.name}{s.tag ? ' ※' : ''}</td>{s.w.map((v, i) => <td key={i} className={wCls(v)}>{v}</td>)}</tr>)}
      </tbody></table></div>
      <p>※はメインスキル補正の対象です。解放レベルの倍率：{M.levels.map(l => `Lv${l.lv}×${l.mult}`).join('・')}</p>
      <h3>メインスキル補正</h3>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl"><thead><tr><th>分類</th><th>確率系</th><th>レベル系</th><th>考え方</th></tr></thead><tbody>
        {Object.keys(M.skillCats).map(k => { const c = M.skillCats[k]; return <tr key={k}><td>{c.label}</td><td>×{c.rate}</td><td>×{c.level}</td><td className="wrap">{c.note}</td></tr>; })}
      </tbody></table></div>
      <h3>食材評価</h3>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl"><thead><tr><th>評価</th><th>条件</th>{head}</tr></thead><tbody>
        {M.ingredientEval.map(e => <tr key={e.label}><td>{e.label}</td><td className="wrap">{e.rule}</td>{e.w.map((v, i) => <td key={i}>{v > 0 ? '+' + v : v}</td>)}</tr>)}
      </tbody></table></div>
      <h3>コメントの出し方</h3>
      <p>◎ 性格補正が+{C.natureGood}以上／その型の重みが{C.hi}以上のサブスキル／金サブスキル2個以上／食材が当たり</p>
      <p>△ 性格補正が{C.natureBad}以下／重み{C.hi}以上のサブスキルがない／Lv10・Lv25に重み{C.lo}以下のサブスキル／食材がハズレ</p>
      <h3>出典</h3>
      <ul className="src">{M.sources.map(x => <li key={x.url}><a href={x.url} target="_blank" rel="noopener noreferrer">{x.label}</a>：{x.note}</li>)}</ul>
      <p className="muted">※重み付け評価の重みと、総合スコアの配分・おすすめ度の基準は独自の目安です。gas/コード.gs の getMaster() を書きかえて「npm run data」を実行すると、判定とこの表の両方に反映されます。</p>
    </details>
  );
}
