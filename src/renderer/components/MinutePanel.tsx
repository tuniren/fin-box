import { useEffect, useMemo, useRef, useState } from "react";
import { CircleHelp, RefreshCw, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { Switch, Tooltip } from "antd";
import type { KLinePoint, MinuteFeedMode, MinuteFeedUpdate, MinutePoint, StockStatus, Theme } from "../../shared/types";
import { formatMaybe, formatSigned } from "../utils";
import { formatMinutePrice, minutePricePrecision } from "../../shared/marketNumber";
import { isHongKongHalfDay } from "../../shared/tradingHours";
import { useI18n } from "../i18n";
import { IntradayChart, type MinuteZoomCommand } from "./IntradayChart";
import { IntradaySignalControls } from "./IntradaySignalControls";
import { normalizeIntradaySignalOptions } from "../../shared/intradaySignals";

const api = window.finBox;
const DAILY_SCALE = 240;
const TRADING_MINUTES_PER_DAY = 240;
const FEED_MODE_KEY = "fin-box.minute-feed-mode";
const SIGNAL_OPTIONS_KEY = "fin-box.minute-signal-options";
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export function MinutePanel({ stock, theme }: { stock: StockStatus; theme: Theme }) {
  const { t, locale } = useI18n();
  const [mode, setMode] = useState<MinuteFeedMode>(() => localStorage.getItem(FEED_MODE_KEY) === "http" ? "http" : "websocket");
  const [feed, setFeed] = useState<MinuteFeedUpdate>();
  const [error, setError] = useState("");
  const [history, setHistory] = useState<KLinePoint[]>([]);
  const [markerInput, setMarkerInput] = useState("");
  const [activeWidget, setActiveWidget] = useState<MinuteWidgetKind>("volume");
  const [selectedMinuteTime, setSelectedMinuteTime] = useState<string>();
  const [command, setCommand] = useState<MinuteZoomCommand>({ action: "reset", sequence: 0 });
  const [nineTurn, setNineTurn] = useState(true);
  const [showSignals, setShowSignals] = useState(true);
  const [signalOptions, setSignalOptions] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SIGNAL_OPTIONS_KEY) ?? "{}");
      return normalizeIntradaySignalOptions(saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {});
    } catch { return normalizeIntradaySignalOptions(); }
  });
  const [now, setNow] = useState(Date.now());
  const subscriptionId = useRef("");
  const points = feed?.points ?? [];

  useEffect(() => { localStorage.setItem(SIGNAL_OPTIONS_KEY, JSON.stringify(signalOptions)); }, [signalOptions]);

  useEffect(() => {
    let cancelled = false;
    setHistory([]);
    void api.fetchKLine(stock.config.code, DAILY_SCALE).then(value => { if (!cancelled) setHistory(value); }).catch(() => {});
    return () => { cancelled = true; };
  }, [stock.config.code]);

  useEffect(() => {
    const id = `minute-${crypto.randomUUID()}`;
    subscriptionId.current = id;
    setFeed(undefined); setError(""); setSelectedMinuteTime(undefined);
    localStorage.setItem(FEED_MODE_KEY, mode);
    if (typeof api.onMinuteFeed !== "function" || typeof api.subscribeMinuteFeed !== "function") {
      setError(t("minute.restartRequired"));
      return;
    }
    let cancelled = false;
    const off = api.onMinuteFeed(update => {
      if (!cancelled && update.subscriptionId === id && update.code === stock.config.code.toLowerCase()) setFeed(update);
    });
    void api.subscribeMinuteFeed(id, stock.config.code, mode).catch(cause => { if (!cancelled) setError(String(cause)); });
    return () => {
      cancelled = true; off();
      void api.unsubscribeMinuteFeed(id).catch(() => {});
    };
  }, [stock.config.code, mode, t]);

  useEffect(() => {
    if (feed?.status !== "reconnecting") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [feed?.status]);

  const zoom = (action: MinuteZoomCommand["action"]) => setCommand(value => ({ action, sequence: value.sequence + 1 }));
  const hongKong = /^hk/i.test(stock.config.code);
  const halfDay = hongKong && isHongKongHalfDay(points[0]?.day ?? "");
  const sessionHours = hongKong ? halfDay ? "09:30–12:00" : "09:30–12:00 / 13:00–16:00" : "09:30–11:30 / 13:00–15:00";
  const selectedPoint = points.find(point => point.time === selectedMinuteTime);
  const displayPoint = selectedPoint ?? points.at(-1);
  const previousClose = displayPoint?.prevClose;
  const change = displayPoint && previousClose ? (displayPoint.price / previousClose - 1) * 100 : undefined;
  const marker = markerInput.trim() === "" ? undefined : Number(markerInput);
  const disconnected = mode === "websocket" && (feed?.status === "reconnecting" || !!error);
  const remaining = Math.max(0, Math.ceil(((feed?.retryAt ?? now) - now) / 1000));
  const status = feed?.status ?? "connecting";
  const sourceDetails = [
    mode === "websocket" ? t("minute.httpFillOnly") : t("minute.pollInterval"),
    `${t("minute.historySync")}: ${feed?.snapshotAt ? new Date(feed.snapshotAt).toLocaleTimeString(locale, { hour12: false }) : "--"}`,
    mode === "websocket" ? `${t("minute.lastPush")}: ${feed?.pushAt ? new Date(feed.pushAt).toLocaleTimeString(locale, { hour12: false }) : "--"}` : "",
    "WebSocket: proxy.finance.qq.com/peasy/pgw/push/web",
    "HTTP: web.ifzq.gtimg.cn/appstock/app/minute/query"
  ].filter(Boolean).join("\n");

  return (
    <section className="minute-panel detail-minute-panel">
      <div className="minute-title">
        <span>{t("detail.minute")} · {sessionHours}</span>
        <div className="minute-actions">
          <select aria-label={t("minute.mode")} value={mode} onChange={event => setMode(event.target.value as MinuteFeedMode)}>
            <option value="websocket">{t("minute.websocketMode")}</option>
            <option value="http">{t("minute.httpMode")}</option>
          </select>
          <button className="tool-button" onClick={() => void api.refreshMinuteFeed(subscriptionId.current).catch(cause => setError(String(cause)))} disabled={!!error} title={disconnected ? t("minute.retryNow") : t("minute.refresh")}>
            <RefreshCw size={13} />{disconnected ? t("minute.retryNow") : t("minute.refresh")}
          </button>
        </div>
      </div>
      <div className={`minute-feed-status ${disconnected ? "disconnected" : ""}`} role={disconnected || error ? "alert" : "status"} aria-live="polite">
        <div className="minute-feed-connection">
          <span className={`minute-connection-dot ${status}`} />
          <strong title={sourceDetails}>{t("minute.tencent")} · {mode === "websocket" ? "WebSocket" : "HTTP"}</strong>
          <span>{error || t(`minute.${status}`)}</span>
          {status === "reconnecting" && <strong>{t("minute.attempt")} {feed?.attempt ?? 1} · {feed?.retryAt ? `${remaining}s ${t("minute.untilRetry")}` : t("minute.retrying")}</strong>}
        </div>
        {feed?.message && <div className="minute-disconnect-reason">{feed.message}</div>}
        {feed?.snapshotError && <div className="save-error">{t("minute.fillFailed")}: {feed.snapshotError}</div>}
      </div>
      <div className="minute-readout">
        <span className="minute-readout-time">{selectedPoint ? t("minute.selected") : t("minute.latest")} {displayPoint ? `${displayPoint.day ?? ""} ${displayPoint.time}` : "--"}</span>
        <span className="minute-price-key">{t("minute.price")} <strong>{formatMinutePrice(displayPoint?.price, displayPoint?.priceText)}</strong></span>
        <span className="minute-average-key">{t("minute.average")} <strong>{formatMinutePrice(displayPoint?.avgPrice, displayPoint?.avgPriceText, minutePricePrecision(points))}</strong></span>
        <span>{t("minute.change")} <strong style={{ color: profitColor(theme, change) }}>{change === undefined ? "--" : `${formatSigned(change, 2)}%`}</strong></span>
        <span>{t("minute.volume")} <strong>{displayPoint ? formatFullVolume(displayPoint.volume) : "--"}</strong> {hongKong ? t("minute.shares") : t("minute.lots")}</span>
      </div>
      <div className="minute-indicator-tools" role="group" aria-label={t("minute.nineTurn") + " / " + t("minute.priceVolumeSignals")}>
        <Tooltip title={t("minute.nineTurnHelp")} trigger={["hover", "focus"]}>
          <label className="chart-indicator-toggle"><Switch size="small" aria-label={t("minute.nineTurn")} checked={nineTurn} onChange={setNineTurn} />{t("minute.nineTurn")}</label>
        </Tooltip>
        <IntradaySignalControls enabled={showSignals} options={signalOptions} onEnabledChange={setShowSignals} onOptionsChange={setSignalOptions} />
      </div>
      <div className="minute-chart-shell">
        <IntradayChart points={points} code={stock.config.code} theme={theme} markerPrice={marker && Number.isFinite(marker) ? marker : undefined} command={command} nineTurn={nineTurn} showSignals={showSignals} signalOptions={signalOptions} onSelectPoint={index => setSelectedMinuteTime(index === undefined ? undefined : points[index]?.time)} />
        {!points.length && <div className="minute-empty-overlay">{error || feed?.snapshotError || (feed?.snapshotAt ? t("minute.noData") : t("common.loading"))}</div>}
      </div>
      <div className="minute-chart-tools">
        <div className="minute-actions">
          <button className="tool-button" onClick={() => zoom("in")} aria-label={t("minute.zoomIn")} title={t("minute.zoomIn")}><ZoomIn size={15} /></button>
          <button className="tool-button" onClick={() => zoom("out")} aria-label={t("minute.zoomOut")} title={t("minute.zoomOut")}><ZoomOut size={15} /></button>
          <button className="tool-button" onClick={() => zoom("reset")}><RotateCcw size={13} />{t("minute.reset")}</button>
          <label className="minute-marker-control"><span>{t("minute.referencePrice")}</span><input aria-label={t("minute.referencePrice")} type="number" step="0.001" value={markerInput} onChange={event => setMarkerInput(event.target.value)} placeholder="--" /></label>
        </div>
        <Tooltip title={t("minute.interactionHint")} trigger={["hover", "focus"]} mouseEnterDelay={0.1}>
          <button type="button" className="icon-tool compact minute-interaction-help" aria-label={t("minute.interactionHint")}><CircleHelp size={14} /></button>
        </Tooltip>
      </div>
      <MinuteWidgetDeck points={points} history={history} theme={theme} hongKong={hongKong} activeWidget={activeWidget} selectedPoint={selectedPoint} onActiveWidgetChange={setActiveWidget} />
    </section>
  );
}

