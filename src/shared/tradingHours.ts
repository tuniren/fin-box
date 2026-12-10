// Quote polling covers the auctions as well as the regular stock sessions.
export function isQuoteRefreshTime(hasHongKongStocks: boolean, timestamp = Date.now()): boolean {
  // Both exchanges use UTC+8 year-round, regardless of the device time zone.
  const exchangeTime = new Date(timestamp + 8 * 60 * 60 * 1000);
  const weekday = exchangeTime.getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  const hhmm = exchangeTime.getUTCHours() * 100 + exchangeTime.getUTCMinutes();
  if (hasHongKongStocks) {
    if (isHongKongHalfDay(exchangeTime.toISOString().slice(0, 10))) {
      // The Shanghai index is always fetched alongside the watchlist.
      return (hhmm >= 900 && hhmm <= 1210) || (hhmm >= 1300 && hhmm <= 1500);
    }
    return (hhmm >= 900 && hhmm <= 1200) || (hhmm >= 1300 && hhmm <= 1610);
  }
  return (hhmm >= 915 && hhmm <= 1130) || (hhmm >= 1300 && hhmm <= 1500);
}
const lunarDate = new Intl.DateTimeFormat("en-u-ca-chinese", {
  timeZone: "UTC", month: "numeric", day: "numeric"
});

// HKEX half days are the trading-day eves of Christmas, New Year and Lunar New Year.
export function isHongKongHalfDay(day: string): boolean {
  if (day.endsWith("-12-24") || day.endsWith("-12-31")) return true;
  if (!/^\d{4}-0[12]-\d{2}$/.test(day)) return false;
  const tomorrow = Date.parse(day + "T00:00:00Z") + 86_400_000;
  if (!Number.isFinite(tomorrow)) return false;
  const parts = lunarDate.formatToParts(tomorrow);
  return parts.some(p => p.type === "month" && p.value === "1") &&
    parts.some(p => p.type === "day" && p.value === "1");
}

