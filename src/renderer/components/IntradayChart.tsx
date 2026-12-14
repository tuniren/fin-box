import * as echarts from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { DataZoomComponent, GridComponent, MarkLineComponent, MarkPointComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";
import type { MinutePoint, Theme } from "../../shared/types";
import { minutePriceBounds, minuteTimeline } from "../../shared/minuteChart";
import { formatSigned } from "../utils";
import { formatMinutePrice, minutePricePrecision } from "../../shared/marketNumber";
import { useI18n } from "../i18n";
import { calculateNineTurn } from "../../shared/nineTurn";
import { indicatorColors, nineTurnMarks, priceVolumeMark, refreshNineTurnLabels, showIntermediateNineTurn } from "./indicatorMarks";
import { calculateIntradaySignals, type IntradaySignalOptions } from "../../shared/intradaySignals";

echarts.use([BarChart, LineChart, DataZoomComponent, GridComponent, MarkLineComponent, MarkPointComponent, TooltipComponent, CanvasRenderer]);
export type MinuteZoomCommand = { action: "in" | "out" | "reset"; sequence: number };

export function IntradayChart({ points, code, theme, markerPrice, command, nineTurn = true, showSignals = true, signalOptions, onSelectPoint }: {
  points: MinutePoint[]; code: string; theme: Theme; markerPrice?: number;
  command: MinuteZoomCommand; nineTurn?: boolean; onSelectPoint: (index: number | undefined) => void;
  showSignals?: boolean; signalOptions?: IntradaySignalOptions;
}) {
  const { t, locale } = useI18n();
  const element = useRef<HTMLDivElement>(null);
  const instance = useRef<echarts.ECharts | null>(null);
  const zoom = useRef({ start: 0, end: 100 });
  const selected = useRef<{ day?: string; time: string } | undefined>(undefined);
  const pointer = useRef<{ x: number; y: number } | undefined>(undefined);
  const current = useRef({ points, onSelectPoint });
  current.current = { points, onSelectPoint };

  useEffect(() => {
    if (!element.current) return;
    const chart = echarts.init(element.current, undefined, { renderer: "canvas" });
    instance.current = chart;
    selected.current = undefined;
    pointer.current = undefined;
    const updateMarkerDensity = () => {
      refreshNineTurnLabels(chart, "minute-price", minuteTimeline(current.current.points, code).length, chart.getWidth() - 132, zoom.current.end - zoom.current.start);
    };
    const rememberZoom = () => {
      const option = chart.getOption() as { dataZoom?: Array<{ start: number; end: number }> };
      const range = option.dataZoom?.[0];
      if (range) zoom.current = { start: range.start, end: range.end };
      updateMarkerDensity();
    };
    const select = (event: unknown) => {
      const info = event as { axesInfo?: Array<{ value: string | number }>; name?: string };
      const value = info.axesInfo?.[0]?.value ?? info.name;
      const times = minuteTimeline(current.current.points, code);
      const time = typeof value === "number" ? times[value] : value;
      const index = current.current.points.findIndex(point => point.time === time);
      if (index < 0) return;
      const point = current.current.points[index];
      selected.current = { day: point.day, time: point.time };
      current.current.onSelectPoint(index);
    };
    const hidePoint = () => {
      selected.current = undefined;
      pointer.current = undefined;
      chart.dispatchAction({ type: "hideTip" });
      chart.dispatchAction({ type: "updateAxisPointer", currTrigger: "leave" });
      current.current.onSelectPoint(undefined);
    };
    // Keep the hovered minute through quote refreshes, but clear it when the pointer leaves.
    const showPoint = (event: { offsetX: number; offsetY: number }) => {
      const pixel = [event.offsetX, event.offsetY];
      if (!chart.containPixel({ gridIndex: 0 }, pixel) && !chart.containPixel({ gridIndex: 1 }, pixel)) { hidePoint(); return; }
      const index = chart.convertFromPixel({ xAxisIndex: 0 }, event.offsetX) as number;
      const time = minuteTimeline(current.current.points, code)[Math.round(index)];
      if (!current.current.points.some(point => point.time === time)) { hidePoint(); return; }
      pointer.current = { x: event.offsetX, y: event.offsetY };
      chart.dispatchAction({ type: "showTip", x: event.offsetX, y: event.offsetY });
    };
    const reset = () => {
      hidePoint();
      chart.dispatchAction({ type: "dataZoom", start: 0, end: 100 });
    };
    chart.on("datazoom", rememberZoom);
    chart.on("updateAxisPointer", select);
    chart.on("click", select);
    chart.getZr().on("mousemove", showPoint);
    chart.getZr().on("click", showPoint);
    chart.getZr().on("globalout", hidePoint);
    chart.getZr().on("dblclick", reset);
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { chart.resize(); updateMarkerDensity(); });
    });
    observer.observe(element.current);
    return () => {
      observer.disconnect(); cancelAnimationFrame(frame);
      chart.getZr().off("mousemove", showPoint); chart.getZr().off("click", showPoint); chart.getZr().off("dblclick", reset);
      chart.getZr().off("globalout", hidePoint);
      chart.dispose(); instance.current = null;
    };
  }, [code]);

  useEffect(() => {
    const chart = instance.current;
    if (!chart) return;
    const times = minuteTimeline(points, code);
    const byTime = new Map(points.map((point, index) => [point.time, { point, index }]));
    const nineSignals = calculateNineTurn(points.map(point => point.price), points.map(point => point.day));
    const volumeSignals = calculateIntradaySignals(points, signalOptions);
    const signalMarks = showSignals ? volumeSignals.flatMap((signal, index) => {
      if (!signal.accumulation && !signal.breakout) return [];
      const text = [signal.accumulation ? t("minute.accumulation") : "", signal.breakout ? t("minute.breakout") : ""].filter(Boolean).join("·");
      return [priceVolumeMark(points[index].time, points[index].price, text, signal.breakout)];
    }) : [];
    const redSegments = new Set<string>(), tealSegments = new Set<string>();
    const emphasize = (index: number, length: number, target: Set<string>) => {
      for (let start = Math.max(0, index - length); start <= index; start++) {
        if (points[start].day === points[index].day) target.add(points[start].time);
      }
    };
    points.forEach((_, index) => {
      if (nineTurn && nineSignals[index]?.count === 9) emphasize(index, 3, redSegments);
      if (showSignals && volumeSignals[index].breakout) emphasize(index, 2, redSegments);
      if (showSignals && volumeSignals[index].accumulation) emphasize(index, 2, tealSegments);
    });
    const hongKong = /^hk/i.test(code);
    const midday = hongKong ? "12:00" : "11:30";
    const labels = new Set(hongKong ? ["09:30", "10:30", "12:00", "14:00", "16:00"] : ["09:30", "10:30", "11:30", "14:00", "15:00"]);
    const bounds = minutePriceBounds(points, markerPrice);
    const digits = minutePricePrecision(points);
    const formatPrice = (value: number) => formatMinutePrice(value, undefined, digits);
    const color = (value: number) => bounds.reference ? value > bounds.reference ? theme.color_up : value < bounds.reference ? theme.color_down : "#687780" : "#687780";
    const marks = [];
    if (bounds.reference) marks.push({ yAxis: bounds.reference, label: { formatter: t("minute.previousClose"), position: "insideEndTop" }, lineStyle: { color: "#94a3b8", type: "dashed" } });
    if (markerPrice && markerPrice > 0) marks.push({ yAxis: markerPrice, label: { formatter: `${t("minute.referencePrice")} ${formatPrice(markerPrice)}`, position: "insideStartTop" }, lineStyle: { color: "#8b5cf6", type: "dashed" } });
    const zoomState = zoom.current;
    chart.setOption({
      animation: false,
      textStyle: { fontFamily: "system-ui, sans-serif", fontSize: 11, color: "#64748b" },
      grid: [{ left: 64, right: 68, top: 22, height: "61%" }, { left: 64, right: 68, top: "73%", bottom: 30 }],
      tooltip: {
        trigger: "axis", triggerOn: "none", hideDelay: 0, confine: true, backgroundColor: "rgba(255,255,255,0.97)", borderColor: "#dbe3ec",
        axisPointer: { type: "cross", label: { backgroundColor: "#52657b" } },
        formatter: (input: unknown) => {
          const items = input as Array<{ axisValue?: string; dataIndex?: number }>;
          const item = items[0];
          const time = item?.axisValue ?? times[item?.dataIndex ?? -1];
          const point = byTime.get(time ?? "")?.point;
          if (!point) return "";
          const change = point.prevClose ? formatSigned((point.price / point.prevClose - 1) * 100, 2) + "%" : "--";
          const signal = nineTurn ? nineSignals[byTime.get(time ?? "")!.index] : undefined;
          const nineText = signal ? `<br>${t("minute.nineTurn")}: ${t(signal.direction === "up" ? "minute.upSequence" : "minute.downSequence")} ${signal.count}/9` : "";
          const volumeSignal = showSignals ? volumeSignals[byTime.get(time ?? "")!.index] : undefined;
          const signalText = volumeSignal?.accumulation || volumeSignal?.breakout ? `<br>${[volumeSignal.accumulation ? t("minute.accumulation") : "", volumeSignal.breakout ? t("minute.breakout") : ""].filter(Boolean).join("·")} · OBV ${((volumeSignal.pressure ?? 0) * 100).toFixed(0)}% · ${t("minute.volumeRatio")} ${(volumeSignal.volumeRatio ?? 0).toFixed(2)}×` : "";
          return `<b>${point.day ?? ""} ${point.time}</b><br>${t("minute.price")}: ${formatMinutePrice(point.price, point.priceText)}<br>${t("minute.average")}: ${formatMinutePrice(point.avgPrice, point.avgPriceText, digits)}<br>${t("minute.change")}: ${change}<br>${t("minute.volume")}: ${point.volume.toLocaleString(locale)} ${/^hk/i.test(code) ? t("minute.shares") : t("minute.lots")}${nineText}${signalText}`;
        }
      },
      axisPointer: { link: [{ xAxisIndex: [0, 1] }], snap: true },
      xAxis: [0, 1].map(index => ({
        type: "category", gridIndex: index, data: times, boundaryGap: false,
        axisLine: { lineStyle: { color: "#dce4ee" } }, axisTick: { show: false },
        axisLabel: { show: index === 1, hideOverlap: true, interval: (_index: number, value: string) => labels.has(value),
          formatter: (value: string) => value === midday && times.includes("13:00") ? `${midday}/13:00` : value,
          showMinLabel: true, showMaxLabel: true, color: "#64748b" },
        axisPointer: { show: true, label: { show: index === 1 } }, splitLine: { show: false }
      })),
      yAxis: [
        { type: "value", gridIndex: 0, min: bounds.min, max: bounds.max, interval: (bounds.max - bounds.min) / 4,
          axisPointer: { snap: false, label: { formatter: (params: { value: number }) => formatPrice(params.value) } },
          axisLabel: { formatter: formatPrice, color }, splitLine: { lineStyle: { color: "#edf1f6", type: "dashed" } } },
        { type: "value", gridIndex: 0, min: bounds.min, max: bounds.max, interval: (bounds.max - bounds.min) / 4, position: "right",
          axisPointer: { snap: false, label: { show: !!bounds.reference, formatter: (params: { value: number }) => `${formatSigned((params.value / (bounds.reference ?? 1) - 1) * 100, 2)}%` } },
          axisLabel: { show: !!bounds.reference, formatter: (value: number) => `${formatSigned((value / (bounds.reference ?? 1) - 1) * 100, 2)}%`, color }, splitLine: { show: false } },
        { type: "value", gridIndex: 1, splitNumber: 2, axisLabel: { formatter: (value: number) => value >= 10000 ? `${(value / 10000).toFixed(1)}${t("minute.tenThousand")}` : Math.round(value).toString() }, splitLine: { lineStyle: { color: "#f1f5f9" } } }
      ],
      dataZoom: [
        { id: "minute-inside", type: "inside", xAxisIndex: [0, 1], filterMode: "none", zoomOnMouseWheel: true, moveOnMouseMove: true, moveOnMouseWheel: false, minSpan: 5, ...zoomState }
      ],
      series: [
        { id: "minute-price", name: t("minute.price"), type: "line", data: times.map(time => byTime.get(time)?.point.price ?? null),
          showSymbol: false, connectNulls: false, lineStyle: { color: "#666d77", width: 1.6 }, itemStyle: { color: "#666d77" },
          markLine: { silent: true, symbol: "none", data: marks },
          markPoint: { silent: true, symbol: "circle", symbolSize: 1, data: [...(nineTurn ? nineTurnMarks(nineSignals, points.map(point => ({ key: point.time, high: point.price, low: point.price })), { up: indicatorColors.red, down: indicatorColors.teal }, showIntermediateNineTurn(times.length, chart.getWidth() - 132, zoomState.end - zoomState.start), "below") : []), ...signalMarks] } },
        { id: "minute-average", name: t("minute.average"), type: "line", data: times.map(time => byTime.get(time)?.point.avgPrice ?? null),
          showSymbol: false, connectNulls: false, lineStyle: { color: "#d99b16", width: 1.4 }, itemStyle: { color: "#d99b16" } },
        { id: "minute-volume", name: t("minute.volume"), type: "bar", xAxisIndex: 1, yAxisIndex: 2, barMaxWidth: 8,
          data: times.map(time => { const row = byTime.get(time); return row ? { value: row.point.volume, itemStyle: { color: row.point.price >= (points[row.index - 1]?.price ?? row.point.prevClose ?? row.point.price) ? theme.color_up : theme.color_down, opacity: 0.65 } } : null; }) },
        ...([{ id: "minute-accumulation-segments", times: tealSegments, color: indicatorColors.teal }, { id: "minute-signal-segments", times: redSegments, color: indicatorColors.red }]).map(segment => ({
          id: segment.id, type: "line", silent: true, z: 4, showSymbol: false, connectNulls: false,
          data: times.map(time => segment.times.has(time) ? byTime.get(time)?.point.price ?? null : null),
          lineStyle: { color: segment.color, width: 2.3 }, tooltip: { show: false }, emphasis: { disabled: true }
        }))
      ]
    }, { notMerge: true });
    refreshNineTurnLabels(chart, "minute-price", times.length, chart.getWidth() - 132, zoomState.end - zoomState.start);
    const selection = selected.current;
    if (selection) {
      const point = byTime.get(selection.time)?.point;
      if (point && point.day === selection.day && pointer.current) {
        // Restore the actual cursor coordinates; a series dataIndex would move the horizontal line to the quote price.
        chart.dispatchAction({ type: "showTip", ...pointer.current });
      } else {
        selected.current = undefined;
        pointer.current = undefined;
        onSelectPoint(undefined);
      }
    }
  }, [points, code, theme, markerPrice, nineTurn, showSignals, signalOptions, locale, t]);

  useEffect(() => {
    const chart = instance.current;
    if (!chart) return;
    if (command.action === "reset") {
      selected.current = undefined;
      pointer.current = undefined;
      chart.dispatchAction({ type: "hideTip" });
      chart.dispatchAction({ type: "updateAxisPointer", currTrigger: "leave" });
      chart.dispatchAction({ type: "dataZoom", start: 0, end: 100 });
      current.current.onSelectPoint(undefined);
      return;
    }
    const { start, end } = zoom.current;
    const width = Math.min(100, Math.max(5, (end - start) * (command.action === "in" ? 0.7 : 1.4)));
    const nextStart = Math.min(100 - width, Math.max(0, (start + end - width) / 2));
    chart.dispatchAction({ type: "dataZoom", start: nextStart, end: nextStart + width });
  }, [command]);

  return <div className="minute-chart fill" ref={element} role="img" aria-label={t("minute.chartLabel")} />;
}
