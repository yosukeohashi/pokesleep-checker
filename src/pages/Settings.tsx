// 設定（表示・イベント補正・データ更新・AI）
import { useEffect, useState, useRef } from 'react';
import { M, KNOWN_EN, BUILT_ADDED } from '../lib/master.ts';
import { useStore, update, setState, getState, toast } from '../lib/store.ts';
import { syncNew, mergeAdded } from '../lib/sync.ts';
import { resetJudgeWorker } from '../lib/judgeClient.ts';
import { errorReport } from '../lib/errors.ts';
import { AI_PROVIDERS, type AiProvider } from '../lib/ai.ts';
import type { Settings as SettingsState } from '../lib/store.ts';
import { storageAvailable } from '../lib/storage.ts';
import { PAGE_NAMES as PAGES, TABBAR_DEFAULT } from '../lib/nav.ts';
import { shotKeys, clearShots } from '../lib/shots.ts';
import { syncNow } from '../lib/cloud.ts';
import syncGs from '../../gas-sync/同期.gs?raw';
import { Card, Seg, Switch, Note, NumInput, Btn, Field, copyText } from '../components/ui.tsx';

export default function Settings() {
  const settings = useStore(s => s.settings);
  const synced = useStore(s => s.synced);
  const E = settings.event;
  const setEv = (patch: Partial<SettingsState['event']>) => update('settings', { event: { ...E, ...patch } });
  const ai = settings.ai;
  const setAi = (patch: Partial<SettingsState['ai']>) => update('settings', { ai: { ...ai, ...patch } });
  const [sync, setSync] = useState({ busy: false, msg: '' });
  const [showKey, setShowKey] = useState(false);

  const runSync = async () => {
    setSync({ busy: true, msg: '' });
    const fetchJson = async (url: string) => { const r = await fetch(url, { headers: { Accept: 'application/json' } }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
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
        <Field label="言語 / Language"><Seg value={settings.lang} options={[['ja', '日本語'], ['en', 'English']] as const} onChange={v => update('settings', { lang: v })} /></Field>
        {settings.lang === 'en' && <Note>English covers the menus, the Home dashboard and Pokémon names. Other screens stay in Japanese for now.</Note>}
        <Field label="文字の大きさ"><Seg value={settings.fontSize || (settings.big ? 'l' : 'm')} options={[['s', '小'], ['m', '中'], ['l', '大']] as const} onChange={v => update('settings', { fontSize: v, big: v === 'l' })} /></Field>
        <Switch label="片手モード（スマホ）" desc="個体値の画面で「判定する」ボタンを画面の下に固定し、親指で押しやすくします" checked={settings.oneHand} onChange={v => update('settings', { oneHand: v })} />
        <TabPicker />
        {(settings.hintsOff || []).length > 0 && <Btn small kind="ghost" onClick={() => update('settings', { hintsOff: [] })}>閉じたページの案内をまた出す</Btn>}
        {!storageAvailable() && <Note tone="warn">この画面ではブラウザに保存できないため、設定や保存した個体は閉じると消えます。</Note>}
      </Card>
      <CloudCard />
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
        <Seg value={ai.provider} onChange={v => setAi({ provider: v, model: '' })} options={(Object.keys(AI_PROVIDERS) as AiProvider[]).map(k => [k, AI_PROVIDERS[k].label] as const)} size="sm" />
        <Field label="APIキー" hint="キーはこの端末のブラウザにだけ保存します。画像は読み取りのときだけ、選んだAIのサービスに送られます。">
          <div className="row tight">
            <input type={showKey ? 'text' : 'password'} value={ai.key} autoComplete="off" spellCheck="false" placeholder={ai.provider === 'gemini' ? 'Google AI Studioで発行したキー' : 'Claude Consoleで発行したキー'} onChange={e => setAi({ key: e.target.value.trim() })} />
            <Btn small kind="ghost" onClick={() => setShowKey(!showKey)}>{showKey ? '隠す' : '表示'}</Btn>
          </div>
        </Field>
        <Switch label="読み取った画像を残す" desc="読み取りに使ったスクショを、保存した個体と一緒にこの端末に残します（同期はしません）。ダッシュボードで見返せます" checked={settings.keepShots !== false} onChange={v => update('settings', { keepShots: v })} />
        <ShotStore />
        {ai.provider === 'gemini' && <Switch label="正確さ優先" desc="ふだんは速さ優先（Gemini Flash-Lite・だいたい10秒以内）。オンにすると大きいモデルを先に使います。混んでいると30秒以上かかることがあります" checked={!!ai.accurate} onChange={v => setAi({ accurate: v })} />}
        <Field label="モデル（空欄で標準）"><input type="text" value={ai.model} placeholder={AI_PROVIDERS[ai.provider].model} onChange={e => setAi({ model: e.target.value.trim() })} /></Field>
        <Note>{ai.key ? '使えます。個体値タブの「📷 スクショから入力」で使います。' : 'APIキーを入れると、ポケモンの詳細画面のスクショから入力できます。'}</Note>
        {ai.key && <Btn small kind="ghost" onClick={() => setAi({ key: '' })}>キーを消す</Btn>}
      </Card>
      <ErrorsCard />
      <Card title="このアプリについて">
        <Note>ポケモンスリープ個体値チェッカー 2.0（React＋Vite版）。期待値の計算式と基礎データは Neroli's Lab（旧Sleep API、Apache License 2.0）にもとづきます。ポケモンの絵は使わず、オリジナルのアイコンで表示しています。</Note>
      </Card>
    </div>
  );
}

function CloudCard() {
  const cloud = useStore(s => s.settings.cloud);
  const cs = useStore(s => s.cloudState);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [howto, setHowto] = useState(!cloud.url);
  const ta = useRef<HTMLTextAreaElement>(null);
  const set = (patch: Partial<SettingsState['cloud']>) => update('settings', { cloud: { ...cloud, ...patch } });
  const run = async () => {
    setBusy(true); setMsg('');
    const r = await syncNow();
    setBusy(false);
    setMsg(r.ok ? `同期しました（保存した個体 ${getState().records.length}匹）` : r.error);
  };
  return (
    <Card title="端末どうしの同期" sub="Mac・iPhone など">
      <Note>自分の Google スプレッドシートを置き場にして、保存した個体とチーム編成を端末どうしでそろえます。開いたとき・画面にもどったとき・個体を保存や変更したときに自動で同期します。</Note>
      <Field label="同期用のURL（ウェブアプリのURL）">
        <input type="url" inputMode="url" value={cloud.url} placeholder="https://script.google.com/macros/s/…/exec" autoComplete="off" spellCheck="false" onChange={e => set({ url: e.target.value.trim() })} />
      </Field>
      <Field label="同期キー">
        <div className="row tight">
          <input type={showKey ? 'text' : 'password'} value={cloud.key} autoComplete="off" spellCheck="false" onChange={e => set({ key: e.target.value.trim() })} />
          <Btn small kind="ghost" onClick={() => setShowKey(!showKey)}>{showKey ? '隠す' : '表示'}</Btn>
        </div>
      </Field>
      <div className="btn-line">
        <Btn small kind="primary" disabled={busy || !cloud.url || !cloud.key} onClick={run}>{busy ? '同期中…' : '今すぐ同期'}</Btn>
        {cloud.url && <Btn small kind="ghost" onClick={() => { set({ url: '', key: '' }); setMsg('この端末の同期をやめました（スプレッドシートのデータは残ります）'); }}>同期をやめる</Btn>}
      </div>
      {msg && <div className="callout">{msg}</div>}
      <Note>{cs.error ? <span className="bad">前回の同期：失敗（{cs.error}）</span> : cs.last ? `前回の同期：${new Date(cs.last).toLocaleString('ja-JP')}` : 'まだ同期していません'}</Note>
      {cs.old && !cs.error && <Note tone="warn">Apps Script が古い版のため、個体とチームだけを同期しています。目標・週の記録・ホームの並びもそろえるには、下の「はじめて使うときの準備」のコードを貼り直して保存し、「デプロイを管理」→ 編集 → バージョン「新バージョン」でデプロイしてください（URLは変わりません）。</Note>}
      <details className="stock" open={howto} onToggle={e => setHowto(e.currentTarget.open)}>
        <summary>はじめて使うときの準備（1回だけ・パソコンで）</summary>
        <ol className="steps-list">
          <li>Google ドライブで新しいスプレッドシートを作り、「拡張機能」→「Apps Script」を開く</li>
          <li>下のコードをコピーして貼り付け、保存する</li>
          <li>関数「setup」を選んで「実行」→ 許可する → 実行ログの「同期キー」を控える</li>
          <li>「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」、実行するユーザー「自分」、アクセスできるユーザー「全員」→ 表示されたURLを控える</li>
          <li>Mac と iPhone の両方で、この画面に URL と同期キーを入れる</li>
        </ol>
        <textarea ref={ta} readOnly rows={5} className="mono" value={syncGs} aria-label="同期用のコード" />
        <Btn small kind="soft" onClick={async () => toast(await copyText(syncGs, ta.current) ? 'コピーしました' : 'コピーできませんでした')}>コードをコピー</Btn>
        <Note>「全員」にしても、同期キーを知らない人はデータを読み書きできません。同期キーは人に教えないでください。</Note>
      </details>
    </Card>
  );
}

// エラーの記録（この端末だけに残す。送るときは自分でコピーする）
function ErrorsCard() {
  const errors = useStore(s => s.errors);
  return (
    <Card title="エラーの記録" sub={errors.length ? `${errors.length}件` : 'なし'}>
      {errors.length ? <>
        <ul className="err-list">{errors.slice(0, 5).map((e, i) => <li key={i}><small>{new Date(e.t).toLocaleString('ja-JP')}・{e.where}</small><code>{e.msg.split('\n')[0]}</code></li>)}</ul>
        <div className="btn-row">
          <Btn small kind="soft" onClick={async () => toast(await copyText(errorReport()) ? 'エラーの記録をコピーしました' : 'コピーできませんでした')}>記録をコピー</Btn>
          <Btn small kind="ghost" onClick={() => setState({ errors: [] })}>記録を消す</Btn>
        </div>
      </> : <p className="muted">エラーは起きていません。</p>}
      <p className="cap">うまく動かないときの手がかりです。この端末の中だけに残り、外には送りません。直してほしいときは「記録をコピー」してチャットに貼ってください。</p>
    </Card>
  );
}

// スマホの下のタブに出すページを4つまで選ぶ
function TabPicker() {
  const tabs = useStore(s => s.settings.tabs);
  const cur = tabs && tabs.length ? tabs : TABBAR_DEFAULT;
  const flip = (k: string) => {
    const next = cur.includes(k) ? cur.filter(x => x !== k) : cur.length >= 4 ? cur : [...cur, k];
    if (!next.length) return;
    update('settings', { tabs: PAGES.map(p => p[0]).filter(x => next.includes(x)) });
  };
  return <>
    <div className="lbl">スマホの下のタブ（4つまで）</div>
    <div className="chip-row tab-pick">
      {PAGES.filter(p => p[0] !== 'settings').map(([k, label]) => <button type="button" key={k} className={`chip ${cur.includes(k) ? 'on' : ''}`} aria-pressed={cur.includes(k)} disabled={!cur.includes(k) && cur.length >= 4} onClick={() => flip(k)}>{label}</button>)}
    </div>
    <p className="cap">選ばなかったページは「その他」から開けます。{tabs && tabs.length > 0 && <button type="button" className="link-btn blue" onClick={() => update('settings', { tabs: [] })}>はじめの4つにもどす</button>}</p>
  </>;
}

function ShotStore() {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => { void shotKeys().then(k => setN(k.length)); }, []);
  if (!n) return null;
  return <p className="cap">この端末に残している画像：{n}枚 <button type="button" className="link-btn blue" onClick={() => { void clearShots().then(() => { setN(0); toast('画像をすべて消しました'); }); }}>すべて消す</button></p>;
}
