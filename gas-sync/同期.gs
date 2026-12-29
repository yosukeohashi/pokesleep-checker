/**
 * ポケスリ個体値チェッカー：端末どうしの同期用（Google スプレッドシートに保存）
 *
 * 使い方
 * 1. 新しいスプレッドシートを作り、「拡張機能」→「Apps Script」を開いて、このファイルの中身を貼り付ける
 * 2. 関数「setup」を選んで実行（許可を求められたら許可）→ 実行ログに出る「同期キー」を控える
 * 3. 「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」
 *      次のユーザーとして実行：自分 ／ アクセスできるユーザー：全員
 *    → 表示される「ウェブアプリのURL」を控える
 * 4. チェッカーの「設定」→「端末どうしの同期」に URL と同期キーを入れる（Mac と iPhone の両方）
 *
 * 同期キーを知らない人は、URLが分かってもデータを読み書きできません。
 */
const SHEET = '同期';
const HEAD = ['ID', '更新時刻', '削除', 'データ'];

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(SHEET) || ss.insertSheet(SHEET);
  sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
  sh.setFrozenRows(1);
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('SYNC_KEY');
  if (!key) {
    key = Utilities.getUuid().replace(/-/g, '').slice(0, 20);
    props.setProperty('SYNC_KEY', key);
  }
  Logger.log('同期キー：' + key);
  return key;
}

function doGet() {
  return json_({ ok: true, app: 'pokesleep-sync', message: '同期用のURLです。チェッカーの設定に入れてください。' });
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad_request' }); }
  const key = PropertiesService.getScriptProperties().getProperty('SYNC_KEY');
  if (!key || req.key !== key) return json_({ ok: false, error: 'key' });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, HEAD.length).getValues() : [];
    const map = {};
    rows.forEach(r => { if (r[0]) map[String(r[0])] = { id: String(r[0]), upd: Number(r[1]) || 0, del: r[2] === true || r[2] === 'TRUE', data: String(r[3] || '') }; });
    let changed = false;
    const put = (id, upd, del, data) => {
      const cur = map[id];
      if (cur && cur.upd >= upd) return;
      map[id] = { id, upd, del, data };
      changed = true;
    };
    (req.records || []).forEach(r => { if (r && r.id) put(String(r.id), Number(r.upd) || 0, false, JSON.stringify(r)); });
    Object.keys(req.tombs || {}).forEach(id => put(String(id), Number(req.tombs[id]) || 0, true, ''));
    if (req.team && req.team.upd) put('__team', Number(req.team.upd), false, JSON.stringify(req.team));
    // 目標・週の記録・ホームの並びなど（名前ごとに新しいほうを残す）
    Object.keys(req.kv || {}).forEach(k => { const v = req.kv[k]; if (v && v.upd) put('__kv:' + k, Number(v.upd), false, JSON.stringify(v.data)); });
    if (changed) {
      const out = Object.keys(map).map(id => { const v = map[id]; return [v.id, v.upd, v.del, v.data]; });
      if (rows.length) sh.getRange(2, 1, rows.length, HEAD.length).clearContent();
      if (out.length) sh.getRange(2, 1, out.length, HEAD.length).setValues(out);
    }
    const records = [], tombs = {};
    let team = null;
    const kv = {};
    Object.keys(map).forEach(id => {
      const v = map[id];
      if (id === '__team') { try { team = JSON.parse(v.data); } catch (err) { team = null; } return; }
      if (id.indexOf('__kv:') === 0) { try { kv[id.slice(5)] = { upd: v.upd, data: JSON.parse(v.data) }; } catch (err) { /* とばす */ } return; }
      if (v.del) { tombs[id] = v.upd; return; }
      try { records.push(JSON.parse(v.data)); } catch (err) { /* 壊れた行はとばす */ }
    });
    return json_({ ok: true, ver: 2, records, tombs, team, kv, now: Date.now() });
  } finally {
    lock.releaseLock();
  }
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET);
  if (!sh) { setup(); sh = ss.getSheetByName(SHEET); }
  return sh;
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
