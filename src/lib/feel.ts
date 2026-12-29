// 手応え：短い振動（対応している端末だけ。動きを減らす設定のときは出さない）
export function buzz(pattern: number | number[] = 10) {
  try {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const n = navigator as Navigator & { vibrate?: (p: number | number[]) => boolean };
    n.vibrate?.(pattern);
  } catch { /* 無視 */ }
}
