// 起きたエラーをこの端末に記録する（外のサービスには送らない）。設定の「エラーの記録」からコピーできる
import { setState, getState } from './store.ts';

export function logError(e: unknown, where = '') {
  const msg = e instanceof Error ? `${e.name}: ${e.message}${e.stack ? '\n' + e.stack.split('\n').slice(1, 4).join('\n') : ''}` : String(e);
  const last = getState().errors[0];
  if (last && last.msg === msg && Date.now() - last.t < 5000) return; // 同じエラーの連続は1回だけ
  setState(s => ({ errors: [{ t: Date.now(), msg: msg.slice(0, 800), where: (where || location.hash || '#home').slice(0, 60) }, ...s.errors].slice(0, 30) }));
}
export function installErrorLog() {
  window.addEventListener('error', ev => logError(ev.error || ev.message, 'window'));
  window.addEventListener('unhandledrejection', ev => logError(ev.reason, 'promise'));
}
export function errorReport() {
  const s = getState();
  return [`ポケスリ個体値チェッカー エラーの記録（${new Date().toLocaleString('ja-JP')}）`, `ビルド：${__BUILD_DATE__}`, `ブラウザ：${navigator.userAgent}`, '',
    ...s.errors.map(e => `[${new Date(e.t).toLocaleString('ja-JP')}] ${e.where}\n${e.msg}`)].join('\n');
}
