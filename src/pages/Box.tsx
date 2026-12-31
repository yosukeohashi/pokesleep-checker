// 手持ちポケモン（保存した個体の管理・2体比較・バックアップ）
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { M, E, XT, toKatakana } from '../lib/master.ts';
import { RANK_COLOR, fmtTop, fmtTime, nf, nf1, topText } from '../lib/engine.ts';
import { useStore, update, updateRecord, deleteRecords, setState, addToTeam, openGrow, importRecords, toast } from '../lib/store.ts';
import { recordsToCsv, storageAvailable } from '../lib/storage.ts';
import { Card, Seg, Check, Note, Empty, Badge, NumInput, Btn, SecTitle, copyText, RankBadge, RecName } from '../components/ui.tsx';
import { PokeAvatar, OfficialLink } from '../components/icons.tsx';
import { scoreOf } from './SavedList.tsx';
import { loadRecordToChecker, reviewRecord } from './Checker.tsx';
import { missedSlots } from '../lib/unlock.ts';
import { deleteRecord } from '../lib/store.ts';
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
        <Seg value={B.view || 'card'} onChange={v => setB({ view: v })} options={[['card', 'カードで見る'], ['table', '表で比べる']] as const} size="sm" />
        <Compare2 />
        {list.length > 0 && B.view === 'table' ? <BoxTable list={list} /> : !list.length ? <Empty>{records.length ? '条件に合う個体がありません' : 'まだ保存した個体がありません。個体値チェッカーで判定して「保存する」を押してください。'}</Empty> : (
          <div className="list grid">
            {list.map(r => {
              const p = E.pokeByName(r.pokemon);
              return (
                <div className="item-card rec-card" key={r.id}>
                  <div className="hd clickable" role="button" tabIndex={0} onClick={() => setState({ dash: r.id })} onKeyDown={e => { if (e.key === 'Enter') setState({ dash: r.id }); }}>
                    {p && <PokeAvatar p={p} size={34} />}
                    <span className="nm"><RecName r={r} />{XT.isOld(r) && <Badge tone="gray">旧スコア</Badge>}{r.memo && <small>｜{r.memo}</small>}</span>
                    <span className="rk"><RankBadge rank={r.rank} size="sm" /></span><span className="val">{scoreOf(r)}点</span>
                  </div>
                  {missedSlots(r).length > 0 && <div className="review-line"><span>🔓 Lv{missedSlots(r).map(m => m.lv).join('・')}のサブスキルが開いています（今の点数に入っていません）</span><Btn small kind="soft" onClick={() => reviewRecord(r)}>見直す</Btn></div>}
                  <div className="sub">{[r.typeLabel, r.nature + (r.minted ? '（ミント済み）' : ''), (r.subs || []).filter(Boolean).join('／')].filter(Boolean).join('・')}</div>
                  <div className="sub">{r.ing30 && `食材 ${r.ing30}${r.ing60 ? '／' + r.ing60 : ''}・`}{r.topPct !== '' && r.topPct !== undefined && `${topText(r.topPct)}・`}{r.date}{(r.tags || []).length > 0 && '・' + (r.tags || []).join(' ')}</div>
                  <div className="rec-edit">
                    <select value={r.status || '候補'} onChange={e => { updateRecord(r.id, { status: e.target.value }); toast('更新しました'); }} aria-label="状態">{st.map(k => <option key={k}>{k}</option>)}</select>
                    <span className="inline">Lv</span><NumInput value={r.curLv === undefined ? '' : r.curLv} min={1} max={100} allowEmpty width={70} label={`${r.pokemon}のいまのレベル`} placeholder="Lv" onChange={v => updateRecord(r.id, { curLv: v })} />
                    <Check checked={B.cmp.includes(r.id)} onChange={v => { let c = B.cmp.filter(x => x !== r.id); if (v) { c = c.concat([r.id]); if (c.length > 2) c = c.slice(-2); } setB({ cmp: c }); }}>比較</Check>
                  </div>
                  <div className="btn-line">
                    <Btn small kind="primary" onClick={() => setState({ dash: r.id })}>くわしく見る</Btn>
                    <Btn small kind="soft" onClick={() => addToTeam(r.pokemon, r.id, true)}>チームに入れる</Btn>
                    <details className="more-menu">
                      <summary aria-label={`${r.pokemon}のほかの操作`}>…</summary>
                      <div className="more-pop">
                        <Btn small kind="ghost" onClick={() => openGrow(r.pokemon, Number(r.curLv) || 1)}>育成計算</Btn>
                        <Btn small kind="ghost" onClick={() => loadRecordToChecker(r)}>チェッカーで開く</Btn>
                        <OfficialLink name={r.pokemon} />
                      </div>
                    </details>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <Note>状態とレベルは変えるとすぐに保存されます。個体を押すとダッシュボードが開きます。</Note>
      </Card>
      {records.length > 0 && <BoxCleanup />}
      <Backup />
    </div>
  );
}

// ---------- 表で比べる ----------
type Col = { k: string; name: string; v: (r: SavedRecord) => number | string; show: (r: SavedRecord) => ReactNode; num?: boolean };
// 空欄は NaN（並べかえではいつも下に回す）
const num0 = (x: unknown) => { const n = Number(x); return x === '' || x === undefined || x === null || isNaN(n) ? NaN : n; };
const COLS: Col[] = [
  { k: 'total', name: '総合点', v: r => scoreOf(r), show: r => scoreOf(r), num: true },
  { k: 'rank', name: 'ランク', v: r => { const i = M.ranks.findIndex(x => x.rank === r.rank); return i < 0 ? NaN : -i; }, show: r => <RankBadge rank={r.rank} size="sm" /> },
  { k: 'top', name: '上位', v: r => -num0(r.topPct), show: r => r.topPct === '' || r.topPct === undefined ? '－' : fmtTop(r.topPct), num: true },
  { k: 'berry', name: 'きのみ', v: r => num0(r.scores?.berry), show: r => r.scores?.berry ?? '－', num: true },
  { k: 'ing', name: '食材', v: r => num0(r.scores?.ingredient), show: r => r.scores?.ingredient ?? '－', num: true },
  { k: 'skill', name: 'スキル', v: r => num0(r.scores?.skill), show: r => r.scores?.skill ?? '－', num: true },
  { k: 'ev', name: '期待値/日', v: r => num0(r.evValue), show: r => r.evValue === '' || r.evValue === undefined ? '－' : nf(Number(r.evValue)), num: true },
  { k: 'lv', name: 'Lv', v: r => num0(r.curLv), show: r => r.curLv || '－', num: true },
  { k: 'status', name: '状態', v: r => r.status || '候補', show: r => r.status || '候補' },
  { k: 'type', name: '型', v: r => r.typeLabel, show: r => r.typeLabel },
  { k: 'nature', name: '性格', v: r => r.nature, show: r => r.nature },
  { k: 'subs', name: 'サブスキル', v: r => (r.subs || []).filter(Boolean).length, show: r => <small>{(r.subs || []).filter(Boolean).join('／')}</small> },
  { k: 'date', name: '保存日', v: r => r.ts || 0, show: r => r.date }
];
const COLS_DEFAULT = ['total', 'rank', 'top', 'berry', 'ing', 'skill', 'lv', 'status'];
function BoxTable({ list }: { list: SavedRecord[] }) {
  const B = useStore(s => s.box);
  const cols = (B.cols && B.cols.length ? B.cols : COLS_DEFAULT).map(k => COLS.find(c => c.k === k)).filter((c): c is Col => !!c);
  const [sort, setSort] = useState<{ k: string; dir: number }>({ k: '', dir: -1 });
  const sc = COLS.find(c => c.k === sort.k);
  const rows = sc ? list.slice().sort((a, b) => {
    const x = sc.v(a), y = sc.v(b);
    const nx = typeof x === 'number' && isNaN(x), ny = typeof y === 'number' && isNaN(y);
    if (nx || ny) return nx === ny ? 0 : nx ? 1 : -1;
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'ja')) * sort.dir;
  }) : list;
  const flip = (k: string) => { const cur = B.cols && B.cols.length ? B.cols : COLS_DEFAULT; update('box', { cols: COLS.map(c => c.k).filter(x => x === k ? !cur.includes(k) : cur.includes(x)) }); };
  return (
    <div className="box-table">
      <div className="chip-row col-pick" aria-label="表に出す列">
        {COLS.map(c => <button type="button" key={c.k} className={`chip ${cols.some(x => x.k === c.k) ? 'on' : ''}`} aria-pressed={cols.some(x => x.k === c.k)} onClick={() => flip(c.k)}>{c.name}</button>)}
      </div>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl box-tbl">
        <thead><tr><th className="sticky-col">個体</th>{cols.map(c => <th key={c.k} aria-sort={sort.k === c.k ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>
          <button type="button" className="th-btn" onClick={() => setSort({ k: c.k, dir: sort.k === c.k ? -sort.dir : -1 })}>{c.name}{sort.k === c.k ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>)}</tr></thead>
        <tbody>{rows.map(r => {
          const p = E.pokeByName(r.pokemon);
          return <tr key={r.id}>
            <td className="sticky-col"><button type="button" className="tbl-who" onClick={() => setState({ dash: r.id })}>{p && <PokeAvatar p={p} size={22} />}<span>{r.pokemon}{r.memo && <small>{r.memo}</small>}</span></button></td>
            {cols.map(c => <td key={c.k} className={c.num ? 'num' : ''}>{c.show(r)}</td>)}
          </tr>;
        })}</tbody>
      </table></div>
      <p className="cap">見出しを押すと並べかえ、もう一度押すと逆の順になります。上のボタンで出す列を選べます。</p>
    </div>
  );
}

// ---------- ボックス整理の提案 ----------
interface Cut { r: SavedRecord; why: string[]; pt: number }
function cleanupList(records: SavedRecord[], teamIds: Set<string>): Cut[] {
  const out: Cut[] = [];
  records.forEach(r => {
    if (teamIds.has(r.id) || ['育成中', '完成', '控え'].includes(r.status || '候補') || (r.tags || []).includes('本命')) return;
    const why: string[] = [];
    let pt = 0;
    const same = records.filter(x => x.id !== r.id && x.pokemon === r.pokemon && (x.type || '') === (r.type || '') && scoreOf(x) > scoreOf(r));
    if (same.length >= 2) { why.push(`同じ${r.pokemon}（同じ型）で上位が${same.length}匹いる`); pt += 2; }
    else if (same.length === 1 && ['育成中', '完成'].includes(same[0].status || '')) { why.push(`同じ${r.pokemon}で上位を育てている`); pt += 1.5; }
    if (['C', 'D'].includes(r.rank)) { why.push(`ランク${r.rank}`); pt += 1; }
    const top = Number(r.topPct);
    if (r.topPct !== '' && !isNaN(top) && top >= 80) { why.push(topText(top)); pt += 0.5; }
    if (why.length && pt >= 1) out.push({ r, why, pt: pt + (100 - scoreOf(r)) / 1000 });
  });
  return out.sort((a, b) => b.pt - a.pt);
}
function BoxCleanup() {
  const records = useStore(s => s.records);
  const team = useStore(s => s.team);
  const cap = useStore(s => s.settings.boxCap || 0);
  const [all, setAll] = useState(false);
  const teamIds = new Set(team.members.map(m => m.rec).filter((x): x is string => !!x));
  const cuts = useMemo(() => cleanupList(records, teamIds), [records, team]); // eslint-disable-line
  const over = cap ? Math.max(0, records.length - cap) : 0;
  const near = cap ? records.length >= cap * 0.9 : false;
  const shown = all ? cuts : cuts.slice(0, Math.max(5, over));
  return (
    <Card title="ボックス整理の提案" sub={cap ? `${records.length} / ${cap}匹` : `${records.length}匹`} fold={cuts.length ? `逃がしてもよさそうな個体 ${cuts.length}匹` : '候補なし'} id="cardCleanup">
      <div className="ctrl"><span className="inline">ゲームのボックスの上限</span><NumInput value={cap || ''} allowEmpty min={10} max={999} width={80} label="ボックスの上限" placeholder="例：80" onChange={v => update('settings', { boxCap: Number(v) || 0 })} /><span className="inline">匹</span></div>
      {cap > 0 && <div className="cap-bar" aria-label={`ボックス ${records.length}/${cap}`}><i style={{ width: Math.min(100, records.length / cap * 100) + '%' }} className={over ? 'over' : near ? 'near' : ''} /></div>}
      {over > 0 && <Note tone="warn">上限より<b>{over}匹</b>多くなっています。上から{over}匹が、手放しても影響の少ない候補です。</Note>}
      {!cuts.length ? <Empty>今は逃がす候補はありません（チーム・育成中・完成・控えと、「本命」タグの個体は候補に入れません）</Empty> : (
        <div className="cut-list">
          {shown.map((c, i) => {
            const p = E.pokeByName(c.r.pokemon);
            return (
              <div className={`cut-row ${i < over ? 'is-over' : ''}`} key={c.r.id}>
                <button type="button" className="cut-who" onClick={() => setState({ dash: c.r.id })}>{p && <PokeAvatar p={p} size={30} />}<span><b>{c.r.pokemon}</b>{c.r.memo && <small>｜{c.r.memo}</small>}<small>{c.r.nature}・{scoreOf(c.r)}点・{c.r.status || '候補'}</small></span><RankBadge rank={c.r.rank} size="sm" /></button>
                <div className="cut-why">{c.why.map(w => <span key={w}>{w}</span>)}</div>
                <Btn small kind="ghost" onClick={() => deleteRecord(c.r.id)}>逃がした</Btn>
              </div>
            );
          })}
          {cuts.length > shown.length && <Btn small kind="ghost" onClick={() => setAll(true)}>ほかの{cuts.length - shown.length}匹も見る</Btn>}
        </div>
      )}
      <p className="cap">「逃がした」はゲームで逃がしたあとに押すと、このサイトからも消えます（すぐ下のお知らせから元に戻せます）。チームに入っている個体、育成中・完成・控えの個体、「本命」タグの個体は候補に入れません。</p>
    </Card>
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
    ['上位', r => r.topPct === '' || r.topPct === undefined ? NaN : Number(r.topPct), v => isNaN(v) ? '－' : fmtTop(v), -1],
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
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="表（横にスクロールできます）"><table className="tbl">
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
