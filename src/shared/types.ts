export type Theme = {
  background: string;
  border: string;
  text_normal: string;
  text_white: string;
  text_gray: string;
  color_up: string;
  color_down: string;
  accent: string;
  menu_bg: string;
  rounding: number;
  border_width: number;
};

export type Position = {
  account?: string;
  shares: number;
  cost: number;
};

export type StockConfig = {
  code: string;
  alias?: string;
  tags: string[];
  positions: Position[];
  industry?: StockIndustryConfig;
};

export type IndustrySector = { id: string; name: string; level: number };
export type StockIndustryConfig = {
  sectors: IndustrySector[];
  selected_id?: string;
  attempted_on?: string;
  updated_on?: string;
  show_near_price: boolean;
  show_in_float: boolean;
};
export type SectorQuote = {
  id: string;
  name: string;
  price: number;
  previous_close: number;
  change_percent: number;
  time: string;
  fetched_at: number;
};
export type SectorMinute = {
  date: string;
  points: { time: string; price: number }[];
  fetched_at: number;
  quote?: SectorQuote;
};
export type SectorInterest = { codes: string[]; chart_codes: string[] };
export type IndustryPatch = Partial<Pick<StockIndustryConfig, "selected_id" | "show_near_price" | "show_in_float">>;

export type MottoConfig = {
  text: string;
  font_family: string;
  font_size: number;
  color: string;
};

export const WATCH_FLOAT_COLUMN = {
  Name: "name",
  Price: "price",
  Change: "change",
  DayProfit: "day_profit"
} as const;

export type WatchFloatColumn = typeof WATCH_FLOAT_COLUMN[keyof typeof WATCH_FLOAT_COLUMN];

export type WatchFloatMetricColumn = "change" | "day_profit";

export type WatchFloatLayout = "vertical" | "horizontal";

export type WatchFloatMetricColors = Record<WatchFloatMetricColumn, {
  up: string;
  down: string;
}>;

export type WatchFloatStyle = {
  font_family: string;
  font_size: number;
  text_color: string;
  column_colors: Record<WatchFloatColumn, string>;
  metric_colors: WatchFloatMetricColors;
  background_color: string;
  background_opacity: number;
  border_color: string;
  show_border: boolean;
};

export type WatchFloatConfig = {
  stock_codes: string[];
  columns: WatchFloatColumn[];
  layout: WatchFloatLayout;
  show_news: boolean;
  show_industry: boolean;
  horizontal_stock_ratio: number;
  horizontal_news_ratio: number;
  style: WatchFloatStyle;
  active_profile: string;
  profiles: Record<string, WatchFloatStyle>;
};

export type AppConfig = {
  total_investment?: number;
  cash?: number;
  motto: MottoConfig;
  watch_float: WatchFloatConfig;
  watch_tree_columns: WatchFloatColumn[];

  trading_refresh_interval_ms: number;
  window_close_behavior: "tray" | "close";
  hide_zero_shares: boolean;
  stocks: StockConfig[];
  stock_groups: string[];
  stock_group_order: Record<string, string[]>;
  current_theme: string;
  themes: Record<string, Theme>;
};

export type MarketData = {
  name: string;
  current_price: number;
  prev_close: number;
  open: number;
  high: number;
  low: number;
  volume?: number;
  amount?: number;
  time: string;
};

export type StockStatus = {
  config: StockConfig;
  market?: MarketData;
};

export type StockSearchResult = {
  code: string;
  name: string;
};

export type KLineScale = 1 | 5 | 15 | 30 | 60 | 240;

