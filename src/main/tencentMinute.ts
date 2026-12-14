import { ProxyAgent, WebSocket } from "undici";
import type { MinuteFeedMode, MinuteFeedUpdate, MinutePoint } from "../shared/types";
import { isHongKongHalfDay } from "../shared/tradingHours";
import { fetchTencentMinuteData } from "./sina";
import { minuteTimeline } from "../shared/minuteChart";
import { sourceNumberText } from "../shared/marketNumber";

// Protocol observed in https://gu.qq.com/ stock detail's HQWebSocket (2026-12-14).
// quote_qt sends quote deltas, not a historical minute series. Seed/reconcile with the minute HTTP API.
export const TENCENT_PUSH_URL = "wss://proxy.finance.qq.com/peasy/pgw/push/web";
export const TENCENT_MINUTE_TAGS = ["3", "4", "6", "30", "37"];

export interface MinuteSocket {
  readyState: number;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: (() => void) | null;
  onclose: (() => void) | null;
  send(data: string): void;
  close(): void;
}
type Connection = { socket: MinuteSocket; dispose: () => void };

export async function openTencentMinuteSocket(resolveProxy?: (url: string) => Promise<string>): Promise<Connection> {
  const proxy = await resolveProxy?.(TENCENT_PUSH_URL.replace(/^wss:/, "https:"));
  const first = proxy?.split(";")[0].trim();
  const match = first?.match(/^(PROXY|HTTPS)\s+(.+)$/i);
  const dispatcher = match ? new ProxyAgent(`${match[1].toUpperCase() === "HTTPS" ? "https" : "http"}://${match[2]}`) : undefined;
  try {
    const socket = new WebSocket(TENCENT_PUSH_URL, { dispatcher, headers: { Origin: "https://gu.qq.com" } });
    return { socket: socket as unknown as MinuteSocket, dispose: () => { void dispatcher?.destroy(); } };
  } catch (error) {
    void dispatcher?.destroy();
    throw error;
  }
}

export function mergeTencentQuote(points: MinutePoint[], code: string, fields: Record<string, unknown>, previousStamp = "") {
  const stamp = String(fields["30"] ?? "").replace(/\D/g, "");
  const price = positive(fields["3"]), prevClose = positive(fields["4"]);
  const cumulativeVolume = numeric(fields["6"]);
  if (!/^\d{14}$/.test(stamp) || stamp < previousStamp || !price || !prevClose || cumulativeVolume === undefined || cumulativeVolume < 0) return;
  const day = `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}`;
  const time = `${stamp.slice(8, 10)}:${stamp.slice(10, 12)}`;
  const hk = /^hk/i.test(code), halfDay = hk && isHongKongHalfDay(day);
  const morningEnd = hk ? "12:00" : "11:30";
  const close = halfDay ? "12:10" : hk ? "16:10" : "15:00";
  if (!((time >= "09:30" && time <= morningEnd) || (!halfDay && time >= "13:00" && time <= close) || (halfDay && time > "12:00" && time <= close))) return;
  const currentDay = points[0]?.day;
  if (currentDay && day < currentDay) return;
  const today = currentDay === day ? points : [];
  if (today.at(-1)?.time && time < today.at(-1)!.time) return;
  const earlier = today.filter(point => point.time < time);
  const previousVolume = earlier.reduce((sum, point) => sum + point.volume, 0);
  if (cumulativeVolume < previousVolume) return;
  const amount = numeric(fields["37"]);
  const averageField = fields[hk ? "73" : "51"];
  const avgPrice = positive(averageField) ?? (amount !== undefined && cumulativeVolume > 0
    ? amount * (hk ? 1 : 10000) / (cumulativeVolume * (hk ? 1 : 100)) : undefined);
  return {
    stamp,
    points: [...earlier, {
      day, time, price, priceText: sourceNumberText(fields["3"]),
      prevClose, prevCloseText: sourceNumberText(fields["4"]),
      volume: cumulativeVolume - previousVolume, avgPrice,
      avgPriceText: positive(averageField) ? sourceNumberText(averageField) : undefined
    }]
  };
}

