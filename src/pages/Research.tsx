// 睡眠リサーチの記録：毎朝出会ったポケモン・フィールド・ランクを残し、どこで出やすいかを数える
import { useMemo, useState } from 'react';
import { M, toKatakana } from '../lib/master.ts';
import { nf } from '../lib/engine.ts';
import { useStore, addResearch, deleteResearch, toast } from '../lib/store.ts';
import { Card, Note, Empty, Btn, Field, Chip } from '../components/ui.tsx';
import { PokeAvatar } from '../components/icons.tsx';
import { encounterStats, owns } from '../lib/fieldrec.ts';
import { FieldRecCard } from '../components/FieldRec.tsx';

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export default function Research() {
  const logs = useStore(s => s.research);
  const records = useStore(s => s.records);
  return (
    <div className="page-grid">
      <AddLog />
      <FieldRecCard />
      {logs.length > 0 && <Stats />}
      <Card title="記録" sub={`${logs.length}回`}>
        {!logs.length ? <Empty>朝のリサーチのあとに、出会ったポケモンを記録してください。</Empty> : (
          <div className="rs-list">
            {logs.slice(0, 60).map(l => (
              <div className="rs-row" key={l.id}>
                <div className="rs-h"><b>{l.date}</b><span>{M.extra.islands[l.field]?.name}</span>{l.rank && <span className="rs-rank">{l.rank}</span>}<button type="button" className="link-btn" onClick={() => deleteResearch(l.id)} aria-label={`${l.date}の記録を消す`}>消す</button></div>
                <div className="rs-mons">{l.mons.map((n, i) => { const p = M.pokemon.find(x => x.name === n); return <span key={i} className={owns(records, n) ? '' : 'new'}>{p && <PokeAvatar p={p} size={20} />}{n}</span>; })}</div>
                {l.note && <small className="muted">{l.note}</small>}
              </div>
            ))}
          </div>
        )}
        <p className="cap">記録は同期をオンにしていれば、ほかの端末にも届きます。色つきの名前は、まだ持っていないポケモンです。</p>
      </Card>
    </div>
  );
}

function AddLog() {
  const team = useStore(s => s.team);
  const last = useStore(s => s.research[0]);
  const [date, setDate] = useState(''); // 空なら記録するときの今日
  const [field, setField] = useState<number>(last ? last.field : team.field);
  const [rank, setRank] = useState(last ? last.rank : '');
  const [mons, setMons] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [note, setNote] = useState('');
  const kq = toKatakana(q.trim());
  const hits = kq ? M.pokemon.filter(p => p.name.includes(kq)).slice(0, 8) : [];
  const add = (n: string) => { setMons(mons.concat([n])); setQ(''); };
  const save = () => {
    addResearch({ date: date || today(), field, rank, mons, note: note.trim() || undefined });
    setMons([]); setNote('');
    toast(`${mons.length}匹の出会いを記録しました`);
  };
  return (
    <Card title="きょうのリサーチを記録" sub="出会ったポケモン">
      <div className="rs-form">
        <Field label="日付"><input type="date" value={date || today()} max={today()} onChange={e => setDate(e.target.value)} /></Field>
        <Field label="フィールド"><select value={field} onChange={e => setField(Number(e.target.value))}>{M.extra.islands.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}</select></Field>
        <Field label="ランク（任意）"><select value={rank} onChange={e => setRank(e.target.value)}><option value="">—</option>{M.extra.rankNames.map(r => <option key={r}>{r}</option>)}</select></Field>
      </div>
      <Field label="出会ったポケモン（同じポケモンに2回会ったら2回入れる）">
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="名前で探す（例：ぴか）" aria-label="出会ったポケモンを名前で探す"
          onKeyDown={e => { if (e.key === 'Enter' && hits.length) { e.preventDefault(); add(hits[0].name); } }} />
      </Field>
      {hits.length > 0 && <div className="chip-row">{hits.map(p => <Chip key={p.name} onClick={() => add(p.name)}><PokeAvatar p={p} size={18} />{p.name}</Chip>)}</div>}
      {mons.length > 0 && <div className="chip-row rs-picked">{mons.map((n, i) => <Chip key={i} on onClick={() => setMons(mons.filter((_, j) => j !== i))}>{n} ✕</Chip>)}</div>}
      <Field label="メモ（任意）"><input value={note} onChange={e => setNote(e.target.value)} placeholder="例：色違い・イベント中" /></Field>
      <Btn kind="primary" disabled={!mons.length} onClick={save}>記録する</Btn>
      {!mons.length && <p className="cap">出会ったポケモンを1匹以上入れると記録できます。</p>}
    </Card>
  );
}

function Stats() {
  const logs = useStore(s => s.research);
  const records = useStore(s => s.records);
  const count = useMemo(() => {
    const c: Record<string, number> = {};
    logs.forEach(l => l.mons.forEach(n => { c[n] = (c[n] || 0) + 1; }));
    return Object.entries(c).sort((a, b) => b[1] - a[1]);
  }, [logs]);
  const [pick, setPick] = useState('');
  const target = pick || (count[0] ? count[0][0] : '');
  const st = useMemo(() => target ? encounterStats(logs, target) : [], [logs, target]);
  return (
    <Card title="出会いやすさ" sub={`${logs.length}回の記録から`}>
      <div className="rs-top">
        {count.slice(0, 12).map(([n, k]) => { const p = M.pokemon.find(x => x.name === n); return (
          <button type="button" key={n} className={`rs-mon ${target === n ? 'on' : ''} ${owns(records, n) ? '' : 'new'}`} onClick={() => setPick(n)}>{p && <PokeAvatar p={p} size={24} />}<span>{n}</span><b>{k}</b></button>
        ); })}
      </div>
      {target && <>
        <h3 className="sec-title"><span>{target}：フィールドごと</span></h3>
        <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl">
          <thead><tr><th>フィールド</th><th>記録</th><th>出会った</th><th>1回あたり</th><th>出会うまで</th></tr></thead>
          <tbody>{st.slice().sort((a, b) => b.rate - a.rate).map(x => <tr key={x.i}><td>{x.name}</td><td className="num">{x.n}回</td><td className="num">{x.hit}匹</td><td className="num">{x.rate ? (Math.round(x.rate * 100) / 100) : 0}匹</td><td className="num">{x.rate ? `約${nf(Math.max(1, Math.ceil(1 / x.rate)))}回` : '—'}</td></tr>)}</tbody>
        </table></div>
        <p className="cap">「出会うまで」は、これまでの記録の割合から出した目安です。記録が少ないうちはぶれます（各フィールド10回以上で目安になります）。</p>
      </>}
    </Card>
  );
}

export { FieldRecCard };
