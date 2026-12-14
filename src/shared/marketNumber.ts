import type { MinutePoint } from "./types";

// Keep source text alongside numeric chart values, including trailing decimal zeroes.
export function sourceNumberText(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return;
  const text = String(value).trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text) || !Number.isFinite(Number(text))) return;
  return text;
}

export function sourceDecimalPlaces(value: unknown): number {
  const text = sourceNumberText(value);
  if (!text) return 0;
  const [base, exponent = "0"] = text.toLowerCase().split("e");
  return Math.min(100, Math.max(0, (base.split(".")[1]?.length ?? 0) - Number(exponent)));
}

export function minutePricePrecision(points: MinutePoint[]): number {
  return points.reduce((digits, point) => Math.max(digits,
    sourceDecimalPlaces(point.priceText ?? point.price),
    sourceDecimalPlaces(point.prevCloseText ?? point.prevClose)), 0);
}

export function formatMinutePrice(value: number | undefined, sourceText?: string, derivedPrecision?: number): string {
  if (value === undefined || !Number.isFinite(value)) return "--";
  const text = sourceNumberText(sourceText);
  if (text !== undefined && Number(text) === value) return text;
  return derivedPrecision === undefined ? String(value) : value.toFixed(derivedPrecision);
}
