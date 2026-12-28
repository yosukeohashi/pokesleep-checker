// 判定の計算（ランダムな個体2万体の分布など）を画面と別のスレッドで行う
import { createEngine } from './engine.js';

let E = null;
self.onmessage = e => {
  const { id, type, M, ctx } = e.data;
  if (type === 'init') { E = createEngine(M); return; }
  try {
    const r = E.judge(ctx);
    self.postMessage({ id, ok: true, r });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.message ? err.message : err) });
  }
};
