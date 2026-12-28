// 設定（表示・イベント補正・データ更新・AI）
import { useState } from 'react';
import { M, KNOWN_EN, BUILT_ADDED } from '../lib/master.js';
import { useStore, update, setState, toast } from '../lib/store.js';
import { syncNew, mergeAdded } from '../lib/sync.js';
import { resetJudgeWorker } from '../lib/judgeClient.js';
import { AI_PROVIDERS } from '../lib/ai.js';
import { storageAvailable } from '../lib/storage.js';
import { Card, Seg, Switch, Note, NumInput, Btn, Field } from '../components/ui.jsx';

export default function Settings() {
  const settings = useStore(s => s.settings);
  const synced = useStore(s => s.synced);
  const E = settings.event;
  const setEv = patch => update('settings', { event: Object.assign({}, E, patch) });
  const ai = settings.ai;
  const setAi = patch => update('settings', { ai: Object.assign({}, ai, patch) });
  const [sync, setSync] = useState({ busy: false, msg: '' });
  const [showKey, setShowKey] = useState(false);

  const runSync = async () => {
    setSync({ busy: true, msg: '' });
    const fetchJson = async url => { const r = await fetch(url, { headers: { Accept: 'application/json' } }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
    const r = await syncNew(M, fetchJson, KNOWN_EN, BUILT_ADDED.concat(synced.added));
    if (r.error) { setSync({ busy: false, msg: '確認に失敗しました：' + r.error + '。ブラウザから直接つながらないときは、GitHubの自動更新（README参照）を使ってください。' }); return; }
    const added = synced.added.concat(r.added);
    update('synced', { added, lastSync: new Date().toISOString() });
    if (r.added.length) {
      mergeAdded(M, r.added);
      resetJudgeWorker();
      setState(s => ({ version: s.version + 1 }));
    }
    setSync({ busy: false, msg: r.added.length ? '追加：' + r.added.map(a => a.jp).join('・') : '新しいポケモンはありませんでした' });
  };

  return (
    <div className="page-grid">
      <Card title="表示">
        <div className="lbl">配色</div>
        <Seg value={settings.theme} onChange={v => update('settings', { theme: v })} options={[['auto', '端末の設定に合わせる'], ['light', 'ライト'], ['dark', 'ダーク']]} />
        {!storageAvailable() && <Note tone="warn">この画面ではブラウザに保存できないため、設定や保存した個体は閉じると消えます。</Note>}
      </Card>
      <Card title="イベント補正" sub="チーム・1週間の予測・料理に反映">
        <Switch label="イベント補正を使う" checked={E.on} onChange={v => setEv({ on: v })} />
        <Field label="イベント名（メモ）"><input type="text" value={E.name} onChange={e => setEv({ name: e.target.value })} /></Field>
        <div className="stock-grid">
          <label><span>食材の個数 ＋</span><NumInput value={E.ingPlus} min={0} max={5} onChange={v => setEv({ ingPlus: Math.round(v) })} /></label>
          <label><span>スキル確率 ×</span><NumInput value={E.skillMult} min={1} max={3} step={0.1} onChange={v => setEv({ skillMult: v })} /></label>
          <label><span>きのみエナジー ×</span><NumInput value={E.berryMult} min={1} max={5} step={0.1} onChange={v => setEv({ berryMult: v })} /></label>
          <label><span>料理エナジー ×</span><NumInput value={E.cookMult} min={1} max={5} step={0.1} onChange={v => setEv({ cookMult: v })} /></label>
        </div>
        <Note>ゲーム内のイベント説明にある倍率を入れてください。個体値チェッカーの判定（点数・ランク）には影響しません。</Note>
      </Card>
      <Card title="ポケモンデータの更新">
        <Note>収録：{M.pokemon.length}種（このサイトを作った時点のデータ{BUILT_ADDED.length ? `＋自動追加${BUILT_ADDED.length}種` : ''}{synced.added.length ? `＋この端末で追加${synced.added.length}種` : ''}）。<br />最後の確認：{synced.lastSync ? new Date(synced.lastSync).toLocaleString('ja-JP') : 'まだありません'}</Note>
        {synced.added.length > 0 && <Note>この端末で追加したポケモン：{synced.added.map(a => a.jp).join('・')}</Note>}
        <div className="btn-line">
          <Btn small kind="primary" disabled={sync.busy} onClick={runSync}>{sync.busy ? '確認中…' : "Neroli's Labで新しいポケモンを確認"}</Btn>
          {synced.added.length > 0 && <Btn small kind="ghost" onClick={() => { update('synced', { added: [], lastSync: synced.lastSync }); toast('次に開いたときから元のデータに戻ります'); }}>この端末で追加したデータを消す</Btn>}
        </div>
        {sync.msg && <div className="callout">{sync.msg}</div>}
        <Note>GitHub Pagesで公開している場合は、GitHub Actionsが毎日自動で確認してサイトを作り直します（README参照）。元データへの反映は、ゲームより数日〜数週間遅れることがあります。</Note>
      </Card>
      <Card title="スクショから入力（AI）">
        <Seg value={ai.provider} onChange={v => setAi({ provider: v, model: '' })} options={Object.keys(AI_PROVIDERS).map(k => [k, AI_PROVIDERS[k].label])} size="sm" />
        <Field label="APIキー" hint="キーはこの端末のブラウザにだけ保存します。画像は読み取りのときだけ、選んだAIのサービスに送られます。">
          <div className="row tight">
            <input type={showKey ? 'text' : 'password'} value={ai.key} autoComplete="off" spellCheck="false" placeholder={ai.provider === 'gemini' ? 'Google AI Studioで発行したキー' : 'Claude Consoleで発行したキー'} onChange={e => setAi({ key: e.target.value.trim() })} />
            <Btn small kind="ghost" onClick={() => setShowKey(!showKey)}>{showKey ? '隠す' : '表示'}</Btn>
          </div>
        </Field>
        <Field label="モデル（空欄で標準）"><input type="text" value={ai.model} placeholder={AI_PROVIDERS[ai.provider].model} onChange={e => setAi({ model: e.target.value.trim() })} /></Field>
        <Note>{ai.key ? '使えます。個体値タブの「📷 スクショから入力」で使います。' : 'APIキーを入れると、ポケモンの詳細画面のスクショから入力できます。'}</Note>
        {ai.key && <Btn small kind="ghost" onClick={() => setAi({ key: '' })}>キーを消す</Btn>}
      </Card>
      <Card title="このアプリについて">
        <Note>ポケモンスリープ個体値チェッカー 2.0（React＋Vite版）。期待値の計算式と基礎データは Neroli's Lab（旧Sleep API、Apache License 2.0）にもとづきます。ポケモンの絵は使わず、オリジナルのアイコンで表示しています。</Note>
      </Card>
    </div>
  );
}