type MinuteWidgetKind = "volume" | "ratio" | "macdfs";

const minuteWidgets: Array<{ value: MinuteWidgetKind; label: string }> = [
  { value: "volume", label: "\u5206\u65f6\u91cf" },
  { value: "ratio", label: "\u91cf\u6bd4" },
  { value: "macdfs", label: "MACDFS" }
];

function MinuteWidgetDeck({
  points,
  history,
  theme,
  hongKong,
  activeWidget,
  selectedPoint,
  onActiveWidgetChange
}: {
  points: MinutePoint[];
  history: KLinePoint[];
  theme: Theme;
  hongKong: boolean;
  activeWidget: MinuteWidgetKind;
  selectedPoint?: MinutePoint;
  onActiveWidgetChange: (widget: MinuteWidgetKind) => void;
}) {
  const { t } = useI18n();
  const volumeStats = useMemo(() => calculateMinuteVolumeStats(history, points, hongKong), [history, points, hongKong]);
  const macd = useMemo(() => calculateMinuteMacd(points), [points]);
  const latestPoint = points[points.length - 1];
  const displayPoint = selectedPoint ?? latestPoint;
  const displayVolume = Math.max(0, displayPoint?.volume ?? 0);
  const displayHandVolume = Math.max(0, latestPoint?.volume ?? 0);

  return (
    <section className={`minute-widget-deck ${activeWidget === "volume" ? "summary-only" : ""}`} aria-label="Minute widgets">
      <div className="minute-widget-title">
        <select value={activeWidget} onChange={(event) => onActiveWidgetChange(event.target.value as MinuteWidgetKind)} aria-label="Minute widget">
          {minuteWidgets.map((widget) => (
            <option key={widget.value} value={widget.value}>{widget.label}</option>
          ))}
        </select>
        <Tooltip title={t("minute.widgetHelp")} trigger={["hover", "focus"]} mouseEnterDelay={0.1}>
          <button type="button" className="minute-widget-help" aria-label={t("minute.widgetHelp")}>?</button>
        </Tooltip>
        <div className="minute-widget-summary">
          {activeWidget === "volume" && (
            <>
              {displayPoint && <span className="minute-widget-time">{displayPoint.time}</span>}
              <span>{"\u91cf: "}<strong style={{ color: theme.text_normal }}>{formatFullVolume(displayVolume)}</strong></span>
              <span>{"\u73b0\u624b: "}<strong style={{ color: theme.text_normal }}>{formatFullVolume(displayHandVolume)}</strong></span>
            </>
          )}
          {activeWidget === "ratio" && (
            <>
              <span>{"\u91cf\u6bd4: "}<strong>{isFiniteNumber(volumeStats.ratioToAverage) ? `${formatMaybe(volumeStats.ratioToAverage, 2)}x` : "--"}</strong></span>
              <span>{"\u8fdb\u5ea6: "}<strong>{Math.round(volumeStats.progress * 100)}%</strong></span>
            </>
          )}
          {activeWidget === "macdfs" && (
            <>
              <span>DIF: <strong>{formatSigned(macd?.dif ?? 0, 3)}</strong></span>
              <span>DEA: <strong>{formatSigned(macd?.dea ?? 0, 3)}</strong></span>
            </>
          )}
        </div>
      </div>
      {activeWidget !== "volume" && <div className="minute-widget-body">
        {activeWidget === "ratio" && <MinuteRatioWidget stats={volumeStats} theme={theme} />}
        {activeWidget === "macdfs" && <MinuteMacdfsWidget macd={macd} theme={theme} />}
      </div>}
    </section>
  );
}

