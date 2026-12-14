export type NineTurnSignal = {
  direction: "up" | "down";
  count: number;
};

// Setup count: compare each close with the close four bars earlier.
// Equal/invalid closes break the sequence. Show 1–9 once per uninterrupted run;
// bars after 9 do not start another setup until the condition breaks or reverses.
// This is the nine-bar setup, without a price-flip prerequisite or a 13-bar countdown.
export function calculateNineTurn(closes: readonly number[], sessions?: readonly (string | undefined)[]): Array<NineTurnSignal | null> {
  let direction: NineTurnSignal["direction"] | undefined;
  let count = 0;
  return closes.map((close, index) => {
    const previous = closes[index - 4];
    if (sessions && index > 0 && sessions[index] !== sessions[index - 1]) { direction = undefined; count = 0; }
    const valid = (!sessions || sessions[index] === sessions[index - 4]) && Number.isFinite(close) && close > 0 && Number.isFinite(previous) && previous > 0;
    const next = valid && close !== previous ? close > previous ? "up" : "down" : undefined;
    if (!next) {
      direction = undefined;
      count = 0;
      return null;
    }
    count = next === direction ? count + 1 : 1;
    direction = next;
    return count <= 9 ? { direction: next, count } : null;
  });
}
