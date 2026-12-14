import { MoveDiagonal2 } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { currentTheme } from "../../shared/theme";
import type { StockStatus } from "../../shared/types";
import { useI18n } from "../i18n";
import { useFloatAppState, useVisibleStocks } from "./FloatingWindows";
import { WatchFloatContent, watchFloatShellStyle } from "./WatchFloatContent";

const api = window.finBox;

export function MacWatchlistFloatView() {
  const { t } = useI18n();
  const state = useFloatAppState();
  const shellRef = useRef<HTMLElement>(null);
  const resizeCleanup = useRef<(() => void) | undefined>(undefined);
  const visibleStocks = useVisibleStocks(state);
  const config = state?.config.watch_float;
  const stocks = useMemo(() => {
    const byCode = new Map(visibleStocks.map(stock => [stock.config.code.toLowerCase(), stock]));
    return (config?.stock_codes ?? []).map(code => byCode.get(code.toLowerCase())).filter((stock): stock is StockStatus => !!stock);
  }, [visibleStocks, config?.stock_codes]);

  // Only the first loaded state may request a fit. Quotes, layout/style changes,
  // ResizeObserver and native resize events never drive this window's dimensions.
  const loaded = !!state;
  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    let frame = 0;
    void document.fonts.ready.then(() => {
      if (cancelled) return;
      frame = requestAnimationFrame(() => {
        const shell = shellRef.current;
        const body = shell?.querySelector<HTMLElement>(".watch-float-body");
        if (!shell || !body) return;
        // Measure an intrinsic DOM copy without constraining it to the startup
        // viewport, then measure the wrapping height at the chosen initial width.
        const probe = body.cloneNode(true) as HTMLElement;
        probe.classList.add("mac-watch-float-measure");
        shell.append(probe);
        try {
          const shellStyle = getComputedStyle(shell);
          const paddingX = parseFloat(shellStyle.paddingLeft) + parseFloat(shellStyle.paddingRight);
          const paddingY = parseFloat(shellStyle.paddingTop) + parseFloat(shellStyle.paddingBottom);
          const width = Math.max(160, Math.min(Math.ceil(probe.getBoundingClientRect().width + paddingX), Math.floor(screen.availWidth * 0.8)));
          probe.style.width = `${width - paddingX}px`;
          const chrome = [...shell.querySelectorAll<HTMLElement>(".mac-watch-float-grip,.mac-watch-float-footer")].reduce((sum, el) => sum + el.getBoundingClientRect().height, 0);
          const height = Math.max(56, Math.ceil(probe.getBoundingClientRect().height + paddingY + chrome));
          void api.fitWatchlistFloatWindow(width, height);
        } finally { probe.remove(); }
      });
    });
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, [loaded]);

  useEffect(() => () => resizeCleanup.current?.(), []);

  const startResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    resizeCleanup.current?.();
    const handle = event.currentTarget;
    const pointerId = event.pointerId;
    const start = { x: event.screenX, y: event.screenY, width: innerWidth, height: innerHeight };
    let pending: { width: number; height: number } | undefined;
    let frame = 0;
    const flush = () => {
      frame = 0;
      if (pending) {
        void api.resizeWatchlistFloatWindow(pending.width, pending.height);
        pending = undefined;
      }
    };
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      pending = { width: Math.max(120, start.width + next.screenX - start.x), height: Math.max(56, start.height + next.screenY - start.y) };
      if (!frame) frame = requestAnimationFrame(flush);
    };
    const cleanup = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", cancel);
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      resizeCleanup.current = undefined;
    };
    const end = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      move(next); cancelAnimationFrame(frame); flush(); cleanup();
    };
    const cancel = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      // Cancellation coordinates may be zero; retain the last actual drag size.
      cancelAnimationFrame(frame); flush(); cleanup();
    };
    handle.setPointerCapture(pointerId);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", cancel);
    resizeCleanup.current = cleanup;
  };

  return <main className="watch-float-shell mac-watch-float-shell" style={watchFloatShellStyle(state ? currentTheme(state.config) : undefined, config?.style)} ref={shellRef}>
    <div className="mac-watch-float-grip drag-region" title={t("float.dragWatchlist")} />
    <div className="watch-float-body no-drag">
      {state && config ? !stocks.length && !config.show_news ? <div className="watch-float-empty watch-float-empty-action">
        <span>{t("float.addWatchlistSymbols")}</span>
        <button type="button" onClick={() => void api.openWatchlistFloatSettings()}>{t("float.openWatchlistSettings")}</button>
      </div> : <WatchFloatContent state={state} stocks={stocks} selectedCode={stocks[0]?.config.code} theme={currentTheme(state.config)} config={config} /> : <span className="muted">{t("common.loading")}</span>}
    </div>
    <div className="mac-watch-float-footer drag-region" />
    <button type="button" className="mac-watch-float-resize no-drag" aria-label={t("float.resizeWatchlist")} title={t("float.resizeWatchlist")} onPointerDown={startResize}><MoveDiagonal2 size={12} /></button>
  </main>;
}