function MinuteRatioWidget({ stats, theme }: { stats: MinuteVolumeStats; theme: Theme }) {
  const ratio = isFiniteNumber(stats.ratioToAverage) ? stats.ratioToAverage : 0;
  const width = `${Math.round(clamp(ratio / 3, 0, 1) * 100)}%`;

  return (
    <div className="minute-metric-widget">
      <div className="minute-meter"><span style={{ width, background: ratio >= 1 ? theme.color_up : theme.color_down }} /></div>
      <div className="minute-widget-grid">
        <MinuteWidgetMetric label={"\u5f53\u524d\u91cf"} value={formatVolume(stats.currentVolume)} />
        <MinuteWidgetMetric label={"\u4f30\u7b97\u91cf"} value={formatVolume(stats.projectedVolume)} />
        <MinuteWidgetMetric label={"\u5747\u91cf\u6bd4"} value={isFiniteNumber(stats.ratioToAverage) ? `${formatMaybe(stats.ratioToAverage, 2)}x` : "--"} />
        <MinuteWidgetMetric label={"\u6837\u672c"} value={stats.sampleSize ? `${stats.sampleSize}` : "--"} />
      </div>
    </div>
  );
}

function MinuteMacdfsWidget({ macd, theme }: { macd?: MinuteMacdPoint; theme: Theme }) {
  if (!macd) return <div className="minute-widget-empty">No MACDFS data</div>;
  const color = macd.macd >= 0 ? theme.color_up : theme.color_down;

  return (
    <div className="minute-metric-widget">
      <div className="minute-macd-line"><span style={{ width: `${Math.round(clamp(Math.abs(macd.macd) * 120, 4, 100))}%`, background: color }} /></div>
      <div className="minute-widget-grid">
        <MinuteWidgetMetric label="DIF" value={formatSigned(macd.dif, 3)} />
        <MinuteWidgetMetric label="DEA" value={formatSigned(macd.dea, 3)} />
        <MinuteWidgetMetric label="MACD" value={formatSigned(macd.macd, 3)} color={color} />
        <MinuteWidgetMetric label={"\u65b9\u5411"} value={macd.macd >= 0 ? "\u591a" : "\u7a7a"} color={color} />
      </div>
    </div>
  );
}

