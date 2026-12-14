import type { NineTurnSignal } from "../../shared/nineTurn";
import type { ECharts } from "echarts/core";

export const indicatorColors = { red: "#e3473d", teal: "#179c9a" };

export function priceVolumeMark(key: string, price: number, text: string, breakout: boolean) {
  const color = breakout ? indicatorColors.red : indicatorColors.teal;
  return {
    name: breakout ? "breakout" : "accumulation", value: text, coord: [key, price],
    symbol: "circle", symbolSize: 0,
    label: {
      show: true, position: "bottom", distance: 5, align: "center",
      formatter: text, color, fontSize: 11, lineHeight: 14,
      textBorderColor: "#ffffff", textBorderWidth: 2
    }
  };
}

export function showIntermediateNineTurn(count: number, width: number, span: number) {
  return width / Math.max(1, count * span / 100) >= 12;
}

export function refreshNineTurnLabels(chart: ECharts, seriesId: string, count: number, width: number, span: number) {
  type Mark = {
    name?: string; value?: number | string; coord?: Array<string | number>; badgePosition?: "top" | "bottom";
    label?: { show?: boolean; position?: string; formatter?: string; fontSize?: number; lineHeight?: number; distance?: number; rich?: { stem?: { height?: number }; badge?: { width?: number; height?: number } } };
  };
  const option = chart.getOption() as { series?: Array<{ id?: string; markPoint?: { data?: Mark[] } }> };
  const marks = option.series?.find(series => series.id === seriesId)?.markPoint?.data;
  if (!marks) return;
  const showAll = showIntermediateNineTurn(count, width, span);
  const pixel = (mark: Mark) => mark.coord ? chart.convertToPixel({ seriesId }, mark.coord) as number[] : undefined;
  const signalLabels = marks.filter(mark => mark.name === "breakout" || mark.name === "accumulation").flatMap(mark => {
    const point = pixel(mark);
    if (!point) return [];
    const width = (mark.label?.fontSize ?? 11) * String(mark.value ?? "").length;
    const top = point[1] + (mark.label?.distance ?? 5);
    return [{ left: point[0] - width / 2, right: point[0] + width / 2, top, bottom: top + (mark.label?.lineHeight ?? 14) }];
  });
  let changed = false;
  const data = marks.map(mark => {
    if (mark.name !== "nine-turn") return mark;
    const show = showAll || mark.value === 9;
    if (mark.value !== 9) {
      if (mark.label?.show === show) return mark;
      changed = true;
      return { ...mark, label: { ...mark.label, show } };
    }
    let position = mark.badgePosition ?? "bottom", stemHeight = 7;
    const point = pixel(mark);
    // Keep the completed-9 badge clear of nearby accumulation/breakout text.
    if (position === "bottom" && point && signalLabels.some(label => point[0] + 11 > label.left && point[0] - 11 < label.right && point[1] + 30 > label.top && point[1] + 6 < label.bottom)) {
      if (chart.containPixel({ gridIndex: 0 }, [point[0], point[1] - 30])) position = "top";
      else stemHeight = 44;
    }
    if (mark.label?.show === show && mark.label?.position === position && mark.label?.rich?.stem?.height === stemHeight) return mark;
    changed = true;
    return { ...mark, label: {
      ...mark.label, show, position,
      formatter: position === "bottom" ? "{stem| }\n{badge|9}" : "{badge|9}\n{stem| }",
      rich: { ...mark.label?.rich, stem: { ...mark.label?.rich?.stem, height: stemHeight, lineHeight: stemHeight } }
    } };
  });
  if (changed) chart.setOption({ series: [{ id: seriesId, markPoint: { data } }] });
}

export function nineTurnMarks(signals: Array<NineTurnSignal | null>, anchors: Array<{ key: string; high: number; low: number }>, colors: { up: string; down: string }, showIntermediate = true, placement: "direction" | "below" = "direction") {
  return signals.flatMap((signal, index) => {
    if (!signal) return [];
    const up = signal.direction === "up";
    const completed = signal.count === 9;
    const below = placement === "below" || !up;
    const anchor = anchors[index];
    return [{
      name: "nine-turn",
      badgePosition: below ? "bottom" : "top",
      coord: [anchor.key, up ? anchor.high : anchor.low],
      value: signal.count,
      symbol: "circle", symbolSize: completed ? 4 : 0,
      itemStyle: { color: completed ? indicatorColors.red : "transparent" },
      label: {
        show: showIntermediate || completed,
        formatter: completed ? below ? "{stem| }\n{badge|9}" : "{badge|9}\n{stem| }" : String(signal.count),
        position: below ? "bottom" : "top", align: "center",
        distance: completed ? 1 : 5, color: up ? colors.up : colors.down,
        fontSize: completed ? 13 : 10, fontWeight: completed ? "bold" : "normal",
        rich: {
          stem: { backgroundColor: indicatorColors.red, width: 1, fontSize: 0, lineHeight: 7, height: 7, align: "center" },
          badge: { color: indicatorColors.red, backgroundColor: "rgba(227,71,61,0.17)", width: 18, height: 20, lineHeight: 20, borderRadius: 1, fontSize: 13, fontWeight: "bold", fontStyle: "italic", align: "center" }
        }
      }
    }];
  });
}
