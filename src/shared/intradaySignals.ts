import type { MinutePoint } from "./types";

export type IntradaySignalOptions = {
  window: number;
  volumeMultiplier: number;
  accumulationPressure: number;
  maxRangePercent: number;
  cooldown: number;
};

export const defaultIntradaySignalOptions: IntradaySignalOptions = {
  window: 20, volumeMultiplier: 2, accumulationPressure: 0.3, maxRangePercent: 0.8, cooldown: 10
};

export function normalizeIntradaySignalOptions(input: Partial<IntradaySignalOptions> = {}): IntradaySignalOptions {
  const value = (key: keyof IntradaySignalOptions, min: number, max: number, integer = false) => {
    const raw = input[key];
    const result = typeof raw === "number" && Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : defaultIntradaySignalOptions[key];
    return integer ? Math.round(result) : result;
  };
  return {
    window: value("window", 5, 120, true), volumeMultiplier: value("volumeMultiplier", 1, 10),
    accumulationPressure: value("accumulationPressure", 0.05, 1), maxRangePercent: value("maxRangePercent", 0.1, 5),
    cooldown: value("cooldown", 1, 120, true)
  };
}

export type IntradaySignalPoint = {
  obv?: number;
  pressure?: number;
  volumeRatio?: number;
  channelHigh?: number;
  channelLow?: number;
  rangePercent?: number;
  accumulation: boolean;
  breakout: boolean;
};

// OBV follows TA-Lib's close-direction rule (unchanged close adds zero).
// The channel uses observed minute prices, not unavailable intraminute highs/lows.
// Signal thresholds are this project's explicit composition of these public indicators.
// Reference windows never include future points, and breakout thresholds exclude the current minute.
export function calculateIntradaySignals(points: readonly MinutePoint[], input: Partial<IntradaySignalOptions> = {}): IntradaySignalPoint[] {
  const options = normalizeIntradaySignalOptions(input);
  let session: MinutePoint[] = [];
  let obvs: number[] = [];
  let wasAccumulating = false;
  let lastAccumulation = -Infinity, lastBreakout = -Infinity;
  return points.map(point => {
    const result: IntradaySignalPoint = { accumulation: false, breakout: false };
    const previous = session.at(-1);
    if (!Number.isFinite(point.price) || point.price <= 0 || !Number.isFinite(point.volume) || point.volume < 0 || (previous && previous.day !== point.day)) {
      session = []; obvs = []; wasAccumulating = false; lastAccumulation = lastBreakout = -Infinity;
    }
    if (!Number.isFinite(point.price) || point.price <= 0 || !Number.isFinite(point.volume) || point.volume < 0) return result;
    const last = session.at(-1);
    const obv = last ? obvs.at(-1)! + Math.sign(point.price - last.price) * point.volume : point.volume;
    const index = session.length;
    result.obv = obv;
    if (index >= options.window) {
      const past = session.slice(-options.window);
      const priorVolume = past.reduce((total, item) => total + item.volume, 0);
      result.volumeRatio = priorVolume > 0 ? point.volume / (priorVolume / options.window) : undefined;
      result.channelHigh = Math.max(...past.map(item => item.price));
      result.channelLow = Math.min(...past.map(item => item.price));
      const recent = [...past.slice(1), point];
      const recentVolume = recent.reduce((total, item) => total + item.volume, 0);
      result.pressure = recentVolume > 0 ? (obv - obvs[index - options.window]) / recentVolume : undefined;
      const average = recent.reduce((total, item) => total + item.price, 0) / options.window;
      result.rangePercent = (Math.max(...recent.map(item => item.price)) - Math.min(...recent.map(item => item.price))) / average * 100;
      const accumulating = result.pressure !== undefined && result.pressure >= options.accumulationPressure && result.rangePercent <= options.maxRangePercent && point.price >= past[0].price;
      result.accumulation = accumulating && !wasAccumulating && index - lastAccumulation >= options.cooldown;
      if (result.accumulation) lastAccumulation = index;
      wasAccumulating = accumulating;
      result.breakout = point.price > result.channelHigh && result.volumeRatio !== undefined && result.volumeRatio >= options.volumeMultiplier && point.volume > 0 && index - lastBreakout >= options.cooldown;
      if (result.breakout) lastBreakout = index;
    }
    session.push(point); obvs.push(obv);
    return result;
  });
}
