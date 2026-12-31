// 今週のフィールドのおすすめ（ホーム・リサーチ・フィールドのページで使う）
import { useMemo } from 'react';
import { nf } from '../lib/engine.ts';
import { useStore, toast, update } from '../lib/store.ts';
import { Card, Empty, Btn } from './ui.tsx';
import { fieldScores, pickField } from '../lib/fieldrec.ts';

export function FieldRecCard({ home }: { home?: boolean }) {
  const team = useStore(s => s.team);
  const records = useStore(s => s.records);
  const research = useStore(s => s.research);
  const cook = useStore(s => s.cook);
  const settings = useStore(s => s.settings);
  const list = useMemo(() => fieldScores({ team, records, research, cook, settings }), [team, records, research, cook, settings]);
  const pk = pickField(list);
  const body = !pk ? <Empty>チームを組むと、今週どのフィールドで寝るとよいかを出します。</Empty> : <>
    <div className="frec-best">
      <span className="frec-lbl">今週のおすすめ</span>
      <b>{pk.best.name}</b>
      <span className="frec-sub">予測 {nf(pk.best.total)}・<span className="rs-rank">{pk.best.rank}</span></span>
      <ul>{pk.why.map(w => <li key={w}>{w}</li>)}</ul>
      {pk.best.i !== team.field && <Btn small kind="soft" onClick={() => { update('team', { field: pk.best.i, upd: Date.now() }); toast(`チームのフィールドを${pk.best.name}にしました`); }}>チームのフィールドをここにする</Btn>}
    </div>
    {!home && <div className="frec-list">
      {list.slice().sort((a, b) => b.total - a.total).map(x => (
        <div key={x.i} className={x.i === pk.best.i ? 'on' : ''}>
          <span>{x.name}</span><span className="rs-rank">{x.rank}</span><b>{nf(x.total)}{x.i !== pk.best.i && <em> {Math.round((x.total / pk.best.total - 1) * 100)}%</em>}</b>
          {x.newMons.length > 0 && <small>未所持に出会った：{x.newMons.length}種</small>}
        </div>
      ))}
    </div>}
    {pk.best.note && <p className="cap">{pk.best.note}</p>}
    {!home && <p className="cap">同じ数字が並ぶフィールドは、チームのポケモンの好きなきのみがどれも合わないところです（そのぶんの上乗せがないため同じになります）。</p>}
  </>;
  if (home) return body;
  return <Card title="今週のフィールドのおすすめ" sub="今のチームの予測とリサーチの記録から">{body}<p className="cap">予測は「チーム」のページの1週間の予測と同じ計算（料理の設定・イベントも反映）です。</p></Card>;
}