function MinuteWidgetMetric({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="minute-widget-metric">
      <span>{label}</span>
      <strong style={{ color }}>{value}</strong>
    </div>
  );
}

type MinuteVolumeStats = {
  currentVolume: number;
  latestVolume: number;
  projectedVolume: number;
  ratioToAverage?: number;
  progress: number;
  sampleSize: number;
};

type MinuteMacdPoint = {
  dif: number;
  dea: number;
  macd: number;
};

function calculateMinuteVolumeStats(history: KLinePoint[], points: MinutePoint[], hongKong: boolean): MinuteVolumeStats {
  const currentVolume = points.reduce((sum, point) => sum + Math.max(0, point.volume), 0);
  const latestVolume = Math.max(0, points[points.length - 1]?.volume ?? 0);
  const progress = tradingProgress(points, hongKong);
  const projectedVolume = currentVolume > 0 ? currentVolume / progress : 0;
  const baseline = history.length > 1 ? history.slice(0, -1) : history;
  const historicalVolumes = baseline.map((point) => point.volume).filter((value) => Number.isFinite(value) && value > 0);
  const averageVolume = historicalVolumes.length > 0
    ? historicalVolumes.reduce((sum, value) => sum + value, 0) / historicalVolumes.length
    : undefined;

  return {
    currentVolume,
    latestVolume,
    projectedVolume,
    ratioToAverage: averageVolume && averageVolume > 0 ? projectedVolume / averageVolume : undefined,
    progress,
    sampleSize: historicalVolumes.length
  };
}

