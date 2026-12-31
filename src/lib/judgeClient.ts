// 判定を呼び出す。Web Workerが使えない環境では画面のスレッドで計算する
import { M, E } from './master.ts';
import type { Ctx } from './types.ts';
import type { JudgeResult } from './engine.ts';
import type { WorkerReply } from './judge.worker.ts';

interface Waiting { resolve: (r: JudgeResult) => void; reject: (e: Error) => void; fallback: () => void }

let worker: Worker | null | false = null, seq = 0;
const waiting = new Map<number, Waiting>();

function getWorker(): Worker | null {
  if (worker === false) return null;
  if (worker) return worker;
  try {
    const w = new Worker(new URL('./judge.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      const p = waiting.get(e.data.id);
      if (!p) return;
      waiting.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data.r); else p.reject(new Error(e.data.error));
    };
    w.onerror = () => {
      // 読み込めなかったら画面のスレッドに切りかえる
      worker = false;
      waiting.forEach(p => p.fallback());
      waiting.clear();
    };
    w.postMessage({ type: 'init', M });
    worker = w;
    return w;
  } catch (e) { worker = false; return null; }
}
const local = (ctx: Ctx) => new Promise<JudgeResult>((res, rej) => setTimeout(() => { try { res(E.judge(ctx)); } catch (e) { rej(e); } }, 30));

export function runJudge(ctx: Ctx): Promise<JudgeResult> {
  const w = getWorker();
  if (!w) return local(ctx);
  return new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, { resolve, reject, fallback: () => { local(ctx).then(resolve, reject); } });
    w.postMessage({ id, type: 'judge', ctx });
  });
}
// 自動追加でポケモンが増えたら、Workerのデータも作り直す
/** 判定の準備（Worker を作ってデータを渡す）を、手が空いたときに先にしておく */
export function warmJudge() {
  const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void };
  const go = () => { getWorker(); };
  if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 3000 }); else setTimeout(go, 1500);
}
export function resetJudgeWorker() {
  if (worker) { worker.terminate(); worker = null; }
}
