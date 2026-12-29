// 保存した個体（チェッカーの横）
import { useState } from 'react';
import { fmtTop, RANK_COLOR } from '../lib/engine.ts';
import { useStore, setState, updateRecord, deleteRecord, toast } from '../lib/store.ts';
import { normalizeTags } from '../lib/storage.ts';
import { Card, Seg, Empty } from '../components/ui.tsx';
import type { Pokemon, SavedRecord } from '../lib/types.ts';
import { loadRecordToChecker } from './Checker.tsx';

export const scoreOf = (r: Pick<SavedRecord, 'total' | 'main'>) => Number(r.total === '' || r.total === undefined ? r.main : r.total) || 0;
export const verdictCls = (v: string) => v === '採用推奨' ? 'adopt' : (v === '妥協' ? 'compromise' : 'reselect');

export default function SavedList({ pk }: { pk: Pokemon | null }) {
  const records = useStore(s => s.records);
  const [scope, setScope] = useState('this');
  const [tag, setTag] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [delAsk, setDelAsk] = useState<string | null>(null);
  const base = scope === 'this' ? (pk ? records.filter(r => r.pokemon === pk.name) : []) : records;
  const tags: string[] = [];
  base.forEach(r => (r.tags || []).forEach(t => { if (!tags.includes(t)) tags.push(t); }));
  const tg = tags.includes(tag) ? tag : '';
  const list = (tg ? base.filter(r => (r.tags || []).includes(tg)) : base).slice().sort((a, b) => scoreOf(b) - scoreOf(a));
  const key = (r: SavedRecord) => r.pokemon + '|' + r.typeLabel;
  const best: Record<string, SavedRecord> = {};
  records.forEach(r => { if (!best[key(r)] || scoreOf(r) > scoreOf(best[key(r)])) best[key(r)] = r; });
  const cnt: Record<string, number> = {};
  records.forEach(r => { cnt[key(r)] = (cnt[key(r)] || 0) + 1; });

  return (
    <Card title="保存した個体" sub={base.length ? (tg ? `${list.length}／${base.length}件` : `${base.length}件`) : ''}>
      <Seg value={scope} onChange={setScope} options={[['this', 'このポケモン'], ['all', 'すべて']]} size="sm" />
      {tags.length > 0 && (
        <div className="tag-row">
          {[''].concat(tags).map(t => <button type="button" key={t || 'all'} className={`tag ${tg === t ? 'on' : ''}`} onClick={() => setTag(t)}>{t || 'すべて'}</button>)}
        </div>
      )}
      {!list.length ? <Empty>{scope === 'this' && !pk ? 'ポケモンを選ぶと保存した個体が表示されます' : (base.length ? 'このタグの個体はありません' : 'まだ保存した個体はありません')}</Empty> : (
        <div className="recs">
          {list.map(r => (
            <div key={r.id} className="rec"
              onClick={e => { if (!(e.target as HTMLElement).closest('button,input')) setState({ dash: r.id }); }}>
              <div className="r" style={{ color: RANK_COLOR[r.rank] }}>{r.rank}</div>
              <div className="body">
                <div className="t">{r.pokemon}{r.inputName && <small>（{r.inputName}）</small>}{r.memo && `｜${r.memo}`}
                  {best[key(r)].id === r.id && cnt[key(r)] > 1 && <span className="best">★ベスト</span>}</div>
                <div>{r.verdict && <span className={`vd ${verdictCls(r.verdict)}`}>{r.verdict}</span>}{r.typeLabel} <b>{scoreOf(r)}点</b>{r.topPct !== '' && r.topPct !== undefined && `（上位${fmtTop(r.topPct)}）`}｜{r.nature}｜{r.date}</div>
                {r.evScore !== '' && r.evScore !== undefined
                  ? <div className="subs">期待値 理想個体比{r.evScore}%・1日{Number(r.evValue).toLocaleString()}｜{r.capLabel}｜進化{r.evos}回・たね{r.seeds}個</div>
                  : r.capLabel && <div className="subs">{r.capLabel}（期待値なしの旧形式）</div>}
                <div className="subs">{(r.subs || []).filter(Boolean).join('／') || 'サブスキルなし'}</div>
                {(r.ing30 || r.ing60) && <div className="subs">食材：{[r.ing30, r.ing60].filter(Boolean).join('→')}{r.target && `（狙い：${r.target}）`}</div>}
                {editing === r.id ? (
                  <form className="tag-edit" onSubmit={e => { e.preventDefault(); updateRecord(r.id, { tags: normalizeTags((e.currentTarget.elements.namedItem('t') as HTMLInputElement).value) }); setEditing(null); toast('タグを更新しました'); }}>
                    <input name="t" defaultValue={(r.tags || []).join('、')} placeholder="読点・カンマ区切り" autoFocus />
                    <button type="submit" className="btn sm primary">保存</button>
                    <button type="button" className="btn sm ghost" onClick={() => setEditing(null)}>やめる</button>
                  </form>
                ) : (
                  <div className="tags">{(r.tags || []).map(t => <span key={t}>{t}</span>)}<button type="button" className="tag-btn" onClick={() => setEditing(r.id)}>{(r.tags || []).length ? '編集' : '＋タグ'}</button></div>
                )}
              </div>
              <button type="button" className="open-btn" aria-label={`${r.pokemon}のダッシュボードを開く`} onClick={() => setState({ dash: r.id })}>›</button>
              {delAsk === r.id
                ? <div className="del-ask"><button type="button" className="btn sm danger" onClick={() => { deleteRecord(r.id); setDelAsk(null); }}>削除</button><button type="button" className="btn sm ghost" onClick={() => setDelAsk(null)}>やめる</button></div>
                : <><button type="button" className="edit-btn" title="修正" aria-label={`${r.pokemon}を修正`} onClick={() => loadRecordToChecker(r, true)}>✏️</button><button type="button" className="del" title="削除" aria-label="削除" onClick={() => setDelAsk(r.id)}>✕</button></>}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