function calculateMinuteMacd(points: MinutePoint[]): MinuteMacdPoint | undefined {
  if (points.length < 2) return undefined;
  let ema12 = points[0].price;
  let ema26 = points[0].price;
  let dea = 0;
  let dif = 0;

  for (const point of points) {
    ema12 = ema12 * (11 / 13) + point.price * (2 / 13);
    ema26 = ema26 * (25 / 27) + point.price * (2 / 27);
    dif = ema12 - ema26;
    dea = dea * (8 / 10) + dif * (2 / 10);
  }

  return { dif, dea, macd: (dif - dea) * 2 };
}

function tradingProgress(points: MinutePoint[], hongKong: boolean): number {
  const latest = points[points.length - 1]?.time;
  const elapsed = latest ? elapsedTradingMinutes(latest, hongKong) : points.length;
  const halfDay = hongKong && isHongKongHalfDay(points[points.length - 1]?.day ?? "");
  const sessionMinutes = hongKong ? (halfDay ? 150 : 330) : TRADING_MINUTES_PER_DAY;
  return clamp(elapsed / sessionMinutes, 0.05, 1);
}

function elapsedTradingMinutes(time: string, hongKong: boolean): number {
  const match = time.match(/(\d{1,2}):(\d{2})/);
  if (!match) return 0;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const value = hour * 60 + minute;
  const morningStart = 9 * 60 + 30;
  const morningEnd = hongKong ? 12 * 60 : 11 * 60 + 30;
  const morningMinutes = hongKong ? 150 : 120;
  const afternoonStart = 13 * 60;
  const afternoonEnd = hongKong ? 16 * 60 : 15 * 60;

  if (value <= morningStart) return 1;
  if (value <= morningEnd) return value - morningStart;
  if (value < afternoonStart) return morningMinutes;
  if (value <= afternoonEnd) return morningMinutes + value - afternoonStart;
  return hongKong ? 330 : TRADING_MINUTES_PER_DAY;
}

function formatFullVolume(value: number): string {
  return Number.isFinite(value) ? Math.round(value).toLocaleString() : "--";
}

function formatVolume(value: number): string {
  if (value >= 1000000000) return `${formatMaybe(value / 1000000000, 2)}B`;
  if (value >= 1000000) return `${formatMaybe(value / 1000000, 2)}M`;
  if (value >= 1000) return `${formatMaybe(value / 1000, 2)}K`;
  return Math.round(value).toLocaleString();
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function profitColor(theme: Theme, value?: number) {
  if (value === undefined || value === 0) return theme.text_normal;
  return value > 0 ? theme.color_up : theme.color_down;
}
