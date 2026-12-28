// 判定の計算（ランダムな個体の分布など）を画面と別のスレッドで行う
import { createEngine, type JudgeResult } from './engine.ts';
import type { Ctx, Master } from './types.ts';

type WorkerMsg = { type: 'init'; M: Master } | { type: 'judge'; id: number; ctx: Ctx };
export type WorkerReply = { id: number; ok: true; r: JudgeResult } | { id: number; ok: false; error: string };

let E: ReturnType<typeof createEngine> | null = null;
self.onmessage = (e: MessageEvent<WorkerMsg>) => {
  const msg = e.data;
  if (msg.type === 'init') { E = createEngine(msg.M); return; }
  let reply: WorkerReply;
  try {
    if (!E) throw new Error('計算の準備ができていません');
    reply = { id: msg.id, ok: true, r: E.judge(msg.ctx) };
  } catch (err) {
    reply = { id: msg.id, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  self.postMessage(reply);
};