function numeric(value: unknown) {
  if (value === "" || value === null || value === undefined) return;
  const result = Number(value);
  return Number.isFinite(result) ? result : undefined;
}
function positive(value: unknown) { const result = numeric(value); return result !== undefined && result > 0 ? result : undefined; }

type Options = {
  snapshot?: (code: string, signal: AbortSignal) => Promise<MinutePoint[]>;
  connect?: () => Promise<Connection>;
  pollMs?: number;
  reconcileMs?: number;
  retryMs?: number;
  timeoutMs?: number;
};

export class TencentMinuteFeed {
  private update: MinuteFeedUpdate;
  private connection?: Connection;
  private stopped = false;
  private epoch = 0;
  private retryCount = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private handshakeTimer?: ReturnType<typeof setTimeout>;
  private heartbeatTimer?: ReturnType<typeof setInterval>;
  private snapshotTimer?: ReturnType<typeof setInterval>;
  private fillRetryTimer?: ReturnType<typeof setTimeout>;
  private pendingSnapshot?: Promise<void>;
  private abort = new AbortController();
  private quoteFields: Record<string, unknown> = {};
  private quoteStamp = "";
  private quoteVersion = 0;
  private appliedQuoteVersion = 0;
  private liveVolumes = new Map<string, number>();
  private seeded = false;
  private subscribed = false;
  private lastMessage = 0;

  constructor(private id: string, private code: string, private mode: MinuteFeedMode,
    private notify: (update: MinuteFeedUpdate) => void, private options: Options = {}) {
    if (!/^(?:sh|sz|bj)\d{6}$|^hk\d{5}$/i.test(code)) throw new Error("不支持的股票代码");
    this.code = code.toLowerCase();
    this.update = { subscriptionId: id, code: this.code, mode, status: mode === "http" ? "polling" : "connecting", attempt: 0, points: [] };
  }

  start() {
    this.publish();
    if (this.mode === "http") this.scheduleSnapshots(this.options.pollMs ?? 2000);
    void this.refresh();
    if (this.mode === "websocket") void this.connect();
  }

  refresh() {
    if (this.stopped) return Promise.resolve();
    if (this.pendingSnapshot) return this.pendingSnapshot;
    const startedAt = Date.now();
    const signal = AbortSignal.any([this.abort.signal, AbortSignal.timeout(12000)]);
    this.pendingSnapshot = (this.options.snapshot ?? fetchTencentMinuteData)(this.code, signal).then(points => {
      if (this.stopped) return;
      if (!points.length && this.update.points.length) throw new Error("腾讯 HTTP 分时返回空数据，已保留现有行情");
      clearTimeout(this.fillRetryTimer);
      if (points[0]?.day && this.update.points[0]?.day && points[0].day < this.update.points[0].day) return;
      const pushed = this.update.points.filter(point => point.day === points[0]?.day &&
        (point.time > (points.at(-1)?.time ?? "") || (point.time === points.at(-1)?.time && (this.update.pushAt ?? 0) >= startedAt)));
      const byTime = new Map(points.map(point => [point.time, point]));
      for (const point of pushed) byTime.set(point.time, point);
      this.update.points = [...byTime.values()].sort((a, b) => a.time.localeCompare(b.time));
      // Inserting missing minutes changes the volume preceding a preserved live minute.
      // Recompute its delta from the cumulative push value to avoid double-counting the filled gap.
      const preservedTimes = new Set(pushed.map(point => point.time));
      let volumeBefore = 0;
      this.update.points = this.update.points.map(point => {
        const cumulative = preservedTimes.has(point.time) ? this.liveVolumes.get(`${point.day} ${point.time}`) : undefined;
        const next = cumulative !== undefined && cumulative >= volumeBefore ? { ...point, volume: cumulative - volumeBefore } : point;
        volumeBefore += next.volume;
        return next;
      });
      this.update.snapshotAt = Date.now();
      this.update.lastUpdateVia = "http";
      this.update.snapshotError = undefined;
      this.seeded = true;
      if (this.update.status === "error" && this.mode === "http") this.update.status = "polling";
      if (this.mode === "http") this.update.message = undefined;
      this.applyQuote();
      this.publish();
    }).catch(error => {
      if (this.stopped) return;
      this.update.snapshotError = error instanceof Error ? error.message : String(error);
      if (this.mode === "http") this.update.status = "error";
      else {
        clearTimeout(this.fillRetryTimer);
        this.fillRetryTimer = setTimeout(() => { void this.refresh(); }, 5000);
      }
      this.publish();
    }).finally(() => { this.pendingSnapshot = undefined; });
    return this.pendingSnapshot;
  }

