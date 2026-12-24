import { useEffect, useState, type RefObject } from "react";

/**
 * 高さの上限で本文が切れているかを返す。
 * 外枠は上限で高さが止まるので、中身の要素も一緒に監視する。
 */
export function useIsClipped(ref: RefObject<HTMLElement | null>, enabled: boolean, contentKey: unknown): boolean {
  const [clipped, setClipped] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!enabled || !element) { setClipped(false); return; }
    // 小数の丸めや文字の下端のはみ出しは「続きあり」と数えない。
    const measure = () => setClipped(element.scrollHeight - element.clientHeight > 4);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const child of element.children) observer.observe(child);
    measure();
    return () => observer.disconnect();
  }, [ref, enabled, contentKey]);
  return clipped;
}
