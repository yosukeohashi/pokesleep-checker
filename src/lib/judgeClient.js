// 判定を呼び出す。Web Workerが使えない環境では画面のスレッドで計算する
import { M, E } from './master.js';

let worker = null, seq = 0;
const waiting = new Map();
function getWorker() {
  if (worker === false) return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./judge.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = e => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.ok) w.resolve(e.data.r); else w.reject(new Error(e.data.error));
    };
    worker.onerror = () => {
      // 読み込めなかったら画面のスレッドに切りかえる
      worker = false;
      waiting.forEach(w => w.fallback());
      waiting.clear();
    };
    worker.postMessage({ type: 'init', M });
  } catch (e) { worker = false; return null; }
  return worker;
}
const local = ctx => new Promise((res, rej) => setTimeout(() => { try { res(E.judge(ctx)); } catch (e) { rej(e); } }, 30));

export function runJudge(ctx) {
  const w = getWorker();
  if (!w) return local(ctx);
  return new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, { resolve, reject, fallback: () => local(ctx).then(resolve, reject) });
    w.postMessage({ id, type: 'judge', ctx });
  });
}
// 自動追加でポケモンが増えたら、Workerのデータも作り直す
export function resetJudgeWorker() {
  if (worker) { worker.terminate(); worker = null; }
}
