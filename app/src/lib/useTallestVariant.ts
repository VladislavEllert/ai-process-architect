import { useEffect, useLayoutEffect, useRef, useState, type DependencyList, type ReactNode, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

/** Side-by-side layout: below this width the panel sits under the graph and keeps its natural height. */
const WIDE = '(min-width: 1281px)';

/**
 * Height of the tallest variant of a panel (one per step), measured offscreen at the panel's width.
 * The panel gets it as `min-height`, so switching steps changes only the text inside and nothing
 * next to it moves. Give each variant its own `key` so it mounts with state for that step.
 * Variants must be rendered with no-op handlers: they mount and unmount within one
 * animation-frame callback, never reach the visible page and never touch app state.
 */
export function useTallestVariant(
  panelRef: RefObject<HTMLElement | null>,
  keys: readonly string[],
  render: (key: string) => ReactNode,
  deps: DependencyList,
): number | undefined {
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState<number>();
  const renderRef = useRef(render);
  renderRef.current = render;

  useLayoutEffect(() => {
    const element = panelRef.current;
    if (!element) return;
    // Layout px (offsetWidth), not getBoundingClientRect: the page is CSS-zoomed on wide screens.
    const update = () => setWidth(element.offsetWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [panelRef]);

  useEffect(() => {
    if (width === 0 || keys.length === 0 || !window.matchMedia(WIDE).matches) {
      setHeight(undefined);
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      const host = document.createElement('div');
      host.setAttribute('aria-hidden', 'true');
      host.style.cssText = `position:absolute;left:-100000px;top:0;width:${width}px;visibility:hidden;pointer-events:none;`;
      document.body.appendChild(host);
      const root = createRoot(host);
      let tallest = 0;
      try {
        for (const key of keys) {
          flushSync(() => root.render(renderRef.current(key)));
          const panel = host.firstElementChild;
          if (panel instanceof HTMLElement) tallest = Math.max(tallest, panel.offsetHeight);
        }
      } finally {
        root.unmount();
        host.remove();
      }
      setHeight(tallest > 0 ? Math.ceil(tallest) : undefined);
    });
    return () => window.cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, keys, ...deps]);

  return height;
}
