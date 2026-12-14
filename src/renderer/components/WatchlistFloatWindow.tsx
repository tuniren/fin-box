import { useEffect, useMemo, useRef, useState } from "react";
import { currentTheme } from "../../shared/theme";
import type { StockStatus, WatchFloatConfig } from "../../shared/types";
import { useI18n } from "../i18n";
import { useFloatAppState, useVisibleStocks } from "./FloatingWindows";
import { WatchFloatContent, measureWatchFloatContent, watchFloatShellStyle } from "./WatchFloatContent";
import { MacWatchlistFloatView } from "./MacWatchlistFloatWindow";

const api = window.finBox;

export function WatchlistFloatView() {
  return api.platform === "darwin" ? <MacWatchlistFloatView /> : <LegacyWatchlistFloatView />;
}

function LegacyWatchlistFloatView() {
  const { t } = useI18n();
  const state = useFloatAppState();
  const shellRef = useRef<HTMLElement>(null);
  const lastSizeRef = useRef<{ width: number; height: number } | undefined>(undefined);
  const initializedLayoutRef = useRef<WatchFloatConfig["layout"] | undefined>(undefined);
  const visibleStocks = useVisibleStocks(state);
  const watchFloatConfig = state?.config.watch_float;
  const floatStocks = useMemo(() => {
    const configuredCodes = watchFloatConfig?.stock_codes ?? [];
    const byCode = new Map(visibleStocks.map((stock) => [stock.config.code.toLowerCase(), stock]));
    return configuredCodes
      .map((code) => byCode.get(code.toLowerCase()))
      .filter((stock): stock is StockStatus => Boolean(stock));
  }, [visibleStocks, watchFloatConfig?.stock_codes]);
  // 仅用于自选浮窗内部的行高亮；不表示主工作区当前选中的股票。
  const [selectedCode, setSelectedCode] = useState<string>();
  const theme = state ? currentTheme(state.config) : undefined;
  const shellStyle = watchFloatShellStyle(theme, watchFloatConfig?.style);
  const showNews = Boolean(watchFloatConfig?.show_news);

  useEffect(() => {
    if (!floatStocks.length) {
      setSelectedCode(undefined);
      return;
    }
    // 浮窗列表变化后，保持高亮代码有效；缺失时回退到第一只浮窗股票。
    if (!selectedCode || !floatStocks.some((stock) => stock.config.code === selectedCode)) {
      setSelectedCode(floatStocks[0].config.code);
    }
  }, [floatStocks, selectedCode]);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || !watchFloatConfig) return;

    const resizeToContent = () => {
      const size = measureWatchFloatContent(shell, watchFloatConfig.layout);
      const initial = initializedLayoutRef.current !== watchFloatConfig.layout;
      initializedLayoutRef.current = watchFloatConfig.layout;
      const preferredWidth = Math.min(size.width, Math.floor(window.screen.availWidth));
      const preferredHeight = Math.min(size.height, Math.floor(window.screen.availHeight));
      // Fit the initial layout; subsequent quotes must preserve space the user added.
      // Horizontal rows wrap at the user-selected width instead of widening the window.
      const width = initial ? preferredWidth : watchFloatConfig.layout === "horizontal" ? window.innerWidth : Math.max(window.innerWidth, preferredWidth);
      const height = initial ? preferredHeight : Math.max(window.innerHeight, preferredHeight);
      if (lastSizeRef.current?.width === width && lastSizeRef.current.height === height) return;
      lastSizeRef.current = { width, height };
      void api.resizeWindow(width, height);
    };

    const frame = window.requestAnimationFrame(resizeToContent);
    const observer = new ResizeObserver(resizeToContent);
    observer.observe(shell);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [floatStocks, state?.config.watch_float.columns, showNews, watchFloatConfig?.layout, watchFloatConfig?.style]);

  return (
    <main className="watch-float-shell" style={shellStyle} ref={shellRef}>
      <div className="watch-float-body drag-region">
        {state && !floatStocks.length && !showNews ? (
          <div className="watch-float-empty watch-float-empty-action">
            <span>{t("float.addWatchlistSymbols")}</span>
            <button type="button" className="no-drag" onClick={() => void api.openWatchlistFloatSettings()}>
              {t("float.openWatchlistSettings")}
            </button>
          </div>
        ) : state ? (
          <WatchFloatContent
            state={state}
            stocks={floatStocks}
            selectedCode={selectedCode}
            theme={currentTheme(state.config)}
            config={state.config.watch_float}
          />
        ) : (
          <span className="muted">Loading...</span>
        )}
      </div>
    </main>
  );
}