export type KLinePoint = {
  day: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type StockJournalNote = {
  id: string;
  date?: string;
  content: string;
  createdAt: number;
  updatedAt: number;
};

export type StockJournal = {
  code: string;
  followedAt?: string;
  dailyKLine: KLinePoint[];
  notes: StockJournalNote[];
  updatedAt: number;
};

export type MinutePoint = {
  day?: string;
  time: string;
  price: number;
  avgPrice?: number;
  volume: number;
  prevClose?: number;
  priceText?: string;
  avgPriceText?: string;
  prevCloseText?: string;
};

export type MinuteFeedMode = "websocket" | "http";
export type MinuteFeedUpdate = {
  subscriptionId: string;
  code: string;
  mode: MinuteFeedMode;
  status: "connecting" | "subscribed" | "live" | "reconnecting" | "polling" | "error";
  points: MinutePoint[];
  snapshotAt?: number;
  pushAt?: number;
  lastUpdateVia?: MinuteFeedMode;
  attempt: number;
  retryAt?: number;
  snapshotError?: string;
  message?: string;
};

export type FiveDayMinutePoint = MinutePoint & {
  day: string;
};
export type StockNewsItem = {
  id: string;
  title: string;
  url: string;
  date?: string;
  source?: string;
  html?: string;
};

export type StockNewsPage = {
  items: StockNewsItem[];
  page: number;
  hasMore: boolean;
};

export type StockNewsArticle = {
  title: string;
  url: string;
  date?: string;
  source?: string;
  html: string;
};

export type NoteTreeItem = {
  name: string;
  path: string;
  type: "file" | "directory";
  children?: NoteTreeItem[];
};

export type NoteFile = {
  path: string;
  content: string;
};

export type CamouflageDocument = {
  path: string;
  content: string;
  updatedAt: number;
};

export type AppState = {
  config: AppConfig;
  stocks: StockStatus[];
  sh_index?: MarketData;
  last_market_update?: number;
  next_market_refresh?: number;
  sector_quotes?: Record<string, SectorQuote>;
  sector_minutes?: Record<string, SectorMinute>;
  sector_errors?: Record<string, string>;
  industry_errors?: Record<string, string>;
};

export type UpdateStatus = {
  state: "idle" | "checking" | "available" | "downloading" | "downloaded" | "not-available" | "error" | "disabled";
  currentVersion: string;
  version?: string;
  percent?: number;
  message?: string;
};

export type RequestLogItem = {
  id: string;
  method: string;
  url: string;
  source?: string;
  requestHeaders?: Record<string, string>;
  requestBody?: string;
  status?: number;
  statusText?: string;
  responseHeaders?: Record<string, string>;
  responseBodyPreview?: string;
  responseBodyTruncated?: boolean;
  ok?: boolean;
  durationMs: number;
  startedAt: number;
  error?: string;
};

export type FinBoxApi = {
  platform: NodeJS.Platform;
  fitWatchlistFloatWindow: (width: number, height: number) => Promise<void>;
  resizeWatchlistFloatWindow: (width: number, height: number) => Promise<void>;
  openStockIndustry: (code: string) => Promise<void>;
  updateStockIndustry: (code: string, patch: IndustryPatch) => Promise<void>;
  setSectorInterest: (key: string, interest: SectorInterest) => Promise<void>;
  getState: () => Promise<AppState>;
  forceRefresh: () => Promise<void>;
  getUpdateStatus: () => Promise<UpdateStatus>;
  getRequestLogs: () => Promise<RequestLogItem[]>;
  clearRequestLogs: () => Promise<void>;
  checkForUpdates: () => Promise<UpdateStatus>;
  downloadUpdate: () => Promise<UpdateStatus>;
  installUpdate: () => Promise<void>;
  openConfigFile: () => Promise<void>;
  openConfigDir: () => Promise<void>;
  quit: () => Promise<void>;
  searchStocks: (query: string) => Promise<StockSearchResult[]>;
  addStock: (code: string, alias?: string) => Promise<void>;
  removeStock: (code: string) => Promise<void>;
  updateAccountConfig: (patch: Pick<AppConfig, "total_investment" | "cash">) => Promise<void>;
  updateMotto: (motto: MottoConfig) => Promise<void>;
  updateWatchFloatConfig: (config: WatchFloatConfig) => Promise<void>;
  updateWatchTreeColumns: (columns: WatchFloatColumn[]) => Promise<void>;

  updateTradingRefreshInterval: (intervalMs: number) => Promise<void>;
  updateWindowCloseBehavior: (behavior: AppConfig["window_close_behavior"]) => Promise<void>;
  updateTheme: (themeName: string) => Promise<void>;
  updateStockAlias: (code: string, alias?: string) => Promise<void>;
  updateStockTags: (code: string, tags: string[]) => Promise<void>;
  updateStockGroups: (groups: string[]) => Promise<void>;
  updateStockGroupOrder: (tag: string, codes: string[]) => Promise<void>;
  updateStockPositions: (code: string, positions: Position[]) => Promise<void>;
  fetchKLine: (code: string, scale: KLineScale, force?: boolean) => Promise<KLinePoint[]>;
  getStockJournal: (code: string) => Promise<StockJournal>;
  startStockJournal: (code: string, followedAt: string) => Promise<StockJournal>;
  saveStockJournalNote: (code: string, note: Pick<StockJournalNote, "id" | "date" | "content">) => Promise<StockJournal>;
  archiveDailyKLine: (code: string, points: KLinePoint[]) => Promise<StockJournal>;
  fetchMinuteData: (code: string) => Promise<MinutePoint[]>;
  subscribeMinuteFeed: (subscriptionId: string, code: string, mode: MinuteFeedMode) => Promise<void>;
  unsubscribeMinuteFeed: (subscriptionId: string) => Promise<void>;
  refreshMinuteFeed: (subscriptionId: string) => Promise<void>;
  onMinuteFeed: (callback: (update: MinuteFeedUpdate) => void) => () => void;
  fetchFiveDayMinuteData: (code: string) => Promise<FiveDayMinutePoint[]>;
  fetchStockNews: (code: string, page: number, keyword?: string) => Promise<StockNewsPage>;
  fetchStockNewsArticle: (url: string) => Promise<StockNewsArticle>;
  openExternalUrl: (url: string) => Promise<void>;

  listNotes: () => Promise<NoteTreeItem[]>;
  readNote: (notePath: string) => Promise<NoteFile>;
  saveNote: (notePath: string, content: string) => Promise<void>;
  getCamouflageDocument: () => Promise<CamouflageDocument>;
  createNote: (parentPath: string, type: "file" | "directory", name: string) => Promise<NoteTreeItem[]>;
  renameNote: (notePath: string, name: string) => Promise<NoteTreeItem[]>;
  deleteNote: (notePath: string) => Promise<NoteTreeItem[]>;
  openNotesDir: () => Promise<void>;
  resizeWindow: (width: number, height: number) => Promise<void>;
  resizeWindowHeight: (height: number) => Promise<void>;
  startDrag: () => Promise<void>;
  openKLineWindow: (code: string, name: string) => Promise<void>;
  toggleCamouflageFloatWindow: () => Promise<void>;
  toggleWatchlistFloatWindow: () => Promise<void>;
  toggleMottoFloatWindow: () => Promise<void>;
  openWatchlistFloatSettings: () => Promise<void>;
  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<void>;
  closeWindow: () => Promise<void>;
  onState: (callback: (state: AppState) => void) => () => void;
  onUpdateStatus: (callback: (status: UpdateStatus) => void) => () => void;
  onRequestLogs: (callback: (logs: RequestLogItem[]) => void) => () => void;

  onCycleStock: (callback: () => void) => () => void;
  onToggleExpand: (callback: () => void) => () => void;
  onOpenWatchlistFloatSettings: (callback: () => void) => () => void;
};
