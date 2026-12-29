// 手持ちポケモン（保存した個体の管理・2体比較・バックアップ）
import { useMemo, useRef, useState } from 'react';
import { M, E, XT, toKatakana } from '../lib/master.ts';
import { RANK_COLOR, fmtTop, fmtTime, nf, nf1 } from '../lib/engine.ts';
import { useStore, update, updateRecord, deleteRecords, setState, addToTeam, openGrow, importRecords, toast } from '../lib/store.ts';
import { recordsToCsv, storageAvailable } from '../lib/storage.ts';
import { Card, Seg, Check, Note, Empty, Badge, NumInput, Btn, SecTitle, copyText, RankBadge } from '../components/ui.tsx';
import { PokeAvatar, OfficialLink } from '../components/icons.tsx';
import { scoreOf } from './SavedList.tsx';
import { loadRecordToChecker } from './Checker.tsx';
import type { BoxState } from '../lib/store.ts';
import type { MemberResult } from '../lib/extras.ts';
import type { SavedRecord } from '../lib/types.ts';

export default function Box() {
  const records = useStore(s => s.records);
  const B = useStore(s => s.box);
  const st = M.extra.recordStatus;
  const [askOld, setAskOld] = useState(false);
  const old = records.filter(XT.isOld);
  const q = toKatakana(B.q || '');
  const num = (v: number | '') => Number(v === '' ? NaN : v);
  const list = records.filter(r => (!B.status || (r.status || '候補') === B.status) &&
    (!B.q || [r.pokemon, r.memo, (r.tags || []).join(',')].join(' ').includes(q) || [r.memo, (r.tags || []).join(',')].join(' ').includes(B.q)))
    .sort((a, b) => B.sort === 'name' ? a.pokemon.localeCompare(b.pokemon, 'ja') || scoreOf(b) - scoreOf(a)
      : B.sort === 'date' ? (b.ts || 0) - (a.ts || 0) || String(b.date).localeCompare(String(a.date))
      : B.sort === 'lv' ? (num(b.curLv) || 0) - (num(a.curLv) || 0) : scoreOf(b) - scoreOf(a));
  const rankCount: Record<string, number> = {};
  records.forEach(r => { rankCount[r.rank] = (rankCount[r.rank] || 0) + 1; });
  const setB = (patch: Partial<BoxState>) => update('box', patch);
  return (
    <div className="page-grid">
      <Card title="手持ちポケモン" sub="保存した個体の育成状況" wide>
        <div className="box-sum">
          {st.map(k => <button type="button" key={k} className={B.status === k ? 'on' : ''} onClick={() => setB({ status: B.status === k ? '' : k })}><span>{k}</span><b>{records.filter(r => (r.status || '候補') === k).length}</b></button>)}
          <button type="button" className={!B.status ? 'on' : ''} onClick={() => setB({ status: '' })}><span>合計</span><b>{records.length}</b></button>
        </div>
        {records.length > 0 && (
          <div className="rank-strip" aria-label="ランクの内訳">
            {M.ranks.map(r => rankCount[r.rank] ? <span key={r.rank} style={{ flex: rankCount[r.rank], background: RANK_COLOR[r.rank] }} title={`${r.rank}：${rankCount[r.rank]}匹`}>{r.rank} {rankCount[r.rank]}</span> : null)}
          </div>
        )}
        {old.length > 0 && (
          <div className="callout warn">旧スコア（期待値を含まない判定）で保存した個体が<b>{old.length}匹</b>あります。
            {askOld ? <><Btn small kind="danger" onClick={() => { deleteRecords(old.map(r => r.id)); setAskOld(false); }}>本当に削除する</Btn><Btn small kind="ghost" onClick={() => setAskOld(false)}>やめる</Btn></>
              : <Btn small kind="ghost" onClick={() => setAskOld(true)}>まとめて削除</Btn>}
          </div>
        )}
        <div className="ctrl sticky-ctrl">
          <input type="search" placeholder="名前・メモ・タグで絞り込み" value={B.q} onChange={e => setB({ q: e.target.value })} aria-label="絞り込み" />
          <select value={B.sort} onChange={e => setB({ sort: e.target.value })} aria-label="並べかえ">{[['total', '総合点順'], ['date', '新しい順'], ['name', 'ポケモン名順'], ['lv', 'レベル順']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <span className="ctrl-n">{list.length}匹</span>
        </div>
        <Compare2 />
        {!list.length ? <Empty>{records.length ? '条件に合う個体がありません' : 'まだ保存した個体がありません。個体値チェッカーで判定して「保存する」を押してください。'}</Empty> : (
          <div className="list grid">
            {list.map(r => {
              const p = E.pokeByName(r.pokemon);
              return (
                <div className="item-card rec-card" key={r.id}>
                  <div className="hd clickable" role="button" tabIndex={0} onClick={() => setState({ dash: r.id })} onKeyDown={e => { if (e.key === 'Enter') setState({ dash: r.id }); }}>
                    {p && <PokeAvatar p={p} size={34} />}
                    <span className="nm">{r.pokemon}{XT.isOld(r) && <Badge tone="gray">旧スコア</Badge>}{r.memo && <small>｜{r.memo}</small>}</span>
                    <span className="rk"><RankBadge rank={r.rank} size="sm" /></span><span className="val">{scoreOf(r)}点</span>
                  </div>
                  <div className="sub">{r.typeLabel}・{r.nature}・{(r.subs || []).filter(Boolean).join('／')}</div>
                  <div className="sub">{r.ing30 && `食材 ${r.ing30}${r.ing60 ? '／' + r.ing60 : ''}・`}{r.topPct !== '' && r.topPct !== undefined && `上位${fmtTop(r.topPct)}・`}{r.date}{(r.tags || []).length > 0 && '・' + (r.tags || []).join(' ')}</div>
                  <div className="rec-edit">
                    <select value={r.status || '候補'} onChange={e => { updateRecord(r.id, { status: e.target.value }); toast('更新しました'); }} aria-label="状態">{st.map(k => <option key={k}>{k}</option>)}</select>
                    <span className="inline">Lv</span><NumInput value={r.curLv === undefined ? '' : r.curLv} min={1} max={100} allowEmpty width={70} label={`${r.pokemon}のいまのレベル`} placeholder="Lv" onChange={v => updateRecord(r.id, { curLv: v })} />
                    <Check checked={B.cmp.includes(r.id)} onChange={v => { let c = B.cmp.filter(x => x !== r.id); if (v) { c = c.concat([r.id]); if (c.length > 2) c = c.slice(-2); } setB({ cmp: c }); }}>比較</Check>
                  </div>
                  <div className="btn-line">
                    <Btn small kind="primary" onClick={() => setState({ dash: r.id })}>ダッシュボード</Btn>
                    <Btn small kind="soft" onClick={() => addToTeam(r.pokemon, r.id)}>チームに入れる</Btn>
                    <Btn small kind="soft" onClick={() => openGrow(r.pokemon, Number(r.curLv) || 1)}>育成計算</Btn>
                    <Btn small kind="soft" onClick={() => loadRecordToChecker(r)}>チェッカーで開く</Btn>
                    <OfficialLink name={r.pokemon} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <Note>状態とレベルは変えるとすぐに保存されます。個体を押すとダッシュボードが開きます。</Note>
      </Card>
      <Backup />
    </div>
  );
}

function Compare2() {
  const records = useStore(s => s.records);
  const B = useStore(s => s.box);
  const recs = B.cmp.map(id => records.find(r => r.id === id)).filter((r): r is SavedRecord => !!r);
  const lv = B.cmpLv || Math.max(50, ...recs.map(r => Number(r.curLv) || 0));
  const res = useMemo(() => recs.length === 2 ? recs.map(r => XT.memberCalc({ name: r.pokemon, lv, rec: r }, 0, new Set(), 'solo')) : null, [recs.map(r => r.id).join(), lv]); // eslint-disable-line
  if (recs.length < 2) return recs.length ? <Note>もう1匹選ぶと比べられます</Note> : null;
  const rows: [string, (r: SavedRecord, c: MemberResult) => number, (v: number) => string, number][] = [
    ['総合点', r => scoreOf(r), v => v + '点', 1],
    ['上位', r => Number(r.topPct), v => isNaN(v) ? '－' : fmtTop(v), -1],
    ['おてつだい時間', (r, c) => c.e.freq, fmtTime, -1],
    ['食材確率', (r, c) => c.e.ingP, v => (Math.round(v * 1000) / 10) + '%', 1],
    ['スキル確率', (r, c) => c.e.skillP, v => (Math.round(v * 1000) / 10) + '%', 1],
    ['最大所持数', (r, c) => c.e.carry, v => v + '個', 1],
    ['きのみ/日', (r, c) => c.e.berryE, nf, 1],
    ['食材/日', (r, c) => c.e.ingCount, v => nf1(v) + '個', 1],
    ['スキル/日', (r, c) => c.e.procs, v => nf1(v) + '回', 1],
    ['総合の期待値/日', (r, c) => c.e.metric.all, nf, 1]
  ];
  return (
    <div className="compare2">
      <SecTitle right={<Btn small kind="ghost" onClick={() => update('box', { cmp: [] })}>比較をやめる</Btn>}>2体の比較</SecTitle>
      <div className="ctrl"><span className="inline">Lv</span><NumInput value={lv} min={1} max={100} width={64} label="比べるレベル" onChange={v => update('box', { cmpLv: v })} /><span className="inline">で計算</span></div>
      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th />{recs.map(r => <th key={r.id}>{r.pokemon}{r.memo && <><br /><small>{r.memo}</small></>}</th>)}</tr></thead>
        <tbody>
          <tr><td>性格</td>{recs.map(r => <td key={r.id}>{r.nature}</td>)}</tr>
          <tr><td>サブスキル</td>{recs.map(r => <td key={r.id} className="wrap small">{(r.subs || []).map((s, i) => s ? `Lv${M.levels[i].lv} ${s}` : '').filter(Boolean).map(t => <div key={t}>{t}</div>)}</td>)}</tr>
          {rows.map(([lab, f, fmt, dir]) => {
            const v = recs.map((r, i) => { const c = res?.[i]; return c ? f(r, c) : NaN; });
            const best = v.every(x => !isNaN(x)) && v[0] !== v[1] ? (dir > 0 ? (v[0] > v[1] ? 0 : 1) : (v[0] < v[1] ? 0 : 1)) : -1;
            return <tr key={lab}><td>{lab}</td>{v.map((x, i) => <td key={i} className={i === best ? 'best-cell' : ''}>{fmt(x)}</td>)}</tr>;
          })}
        </tbody>
      </table></div>
      <Note>緑が良いほうです。期待値は同じレベル・ソロ・補正なしの条件で計算しています。</Note>
    </div>
  );
}

function Backup() {
  const records = useStore(s => s.records);
  const [mode, setMode] = useState('');
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const outRef = useRef<HTMLTextAreaElement>(null);
  const csv = mode === 'export' ? recordsToCsv(records) : '';
  const fileIn = useRef<HTMLInputElement>(null);
  const doImport = (t: string) => {
    try { const r = importRecords(t); setMsg(`${r.imported}匹を読み込みました（重複${r.skipped}匹はとばしました）`); setText(''); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <Card title="バックアップ・引っこし" sub="CSV">
      {!storageAvailable() && <div className="callout warn">この画面ではブラウザに保存できないため、保存した個体は閉じると消えます。CSVで書き出しておいてください。</div>}
      <Seg value={mode} onChange={v => { setMode(v); setMsg(''); }} options={[['export', 'CSVを書き出す'], ['import', 'CSVを読み込む']]} />
      {mode === 'export' && (
        <>
          <textarea ref={outRef} readOnly value={csv} rows={6} className="mono" aria-label="書き出したCSV" />
          <div className="btn-line">
            <Btn small kind="primary" onClick={async () => toast(await copyText(csv, outRef.current) ? 'コピーしました' : 'コピーできませんでした')}>コピー</Btn>
            <a className="btn sm soft" href={'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + csv)} download="pokesleep_backup.csv">ファイルで保存</a>
          </div>
          <Note>コピーしてメモアプリなどに保存しておけば、あとで「CSVを読み込む」で戻せます。GAS版のスプレッドシートと同じ列なので、そのまま行き来できます。</Note>
        </>
      )}
      {mode === 'import' && (
        <>
          <textarea value={text} onChange={e => setText(e.target.value)} rows={6} className="mono" placeholder="書き出したCSVを貼り付け" aria-label="読み込むCSV" />
          <div className="btn-line">
            <Btn small kind="primary" disabled={!text.trim()} onClick={() => doImport(text)}>読み込む</Btn>
            <Btn small kind="soft" onClick={() => fileIn.current?.click()}>ファイルを選ぶ</Btn>
            <input ref={fileIn} type="file" accept=".csv,text/csv" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) f.text().then(doImport); }} />
          </div>
          <Note>GAS版から引っこすときは、GAS版の「手持ち」→「バックアップ（CSV）」→「CSVを書き出す」でコピーしたものを貼り付けてください。同じIDの個体はとばすので、何回読み込んでも重複しません。</Note>
        </>
      )}
      {msg && <div className="callout">{msg}</div>}
    </Card>
  );
}