  stop() {
    this.stopped = true;
    this.epoch++;
    this.abort.abort();
    clearTimeout(this.retryTimer);
    clearTimeout(this.fillRetryTimer);
    clearInterval(this.snapshotTimer);
    this.closeSocket();
  }

  requestRefresh() {
    if (this.mode === "websocket" && !this.connection && !this.stopped) {
      clearTimeout(this.retryTimer);
      void this.connect();
    }
    return this.refresh();
  }

  private publish() { if (!this.stopped) this.notify({ ...this.update, points: this.update.points.map(point => ({ ...point })) }); }
  private scheduleSnapshots(ms: number) {
    clearInterval(this.snapshotTimer);
    this.snapshotTimer = setInterval(() => { void this.refresh(); }, ms);
  }
  private closeSocket() {
    this.subscribed = false;
    clearTimeout(this.handshakeTimer);
    clearInterval(this.heartbeatTimer);
    const connection = this.connection;
    this.connection = undefined;
    if (connection) {
      connection.socket.onopen = connection.socket.onmessage = connection.socket.onerror = connection.socket.onclose = null;
      connection.socket.close();
      connection.dispose();
    }
  }
  private fail(message: string) {
    if (this.stopped) return;
    this.epoch++;
    this.closeSocket();
    this.update.status = "reconnecting";
    this.update.message = message;
    clearInterval(this.snapshotTimer);
    void this.refresh();
    clearTimeout(this.retryTimer);
    const delay = Math.min((this.options.retryMs ?? 1000) * 2 ** this.retryCount++, 30000);
    this.update.retryAt = Date.now() + delay;
    this.publish();
    this.retryTimer = setTimeout(() => { void this.connect(); }, delay);
  }
  private async connect() {
    const epoch = ++this.epoch;
    clearTimeout(this.handshakeTimer);
    this.update.attempt++;
    this.update.retryAt = undefined;
    this.update.status = this.update.attempt === 1 ? "connecting" : "reconnecting";
    this.publish();
    this.handshakeTimer = setTimeout(() => this.fail("WebSocket 订阅超时"), this.options.timeoutMs ?? 10000);
    try {
      const connection = await (this.options.connect ?? openTencentMinuteSocket)();
      if (this.stopped || epoch !== this.epoch) { connection.socket.close(); connection.dispose(); return; }
      this.connection = connection;
      const socket = connection.socket;
      socket.onopen = () => {
        if (epoch !== this.epoch) return;
        socket.send(JSON.stringify({ cmdId: 101, topic: "quote_qt", topicDataJson: JSON.stringify({ subList: [{ code: [this.code], tag: [...TENCENT_MINUTE_TAGS, /^hk/i.test(this.code) ? "73" : "51"] }] }) }));
        this.lastMessage = Date.now();
        this.heartbeatTimer = setInterval(() => {
          if (Date.now() - this.lastMessage > 45000) { this.fail("WebSocket 心跳超时"); return; }
          if (socket.readyState === 1) socket.send(JSON.stringify({ cmdId: 103, topic: "", topicDataJson: "" }));
        }, 15000);
      };
      socket.onmessage = event => {
        if (epoch !== this.epoch || this.stopped) return;
        this.lastMessage = Date.now();
        try {
          const message = JSON.parse(String(event.data));
          const data = typeof message.topicDataJson === "string" ? JSON.parse(message.topicDataJson || "{}") : message.topicDataJson;
          if (message.topic === "quote_qt" && message.cmdId === 101) {
            if (!(data?.subNum > 0)) { this.fail("腾讯未接受行情订阅"); return; }
            clearTimeout(this.handshakeTimer);
            this.retryCount = 0;
            this.subscribed = true;
            this.update.status = "subscribed";
            this.update.message = undefined;
            this.update.retryAt = undefined;
            this.scheduleSnapshots(this.options.reconcileMs ?? 60000);
            void (async () => {
              await this.pendingSnapshot;
              if (!this.stopped && epoch === this.epoch) await this.refresh();
            })();
            this.publish();
          } else if (message.topic === "quote_qt" && message.cmdId === 201 && Array.isArray(data?.qt)) {
            for (const quote of data.qt) {
              if (String(quote.code).toLowerCase() !== this.code || !quote.kv || typeof quote.kv !== "object" || Array.isArray(quote.kv)) continue;
              const stamp = String(quote.kv["30"] ?? this.quoteFields["30"] ?? "").replace(/\D/g, "");
              if (!/^\d{14}$/.test(stamp) || stamp < this.quoteStamp) continue;
              // Do not carry yesterday's fields into a new session's partial update.
              if (stamp.slice(0, 8) !== String(this.quoteFields["30"] ?? "").slice(0, 8)) this.quoteFields = {};
              const last = this.update.points.at(-1);
              if (last?.day?.replace(/-/g, "") === stamp.slice(0, 8)) {
                this.quoteFields["4"] ??= last.prevCloseText ?? last.prevClose;
                this.quoteFields["6"] ??= this.update.points.reduce((sum, point) => sum + point.volume, 0);
              }
              Object.assign(this.quoteFields, quote.kv);
              this.quoteFields["30"] = stamp;
              this.quoteVersion++;
              const time = `${stamp.slice(8, 10)}:${stamp.slice(10, 12)}`;
              const timeline = minuteTimeline(this.update.points, this.code);
              if (last && (stamp.slice(0, 8) > (last.day ?? "").replace(/-/g, "") || timeline.indexOf(time) - timeline.indexOf(last.time) > 1)) void this.refresh();
              this.applyQuote();
            }
            this.publish();
          }
        } catch { this.fail("腾讯推送数据格式异常"); }
      };
      socket.onerror = () => { if (epoch === this.epoch) this.fail("WebSocket 连接失败"); };
      socket.onclose = () => { if (epoch === this.epoch) this.fail("WebSocket 已断开"); };
    } catch { if (!this.stopped && epoch === this.epoch) this.fail("WebSocket 无法建立连接"); }
  }
  private applyQuote() {
    if (!this.seeded || !this.subscribed || this.connection?.socket.readyState !== 1 || this.quoteVersion === this.appliedQuoteVersion) return;
    const merged = mergeTencentQuote(this.update.points, this.code, this.quoteFields, this.quoteStamp);
    if (!merged) return;
    this.appliedQuoteVersion = this.quoteVersion;
    this.quoteStamp = merged.stamp;
    const latest = merged.points.at(-1)!;
    if (this.update.points[0]?.day !== latest.day) this.liveVolumes.clear();
    this.liveVolumes.set(`${latest.day} ${latest.time}`, Number(this.quoteFields["6"]));
    this.update.points = merged.points;
    this.update.pushAt = Date.now();
    this.update.lastUpdateVia = "websocket";
    this.update.status = "live";
    this.update.message = undefined;
  }
}
