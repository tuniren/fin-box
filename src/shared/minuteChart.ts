import type { MinutePoint } from "./types";
import { isHongKongHalfDay } from "./tradingHours";

export function minuteTimeline(points: MinutePoint[], code: string) {
  const hongKong = /^hk/i.test(code);
  const halfDay = hongKong && isHongKongHalfDay(points[0]?.day ?? "");
  const times = new Set<string>();
  const addSession = (start: number, end: number) => {
    for (let minute = start; minute <= end; minute++) times.add(`${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`);
  };
  addSession(9 * 60 + 30, hongKong ? 12 * 60 : 11 * 60 + 30);
  if (!halfDay) addSession(13 * 60, hongKong ? 16 * 60 : 15 * 60);
  // Include actual Hong Kong closing auction points without padding future auction time.
  for (const point of points) times.add(point.time);
  return [...times].sort();
}

export function minutePriceBounds(points: MinutePoint[], marker?: number) {
  const reference = points.find(point => point.prevClose && point.prevClose > 0)?.prevClose;
  const values = points.flatMap(point => [point.price, point.avgPrice]).filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value > 0);
  if (marker !== undefined && Number.isFinite(marker) && marker > 0) values.push(marker);
  if (reference) values.push(reference);
  if (!values.length) return { min: 0, max: 1, reference };
  const low = Math.min(...values), high = Math.max(...values);
  const center = reference ?? (low + high) / 2;
  const span = Math.max(Math.abs(high - center), Math.abs(low - center), center * 0.002) * 1.08;
  return { min: center - span, max: center + span, reference };
}
