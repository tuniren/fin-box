import type { WatchFloatStyle } from "./types";

export const defaultWatchFloatStyle: WatchFloatStyle = {
  font_family: "Microsoft YaHei",
  font_size: 12,
  text_color: "#334155",
  column_colors: {
    name: "#334155",
    price: "#334155",
    change: "#334155",
    day_profit: "#334155"
  },
  metric_colors: {
    change: { up: "#334155", down: "#334155" },
    day_profit: { up: "#334155", down: "#334155" }
  },
  background_color: "#ffffff",
  background_opacity: 0,
  border_color: "#334155",
  show_border: false
};

export const builtInWatchFloatProfiles: Record<string, WatchFloatStyle> = {
  simple: defaultWatchFloatStyle,
  sublime: {
    ...defaultWatchFloatStyle,
    font_family: "Consolas",
    font_size: 12,
    text_color: "#f8f8f2",
    column_colors: {
      name: "#f8f8f2",
      price: "#a6e22e",
      change: "#66d9ef",
      day_profit: "#fd971f"
    },
    metric_colors: {
      change: { up: "#a6e22e", down: "#f92672" },
      day_profit: { up: "#a6e22e", down: "#f92672" }
    },
    background_color: "#272822",
    background_opacity: 0.86,
    border_color: "#49483e",
    show_border: true
  },
  "赛博朋克": {
    ...defaultWatchFloatStyle,
    font_family: "Microsoft YaHei",
    font_size: 12,
    text_color: "#e7f9ff",
    column_colors: {
      name: "#e7f9ff",
      price: "#00f5ff",
      change: "#ff2bd6",
      day_profit: "#f9f871"
    },
    metric_colors: {
      change: { up: "#00f5ff", down: "#ff2bd6" },
      day_profit: { up: "#f9f871", down: "#ff2bd6" }
    },
    background_color: "#080b1f",
    background_opacity: 0.78,
    border_color: "#00f5ff",
    show_border: true
  },
  "北欧": {
    font_family: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
    font_size: 12,
    text_color: "#eceff4",
    column_colors: { name: "#eceff4", price: "#88c0d0", change: "#eceff4", day_profit: "#eceff4" },
    metric_colors: {
      change: { up: "#e88a91", down: "#a3be8c" },
      day_profit: { up: "#e88a91", down: "#a3be8c" }
    },
    background_color: "#2e3440",
    background_opacity: 0.94,
    border_color: "#4c566a",
    show_border: true
  },
  "德古拉": {
    font_family: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
    font_size: 12,
    text_color: "#f8f8f2",
    column_colors: { name: "#f8f8f2", price: "#bd93f9", change: "#f8f8f2", day_profit: "#f8f8f2" },
    metric_colors: {
      change: { up: "#ff6e6e", down: "#50fa7b" },
      day_profit: { up: "#ff6e6e", down: "#50fa7b" }
    },
    background_color: "#282a36",
    background_opacity: 0.94,
    border_color: "#6272a4",
    show_border: true
  },
  "纸墨": {
    font_family: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
    font_size: 12,
    text_color: "#3f3b33",
    column_colors: { name: "#3f3b33", price: "#6a563d", change: "#3f3b33", day_profit: "#3f3b33" },
    metric_colors: {
      change: { up: "#ae362f", down: "#1d7055" },
      day_profit: { up: "#ae362f", down: "#1d7055" }
    },
    background_color: "#fbf5e9",
    background_opacity: 0.97,
    border_color: "#d4c5ad",
    show_border: true
  },
  "护眼绿": {
    font_family: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
    font_size: 12,
    text_color: "#24443a",
    column_colors: { name: "#24443a", price: "#365a49", change: "#24443a", day_profit: "#24443a" },
    metric_colors: {
      change: { up: "#b3423a", down: "#216744" },
      day_profit: { up: "#b3423a", down: "#216744" }
    },
    background_color: "#e5f0e6",
    background_opacity: 0.96,
    border_color: "#9cbaa4",
    show_border: true
  },
  "琥珀终端": {
    font_family: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "PingFang SC", monospace',
    font_size: 12,
    text_color: "#e8bc75",
    column_colors: { name: "#e8bc75", price: "#ffd28a", change: "#e8bc75", day_profit: "#e8bc75" },
    metric_colors: {
      change: { up: "#ff9978", down: "#b9cc83" },
      day_profit: { up: "#ff9978", down: "#b9cc83" }
    },
    background_color: "#1c1812",
    background_opacity: 0.95,
    border_color: "#6e5532",
    show_border: true
  },
  "落日余晖": {
    font_family: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
    font_size: 12,
    text_color: "#ffe6d5",
    column_colors: { name: "#ffe6d5", price: "#ffca8a", change: "#ffe6d5", day_profit: "#ffe6d5" },
    metric_colors: {
      change: { up: "#ff8f9e", down: "#9ed5b2" },
      day_profit: { up: "#ff8f9e", down: "#9ed5b2" }
    },
    background_color: "#3b2737",
    background_opacity: 0.94,
    border_color: "#a66d74",
    show_border: true
  }
};

export const builtInWatchFloatProfileNames = new Set(Object.keys(builtInWatchFloatProfiles));
