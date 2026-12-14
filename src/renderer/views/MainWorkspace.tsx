import type { TreeDataNode } from "antd";
import { Tag as AntTag, Input, Tree } from "antd";
import {
  BookOpen,
  BriefcaseBusiness,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Files,
  FileText,
  Folder,
  FolderOpen,
  GripVertical,
  Maximize2,
  Minus,
  MoreHorizontal,
  Network,
  Newspaper,
  PanelLeft,
  PanelRight,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Square,
  Tag,
  Trash2,
  X
} from "lucide-react";
import type { CSSProperties, FormEvent, Key, DragEvent as ReactDragEvent, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode, UIEvent as ReactUIEvent, WheelEvent as ReactWheelEvent } from "react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  dayProfit,
  displayName,
  effectivePrice,
  marketValue,
  totalCost,
  totalProfit,
  totalProfitPoints,
  totalShares
} from "../../shared/finance";
import { currentTheme, profitColor } from "../../shared/theme";
import { builtInWatchFloatProfileNames } from "../../shared/watchFloatProfiles";
import type { AppConfig, AppState, CamouflageDocument, MottoConfig, NoteTreeItem, Position, RequestLogItem, StockJournal, StockNewsItem, StockSearchResult, StockStatus, Theme, UpdateStatus, WatchFloatColumn, WatchFloatConfig } from "../../shared/types";
import { IndustryPanel, SectorBadge } from "../components/IndustryPanel";
import { KLineView } from "../components/KLineView";
import { MarketStatusBar } from "../components/MarketStatusBar";
import { MinutePanel } from "../components/MinutePanel";
import { SearchPane } from "../components/SearchPane";
import { WatchFloatIndustrySettings } from "../components/WatchFloatIndustrySettings";

import type { WatchTreeSelection } from "../components/WatchTree";
import { DEFAULT_WATCH_TREE_EXPANDED_KEYS, GroupedWatchlist, mergeWatchGroups, normalizeWatchGroupName } from "../components/WatchTree";
import { useI18n, type TranslationKey } from "../i18n";
import { formatMaybe, formatSigned, formatStockPrice, stockPriceDigits, stockPercent } from "../utils";

const api = window.finBox;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
const DEFAULT_TRADING_REFRESH_INTERVAL_MS = 1000;
const MIN_TRADING_REFRESH_INTERVAL_MS = 500;
const MAX_TRADING_REFRESH_INTERVAL_MS = 10000;
const STOCK_NOTES_SPLIT_STORAGE_KEY = "fin-box.stockNotesSplit";
const watchFloatColumnOptions: Array<{ value: WatchFloatColumn; label: string }> = [
  { value: "name", label: "名称" },
  { value: "price", label: "股价" },
  { value: "change", label: "涨幅" },
  { value: "day_profit", label: "今日收益" }
];
const watchFloatFlatColorOptions: Array<{ value: "name" | "price"; label: string }> = [
  { value: "name", label: "名称" },
  { value: "price", label: "股价" }
];
const watchFloatMetricColorOptions: Array<{ value: "change" | "day_profit"; label: string }> = [
  { value: "change", label: "涨幅" },
  { value: "day_profit", label: "今日收益" }
];

const validNewsItems = (items: StockNewsItem[] | undefined) => (
  Array.isArray(items) ? items.filter((item) => item && typeof item === "object") : []
);
const MARKET_NEWS_CACHE_LIMIT = 300;
const MARKET_NEWS_LATEST_COOLDOWN_MS = 1800;
const trimNewsItems = (items: StockNewsItem[], direction: "append" | "prepend") => {
  if (items.length <= MARKET_NEWS_CACHE_LIMIT) return items;
  return direction === "prepend" ? items.slice(0, MARKET_NEWS_CACHE_LIMIT) : items.slice(-MARKET_NEWS_CACHE_LIMIT);
};
const mergeNewsItems = (current: StockNewsItem[], incoming: StockNewsItem[], direction: "append" | "prepend") => {
  const knownIds = new Set(current.map((item) => item.id));
  const freshItems = incoming.filter((item) => !knownIds.has(item.id));
  const merged = direction === "prepend" ? [...freshItems, ...current] : [...current, ...freshItems];
  return trimNewsItems(merged, direction);
};
type ActivityView = "watchlist" | "portfolio" | "news" | "requests" | "notes" | "help" | "settings";
type ActiveView = "camouflage" | "details" | "chart" | "note" | "news" | "requests" | "help" | "settings" | "request-log" | "portfolio";
type StockView = "details" | "chart";
type DetailSection = "overview" | "minute";
type DetailTab = { code: string; section: DetailSection };
type DetailTabContextMenu = { code: string; x: number; y: number };
type TitleMenu = "file" | "view" | "window" | "language" | "help";
type SettingsView = "general" | "market-refresh" | "motto" | "watch-float" | "camouflage-float";
type MarketNewsLatestState = "idle" | "updated" | "current";
type WatchPromptKind = "create-group" | "rename-group" | "edit-alias";
type WatchPromptState = {
  kind: WatchPromptKind;
  title: string;
  label: string;
  value: string;
  tag?: string;
  stockCode?: string;
};

const defaultMotto: MottoConfig = {
  text: "\u51b7\u9759\uff0c\u8010\u5fc3\uff0c\u53ea\u505a\u770b\u5f97\u61c2\u7684\u51b3\u5b9a\u3002",
  font_family: "Microsoft YaHei",
  font_size: 14,
  color: "#f8fafc"
};
const settingsNavItems: Array<{ value: SettingsView; labelKey: `settings.${"general" | "marketRefresh" | "mottoFloat" | "watchlistFloat" | "camouflageFloat"}` }> = [
  { value: "general", labelKey: "settings.general" },
  { value: "market-refresh", labelKey: "settings.marketRefresh" },
  { value: "motto", labelKey: "settings.mottoFloat" },
  { value: "watch-float", labelKey: "settings.watchlistFloat" },
  { value: "camouflage-float", labelKey: "settings.camouflageFloat" }
];
function MenuCheckItem({ checked, radio = false, onClick, children }: { checked: boolean; radio?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button className="menu-check-option" role={radio ? "menuitemradio" : "menuitemcheckbox"} aria-checked={checked} onClick={onClick}>
      <span className="menu-check-slot">{checked && <Check size={13} aria-hidden="true" />}</span>
      <span>{children}</span>
    </button>
  );
}

function SinglePageShell({
  title,
  description,
  actions,
  children
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="single-page-shell">
      <header className="single-page-header">
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="single-page-actions">{actions}</div>}
      </header>
      <div className="single-page-body">{children}</div>
    </div>
  );
}

const cppKeywords = new Set([
  "alignas", "alignof", "auto", "bool", "break", "case", "catch", "char", "class", "const", "constexpr",
  "continue", "decltype", "default", "delete", "do", "double", "else", "enum", "explicit", "export",
  "extern", "false", "float", "for", "friend", "if", "inline", "int", "long", "namespace", "new",
  "noexcept", "nullptr", "operator", "private", "protected", "public", "return", "short", "signed",
  "sizeof", "static", "static_cast", "std", "struct", "switch", "template", "this", "throw", "true",
  "try", "typename", "using", "virtual", "void", "while"
]);
const cppTypes = new Set(["Matrix", "vector", "size_t", "invalid_argument", "cout"]);

function CamouflageCodeEditor() {
  const [doc, setDoc] = useState<CamouflageDocument>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    void api.getCamouflageDocument()
      .then((nextDoc) => {
        if (cancelled) return;
        setDoc(nextDoc);
      })
      .catch((reason) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "代码加载失败。");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const status = loading
    ? "加载中"
    : error
      ? "加载失败"
      : "只读展示";

  return (
    <div className="camouflage-code-editor">
      <header className="camouflage-doc-toolbar">
        <div>
          <strong>transformer.cpp</strong>
          <span>{doc?.path ?? "配置目录 / camouflage / transformer.cpp"}</span>
        </div>
        <small>
          {status}
          {doc?.updatedAt ? ` · ${new Date(doc.updatedAt).toLocaleString()}` : ""}
        </small>
      </header>
      {error && <div className="inline-error">{error}</div>}
      <div className="camouflage-code-body">
        <section className="camouflage-code-preview" aria-label="C++ highlighted source">
          <CodeHighlight content={doc?.content ?? ""} />
        </section>
      </div>
    </div>
  );
}

function CodeHighlight({ content }: { content: string }) {
  return (
    <pre className="code-highlight-content">
      {content.split(/\r?\n/).map((line, index) => (
        <span className="code-line" key={`code-${index}`}>
          <span className="code-line-number">{index + 1}</span>
          <span className="code-line-content">{highlightCppLine(line)}</span>
        </span>
      ))}
    </pre>
  );
}

function highlightCppLine(value: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\/\/.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|#[a-zA-Z_]\w*|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b|::|->|==|!=|<=|>=|&&|\|\||[{}()[\];,.<>:+\-*/%=!&|^~?])/g;
  let lastIndex = 0;

  for (const match of value.matchAll(pattern)) {
    if (match.index === undefined) continue;
    if (match.index > lastIndex) nodes.push(value.slice(lastIndex, match.index));
    const token = match[0];
    if (token.startsWith("//")) {
      nodes.push(<span className="code-token comment" key={`${match.index}-comment`}>{token}</span>);
    } else if (token.startsWith("\"") || token.startsWith("'")) {
      nodes.push(<span className="code-token string" key={`${match.index}-string`}>{token}</span>);
    } else if (token.startsWith("#")) {
      nodes.push(<span className="code-token preprocessor" key={`${match.index}-preprocessor`}>{token}</span>);
    } else if (/^\d/.test(token)) {
      nodes.push(<span className="code-token number" key={`${match.index}-number`}>{token}</span>);
    } else if (cppKeywords.has(token)) {
      nodes.push(<span className="code-token keyword" key={`${match.index}-keyword`}>{token}</span>);
    } else if (cppTypes.has(token)) {
      nodes.push(<span className="code-token type" key={`${match.index}-type`}>{token}</span>);
    } else if (/^[{}()[\];,.<>:+\-*/%=!&|^~?]|::|->$/.test(token)) {
      nodes.push(<span className="code-token operator" key={`${match.index}-operator`}>{token}</span>);
    } else {
      nodes.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < value.length) nodes.push(value.slice(lastIndex));
  return nodes;
}

function useAppState() {
  const [state, setState] = useState<AppState>();

  useEffect(() => {
    let cancelled = false;
    void api.getState().then((nextState) => {
      if (!cancelled) setState(nextState);
    });
    const unsubscribe = api.onState(setState);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return state;
}

function useVisibleStocks(state?: AppState) {
  return useMemo(() => {
    if (!state) return [];
    return state.stocks.filter((stock) => !state.config.hide_zero_shares || totalShares(stock) !== 0);
  }, [state]);
}

function hasHoldTag(stock: StockStatus) {
  return stock.config.tags.some((tag) => tag.trim().toLowerCase() === "hold");
}

function useHoldStocks(stocks: StockStatus[]) {
  return useMemo(() => stocks.filter(hasHoldTag), [stocks]);
}

function parentNotePath(notePath: string) {
  const normalized = notePath.replace(/\\/g, "/").replace(/\/+$/, "");
  const index = normalized.lastIndexOf("/");
  return index === -1 ? "" : normalized.slice(0, index);
}

function ensureMarkdownName(name: string) {
  const trimmed = name.trim();
  return trimmed.toLowerCase().endsWith(".md") ? trimmed : `${trimmed}.md`;
}

function joinNotePath(parentPath: string, name: string) {
  const normalizedParent = parentPath.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  const normalizedName = name.replace(/\\/g, "/").replace(/^\/+/, "");
  return normalizedParent ? `${normalizedParent}/${normalizedName}` : normalizedName;
}

function sameMotto(left: MottoConfig, right: MottoConfig) {
  return left.text === right.text && left.font_family === right.font_family && left.font_size === right.font_size && left.color === right.color;
}

function formatLocalDate(date: Date) {
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function parseLocalDate(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return new Date();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function MainWorkspace() {
  const { locale, setLocale, t } = useI18n();
  const state = useAppState();
  const visibleStocks = useVisibleStocks(state);
  const holdStocks = useHoldStocks(visibleStocks);
  const [selectedCode, setSelectedCode] = useState<string>();
  const [selectedWatchNode, setSelectedWatchNode] = useState<WatchTreeSelection>();
  const [watchTreeExpandedKeys, setWatchTreeExpandedKeys] = useState<string[]>(DEFAULT_WATCH_TREE_EXPANDED_KEYS);
  const [watchPrompt, setWatchPrompt] = useState<WatchPromptState>();
  const [watchPromptValue, setWatchPromptValue] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StockSearchResult[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTargetGroup, setSearchTargetGroup] = useState<string>();
  const [activeView, setActiveView] = useState<ActiveView>("camouflage");
  const [openStockViews, setOpenStockViews] = useState<Set<StockView>>(() => new Set());
  const [detailTabs, setDetailTabs] = useState<DetailTab[]>([]);
  const [activeDetailCode, setActiveDetailCode] = useState<string>();
  const [detailTabContextMenu, setDetailTabContextMenu] = useState<DetailTabContextMenu>();

  const [explorerVisible, setExplorerVisible] = useState(true);
  const [editorVisible, setEditorVisible] = useState(true);
  const [sideVisible, setSideVisible] = useState(true);
  const [statusBarVisible, setStatusBarVisible] = useState(true);
  const [activeTitleMenu, setActiveTitleMenu] = useState<TitleMenu>();
  const [watchTreeColumnMenuOpen, setWatchTreeColumnMenuOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [themeError, setThemeError] = useState("");
  const [explorerWidth, setExplorerWidth] = useState(220);
  const [sideWidth, setSideWidth] = useState(260);
  const [activityView, setActivityView] = useState<ActivityView>("watchlist");
  const [settingsView, setSettingsView] = useState<SettingsView>("general");
  const [marketNewsItems, setMarketNewsItems] = useState<StockNewsItem[]>([]);
  const [marketNewsLoadedPages, setMarketNewsLoadedPages] = useState<Set<number>>(() => new Set());
  const [marketNewsFetchPage, setMarketNewsFetchPage] = useState(1);
  const [marketNewsLoading, setMarketNewsLoading] = useState(false);
  const [marketNewsRefreshingLatest, setMarketNewsRefreshingLatest] = useState(false);
  const [marketNewsLatestState, setMarketNewsLatestState] = useState<MarketNewsLatestState>("idle");
  const [marketNewsError, setMarketNewsError] = useState("");
  const [marketNewsHasMore, setMarketNewsHasMore] = useState(true);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>({ state: "idle", currentVersion: "" });
  const [requestLogs, setRequestLogs] = useState<RequestLogItem[]>([]);
  const [selectedRequestLogId, setSelectedRequestLogId] = useState("");
  const [marketNewsReload, setMarketNewsReload] = useState(0);
  const [noteTree, setNoteTree] = useState<NoteTreeItem[]>([]);
  const [selectedNotePath, setSelectedNotePath] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [savedNoteContent, setSavedNoteContent] = useState("");
  const [notesLoading, setNotesLoading] = useState(false);
  const [noteLoading, setNoteLoading] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteError, setNoteError] = useState("");
  const [notesReload, setNotesReload] = useState(0);
  const [mottoDraft, setMottoDraft] = useState<MottoConfig>(defaultMotto);
  const [savedMotto, setSavedMotto] = useState<MottoConfig>(defaultMotto);
  const [mottoSaving, setMottoSaving] = useState(false);
  const [mottoError, setMottoError] = useState("");
  const [stockJournal, setStockJournal] = useState<StockJournal>();
  const [journalLoading, setJournalLoading] = useState(false);
  const [journalSaving, setJournalSaving] = useState(false);
  const [journalError, setJournalError] = useState("");
  const [strategyDraft, setStrategyDraft] = useState("");
  const [savedStrategy, setSavedStrategy] = useState("");
  const [dailyNoteDate, setDailyNoteDate] = useState(() => formatLocalDate(new Date()));
  const [dailyNoteDraft, setDailyNoteDraft] = useState("");
  const [savedDailyNote, setSavedDailyNote] = useState("");
  const selectedStock = visibleStocks.find((stock) => stock.config.code === selectedCode) ?? visibleStocks[0];
  const activeDetailStock = activeDetailCode
    ? visibleStocks.find((stock) => stock.config.code.toLowerCase() === activeDetailCode.toLowerCase())
    : undefined;
  const selectedRequestLog = requestLogs.find((item) => item.id === selectedRequestLogId);
  const detailStockCode = activeView === "details" && activeDetailStock ? activeDetailStock.config.code : "";
  const marketNewsNextPage = Math.max(0, ...Array.from(marketNewsLoadedPages)) + 1;

  useEffect(() => {
    if (!visibleStocks.length) {
      setSelectedCode(undefined);
      setOpenStockViews(new Set());
      setDetailTabs([]);
      setActiveDetailCode(undefined);
      setActiveView((view) => (view === "details" || view === "chart" ? ("camouflage") : view));
      return;
    }
    if (!selectedCode || !visibleStocks.some((stock) => stock.config.code === selectedCode)) {
      setSelectedCode(visibleStocks[0].config.code);
    }
    const knownCodes = new Set(visibleStocks.map((stock) => stock.config.code.toLowerCase()));
    setDetailTabs((tabs) => tabs.filter((tab) => knownCodes.has(tab.code.toLowerCase())));
    setActiveDetailCode((code) => code && knownCodes.has(code.toLowerCase()) ? code : undefined);
  }, [selectedCode, visibleStocks]);

  useEffect(() => {
    let cancelled = false;
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void api.searchStocks(query.trim()).then((items) => {
        if (!cancelled) setResults(items.slice(0, 16));
      });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    const offCycle = api.onCycleStock(() => {
      setSelectedCode((code) => {
        if (!holdStocks.length) return code;
        const index = holdStocks.findIndex((stock) => stock.config.code === code);
        return holdStocks[index === -1 ? 0 : (index + 1) % holdStocks.length].config.code;
      });
    });
    return offCycle;
  }, [holdStocks]);

  useEffect(() => api.onOpenWatchlistFloatSettings(() => {
    setActivityView("settings");
    setSettingsView("watch-float");
    setExplorerVisible(true);
    setEditorVisible(true);
    setActiveView("settings");
  }), []);

  useEffect(() => {
    let cancelled = false;
    void api.getUpdateStatus().then((status) => { if (!cancelled) setUpdateStatus(status); }).catch(() => undefined);
    const unsubscribe = api.onUpdateStatus(setUpdateStatus);
    return () => { cancelled = true; unsubscribe(); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void api.getRequestLogs().then((logs) => { if (!cancelled) setRequestLogs(logs); }).catch(() => undefined);
    const unsubscribe = api.onRequestLogs(setRequestLogs);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!selectedRequestLogId) return;
    if (requestLogs.some((item) => item.id === selectedRequestLogId)) return;
    setSelectedRequestLogId("");
    setActiveView((view) => (view === "request-log" ? "camouflage" : view));
  }, [requestLogs, selectedRequestLogId]);

  useEffect(() => {
    const onMouseDown = (event: MouseEvent) => {
      if (!(event.target as HTMLElement | null)?.closest(".tab-context-menu")) setDetailTabContextMenu(undefined);
      if ((event.target as HTMLElement | null)?.closest(".title-menu")) return;
      setActiveTitleMenu(undefined);
    };

    window.addEventListener("mousedown", onMouseDown);
    return () => window.removeEventListener("mousedown", onMouseDown);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (activityView !== "news") return;
    if (marketNewsLoadedPages.has(marketNewsFetchPage)) return;

    setMarketNewsLoading(true);
    setMarketNewsError("");
    void Promise.resolve().then(() => api.fetchStockNews("", marketNewsFetchPage))
      .then((page) => {
        if (!cancelled) {
          const resolvedPage = page.page || marketNewsFetchPage;
          setMarketNewsItems((items) => mergeNewsItems(items, validNewsItems(page.items), "append"));
          setMarketNewsLoadedPages((pages) => new Set(pages).add(resolvedPage));
          setMarketNewsHasMore(page.hasMore);
        }
      })
      .catch((error) => {
        if (!cancelled) setMarketNewsError(error instanceof Error ? error.message : t("error.loadNewsFailed"));
      })
      .finally(() => {
        if (!cancelled) setMarketNewsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activityView, marketNewsFetchPage, marketNewsLoadedPages, marketNewsReload]);

  useEffect(() => {
    let cancelled = false;
    if (activityView !== "notes") return;

    setNotesLoading(true);
    setNoteError("");
    void api.listNotes()
      .then((items) => {
        if (!cancelled) setNoteTree(items);
      })
      .catch((error) => {
        if (!cancelled) setNoteError(error instanceof Error ? error.message : "Failed to load notes.");
      })
      .finally(() => {
        if (!cancelled) setNotesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activityView, notesReload]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedNotePath) {
      setNoteContent("");
      setSavedNoteContent("");
      return;
    }

    setNoteLoading(true);
    setNoteError("");
    void api.readNote(selectedNotePath)
      .then((note) => {
        if (cancelled) return;
        setNoteContent(note.content);
        setSavedNoteContent(note.content);
      })
      .catch((error) => {
        if (!cancelled) setNoteError(error instanceof Error ? error.message : "Failed to open note.");
      })
      .finally(() => {
        if (!cancelled) setNoteLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedNotePath]);

  useEffect(() => {
    if (!state) return;
    const nextMotto = state.config.motto;
    setSavedMotto((currentSaved) => {
      if (sameMotto(currentSaved, nextMotto)) return currentSaved;
      setMottoDraft((currentDraft) => (sameMotto(currentDraft, currentSaved) ? nextMotto : currentDraft));
      return nextMotto;
    });
  }, [state?.config.motto.text, state?.config.motto.font_family, state?.config.motto.font_size, state?.config.motto.color]);

  useEffect(() => {
    let cancelled = false;
    if (!detailStockCode) {
      setStockJournal(undefined);
      setStrategyDraft("");
      setSavedStrategy("");
      setDailyNoteDraft("");
      setSavedDailyNote("");
      setJournalError("");
      setJournalLoading(false);
      return;
    }

    setJournalLoading(true);
    setJournalError("");
    void api.getStockJournal(detailStockCode)
      .then((journal) => {
        if (!cancelled) setStockJournal(journal);
      })
      .catch((error) => {
        if (!cancelled) setJournalError(error instanceof Error ? error.message : "Failed to load stock notes.");
      })
      .finally(() => {
        if (!cancelled) setJournalLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [detailStockCode]);

  useEffect(() => {
    const strategy = stockJournal?.notes.find((note) => !note.date)?.content ?? "";
    setSavedStrategy(strategy);
    setStrategyDraft(strategy);
  }, [stockJournal?.code, stockJournal?.updatedAt]);

  useEffect(() => {
    const daily = stockJournal?.notes.find((note) => note.date === dailyNoteDate)?.content ?? "";
    setSavedDailyNote(daily);
    setDailyNoteDraft(daily);
  }, [stockJournal?.code, stockJournal?.updatedAt, dailyNoteDate]);

  useEffect(() => {
    if (!searchOpen && !watchPrompt) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setSearchOpen(false);
      setSearchTargetGroup(undefined);
      setQuery("");
      setWatchPrompt(undefined);
      setWatchPromptValue("");
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchOpen, watchPrompt]);

  const theme = state ? currentTheme(state.config) : undefined;
  const selectedNoteName = selectedNotePath ? selectedNotePath.split("/").pop() ?? selectedNotePath : "";
  const noteDirty = noteContent !== savedNoteContent;
  const mottoDirty = !sameMotto(mottoDraft, savedMotto);
  const detailsOpen = detailTabs.length > 0;
  const chartOpen = openStockViews.has("chart");

  const openStockView = (view: StockView) => {
    if (!selectedStock) return;
    if (view === "details") {
      openDetailTab(selectedStock.config.code);
      return;
    }
    setOpenStockViews((items) => new Set(items).add(view));
    setActiveView(view);
    setEditorVisible(true);
  };

  const openDetailTab = (code: string) => {
    const stock = visibleStocks.find((item) => item.config.code.toLowerCase() === code.toLowerCase());
    if (!stock) return;
    setDetailTabs((tabs) => tabs.some((tab) => tab.code.toLowerCase() === stock.config.code.toLowerCase()) ? tabs : [...tabs, { code: stock.config.code, section: "overview" }]);
    setActiveDetailCode(stock.config.code);
    setSelectedCode(stock.config.code);
    setActiveView("details");
    setEditorVisible(true);
  };

  const closeStockView = (view: StockView) => {
    if (view === "details") {
      if (activeDetailCode) closeDetailTab(activeDetailCode);
      return;
    }
    setOpenStockViews((items) => {
      const next = new Set(items);
      next.delete(view);
      return next;
    });
    setActiveView((current) => {
      if (current !== view) return current;
      if (detailsOpen) return "details";

      return "camouflage";
    });
  };

  const closeDetailTab = (code: string) => {
    const normalizedCode = code.toLowerCase();
    setDetailTabs((tabs) => {
      const index = tabs.findIndex((tab) => tab.code.toLowerCase() === normalizedCode);
      const next = tabs.filter((tab) => tab.code.toLowerCase() !== normalizedCode);
      if (activeDetailCode?.toLowerCase() === normalizedCode) {
        const fallback = next[Math.max(0, Math.min(index, next.length - 1))];
        setActiveDetailCode(fallback?.code);
        setActiveView(fallback ? "details" : chartOpen ? "chart" : "camouflage");
      }
      return next;
    });
  };

  const closeOtherDetailTabs = (code: string) => {
    const stock = visibleStocks.find((item) => item.config.code.toLowerCase() === code.toLowerCase());
    if (!stock) return;
    setDetailTabs((tabs) => tabs.filter((tab) => tab.code.toLowerCase() === stock.config.code.toLowerCase()));
    setActiveDetailCode(stock.config.code);
    setSelectedCode(stock.config.code);
    setActiveView("details");
  };

  const closeRightDetailTabs = (code: string) => {
    const normalizedCode = code.toLowerCase();
    setDetailTabs((tabs) => {
      const index = tabs.findIndex((tab) => tab.code.toLowerCase() === normalizedCode);
      if (index === -1) return tabs;
      const next = tabs.slice(0, index + 1);
      if (activeDetailCode && !next.some((tab) => tab.code.toLowerCase() === activeDetailCode.toLowerCase())) {
        setActiveDetailCode(code);
        setSelectedCode(code);
        setActiveView("details");
      }
      return next;
    });
  };

  const closeAllDetailTabs = () => {
    setDetailTabs([]);
    setActiveDetailCode(undefined);
    setActiveView(chartOpen ? "chart" : "camouflage");
  };

  const openDetailTabContextMenu = (code: string, event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    activateDetailTab(code);
    setDetailTabContextMenu({ code, x: event.clientX, y: event.clientY });
  };

  const runDetailTabContextAction = (action: () => void) => {
    action();
    setDetailTabContextMenu(undefined);
  };

  const activateDetailTab = (code: string) => {
    setActiveDetailCode(code);
    setSelectedCode(code);
    setActiveView("details");
  };

  const detailTabLabel = (stock: StockStatus) => {
    return `${displayName(stock)}.tsx`;
  };

  const startResize = (target: "explorer" | "side", startEvent: ReactMouseEvent<HTMLDivElement>) => {
    startEvent.preventDefault();
    const startX = startEvent.clientX;
    const startExplorerWidth = explorerWidth;
    const startSideWidth = sideWidth;

    const onMouseMove = (event: MouseEvent) => {
      const delta = event.clientX - startX;
      if (target === "explorer") {
        setExplorerWidth(clamp(startExplorerWidth + delta, 220, 520));
      } else {
        setSideWidth(clamp(startSideWidth - delta, 260, 640));
      }
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  const refreshNotes = () => setNotesReload((value) => value + 1);

  const updateMottoDraft = (patch: Partial<MottoConfig>) => {
    setMottoDraft((motto) => ({ ...motto, ...patch }));
  };

  const updateWindowCloseBehavior = (behavior: AppConfig["window_close_behavior"]) => {
    void api.updateWindowCloseBehavior(behavior);
  };

  const updateWatchFloatConfig = (patch: Partial<WatchFloatConfig>) => {
    if (!state) return;
    void api.updateWatchFloatConfig({
      stock_codes: patch.stock_codes ?? state.config.watch_float.stock_codes,
      columns: patch.columns ?? state.config.watch_float.columns,
      layout: patch.layout ?? state.config.watch_float.layout,
      show_news: patch.show_news ?? state.config.watch_float.show_news,
      show_industry: patch.show_industry ?? state.config.watch_float.show_industry,
      horizontal_stock_ratio: patch.horizontal_stock_ratio ?? state.config.watch_float.horizontal_stock_ratio,
      horizontal_news_ratio: patch.horizontal_news_ratio ?? state.config.watch_float.horizontal_news_ratio,
      style: patch.style ?? state.config.watch_float.style,
      active_profile: patch.active_profile ?? state.config.watch_float.active_profile,
      profiles: patch.profiles ?? state.config.watch_float.profiles
    });
  };

  const updateWatchTreeColumn = (column: WatchFloatColumn, checked: boolean) => {
    if (!state) return;
    const selected = new Set(state.config.watch_tree_columns);
    if (checked) {
      selected.add(column);
    } else {
      selected.delete(column);
    }
    const columns = watchFloatColumnOptions
      .filter((option) => selected.has(option.value))
      .map((option) => option.value);
    void api.updateWatchTreeColumns(columns);
  };

  const updateTradingRefreshInterval = (intervalMs: number) => {
    void api.updateTradingRefreshInterval(intervalMs);
  };

  const toggleMaximizeFromTitleBar = (event: ReactMouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, select, input, textarea, .no-drag, .title-menu, .layout-actions, .window-controls")) return;
    void api.toggleMaximizeWindow();
  };

  const runTitleMenuAction = (action: () => void) => {
    action();
    setActiveTitleMenu(undefined);
  };

  const selectTheme = async (themeName: string) => {
    setThemeError("");
    try {
      await api.updateTheme(themeName);
    } catch (error) {
      setThemeError(error instanceof Error ? error.message : "Failed to switch theme.");
    }
  };

  const openWatchPrompt = (prompt: WatchPromptState) => {
    setWatchPrompt(prompt);
    setWatchPromptValue(prompt.value);
  };

  const closeWatchPrompt = () => {
    setWatchPrompt(undefined);
    setWatchPromptValue("");
  };

  const loadLatestMarketNews = async () => {
    if (marketNewsLoading || marketNewsRefreshingLatest) return;
    setMarketNewsRefreshingLatest(true);
    setMarketNewsError("");
    try {
      const page = await api.fetchStockNews("", 1);
      const resolvedPage = page.page || 1;
      const incomingItems = validNewsItems(page.items);
      const knownIds = new Set(marketNewsItems.map((item) => item.id));
      const addedCount = incomingItems.filter((item) => !knownIds.has(item.id)).length;
      setMarketNewsItems((items) => mergeNewsItems(items, incomingItems, "prepend"));
      setMarketNewsLoadedPages((pages) => new Set(pages).add(resolvedPage));
      setMarketNewsHasMore(page.hasMore);
      setMarketNewsLatestState(addedCount > 0 ? "updated" : "current");
    } catch (error) {
      setMarketNewsError(error instanceof Error ? error.message : t("error.loadNewsFailed"));
    } finally {
      setMarketNewsRefreshingLatest(false);
    }
  };

  const createWatchGroup = () => {
    if (!state) return;
    openWatchPrompt({
      kind: "create-group",
      title: "New Stock Group",
      label: "Group name",
      value: "New Group"
    });
  };

  const openSearch = (targetGroup?: string) => {
    setSearchTargetGroup(targetGroup);
    setQuery("");
    setSearchOpen(true);
  };

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchTargetGroup(undefined);
    setQuery("");
  };

  const addStockFromSearch = async (stock: StockSearchResult) => {
    if (!state) return;
    const existingStock = state.stocks.find((item) => item.config.code.toLowerCase() === stock.code.toLowerCase());
    await api.addStock(stock.code, stock.name);

    if (searchTargetGroup) {
      await api.updateStockTags(stock.code, mergeWatchGroups([...(existingStock?.config.tags ?? []), searchTargetGroup]));
      setSelectedWatchNode({ type: "stock", tag: searchTargetGroup, code: stock.code });
    }

    setSelectedCode(stock.code);
    closeSearch();
  };

  const addStockToWatchGroup = (tag: string) => {
    if (!state) return;
    openSearch(tag);
  };

  const renameWatchGroup = (tag: string) => {
    if (!state) return;
    openWatchPrompt({
      kind: "rename-group",
      title: "Rename Stock Group",
      label: "Group name",
      value: tag,
      tag
    });
  };

  const editSelectedWatchNode = () => {
    if (!state) return;

    if (selectedWatchNode?.type === "group") {
      renameWatchGroup(selectedWatchNode.tag);
      return;
    }

    const targetCode = selectedWatchNode?.type === "stock" ? selectedWatchNode.code : selectedCode;
    if (!targetCode) return;
    const stock = state.stocks.find((item) => item.config.code.toLowerCase() === targetCode.toLowerCase());
    if (!stock) return;

    openWatchPrompt({
      kind: "edit-alias",
      title: "Edit Stock Alias",
      label: "Alias",
      value: stock.config.alias ?? "",
      stockCode: stock.config.code
    });
  };

  const submitWatchPrompt = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!state || !watchPrompt) return;

    const value = watchPromptValue.trim();

    if (watchPrompt.kind === "create-group") {
      const groupName = normalizeWatchGroupName(value);
      if (!groupName) return;
      await api.updateStockGroups(mergeWatchGroups([...(state.config.stock_groups ?? []), groupName]));
      setSelectedWatchNode({ type: "group", tag: groupName });
      closeWatchPrompt();
      return;
    }

    if (watchPrompt.kind === "rename-group") {
      const oldTag = watchPrompt.tag;
      const nextName = normalizeWatchGroupName(value);
      if (!oldTag || !nextName || nextName === oldTag) {
        closeWatchPrompt();
        return;
      }

      const nextGroups = mergeWatchGroups((state.config.stock_groups ?? []).map((group) => (group === oldTag ? nextName : group)));
      const affectedStocks = state.stocks.filter((stock) => stock.config.tags.includes(oldTag));
      for (const stock of affectedStocks) {
        await api.updateStockTags(stock.config.code, mergeWatchGroups(stock.config.tags.map((stockTag) => (stockTag === oldTag ? nextName : stockTag))));
      }
      await api.updateStockGroups(nextGroups);
      const previousOrder = state.config.stock_group_order[oldTag];
      if (previousOrder) await api.updateStockGroupOrder(nextName, previousOrder);
      setSelectedWatchNode((selection) => {
        if (!selection || selection.tag !== oldTag) return selection;
        return selection.type === "group" ? { type: "group", tag: nextName } : { ...selection, tag: nextName };
      });
      closeWatchPrompt();
      return;
    }

    if (watchPrompt.kind === "edit-alias") {
      const stockCode = watchPrompt.stockCode;
      if (!stockCode) return;
      const stock = state.stocks.find((item) => item.config.code.toLowerCase() === stockCode.toLowerCase());
      if (!stock || value === (stock.config.alias ?? "")) {
        closeWatchPrompt();
        return;
      }
      await api.updateStockAlias(stock.config.code, value || undefined);
      closeWatchPrompt();
    }
  };

  const moveStockToWatchGroup = async (
    code: string,
    sourceTag: string,
    targetTag: string,
    copy: boolean,
    sourceOrder: string[],
    targetOrder: string[]
  ) => {
    if (!state) return;
    const stock = state.stocks.find((item) => item.config.code.toLowerCase() === code.toLowerCase());
    if (!stock) return;

    if (sourceTag !== targetTag) {
      const currentTags = stock.config.tags.length ? stock.config.tags : ["watchlist"];
      const nextTags = copy
        ? mergeWatchGroups([...currentTags, targetTag])
        : mergeWatchGroups([...currentTags.filter((tag) => tag !== sourceTag), targetTag]);
      await api.updateStockTags(stock.config.code, nextTags);
      if (!copy) await api.updateStockGroupOrder(sourceTag, sourceOrder);
    }

    await api.updateStockGroupOrder(targetTag, targetOrder);
  };
  const deleteSelectedWatchNode = async () => {
    if (!state || !selectedWatchNode) return;

    if (selectedWatchNode.type === "stock") {
      const stock = state.stocks.find((item) => item.config.code.toLowerCase() === selectedWatchNode.code.toLowerCase());
      if (!stock) return;
      if (!window.confirm(`Delete ${displayName(stock)} from watchlist?`)) return;

      await api.removeStock(stock.config.code);
      if (selectedCode === stock.config.code) setSelectedCode(undefined);
      return;
    }

    const tag = selectedWatchNode.tag;
    if (!window.confirm(`Delete group ${tag}? Symbols in this group will not be deleted.`)) return;

    const nextGroups = mergeWatchGroups((state.config.stock_groups ?? []).filter((group) => group !== tag));
    const affectedStocks = state.stocks.filter((stock) => stock.config.tags.includes(tag));
    for (const stock of affectedStocks) {
      await api.updateStockTags(stock.config.code, stock.config.tags.filter((stockTag) => stockTag !== tag));
    }
    await api.updateStockGroups(nextGroups);
    setSelectedWatchNode(undefined);
  };

  const createNoteItem = async (type: "file" | "directory", parentPath = parentNotePath(selectedNotePath)) => {
    const name = window.prompt(type === "file" ? "New markdown file" : "New folder", type === "file" ? "Untitled.md" : "New Folder");
    if (!name) return;
    setNoteError("");
    try {
      const items = await api.createNote(parentPath, type, name);
      setNoteTree(items);
      if (type === "file") {
        setSelectedNotePath(joinNotePath(parentPath, ensureMarkdownName(name)));
        setActiveView("note");
        setEditorVisible(true);
      }
    } catch (error) {
      setNoteError(error instanceof Error ? error.message : "Failed to create note.");
    }
  };

  const renameNoteItem = async (item: NoteTreeItem) => {
    const name = window.prompt("Rename", item.name);
    if (!name || name === item.name) return;
    setNoteError("");
    try {
      const items = await api.renameNote(item.path, name);
      setNoteTree(items);
      if (item.type === "file" && selectedNotePath === item.path) {
        setSelectedNotePath(joinNotePath(parentNotePath(item.path), ensureMarkdownName(name)));
      }
    } catch (error) {
      setNoteError(error instanceof Error ? error.message : "Failed to rename note.");
    }
  };

  const deleteNoteItem = async (item: NoteTreeItem) => {
    if (!window.confirm(`Delete ${item.name}?`)) return;
    setNoteError("");
    try {
      const items = await api.deleteNote(item.path);
      setNoteTree(items);
      if (selectedNotePath === item.path || selectedNotePath.startsWith(`${item.path}/`)) {
        setSelectedNotePath("");
        setActiveView(detailsOpen ? "details" : chartOpen ? "chart" : "camouflage");
      }
    } catch (error) {
      setNoteError(error instanceof Error ? error.message : "Failed to delete note.");
    }
  };

  const saveMotto = async () => {
    setMottoSaving(true);
    setMottoError("");
    try {
      await api.updateMotto(mottoDraft);
      setSavedMotto(mottoDraft);
    } catch (error) {
      setMottoError(error instanceof Error ? error.message : t("error.saveMottoFailed"));
    } finally {
      setMottoSaving(false);
    }
  };

  const saveNote = async () => {
    if (!selectedNotePath) return;
    setNoteSaving(true);
    setNoteError("");
    try {
      await api.saveNote(selectedNotePath, noteContent);
      setSavedNoteContent(noteContent);
    } catch (error) {
      setNoteError(error instanceof Error ? error.message : "Failed to save note.");
    } finally {
      setNoteSaving(false);
    }
  };

  const clearRequestLogItems = async () => {
    await api.clearRequestLogs();
    setSelectedRequestLogId("");
    setActiveView((view) => (view === "request-log" ? "requests" : view));
  };

  const openRequestLog = (item: RequestLogItem) => {
    setSelectedRequestLogId(item.id);
    setEditorVisible(true);
    setActivityView("requests");
    setActiveView("requests");
  };

  const saveStrategyNote = async () => {
    if (!detailStockCode) return;
    setJournalSaving(true);
    setJournalError("");
    try {
      const journal = await api.saveStockJournalNote(detailStockCode, {
        id: "strategy",
        content: strategyDraft
      });
      setStockJournal(journal);
      setSavedStrategy(strategyDraft.trim());
    } catch (error) {
      setJournalError(error instanceof Error ? error.message : "Failed to save stock note.");
    } finally {
      setJournalSaving(false);
    }
  };

  const saveDailyStockNote = async () => {
    if (!detailStockCode) return;
    setJournalSaving(true);
    setJournalError("");
    try {
      const journal = await api.saveStockJournalNote(detailStockCode, {
        id: `daily-${dailyNoteDate}`,
        date: dailyNoteDate,
        content: dailyNoteDraft
      });
      setStockJournal(journal);
      setSavedDailyNote(dailyNoteDraft.trim());
    } catch (error) {
      setJournalError(error instanceof Error ? error.message : "Failed to save daily note.");
    } finally {
      setJournalSaving(false);
    }
  };

  const toggleActivityPane = (view: ActivityView) => {
    if (view === "watchlist" && activityView === view && explorerVisible) {
      setExplorerVisible(false);
      return;
    }

    setActivityView(view);
    setEditorVisible(true);
    if (view !== "watchlist") {
      setActiveView(view === "notes" ? "note" : view);
      return;
    }

    setExplorerVisible(true);
    if (activeView === "news" || activeView === "requests" || activeView === "note" || activeView === "help" || activeView === "settings" || activeView === "request-log" || activeView === "portfolio") {
      setActiveView(detailsOpen ? "details" : chartOpen ? "chart" : "camouflage");
    }
  };

  const openHelpPage = () => {
    setActivityView("help");
    setEditorVisible(true);
    setActiveView("help");
  };

  if (!state || !theme) {
    return (
      <main className="workspace loading-screen">
        <span>Loading market data...</span>
      </main>
    );
  }

  const isWatchWorkspaceView = activityView === "watchlist" && (activeView === "camouflage" || activeView === "details" || activeView === "chart");
  const showExplorerPane = explorerVisible && isWatchWorkspaceView;
  const showSidePane = sideVisible && isWatchWorkspaceView;

  const renderMarketNewsPage = () => (
    <SinglePageShell
      title="7X24"
      description="实时市场资讯流。向上滚动获取最新资讯，向下滚动加载历史资讯。"
      actions={(
        <button
          className="tool-button"
          onClick={() => {
            setMarketNewsItems([]);
            setMarketNewsLoadedPages(new Set());
            setMarketNewsHasMore(true);
            setMarketNewsLatestState("idle");
            setMarketNewsFetchPage(1);
            setMarketNewsReload((value) => value + 1);
          }}
          disabled={marketNewsLoading || marketNewsRefreshingLatest}
        >
          <RefreshCw size={14} />
          刷新
        </button>
      )}
    >
      <MarketNewsPanel
        items={marketNewsItems}
        loading={marketNewsLoading}
        refreshingLatest={marketNewsRefreshingLatest}
        latestState={marketNewsLatestState}
        error={marketNewsError}
        hasMore={marketNewsHasMore}
        onLoadLatest={() => void loadLatestMarketNews()}
        onLoadMore={() => {
          if (marketNewsLoading || marketNewsRefreshingLatest || !marketNewsHasMore) return;
          setMarketNewsFetchPage(marketNewsNextPage);
        }}
      />
    </SinglePageShell>
  );

  const renderRequestLogPage = () => (
    <SinglePageShell
      title="请求日志"
      description="查看应用发出的 HTTP 请求及报文详情。日志仅缓存在内存中，最多保留最近 500 条；应用退出或手动清空后不再保留。"
      actions={(
        <button className="tool-button" onClick={() => void clearRequestLogItems()} disabled={requestLogs.length === 0}>
          <Trash2 size={14} />
          清空
        </button>
      )}
    >
      <div className="request-log-workspace">
        <RequestLogPanel items={requestLogs} selectedId={selectedRequestLogId} onSelect={openRequestLog} />
        <div className="request-log-workspace-detail">
          {selectedRequestLog ? <RequestLogDetail item={selectedRequestLog} /> : <div className="empty-state">请选择一条请求记录</div>}
        </div>
      </div>
    </SinglePageShell>
  );

  const renderSettingsPage = () => (
    <div className="settings-workspace">
      <SettingsOutline active={settingsView} onSelect={(view) => setSettingsView(view)} />
      <SettingsPage
        view={settingsView}
        state={state}
        mottoDraft={mottoDraft}
        savedMotto={savedMotto}
        mottoDirty={mottoDirty}
        mottoSaving={mottoSaving}
        mottoError={mottoError}
        themeError={themeError}
        onWindowCloseBehaviorChange={updateWindowCloseBehavior}
        onWatchFloatConfigChange={updateWatchFloatConfig}
        onTradingRefreshIntervalChange={updateTradingRefreshInterval}
        onThemeSelect={(themeName) => void selectTheme(themeName)}
        onOpenConfigFile={() => void api.openConfigFile()}
        onOpenConfigDir={() => void api.openConfigDir()}
        onToggleFloatWindow={() => void api.toggleCamouflageFloatWindow()}
        onToggleWatchlistWindow={() => void api.toggleWatchlistFloatWindow()}
        onToggleMottoWindow={() => void api.toggleMottoFloatWindow()}
        onMottoDraftChange={updateMottoDraft}
        onCancelMotto={() => setMottoDraft(savedMotto)}
        onSaveMotto={() => void saveMotto()}
      />
    </div>
  );

  const editorTitle = activeView === "camouflage"
    ? "transformer.cpp"
    : activeView === "portfolio"
    ? t("portfolio.title")
    : activeView === "news"
      ? "7X24"
      : activeView === "requests"
        ? "请求日志"
        : activeView === "help"
          ? "使用说明"
          : activeView === "settings"
            ? settingsViewLabel(settingsView, t)
            : activeView === "request-log"
              ? "请求报文"
              : activeDetailStock
                  ? activeDetailStock.config.code
                  : selectedStock
                    ? selectedStock.config.code
                    : "portfolio";

  return (
    <main className={`workspace ${api.platform === "darwin" ? "macos" : ""} ${statusBarVisible ? "" : "hide-status-bar"}`}>
      <header className="title-bar" onDoubleClick={toggleMaximizeFromTitleBar}>
        <nav className="title-menu" aria-label={t("menu.application")}>
          <img className="title-logo" src="./assets/app-icon.svg" alt="" />
          <div className={`title-menu-group ${activeTitleMenu === "file" ? "open" : ""}`}>
            <button className="title-menu-root" aria-haspopup="menu" aria-expanded={activeTitleMenu === "file"} onClick={() => setActiveTitleMenu((menu) => (menu === "file" ? undefined : "file"))}>{t("menu.file")}</button>
            <div className="title-menu-dropdown" role="menu">
              <button role="menuitem" onClick={() => runTitleMenuAction(() => openSearch())}>{t("menu.addSymbol")}</button>
              <button role="menuitem" onClick={() => runTitleMenuAction(() => void api.forceRefresh())}>{t("menu.refresh")}</button>
              <span className="title-menu-separator" />
              <button role="menuitem" onClick={() => runTitleMenuAction(() => void api.openConfigFile())}>{t("menu.openConfig")}</button>
              <button role="menuitem" onClick={() => runTitleMenuAction(() => void api.openConfigDir())}>{t("menu.openConfigFolder")}</button>
              <button role="menuitem" onClick={() => runTitleMenuAction(() => void api.openNotesDir())}>{t("menu.openNotesFolder")}</button>
              <span className="title-menu-separator" />
              <button role="menuitem" onClick={() => runTitleMenuAction(() => void api.quit())}>{t("menu.quit")}</button>
            </div>
          </div>
          <div className={`title-menu-group ${activeTitleMenu === "view" ? "open" : ""}`}>
            <button className="title-menu-root" aria-haspopup="menu" aria-expanded={activeTitleMenu === "view"} onClick={() => setActiveTitleMenu((menu) => (menu === "view" ? undefined : "view"))}>{t("menu.view")}</button>
            <div className="title-menu-dropdown" role="menu">
              <MenuCheckItem checked={explorerVisible} onClick={() => runTitleMenuAction(() => setExplorerVisible((value) => !value))}>{t("menu.explorer")}</MenuCheckItem>
              <MenuCheckItem checked={editorVisible} onClick={() => runTitleMenuAction(() => setEditorVisible((value) => !value))}>{t("menu.editor")}</MenuCheckItem>
              <MenuCheckItem checked={sideVisible} onClick={() => runTitleMenuAction(() => setSideVisible((value) => !value))}>{t("menu.sidePanel")}</MenuCheckItem>
              <MenuCheckItem checked={statusBarVisible} onClick={() => runTitleMenuAction(() => setStatusBarVisible((value) => !value))}>{t("menu.statusBar")}</MenuCheckItem>
              <span className="title-menu-separator" />
              <button
                role="menuitem"
                onClick={() => runTitleMenuAction(() => {
                  openStockView("details");
                })}
                disabled={!selectedStock}
              >
                {t("menu.details")}
              </button>
              <button
                role="menuitem"
                onClick={() => runTitleMenuAction(() => {
                  openStockView("chart");
                })}
                disabled={!selectedStock}
              >
                {t("menu.chart")}
              </button>
            </div>
          </div>
          <div className={`title-menu-group ${activeTitleMenu === "window" ? "open" : ""}`}>
            <button className="title-menu-root" aria-haspopup="menu" aria-expanded={activeTitleMenu === "window"} onClick={() => setActiveTitleMenu((menu) => (menu === "window" ? undefined : "window"))}>{t("menu.window")}</button>
            <div className="title-menu-dropdown" role="menu">
              <button role="menuitem" onClick={() => runTitleMenuAction(() => void api.toggleCamouflageFloatWindow())}><span>{t("menu.toggleCamouflageFloat")}</span><kbd>{api.platform === "darwin" ? "⌘⌥9" : "Ctrl+Alt+9"}</kbd></button>
              <button role="menuitem" onClick={() => runTitleMenuAction(() => void api.toggleWatchlistFloatWindow())}><span>{t("menu.toggleWatchlistFloat")}</span><kbd>{api.platform === "darwin" ? "⌘⌥0" : "Ctrl+Alt+0"}</kbd></button>
              <button role="menuitem" onClick={() => runTitleMenuAction(() => void api.toggleMottoFloatWindow())}>{t("menu.toggleMottoFloat")}</button>
            </div>
          </div>
          <div className={`title-menu-group ${activeTitleMenu === "language" ? "open" : ""}`}>
            <button className="title-menu-root" aria-haspopup="menu" aria-expanded={activeTitleMenu === "language"} onClick={() => setActiveTitleMenu((menu) => (menu === "language" ? undefined : "language"))}>{t("menu.language")}</button>
            <div className="title-menu-dropdown" role="menu">
              <MenuCheckItem checked={locale === "zh-CN"} radio onClick={() => runTitleMenuAction(() => setLocale("zh-CN"))}>{t("language.chinese")}</MenuCheckItem>
              <MenuCheckItem checked={locale === "en-US"} radio onClick={() => runTitleMenuAction(() => setLocale("en-US"))}>{t("language.english")}</MenuCheckItem>
            </div>
          </div>
          <div className={`title-menu-group ${activeTitleMenu === "help" ? "open" : ""}`}>
            <button className="title-menu-root" aria-haspopup="menu" aria-expanded={activeTitleMenu === "help"} onClick={() => setActiveTitleMenu((menu) => (menu === "help" ? undefined : "help"))}>{t("menu.help")}</button>
            <div className="title-menu-dropdown" role="menu">
              <button role="menuitem" onClick={() => runTitleMenuAction(openHelpPage)}>{t("menu.usageGuide")}</button>
              <span className="title-menu-separator" />
              <button role="menuitem" disabled={updateStatus.state === "checking" || updateStatus.state === "downloading"} onClick={() => runTitleMenuAction(() => updateStatus.state === "downloaded" ? void api.installUpdate() : updateStatus.state === "available" ? void api.downloadUpdate() : void api.checkForUpdates())}>{updateStatus.state === "downloaded" ? t("update.restartInstall") : updateStatus.state === "available" ? t("update.download") : updateStatus.state === "checking" ? t("update.checking") : updateStatus.state === "downloading" ? `${t("update.downloading")} ${updateStatus.percent ?? 0}%` : t("update.check")}</button>
              {updateStatus.state === "error" && <button className="update-menu-status" role="menuitem" disabled>{t("update.failed")}{updateStatus.message ? `: ${updateStatus.message}` : ""}</button>}
              {updateStatus.state === "not-available" && <button className="update-menu-status" role="menuitem" disabled>{t("update.latest")}</button>}
              <span className="title-menu-separator" />
              <button role="menuitem" onClick={() => runTitleMenuAction(() => setAboutOpen(true))}>{t("menu.about")}</button>
            </div>
          </div>
        </nav>
        <div className="window-title">FinBox</div>
        <div className="layout-actions" aria-label="Layout actions">
          <button className={explorerVisible ? "active" : ""} onClick={() => setExplorerVisible((value) => !value)} aria-label="Toggle explorer"><PanelLeft size={16} /></button>
          <button className={editorVisible ? "active" : ""} onClick={() => setEditorVisible((value) => !value)} aria-label="Toggle editor"><PanelRight size={16} /></button>
          <button className={sideVisible ? "active" : ""} onClick={() => setSideVisible((value) => !value)} aria-label={t("menu.sidePanel")}><PanelRight size={16} /></button>
        </div>
        <div className="window-controls" aria-label="Window controls">
          <button onClick={() => void api.minimizeWindow()} aria-label="Minimize"><Minus size={15} /></button>
          <button onClick={() => void api.toggleMaximizeWindow()} aria-label="Maximize"><Square size={12} /></button>
          <button className="close" onClick={() => void api.closeWindow()} aria-label="Close"><X size={15} /></button>
        </div>
      </header>

      <section
        className={`workbench ${showExplorerPane ? "" : "hide-explorer"} ${editorVisible ? "" : "hide-editor"} ${showSidePane ? "" : "hide-side"}`}
        style={{ "--explorer-width": `${explorerWidth}px`, "--side-width": `${sideWidth}px` } as CSSProperties}
      >
        <aside className="activity-bar" aria-label="Activity bar">
          <div className="activity-top">
            <button className={`activity-item ${activityView === "watchlist" ? "active" : ""}`} onClick={() => toggleActivityPane("watchlist")} aria-label="Explorer"><Files size={24} /></button>
            <button className={`activity-item ${activityView === "portfolio" ? "active" : ""}`} onClick={() => toggleActivityPane("portfolio")} aria-label={t("portfolio.title")} title={t("portfolio.title")}><BriefcaseBusiness size={23} /></button>

            <button className={`activity-item ${activityView === "news" ? "active" : ""}`} onClick={() => toggleActivityPane("news")} aria-label="7x24"><Newspaper size={23} /></button>
            <button className={`activity-item ${activityView === "requests" ? "active" : ""}`} onClick={() => toggleActivityPane("requests")} aria-label="请求日志" title="请求日志">
              <Network size={23} />
            </button>

            <button className={`activity-item ${activityView === "help" ? "active" : ""}`} onClick={() => toggleActivityPane("help")} aria-label="使用说明" title="使用说明"><BookOpen size={23} /></button>
          </div>
          <div className="activity-bottom">
            <button className={`activity-item ${activityView === "settings" ? "active" : ""}`} onClick={() => toggleActivityPane("settings")} aria-label="Settings"><Settings size={23} /></button>
          </div>
        </aside>

        {showExplorerPane && (
        <aside className="explorer-panel">
          <div className="explorer-header">
            <div className="explorer-actions">
              <button onClick={() => openSearch()} title="Add symbol" aria-label="Add symbol"><Plus size={15} /></button>
              <button onClick={() => void createWatchGroup()} title="New stock group" aria-label="New stock group"><Folder size={14} /></button>
              <button onClick={() => void editSelectedWatchNode()} title="Edit selected" aria-label="Edit selected"><Edit3 size={14} /></button>
              <button onClick={() => void deleteSelectedWatchNode()} disabled={!selectedWatchNode} title="Delete selected" aria-label="Delete selected"><Trash2 size={14} /></button>
              <button onClick={() => void api.forceRefresh()} title="Refresh quotes" aria-label="Refresh quotes"><RefreshCw size={14} /></button>
              <div className="explorer-action-menu">
                <button
                  className={watchTreeColumnMenuOpen ? "active" : ""}
                  title={t("side.more")}
                  aria-label={t("side.more")}
                  aria-haspopup="menu"
                  aria-expanded={watchTreeColumnMenuOpen}
                  onClick={() => setWatchTreeColumnMenuOpen((open) => !open)}
                >
                  <MoreHorizontal size={15} />
                </button>
                {watchTreeColumnMenuOpen && (
                  <div className="explorer-action-dropdown" role="menu">
                    <span className="explorer-action-dropdown-title">{t("side.watchTreeColumns")}</span>
                    {watchFloatColumnOptions.map((column) => {
                      const checked = state.config.watch_tree_columns.includes(column.value);
                      return (
                        <label className="explorer-action-check" role="menuitemcheckbox" aria-checked={checked} key={column.value}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={checked && state.config.watch_tree_columns.length <= 1}
                            onChange={(event) => updateWatchTreeColumn(column.value, event.target.checked)}
                          />
                          <span>{column.label}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
          <GroupedWatchlist
            state={state}
            stocks={visibleStocks}
            groupNames={state.config.stock_groups}
            groupOrder={state.config.stock_group_order}
            selectedCode={selectedStock?.config.code}
            selectedSelection={selectedWatchNode}
            theme={theme}
            columns={state.config.watch_tree_columns}
            onCreateGroup={() => void createWatchGroup()}
            onAddStockToGroup={(tag) => void addStockToWatchGroup(tag)}
            onMoveStockToGroup={(code, sourceTag, targetTag, copy, sourceOrder, targetOrder) =>
              void moveStockToWatchGroup(code, sourceTag, targetTag, copy, sourceOrder, targetOrder)
            }
            onReorderGroups={(groups) => void api.updateStockGroups(groups)}
            onSelectNode={setSelectedWatchNode}
            onSelect={(stock) => setSelectedCode(stock.config.code)}
            onOpenDetails={(stock) => openDetailTab(stock.config.code)}
            expandedKeys={watchTreeExpandedKeys}
            onExpandedKeysChange={setWatchTreeExpandedKeys}
          />
        </aside>
        )}

        {showExplorerPane && editorVisible && <div className="resize-handle resize-handle-left" onMouseDown={(event) => startResize("explorer", event)} />}

        {editorVisible && (
        <section className="editor-region">
          <div className="tab-strip">
            {activityView === "watchlist" && (
              <button className={`editor-tab fixed ${activeView === "camouflage" ? "active" : ""}`} onClick={() => setActiveView("camouflage")}>
                <FileText size={14} />
                <span>transformer.cpp</span>
              </button>
            )}
            {detailTabs.map((tab) => {
              const stock = visibleStocks.find((item) => item.config.code.toLowerCase() === tab.code.toLowerCase());
              if (!stock) return null;
              const active = activeView === "details" && activeDetailCode?.toLowerCase() === stock.config.code.toLowerCase();
              return (
                <button className={`editor-tab ${active ? "active" : ""}`} onClick={() => activateDetailTab(stock.config.code)} onContextMenu={(event) => openDetailTabContextMenu(stock.config.code, event)} key={stock.config.code}>
                  <FileText size={14} />
                  <span>{detailTabLabel(stock)}</span>
                  <span className="tab-status">U</span>
                  <span className="tab-close" onClick={(event) => { event.stopPropagation(); closeDetailTab(stock.config.code); }} role="button" aria-label="Close details tab" title="Close details tab">
                    <X size={14} />
                  </span>
                </button>
              );
            })}
            {detailTabContextMenu && (
              <div className="tab-context-menu" style={{ left: detailTabContextMenu.x, top: detailTabContextMenu.y }} role="menu">
                <button role="menuitem" onClick={() => runDetailTabContextAction(() => closeDetailTab(detailTabContextMenu.code))}>
                  <span>Close</span>
                  {api.platform !== "darwin" && <kbd>Ctrl+F4</kbd>}
                </button>
                <button role="menuitem" onClick={() => runDetailTabContextAction(() => closeOtherDetailTabs(detailTabContextMenu.code))} disabled={detailTabs.length <= 1}>
                  <span>Close Others</span>
                </button>
                <button role="menuitem" onClick={() => runDetailTabContextAction(() => closeRightDetailTabs(detailTabContextMenu.code))} disabled={detailTabs.findIndex((tab) => tab.code.toLowerCase() === detailTabContextMenu.code.toLowerCase()) >= detailTabs.length - 1}>
                  <span>Close to the Right</span>
                </button>
                <button role="menuitem" onClick={() => runDetailTabContextAction(closeAllDetailTabs)} disabled={detailTabs.length === 0}>
                  <span>Close All</span>
                  {api.platform !== "darwin" && <kbd>Ctrl+K W</kbd>}
                </button>
              </div>
            )}

            {activeView === "portfolio" && (
              <button className="editor-tab active">
                <FileText size={14} />
                {t("portfolio.title")}
              </button>
            )}

            {activeView === "news" && (
              <button className="editor-tab active">
                <Newspaper size={14} />
                7X24
              </button>
            )}
            {activeView === "requests" && (
              <button className="editor-tab active">
                <Network size={14} />
                请求日志
              </button>
            )}
            {activeView === "help" && (
              <button className="editor-tab active">
                <BookOpen size={14} />
                使用说明
              </button>
            )}
            {activeView === "settings" && (
              <button className="editor-tab active">
                <Settings size={14} />
                {settingsViewLabel(settingsView, t)}
              </button>
            )}
            {activeView === "request-log" && selectedRequestLog && (
              <button className="editor-tab active">
                <Network size={14} />
                请求报文
                <span className="tab-close" onClick={(event) => { event.stopPropagation(); setSelectedRequestLogId(""); setActiveView(detailsOpen ? "details" : chartOpen ? "chart" : "camouflage"); }} role="button" aria-label="Close request log tab" title="Close request log tab">
                  <X size={14} />
                </span>
              </button>
            )}
            {chartOpen && (
              <button className={`editor-tab ${activeView === "chart" ? "active" : ""}`} onClick={() => setActiveView("chart")} disabled={!selectedStock}>
                <span className="react-dot">K</span>
                KLine
                <span className="tab-close" onClick={(event) => { event.stopPropagation(); closeStockView("chart"); }} role="button" aria-label="Close KLine tab" title="Close KLine tab">
                  <X size={14} />
                </span>
              </button>
            )}
          </div>
          <div className="breadcrumbs">
            <span>src</span>
            <ChevronRight size={14} />
            <span>renderer</span>
            <ChevronRight size={14} />
            <span>{editorTitle}</span>
          </div>
          <div className="editor-panel">
            {activeView === "camouflage" ? (
              <CamouflageCodeEditor />
            ) : activeView === "portfolio" ? (
              <PortfolioManagementView
                state={state}
                stocks={visibleStocks}
                theme={theme}
                onOpenDetails={(stock) => openDetailTab(stock.config.code)}
              />
            ) : activeView === "news" ? (
              renderMarketNewsPage()
            ) : activeView === "requests" ? (
              renderRequestLogPage()
            ) : activeView === "help" ? (
              <HelpDocument />
            ) : activeView === "settings" ? (
              renderSettingsPage()
            ) : activeView === "request-log" && selectedRequestLog ? (
              <RequestLogDetail item={selectedRequestLog} />
            ) : activeDetailStock && activeView === "details" ? (
              <StockDetail state={state} stock={activeDetailStock} theme={theme} onOpenChart={() => openStockView("chart")}
                activeTab={detailTabs.find((tab) => tab.code.toLowerCase() === activeDetailStock.config.code.toLowerCase())?.section ?? "overview"}
                onTabChange={(section) => setDetailTabs((tabs) => tabs.map((tab) => tab.code.toLowerCase() === activeDetailStock.config.code.toLowerCase() ? { ...tab, section } : tab))}
              />
            ) : selectedStock && activeView === "chart" ? (
              <KLineView code={selectedStock.config.code} name={displayName(selectedStock)} />
            ) : (
              <div className="empty-state">Open Details or Chart to start</div>
            )}
          </div>
        </section>
        )}

        {showSidePane && editorVisible && <div className="resize-handle resize-handle-right" onMouseDown={(event) => startResize("side", event)} />}

        {showSidePane && (
        <aside className="codex-panel">
          <StockNotesPanelView
            stock={activeView === "details" ? activeDetailStock : undefined}
            journal={stockJournal}
            loading={journalLoading}
            saving={journalSaving}
            error={journalError}
            strategyDraft={strategyDraft}
            savedStrategy={savedStrategy}
            dailyDate={dailyNoteDate}
            dailyDraft={dailyNoteDraft}
            savedDaily={savedDailyNote}
            onStrategyChange={setStrategyDraft}
            onDailyDateChange={setDailyNoteDate}
            onDailyChange={setDailyNoteDraft}
            onSaveStrategy={() => void saveStrategyNote()}
            onSaveDaily={() => void saveDailyStockNote()}
          />
        </aside>
        )}
      </section>

      {statusBarVisible && <MarketStatusBar state={state} theme={theme} />}

      {searchOpen && (
        <div className="modal-backdrop" onMouseDown={closeSearch}>
          <section className="search-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-title">
              <span>{searchTargetGroup ? `Add Symbol to ${searchTargetGroup}` : "Add Symbol"}</span>
              <button className="icon-tool compact" onClick={closeSearch} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <SearchPane
              query={query}
              results={results}
              onQuery={setQuery}
              onClose={closeSearch}
              onAdd={(stock) => void addStockFromSearch(stock)}
            />
          </section>
        </div>
      )}

      {watchPrompt && (
        <div className="modal-backdrop" onMouseDown={closeWatchPrompt}>
          <form className="search-modal watch-prompt-modal" onSubmit={(event) => void submitWatchPrompt(event)} onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-title">
              <span>{watchPrompt.title}</span>
              <button type="button" className="icon-tool compact" onClick={closeWatchPrompt} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <label className="watch-prompt-field">
              <span>{watchPrompt.label}</span>
              <input
                type="text"
                autoFocus
                value={watchPromptValue}
                onChange={(event) => setWatchPromptValue(event.target.value)}
                onFocus={(event) => event.currentTarget.select()}
                onKeyDown={(event) => {
                  if (event.key === "Escape") closeWatchPrompt();
                }}
              />
            </label>
            <div className="watch-prompt-actions">
              <button type="button" className="tool-button" onClick={closeWatchPrompt}>Cancel</button>
              <button type="submit" className="tool-button accent">
                <Check size={14} />
                Save
              </button>
            </div>
          </form>
        </div>
      )}
      {aboutOpen && (
        <div className="modal-backdrop" onMouseDown={() => setAboutOpen(false)}>
          <section className="search-modal about-modal" role="dialog" aria-modal="true" aria-labelledby="about-title" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-title">
              <span id="about-title">{t("about.title")}</span>
              <button className="icon-tool compact" onClick={() => setAboutOpen(false)} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="about-content">
              <strong>FinBox</strong>
              <span>{t("about.version")} {updateStatus.currentVersion || "--"}</span>
              <p>{t("about.description")}</p>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

function StockNotesPanelView({
  stock,
  journal,
  loading,
  saving,
  error,
  strategyDraft,
  savedStrategy,
  dailyDate,
  dailyDraft,
  savedDaily,
  onStrategyChange,
  onDailyDateChange,
  onDailyChange,
  onSaveStrategy,
  onSaveDaily
}: {
  stock?: StockStatus;
  journal?: StockJournal;
  loading: boolean;
  saving: boolean;
  error: string;
  strategyDraft: string;
  savedStrategy: string;
  dailyDate: string;
  dailyDraft: string;
  savedDaily: string;
  onStrategyChange: (value: string) => void;
  onDailyDateChange: (value: string) => void;
  onDailyChange: (value: string) => void;
  onSaveStrategy: () => void;
  onSaveDaily: () => void;
}) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const [splitRatio, setSplitRatio] = useState(() => {
    const saved = Number(window.localStorage.getItem(STOCK_NOTES_SPLIT_STORAGE_KEY));
    return Number.isFinite(saved) ? clamp(saved, 0.25, 0.75) : 0.46;
  });
  const notedDates = useMemo(() => new Set((journal?.notes ?? []).map((note) => note.date).filter((date): date is string => Boolean(date))), [journal]);
  const strategyDirty = strategyDraft.trim() !== savedStrategy.trim();
  const dailyDirty = dailyDraft.trim() !== savedDaily.trim();
  const onNoteKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>, dirty: boolean, save: () => void) => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
    event.preventDefault();
    if (!saving && dirty) save();
  };

  useEffect(() => {
    window.localStorage.setItem(STOCK_NOTES_SPLIT_STORAGE_KEY, splitRatio.toFixed(3));
  }, [splitRatio]);

  const startPanelResize = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    const panel = panelRef.current;
    if (!panel) return;

    const resize = (clientY: number) => {
      const panelRect = panel.getBoundingClientRect();
      const headerHeight = headerRef.current?.getBoundingClientRect().height ?? 0;
      const errorHeight = errorRef.current?.getBoundingClientRect().height ?? 0;
      const splitterHeight = 6;
      const available = panelRect.height - headerHeight - errorHeight - splitterHeight;
      if (available <= 0) return;
      const next = (clientY - panelRect.top - headerHeight - errorHeight) / available;
      setSplitRatio(clamp(next, 0.25, 0.75));
    };

    const onMouseMove = (moveEvent: MouseEvent) => resize(moveEvent.clientY);
    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    resize(event.clientY);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  if (!stock) {
    return (
      <div className="stock-notes-empty">
        <strong>{t("stockNotes.title")}</strong>
        <span>{t("stockNotes.empty")}</span>
      </div>
    );
  }

  return (
    <div
      className="stock-notes-panel"
      ref={panelRef}
      style={{ "--strategy-note-size": `${splitRatio}fr`, "--daily-note-size": `${1 - splitRatio}fr` } as CSSProperties}
    >
      <header className="stock-notes-header" ref={headerRef}>
        <div>
          <strong>{t("stockNotes.title")}</strong>
          <span>{displayName(stock)} · {stock.config.code}</span>
        </div>
        {loading && <small>{t("common.loading")}</small>}
      </header>

      {error && <div className="save-error stock-notes-error" ref={errorRef}>{error}</div>}

      <section className="stock-note-section strategy-note-section">
        <div className="stock-note-title">
          <span>{t("stockNotes.strategy")}</span>
          {strategyDirty && <small>{t("stockNotes.unsaved")} · {t("stockNotes.saveShortcut").replace("Ctrl+S", api.platform === "darwin" ? "⌘S" : "Ctrl+S")}</small>}
          <button className="tool-button compact-text" onClick={onSaveStrategy} disabled={saving || !strategyDirty}>
            <Save size={13} />
            {saving ? t("common.saving") : t("common.save")}
          </button>
        </div>
        <textarea
          value={strategyDraft}
          onChange={(event) => onStrategyChange(event.target.value)}
          onKeyDown={(event) => onNoteKeyDown(event, strategyDirty, onSaveStrategy)}
          placeholder={t("stockNotes.strategyPlaceholder")}
        />
      </section>

      <div className="stock-note-splitter" onMouseDown={startPanelResize} role="separator" aria-orientation="horizontal" aria-label={t("stockNotes.resizePanels")} />

      <section className="stock-note-section daily-note-section">
        <div className="stock-note-title">
          <span>{t("stockNotes.daily")}</span>
          {dailyDirty && <small>{t("stockNotes.unsaved")} · {t("stockNotes.saveShortcut").replace("Ctrl+S", api.platform === "darwin" ? "⌘S" : "Ctrl+S")}</small>}
          <button className="tool-button compact-text" onClick={onSaveDaily} disabled={saving || !dailyDirty}>
            <Save size={13} />
            {saving ? t("common.saving") : t("common.save")}
          </button>
        </div>
        <StockNoteCalendarView value={dailyDate} notedDates={notedDates} onChange={onDailyDateChange} />
        <textarea
          value={dailyDraft}
          onChange={(event) => onDailyChange(event.target.value)}
          onKeyDown={(event) => onNoteKeyDown(event, dailyDirty, onSaveDaily)}
          placeholder={`${dailyDate} ${t("stockNotes.dailyPlaceholder")}`}
        />
      </section>
    </div>
  );
}

function StockNoteCalendarView({ value, notedDates, onChange }: { value: string; notedDates: Set<string>; onChange: (value: string) => void }) {
  const { t } = useI18n();
  const shiftDay = (offset: number) => {
    const date = parseLocalDate(value);
    date.setDate(date.getDate() + offset);
    onChange(formatLocalDate(date));
  };

  return (
    <div className="stock-note-calendar">
      <button className="icon-tool compact" onClick={() => shiftDay(-1)} aria-label={t("stockNotes.previousDay")} title={t("stockNotes.previousDay")}>
        <ChevronLeft size={14} />
      </button>
      <label className={`stock-note-date-field ${notedDates.has(value) ? "has-note" : ""}`}>
        <input type="date" value={value} onChange={(event) => onChange(event.target.value || value)} />
      </label>
      <button className="icon-tool compact" onClick={() => shiftDay(1)} aria-label={t("stockNotes.nextDay")} title={t("stockNotes.nextDay")}>
        <ChevronRight size={14} />
      </button>
    </div>
  );
}

function HelpDocument() {
  const floatShortcut = window.finBox.platform === "darwin" ? "⌘⌥9" : "Ctrl+Alt+9";
  const watchFloatShortcut = window.finBox.platform === "darwin" ? "⌘⌥0" : "Ctrl+Alt+0";
  return (
    <article className="help-document">
      <h1>FinBox 功能使用说明</h1>
      <p>FinBox 是一款用于查看股票行情、管理自选分组、记录持仓并快速浏览市场资讯的桌面工具。</p>
      <h2>一、快速开始</h2><p>通过顶部“文件”菜单添加股票或刷新行情。左侧活动栏可切换自选股票、7X24 资讯和使用说明。</p>
      <h2>二、自选股票与分组</h2><p>在左侧自选区域新建分组，并使用“添加股票”将股票加入指定分组。股票可以拖动到其他分组；按住 Ctrl、Alt 或 Shift 拖动时会复制到目标分组。双击股票可打开详情页。</p>
      <h2>三、股票详情与持仓</h2><p>详情页展示最新价、涨跌幅、市值、今日盈亏和累计盈亏。可编辑股票别名、标签及不同账户的持仓数量和成本，修改后请点击保存。</p>
      <h2>四、K线与分时</h2><p>在“视图”菜单或详情页打开图表。股票详情页内可切换“概览”和“分时”标签，在独立的“分时”页查看盘中走势。</p>
      <h2>五、7X24 资讯</h2><p>点击左侧报纸图标查看实时市场资讯，可翻页或刷新。数据加载失败时会在资讯面板内显示错误，不影响其他功能。</p>
      <h2>六、浮窗功能</h2><p>通过“窗口”菜单打开伪装浮窗、自选浮窗或座右铭浮窗。伪装浮窗快捷键为 {floatShortcut}，自选浮窗快捷键为 {watchFloatShortcut}。</p>
      <h2>七、界面显示</h2><p>“视图”菜单中的勾选项控制资源管理器、编辑区、侧边栏和状态栏是否显示。勾选表示展示，取消勾选表示隐藏。</p>
      <h2>八、语言与主题</h2><p>顶部“语言”菜单可切换中文和 English。左下角设置按钮可切换颜色主题。</p>
      <h2>九、右侧设置</h2><p>右侧面板可刷新行情、打开配置文件、设置关闭按钮行为，并编辑格言内容、字体、大小和颜色。</p>
      <h2>十、底部状态栏</h2><p>状态栏显示上证指数、今日盈亏、账户盈亏、市值和刷新间隔，还可维护总投资与现金数据。</p>
    </article>
  );
}

function MarketNewsPanel({
  items,
  loading,
  refreshingLatest,
  latestState,
  error,
  hasMore,
  onLoadLatest,
  onLoadMore
}: {
  items: StockNewsItem[];
  loading: boolean;
  refreshingLatest: boolean;
  latestState: MarketNewsLatestState;
  error: string;
  hasMore: boolean;
  onLoadLatest: () => void;
  onLoadMore: () => void;
}) {
  const { t } = useI18n();
  const latestRequestedAtRef = useRef(0);
  const latestText = refreshingLatest
    ? t("news.refreshingLatest")
    : latestState === "updated"
      ? t("news.latestLoaded")
      : latestState === "current"
        ? t("news.latestUpToDate")
        : t("news.pullLatest");
  const triggerLatestLoad = () => {
    const now = Date.now();
    if (loading || refreshingLatest || now - latestRequestedAtRef.current < MARKET_NEWS_LATEST_COOLDOWN_MS) return;
    latestRequestedAtRef.current = now;
    onLoadLatest();
  };
  const handleScroll = (event: ReactUIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    if (element.scrollTop <= 24) {
      triggerLatestLoad();
      return;
    }
    if (loading || refreshingLatest || !hasMore) return;
    if (element.scrollHeight - element.scrollTop - element.clientHeight <= 96) {
      onLoadMore();
    }
  };
  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (event.deltaY < 0 && event.currentTarget.scrollTop <= 24) {
      triggerLatestLoad();
    }
  };

  return (
    <div className="market-news-pane">
      <div className="market-news-list" onScroll={handleScroll} onWheel={handleWheel}>
        {error && <div className="save-error market-news-error">{error}</div>}
        {!loading && !error && items.length === 0 && <div className="news-state">{t("news.noNews")}</div>}
        {items.length > 0 && (
          <div className={`market-news-stream-state ${refreshingLatest ? "loading" : latestState}`}>
            {latestText}
          </div>
        )}
        {items.map((item) => (
          <a className="market-news-row" href={item.url} target="_blank" rel="noreferrer" key={item.id}>
            <span>{item.title}</span>
            <small>{[item.date, item.source].filter(Boolean).join(" ") || "--"}</small>
          </a>
        ))}
        {loading && <div className="news-state">{t("common.loading")}</div>}
        {!loading && hasMore && items.length > 0 && (
          <button className="market-news-load-more" onClick={onLoadMore} type="button">
            {t("common.load")}
          </button>
        )}
        {!loading && !hasMore && items.length > 0 && (
          <div className="market-news-stream-state end">
            {t("news.noMore")}
          </div>
        )}
      </div>
    </div>
  );
}

function RequestLogPanel({ items, selectedId, onSelect }: { items: RequestLogItem[]; selectedId: string; onSelect: (item: RequestLogItem) => void }) {
  return (
    <div className="request-log-pane">
      {items.length === 0 ? (
        <div className="empty-state">暂无请求记录</div>
      ) : (
        <div className="request-log-list">
          {items.map((item) => (
            <button className={`request-log-row ${item.ok === false ? "failed" : ""} ${selectedId === item.id ? "active" : ""}`} onClick={() => onSelect(item)} type="button" key={item.id}>
              <div className="request-log-line">
                <span className="request-log-method">{item.method}</span>
                <span className={`request-log-status ${item.ok === false ? "failed" : "ok"}`}>
                  {item.status ?? (item.error ? "ERR" : "--")}
                </span>
                <span className="request-log-duration">{item.durationMs}ms</span>
              </div>
              <div className="request-log-title" title={item.url}>{requestLogHost(item.url)}</div>
              <div className="request-log-url" title={item.url}>{item.url}</div>
              <div className="request-log-meta">
                <span>{item.source || "HTTP"}</span>
                <span>{formatRequestLogTime(item.startedAt)}</span>
              </div>
              {item.error && <div className="request-log-error" title={item.error}>{item.error}</div>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function RequestLogDetail({ item }: { item: RequestLogItem }) {
  return (
    <article className="request-log-detail">
      <section className="request-detail-summary">
        <div>
          <span>Method</span>
          <strong>{item.method}</strong>
        </div>
        <div>
          <span>Status</span>
          <strong className={item.ok === false ? "failed" : "ok"}>{item.status ?? (item.error ? "ERR" : "--")}{item.statusText ? ` ${item.statusText}` : ""}</strong>
        </div>
        <div>
          <span>Duration</span>
          <strong>{item.durationMs}ms</strong>
        </div>
        <div>
          <span>Time</span>
          <strong>{new Date(item.startedAt).toLocaleString("zh-CN", { hour12: false })}</strong>
        </div>
      </section>
      <RequestDetailBlock title="请求地址" content={item.url} />
      <RequestDetailBlock title="请求头" content={formatHeaderBlock(item.requestHeaders)} />
      <RequestDetailBlock title="请求正文" content={item.requestBody || "无请求正文"} />
      <RequestDetailBlock title="响应头" content={formatHeaderBlock(item.responseHeaders)} />
      <RequestDetailBlock title="响应正文预览" content={item.responseBodyPreview ? `${item.responseBodyPreview}${item.responseBodyTruncated ? "\n\n[内容已截断]" : ""}` : "暂无响应正文"} />
      {item.error && <RequestDetailBlock title="错误信息" content={item.error} failed />}
    </article>
  );
}

function RequestDetailBlock({ title, content, failed = false }: { title: string; content: string; failed?: boolean }) {
  return (
    <section className={`request-detail-block ${failed ? "failed" : ""}`}>
      <h2>{title}</h2>
      <pre>{content}</pre>
    </section>
  );
}

function formatHeaderBlock(headers: Record<string, string> | undefined) {
  const entries = Object.entries(headers ?? {});
  if (entries.length === 0) return "无";
  return entries.map(([key, value]) => `${key}: ${value}`).join("\n");
}

function requestLogHost(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function formatRequestLogTime(value: number) {
  return new Date(value).toLocaleTimeString("zh-CN", { hour12: false });
}

function StockDetail({
  state,
  stock,
  theme,
  onOpenChart,
  activeTab,
  onTabChange: setActiveTab
}: {
  state: AppState;
  stock?: StockStatus;
  theme: Theme;
  onOpenChart: () => void;
  activeTab: DetailSection;
  onTabChange: (tab: DetailSection) => void;
}) {
  const { locale, t } = useI18n();
  const [draft, setDraft] = useState<Position[]>([]);
  const [aliasDraft, setAliasDraft] = useState("");
  const [aliasEditing, setAliasEditing] = useState(false);
  const [tagDraft, setTagDraft] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [aliasSaving, setAliasSaving] = useState(false);
  const [tagSaving, setTagSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [tagDirty, setTagDirty] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [aliasError, setAliasError] = useState("");
  const [tagError, setTagError] = useState("");

  const tabId = useId();
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setDraft(stock?.config.positions.map((position) => ({ ...position })) ?? []);
    setAliasDraft(stock?.config.alias ?? "");
    setAliasEditing(false);
    setTagDraft(stock?.config.tags ?? []);
    setTagInput("");
    setDirty(false);
    setTagDirty(false);
    setSaveError("");
    setAliasError("");
    setTagError("");

  }, [stock?.config.code]);

  if (!stock) return <div className="empty-state">{t("detail.selectSymbol")}</div>;

  const price = effectivePrice(stock.market);
  const priceChange = price !== undefined && stock.market ? price - stock.market.prev_close : undefined;
  const percent = stockPercent(stock);
  const updateDraft = (index: number, patch: Partial<Position>) => {
    setDirty(true);
    setSaveError("");
    setDraft((items) => items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));
  };
  const addPosition = () => {
    setDirty(true);
    setSaveError("");
    setDraft((items) => [...items, { account: "", shares: 0, cost: 0 }]);
  };
  const removePosition = (index: number) => {
    setDirty(true);
    setSaveError("");
    setDraft((items) => items.filter((_, itemIndex) => itemIndex !== index));
  };
  const resetPositions = () => {
    setDraft(stock.config.positions.map((position) => ({ ...position })));
    setDirty(false);
    setSaveError("");
  };
  const addTag = () => {
    const tag = tagInput.trim();
    if (!tag) return;
    setTagError("");
    setTagDirty(true);
    setTagInput("");
    setTagDraft((items) => normalizeTags([...items, tag]));
  };
  const removeTag = (tag: string) => {
    setTagError("");
    setTagDirty(true);
    setTagDraft((items) => items.filter((item) => item !== tag));
  };
  const resetTags = () => {
    setTagDraft(stock.config.tags);
    setTagInput("");
    setTagDirty(false);
    setTagError("");
  };
  const saveTags = async () => {
    setTagSaving(true);
    setTagError("");
    try {
      if (typeof api.updateStockTags !== "function") {
        throw new Error(t("error.tagEditorUnavailable"));
      }
      await api.updateStockTags(stock.config.code, tagDraft);
      setTagDirty(false);
    } catch (error) {
      setTagError(error instanceof Error ? error.message : t("error.saveTagsFailed"));
    } finally {
      setTagSaving(false);
    }
  };
  const savePositions = async () => {
    setSaving(true);
    setSaveError("");
    try {
      if (typeof api.updateStockPositions !== "function") {
        throw new Error(t("error.positionEditorUnavailable"));
      }
      await api.updateStockPositions(stock.config.code, draft);
      setDirty(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : t("error.savePositionsFailed"));
    } finally {
      setSaving(false);
    }
  };
  const resetAlias = () => {
    setAliasDraft(stock.config.alias ?? "");
    setAliasEditing(false);
    setAliasError("");
  };
  const saveAlias = async () => {
    const nextAlias = aliasDraft.trim();
    if (nextAlias === (stock.config.alias ?? "")) {
      setAliasEditing(false);
      return;
    }

    setAliasSaving(true);
    setAliasError("");
    try {
      if (typeof api.updateStockAlias !== "function") {
        throw new Error(t("error.aliasEditorUnavailable"));
      }
      await api.updateStockAlias(stock.config.code, nextAlias || undefined);
      setAliasEditing(false);
    } catch (error) {
      setAliasError(error instanceof Error ? error.message : t("error.saveAliasFailed"));
    } finally {
      setAliasSaving(false);
    }
  };

  const toggleSection = (section: string) => {
    setCollapsedSections((items) => ({ ...items, [section]: !items[section] }));
  };

  return (
    <div className="stock-detail-view">
      <div className="panel-title">
        {aliasEditing ? (
          <span className="detail-heading alias-editor">
            <input
              autoFocus
              value={aliasDraft}
              onChange={(event) => setAliasDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void saveAlias();
                if (event.key === "Escape") resetAlias();
              }}
              placeholder={stock.market?.name || stock.config.code}
            />
            <button className="icon-tool compact" onClick={() => void saveAlias()} disabled={aliasSaving} title={t("detail.saveAlias")} aria-label={t("detail.saveAlias")}>
              <Save size={13} />
            </button>
            <button className="icon-tool compact" onClick={resetAlias} disabled={aliasSaving} title={t("detail.cancelAliasEdit")} aria-label={t("detail.cancelAliasEdit")}>
              <X size={13} />
            </button>
          </span>
        ) : (
          <span className="detail-heading">
            <span>{displayName(stock)}</span>
            <button className="icon-tool compact" onClick={() => { setAliasDraft(stock.config.alias ?? ""); setAliasEditing(true); }} disabled={aliasSaving} title={t("detail.editAlias")} aria-label={t("detail.editAlias")}>
              <Edit3 size={13} />
            </button>
          </span>
        )}
        <div className="detail-actions">
          <button className="tool-button" onClick={onOpenChart} title={t("detail.openChart")} aria-label={t("detail.openChart")}>
            <Maximize2 size={15} />
            {t("menu.chart")}
          </button>

        </div>
      </div>
      {aliasError && <div className="save-error alias-error">{aliasError}</div>}
      <div className="stock-detail-tabs" role="tablist" aria-label={t("detail.tabs")}>
        {(["overview", "minute"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            id={`${tabId}-${tab}-tab`}
            aria-controls={`${tabId}-${tab}-panel`}
            aria-selected={activeTab === tab}
            tabIndex={activeTab === tab ? 0 : -1}
            onClick={() => setActiveTab(tab)}
            onKeyDown={(event) => {
              let nextTab: typeof activeTab;
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") nextTab = tab === "overview" ? "minute" : "overview";
              else if (event.key === "Home") nextTab = "overview";
              else if (event.key === "End") nextTab = "minute";
              else return;
              event.preventDefault();
              setActiveTab(nextTab);
              document.getElementById(`${tabId}-${nextTab}-tab`)?.focus();
            }}
          >
            {t(`detail.${tab}`)}
          </button>
        ))}
      </div>
      <div className="stock-detail-tab-panel" role="tabpanel" id={`${tabId}-overview-panel`} aria-labelledby={`${tabId}-overview-tab`} hidden={activeTab !== "overview"} tabIndex={0}>
      <DetailCurtainSection title={t("detail.quoteTable")} collapsed={collapsedSections.quote} onToggle={() => toggleSection("quote")}>
        <div className="detail-table" aria-label={t("detail.quoteTable")}>
          <DetailItem label={t("detail.lastPrice")} value={formatStockPrice(price, stock.config.code)} color={profitColor(theme, percent ?? 0)} strong />
          <DetailItem label={t("detail.change")} value={formatOptionalSigned(priceChange, stockPriceDigits(stock.config.code))} color={priceChange === undefined ? undefined : profitColor(theme, priceChange)} />
          <DetailItem label={t("detail.changePercent")} value={<>{formatOptionalSigned(percent, 2, "%")}<SectorBadge state={state} stock={stock} theme={theme} /></>} color={percent === undefined ? undefined : profitColor(theme, percent)} />
          <DetailItem label={t("detail.open")} value={formatStockPrice(stock.market?.open, stock.config.code)} />
          <DetailItem label={t("detail.high")} value={formatStockPrice(stock.market?.high, stock.config.code)} />
          <DetailItem label={t("detail.low")} value={formatStockPrice(stock.market?.low, stock.config.code)} />
          <DetailItem label={t("detail.prevClose")} value={formatStockPrice(stock.market?.prev_close, stock.config.code)} />
          <DetailItem label={t("detail.shares")} value={`${totalShares(stock) || "--"}`} />
          <DetailItem label={t("detail.marketValue")} value={formatMaybe(marketValue(stock), 0)} />
          <DetailItem label={t("detail.volume")} value={formatShareVolume(stock.market?.volume)} />
          <DetailItem label={t("detail.amount")} value={formatLargeAmount(stock.market?.amount)} />
          <DetailItem label={t("detail.dayProfitLoss")} value={formatOptionalSigned(dayProfit(stock), 0)} color={profitColor(theme, dayProfit(stock))} />
          <DetailItem label={t("detail.totalProfitLoss")} value={formatOptionalSigned(totalProfit(stock), 0)} color={profitColor(theme, totalProfit(stock) ?? 0)} />
          <DetailItem label={t("detail.returnRate")} value={formatOptionalSigned(totalProfitPoints(stock), 2, "%")} color={profitColor(theme, totalProfitPoints(stock) ?? 0)} />
          <DetailItem label={t("detail.quoteTime")} value={stock.market?.time || "--"} />
          <DetailItem label={t("detail.updated")} value={state.last_market_update ? new Date(state.last_market_update).toLocaleTimeString(locale) : "--"} />
        </div>
      </DetailCurtainSection>
      <IndustryPanel state={state} stock={stock} theme={theme} />

      <DetailCurtainSection title={t("detail.tags")} collapsed={collapsedSections.tags} onToggle={() => toggleSection("tags")}>
      <section className="tags-editor">
        <div className="tags-title">
          <span>{t("detail.tags")}</span>
          <div className="tag-entry">
            <input
              value={tagInput}
              onChange={(event) => setTagInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addTag();
                }
              }}
            />
            <button className="tool-button" onClick={addTag}>
              <Plus size={14} />
              {t("common.add")}
            </button>
          </div>
        </div>
        <div className="tag-list">
          {tagDraft.length === 0 ? (
            <span className="muted">{t("detail.noTags")}</span>
          ) : (
            tagDraft.map((tag) => (
              <button className="tag-chip" key={tag} onClick={() => removeTag(tag)} title={t("detail.removeTag")}>
                <Tag size={13} />
                <span>{tag}</span>
                <X size={13} />
              </button>
            ))
          )}
        </div>
        <div className="tags-actions">
          {tagDirty && <span className="edit-state">{t("detail.unsavedTagChanges")}</span>}
          {tagError && <span className="save-error">{tagError}</span>}
          <button className="tool-button" onClick={resetTags} disabled={!tagDirty || tagSaving}>
            {t("common.cancel")}
          </button>
          <button className="tool-button accent" onClick={() => void saveTags()} disabled={!tagDirty || tagSaving}>
            {t(tagSaving ? "common.saving" : "detail.saveTags")}
          </button>
        </div>
      </section>
      </DetailCurtainSection>
      <DetailCurtainSection title={t("detail.positions")} collapsed={collapsedSections.positions} onToggle={() => toggleSection("positions")}>
      <section className="positions-editor">
        <div className="positions-title">
          <span>{t("detail.positions")}</span>
          <button className="tool-button" onClick={addPosition}>
            <Plus size={14} />
            {t("detail.row")}
          </button>
        </div>
        <div className="positions-grid">
          <span>{t("detail.account")}</span>
          <span>{t("detail.shares")}</span>
          <span>{t("detail.cost")}</span>
          <span />
          {draft.length === 0 ? (
            <div className="positions-empty">{t("detail.noPositions")}</div>
          ) : (
            draft.map((position, index) => (
              <div className="position-row" key={`${stock.config.code}-${index}`}>
                <input value={position.account ?? ""} onChange={(event) => updateDraft(index, { account: event.target.value })} />
                <input
                  type="number"
                  step="1"
                  value={position.shares}
                  onChange={(event) => updateDraft(index, { shares: Number(event.target.value) })}
                />
                <input
                  type="number"
                  step="0.001"
                  value={position.cost}
                  onChange={(event) => updateDraft(index, { cost: Number(event.target.value) })}
                />
                <button className="icon-tool compact" onClick={() => removePosition(index)} aria-label={t("detail.removePosition")}>
                  <X size={14} />
                </button>
              </div>
            ))
          )}
        </div>
        <div className="positions-actions">
          {dirty && <span className="edit-state">{t("detail.unsavedPositionChanges")}</span>}
          {saveError && <span className="save-error">{saveError}</span>}
          <button className="tool-button" onClick={resetPositions} disabled={!dirty || saving}>
            {t("common.cancel")}
          </button>
          <button className="tool-button accent" onClick={() => void savePositions()} disabled={!dirty || saving}>
            {t(saving ? "common.saving" : "detail.savePositions")}
          </button>
        </div>
      </section>
      </DetailCurtainSection>
      </div>
      <div className="stock-detail-tab-panel stock-detail-minute-tab" role="tabpanel" id={`${tabId}-minute-panel`} aria-labelledby={`${tabId}-minute-tab`} hidden={activeTab !== "minute"} tabIndex={0}>
        {activeTab === "minute" && <MinutePanel key={stock.config.code} stock={stock} theme={theme} />}
      </div>
    </div>
  );
}

function SettingsOutline({ active, onSelect }: { active: SettingsView; onSelect: (view: SettingsView) => void }) {
  const { t } = useI18n();
  return (
    <nav className="settings-outline" aria-label="Settings sections">
      {settingsNavItems.map((item) => (
        <button
          type="button"
          className={`settings-outline-item ${active === item.value ? "active" : ""}`}
          onClick={() => onSelect(item.value)}
          key={item.value}
        >
          <Settings size={14} />
          <span>{t(item.labelKey)}</span>
        </button>
      ))}
    </nav>
  );
}

function settingsViewLabel(view: SettingsView, t: (key: `settings.${"title" | "general" | "marketRefresh" | "mottoFloat" | "watchlistFloat" | "camouflageFloat"}`) => string): string {
  const key = settingsNavItems.find((item) => item.value === view)?.labelKey;
  return key ? t(key) : t("settings.title");
}

function settingsViewDescription(view: SettingsView, t: (key: `settings.${"generalDescription" | "marketRefreshDescription" | "mottoDescription" | "watchlistDescription" | "camouflageDescription"}`) => string): string {
  if (view === "general") return t("settings.generalDescription");
  if (view === "market-refresh") return t("settings.marketRefreshDescription");
  if (view === "motto") return t("settings.mottoDescription");
  if (view === "watch-float") return t("settings.watchlistDescription");
  return t("settings.camouflageDescription");
}

const WATCH_FLOAT_STOCK_KEY_PREFIX = "watch-float-stock:";
const WATCH_FLOAT_GROUP_KEY_PREFIX = "watch-float-group:";

function watchFloatStockKey(code: string) {
  return `${WATCH_FLOAT_STOCK_KEY_PREFIX}${code}`;
}

function parseWatchFloatStockKey(key: Key) {
  const value = String(key);
  return value.startsWith(WATCH_FLOAT_STOCK_KEY_PREFIX) ? value.slice(WATCH_FLOAT_STOCK_KEY_PREFIX.length) : undefined;
}

function buildWatchFloatTree(stocks: StockStatus[], groupNames: string[], search: string): { treeData: TreeDataNode[]; expandedKeys: Key[] } {
  const query = search.trim().toLowerCase();
  const groups = new Map<string, StockStatus[]>();
  const ensureGroup = (tag: string) => {
    const key = normalizeWatchGroupName(tag) || "watchlist";
    if (!groups.has(key)) groups.set(key, []);
    return key;
  };

  for (const tag of mergeWatchGroups(groupNames)) ensureGroup(tag);
  for (const stock of stocks) {
    const tag = stock.config.tags.find((item) => item.trim()) ?? "watchlist";
    const groupKey = ensureGroup(tag);
    groups.set(groupKey, [...(groups.get(groupKey) ?? []), stock]);
  }

  const expandedKeys: Key[] = [];
  const treeData = [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map<TreeDataNode | undefined>(([tag, groupStocks]) => {
      const groupMatches = !query || tag.toLowerCase().includes(query);
      const children = groupStocks
        .filter((stock) => {
          if (groupMatches) return true;
          return displayName(stock).toLowerCase().includes(query) || stock.config.code.toLowerCase().includes(query);
        })
        .map<TreeDataNode>((stock) => ({
          key: watchFloatStockKey(stock.config.code),
          title: (
            <span className="watch-float-tree-stock">
              <span>{displayName(stock)}</span>
              <small>{stock.config.code}</small>
            </span>
          ),
          isLeaf: true
        }));

      if (query && children.length) expandedKeys.push(`${WATCH_FLOAT_GROUP_KEY_PREFIX}${tag}`);
      if (!groupMatches && !children.length) return undefined;

      return {
        key: `${WATCH_FLOAT_GROUP_KEY_PREFIX}${tag}`,
        title: tag,
        children
      };
    })
    .filter((node): node is TreeDataNode => Boolean(node));

  return { treeData, expandedKeys };
}

function orderedWatchFloatColumns(columns: WatchFloatColumn[]) {
  const configured = columns
    .map((column) => watchFloatColumnOptions.find((option) => option.value === column))
    .filter((option): option is { value: WatchFloatColumn; label: string } => Boolean(option));
  const configuredValues = new Set(configured.map((option) => option.value));
  return [
    ...configured,
    ...watchFloatColumnOptions.filter((option) => !configuredValues.has(option.value))
  ];
}

function moveWatchFloatColumn(options: Array<{ value: WatchFloatColumn; label: string }>, source: WatchFloatColumn, target: WatchFloatColumn) {
  const next = options.map((option) => option.value);
  const sourceIndex = next.indexOf(source);
  const targetIndex = next.indexOf(target);
  if (sourceIndex === -1 || targetIndex === -1 || sourceIndex === targetIndex) return next;
  const [item] = next.splice(sourceIndex, 1);
  next.splice(targetIndex, 0, item);
  return next;
}

function watchFloatProfileLabel(name: string) {
  return builtInWatchFloatProfileNames.has(name) ? name : name;
}

function SettingsPageHeader({
  view,
  onOpenConfigFile,
  onOpenConfigDir
}: {
  view: SettingsView;
  onOpenConfigFile?: () => void;
  onOpenConfigDir?: () => void;
}) {
  const { t } = useI18n();

  return (
    <header className="settings-header">
      <div>
        <h2>{settingsViewLabel(view, t)}</h2>
        <p>{settingsViewDescription(view, t)}</p>
      </div>
      {view === "general" && onOpenConfigFile && onOpenConfigDir && (
        <div className="settings-header-actions">
          <button className="tool-button" onClick={onOpenConfigFile}>
            <FileText size={14} />
            {t("side.config")}
          </button>
          <button className="tool-button" onClick={onOpenConfigDir}>
            <FolderOpen size={14} />
            {t("side.openConfigFolder")}
          </button>
        </div>
      )}
    </header>
  );
}

function SettingsPage({
  view,
  state,
  mottoDraft,
  savedMotto,
  mottoDirty,
  mottoSaving,
  mottoError,
  themeError,
  onWindowCloseBehaviorChange,
  onWatchFloatConfigChange,
  onTradingRefreshIntervalChange,
  onThemeSelect,
  onOpenConfigFile,
  onOpenConfigDir,
  onToggleFloatWindow,
  onToggleWatchlistWindow,
  onToggleMottoWindow,
  onMottoDraftChange,
  onCancelMotto,
  onSaveMotto
}: {
  view: SettingsView;
  state: AppState;
  mottoDraft: MottoConfig;
  savedMotto: MottoConfig;
  mottoDirty: boolean;
  mottoSaving: boolean;
  mottoError: string;
  themeError: string;
  onWindowCloseBehaviorChange: (behavior: AppConfig["window_close_behavior"]) => void;
  onWatchFloatConfigChange: (patch: Partial<WatchFloatConfig>) => void;
  onTradingRefreshIntervalChange: (intervalMs: number) => void;
  onThemeSelect: (themeName: string) => void;
  onOpenConfigFile: () => void;
  onOpenConfigDir: () => void;
  onToggleFloatWindow: () => void;
  onToggleWatchlistWindow: () => void;
  onToggleMottoWindow: () => void;
  onMottoDraftChange: (patch: Partial<MottoConfig>) => void;
  onCancelMotto: () => void;
  onSaveMotto: () => void;
}) {
  const { t } = useI18n();
  const [watchFloatSearch, setWatchFloatSearch] = useState("");
  const [watchFloatExpandedKeys, setWatchFloatExpandedKeys] = useState<Key[]>([]);
  const [draggedWatchFloatColumn, setDraggedWatchFloatColumn] = useState<WatchFloatColumn>();
  const [watchFloatProfileName, setWatchFloatProfileName] = useState("");
  const [refreshIntervalDraft, setRefreshIntervalDraft] = useState(() => String(state.config.trading_refresh_interval_ms ?? DEFAULT_TRADING_REFRESH_INTERVAL_MS));
  const entries = Object.keys(state.config.themes).sort((left, right) => left.localeCompare(right));
  const watchFloatColumns = new Set(state.config.watch_float.columns);
  const orderedColumnOptions = useMemo(() => orderedWatchFloatColumns(state.config.watch_float.columns), [state.config.watch_float.columns]);
  const watchFloatTree = useMemo(
    () => buildWatchFloatTree(state.stocks, state.config.stock_groups, watchFloatSearch),
    [state.stocks, state.config.stock_groups, watchFloatSearch]
  );
  const selectedWatchFloatStocks = state.config.watch_float.stock_codes
    .map((code) => state.stocks.find((stock) => stock.config.code.toLowerCase() === code.toLowerCase()))
    .filter((stock): stock is StockStatus => Boolean(stock));
  const checkedWatchFloatKeys = selectedWatchFloatStocks.map((stock) => watchFloatStockKey(stock.config.code));
  const setWatchFloatStocks = (codes: string[]) => {
    const knownOrder = new Map(state.stocks.map((stock, index) => [stock.config.code.toLowerCase(), index]));
    onWatchFloatConfigChange({
      stock_codes: [...new Set(codes)].sort((left, right) => (knownOrder.get(left.toLowerCase()) ?? 0) - (knownOrder.get(right.toLowerCase()) ?? 0))
    });
  };
  const handleWatchFloatTreeCheck = (checked: Key[] | { checked: Key[]; halfChecked: Key[] }) => {
    const checkedKeys = Array.isArray(checked) ? checked : checked.checked;
    setWatchFloatStocks(checkedKeys.map(parseWatchFloatStockKey).filter((code): code is string => Boolean(code)));
  };
  const removeWatchFloatStock = (code: string) => {
    setWatchFloatStocks(state.config.watch_float.stock_codes.filter((item) => item.toLowerCase() !== code.toLowerCase()));
  };
  const setWatchFloatColumn = (column: WatchFloatColumn, checked: boolean) => {
    const selected = new Set(state.config.watch_float.columns);
    if (checked) {
      selected.add(column);
    } else {
      selected.delete(column);
    }
    onWatchFloatConfigChange({ columns: orderedColumnOptions.map((option) => option.value).filter((value) => selected.has(value)) });
  };
  const reorderWatchFloatColumn = (target: WatchFloatColumn) => {
    if (!draggedWatchFloatColumn || draggedWatchFloatColumn === target) return;
    const nextOrder = moveWatchFloatColumn(orderedColumnOptions, draggedWatchFloatColumn, target);
    onWatchFloatConfigChange({ columns: nextOrder.filter((column) => watchFloatColumns.has(column)) });
    setDraggedWatchFloatColumn(undefined);
  };
  const updateWatchFloatStyle = (patch: Partial<WatchFloatConfig["style"]>) => {
    onWatchFloatConfigChange({ style: { ...state.config.watch_float.style, ...patch } });
  };
  const updateWatchFloatColumnColor = (column: WatchFloatColumn, color: string) => {
    updateWatchFloatStyle({
      column_colors: {
        ...state.config.watch_float.style.column_colors,
        [column]: color
      }
    });
  };
  const updateWatchFloatTextColor = (color: string) => {
    updateWatchFloatStyle({
      text_color: color,
      column_colors: {
        ...state.config.watch_float.style.column_colors,
        name: color,
        price: color
      }
    });
  };
  const updateWatchFloatMetricColor = (column: "change" | "day_profit", direction: "up" | "down", color: string) => {
    updateWatchFloatStyle({
      metric_colors: {
        ...state.config.watch_float.style.metric_colors,
        [column]: {
          ...state.config.watch_float.style.metric_colors[column],
          [direction]: color
        }
      }
    });
  };
  const watchFloatProfiles = Object.keys(state.config.watch_float.profiles).sort((left, right) => {
    const leftBuiltIn = builtInWatchFloatProfileNames.has(left);
    const rightBuiltIn = builtInWatchFloatProfileNames.has(right);
    if (leftBuiltIn !== rightBuiltIn) return leftBuiltIn ? -1 : 1;
    return left.localeCompare(right);
  });
  const applyWatchFloatProfile = (name: string) => {
    const style = state.config.watch_float.profiles[name];
    if (!style) return;
    onWatchFloatConfigChange({
      style,
      active_profile: name
    });
  };
  const saveWatchFloatProfile = () => {
    const normalizedName = watchFloatProfileName.trim();
    if (!normalizedName || builtInWatchFloatProfileNames.has(normalizedName)) return;
    onWatchFloatConfigChange({
      active_profile: normalizedName,
      profiles: {
        ...state.config.watch_float.profiles,
        [normalizedName]: state.config.watch_float.style
      }
    });
    setWatchFloatProfileName("");
  };
  const resetWatchFloatProfile = () => applyWatchFloatProfile("simple");
  const commitRefreshInterval = () => {
    const parsed = Number(refreshIntervalDraft);
    const next = Number.isFinite(parsed)
      ? clamp(Math.round(parsed), MIN_TRADING_REFRESH_INTERVAL_MS, MAX_TRADING_REFRESH_INTERVAL_MS)
      : DEFAULT_TRADING_REFRESH_INTERVAL_MS;
    setRefreshIntervalDraft(String(next));
    if (next !== state.config.trading_refresh_interval_ms) onTradingRefreshIntervalChange(next);
  };
  useEffect(() => {
    setRefreshIntervalDraft(String(state.config.trading_refresh_interval_ms ?? DEFAULT_TRADING_REFRESH_INTERVAL_MS));
  }, [state.config.trading_refresh_interval_ms]);

  useEffect(() => {
    if (watchFloatSearch.trim()) setWatchFloatExpandedKeys(watchFloatTree.expandedKeys);
  }, [watchFloatSearch, watchFloatTree.expandedKeys]);

  if (view === "general") {
    return (
      <div className="settings-page">
        <SettingsPageHeader view={view} onOpenConfigFile={onOpenConfigFile} onOpenConfigDir={onOpenConfigDir} />
        <section className="settings-section">
          <div className="settings-section-title">
            <h3>{t("side.window")}</h3>
            <p>{t("settings.windowCloseDescription")}</p>
          </div>
          <label className="settings-field">
            <span>{t("side.closeButton")}</span>
            <select value={state.config.window_close_behavior ?? "close"} onChange={(event) => onWindowCloseBehaviorChange(event.target.value as AppConfig["window_close_behavior"])}>
              <option value="close">{t("side.close")}</option>
              <option value="tray">{t("side.minimizeToTray")}</option>
            </select>
          </label>
        </section>
        <section className="settings-section">
          <div className="settings-section-title">
            <h3>{t("settings.appearance")}</h3>
            <p>{t("settings.appearanceDescription")}</p>
          </div>
          <label className="settings-field">
            <span>{t("side.theme")}</span>
            <select value={state.config.current_theme} onChange={(event) => onThemeSelect(event.target.value)}>
              {entries.map((themeName) => (
                <option value={themeName} key={themeName}>
                  {formatThemeName(themeName)}
                </option>
              ))}
            </select>
          </label>
          {themeError && <div className="save-error quick-pick-error">{themeError}</div>}
        </section>
      </div>
    );
  }

  if (view === "market-refresh") {
    return (
      <div className="settings-page">
        <SettingsPageHeader view={view} />
        <section className="settings-section">
          <div className="settings-section-title">
            <h3>{t("settings.marketRefresh")}</h3>
            <p>{t("settings.marketRefreshDescription")}</p>
          </div>
          <label className="settings-field refresh-interval-field">
            <span>{t("settings.tradingRefreshInterval")}</span>
            <input
              type="number"
              min={MIN_TRADING_REFRESH_INTERVAL_MS}
              max={MAX_TRADING_REFRESH_INTERVAL_MS}
              step={100}
              value={refreshIntervalDraft}
              onChange={(event) => setRefreshIntervalDraft(event.target.value)}
              onBlur={commitRefreshInterval}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
            <small>{t("settings.tradingRefreshIntervalHint")}</small>
          </label>
        </section>
      </div>
    );
  }

  if (view === "watch-float") {
    return (
      <div className="settings-page">
        <SettingsPageHeader view={view} />
        <section className="settings-section">
          <div className="settings-section-title">
            <h3>{t("settings.watchlistFloat")}</h3>
            <p>{t("settings.watchlistDescription")}</p>
          </div>
          <div className="settings-motto-actions">
            <button className="tool-button" onClick={onToggleWatchlistWindow}>
              <Maximize2 size={14} />
              {t("side.toggleWatchlistFloat")}
            </button>
          </div>
          <div className="watch-float-settings">
            <div className="watch-float-settings-block">
              <span className="watch-float-settings-label">{t("settings.watchlistSymbols")}</span>
              <div className="watch-float-tree-panel">
                <Input.Search
                  allowClear
                  size="small"
                  value={watchFloatSearch}
                  placeholder={t("settings.searchWatchlistSymbols")}
                  onChange={(event) => setWatchFloatSearch(event.target.value)}
                />
                <Tree
                  checkable
                  blockNode
                  className="watch-float-select-tree"
                  checkedKeys={checkedWatchFloatKeys}
                  expandedKeys={watchFloatExpandedKeys}
                  treeData={watchFloatTree.treeData}
                  onCheck={handleWatchFloatTreeCheck}
                  onExpand={(keys) => setWatchFloatExpandedKeys(keys)}
                />
                <div className="watch-float-selected-tags" aria-label={t("settings.selectedWatchlistSymbols")}>
                  {selectedWatchFloatStocks.length ? selectedWatchFloatStocks.map((stock) => (
                    <AntTag closable onClose={() => removeWatchFloatStock(stock.config.code)} key={stock.config.code}>
                      {displayName(stock)} {stock.config.code}
                    </AntTag>
                  )) : <span className="muted">{t("settings.noWatchlistSymbols")}</span>}
                </div>
              </div>
            </div>
            <WatchFloatIndustrySettings stocks={selectedWatchFloatStocks} config={state.config.watch_float} onConfigChange={onWatchFloatConfigChange} />
            <div className="watch-float-settings-block">
              <span className="watch-float-settings-label">{t("settings.watchlistColumns")}</span>
              <div className="watch-float-column-options">
                {orderedColumnOptions.map((column) => (
                  <label
                    className={`settings-check-row compact draggable ${draggedWatchFloatColumn === column.value ? "dragging" : ""}`}
                    draggable
                    key={column.value}
                    onDragStart={() => setDraggedWatchFloatColumn(column.value)}
                    onDragEnd={() => setDraggedWatchFloatColumn(undefined)}
                    onDragOver={(event: ReactDragEvent<HTMLLabelElement>) => event.preventDefault()}
                    onDrop={() => reorderWatchFloatColumn(column.value)}
                  >
                    <GripVertical size={14} aria-hidden="true" />
                    <input
                      type="checkbox"
                      checked={watchFloatColumns.has(column.value)}
                      onChange={(event) => setWatchFloatColumn(column.value, event.target.checked)}
                    />
                    <span>{column.label}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="watch-float-settings-block">
              <span className="watch-float-settings-label">{t("settings.layout")}</span>
              <label className="settings-field compact">
                <span>{t("settings.layout")}</span>
                <select
                  value={state.config.watch_float.layout}
                  onChange={(event) => onWatchFloatConfigChange({ layout: event.target.value === "horizontal" ? "horizontal" : "vertical" })}
                >
                  <option value="vertical">{t("settings.verticalLayout")}</option>
                  <option value="horizontal">{t("settings.horizontalLayout")}</option>
                </select>
              </label>
            </div>
            <div className="watch-float-settings-block">
              <span className="watch-float-settings-label">{t("settings.watchlistNews")}</span>
              <div className="watch-float-style-grid">
                <label className="watch-float-style-toggle">
                  <span>{t("settings.showWatchlistNews")}</span>
                  <input
                    type="checkbox"
                    checked={state.config.watch_float.show_news}
                    onChange={(event) => onWatchFloatConfigChange({ show_news: event.target.checked })}
                  />
                </label>
                <label className="settings-field compact">
                  <span>{t("settings.horizontalStockRatio")}</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    step={1}
                    value={state.config.watch_float.horizontal_stock_ratio}
                    onChange={(event) => onWatchFloatConfigChange({ horizontal_stock_ratio: Number(event.target.value) })}
                  />
                </label>
                <label className="settings-field compact">
                  <span>{t("settings.horizontalNewsRatio")}</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    step={1}
                    value={state.config.watch_float.horizontal_news_ratio}
                    onChange={(event) => onWatchFloatConfigChange({ horizontal_news_ratio: Number(event.target.value) })}
                  />
                </label>
              </div>
            </div>
            <div className="watch-float-settings-block">
              <span className="watch-float-settings-label">{t("settings.watchlistStyle")}</span>
              <div className="watch-float-style-grid">
                <label className="settings-field compact">
                  <span>{t("settings.fontFamily")}</span>
                  <input
                    value={state.config.watch_float.style.font_family}
                    onChange={(event) => updateWatchFloatStyle({ font_family: event.target.value })}
                  />
                </label>
                <label className="settings-field compact">
                  <span>{t("settings.fontSize")}</span>
                  <input
                    type="number"
                    min={9}
                    max={32}
                    value={state.config.watch_float.style.font_size}
                    onChange={(event) => updateWatchFloatStyle({ font_size: Number(event.target.value) })}
                  />
                </label>
                <label className="settings-field compact">
                  <span>{t("settings.textColor")}</span>
                  <input
                    type="color"
                    value={state.config.watch_float.style.text_color}
                    onChange={(event) => updateWatchFloatTextColor(event.target.value)}
                  />
                  <div className="watch-float-color-grid">
                    {watchFloatFlatColorOptions.map((column) => (
                      <label className="watch-float-column-color" key={column.value}>
                        <span>{column.label}</span>
                        <input
                          type="color"
                          value={state.config.watch_float.style.column_colors[column.value]}
                          onChange={(event) => updateWatchFloatColumnColor(column.value, event.target.value)}
                        />
                      </label>
                    ))}
                    {watchFloatMetricColorOptions.map((column) => (
                      <div className="watch-float-metric-color" key={column.value}>
                        <span>{column.label}</span>
                        <label>
                          <small>{t("settings.upColor")}</small>
                          <input
                            type="color"
                            value={state.config.watch_float.style.metric_colors[column.value].up}
                            onChange={(event) => updateWatchFloatMetricColor(column.value, "up", event.target.value)}
                          />
                        </label>
                        <label>
                          <small>{t("settings.downColor")}</small>
                          <input
                            type="color"
                            value={state.config.watch_float.style.metric_colors[column.value].down}
                            onChange={(event) => updateWatchFloatMetricColor(column.value, "down", event.target.value)}
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                </label>
                <label className="settings-field compact">
                  <span>{t("settings.backgroundColor")}</span>
                  <input
                    type="color"
                    value={state.config.watch_float.style.background_color}
                    onChange={(event) => updateWatchFloatStyle({ background_color: event.target.value })}
                  />
                </label>
                <label className="settings-field compact">
                  <span>{t("settings.backgroundOpacity")}</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={state.config.watch_float.style.background_opacity}
                    onChange={(event) => updateWatchFloatStyle({ background_opacity: Number(event.target.value) })}
                  />
                </label>
                <label className="settings-field compact">
                  <span>{t("settings.borderColor")}</span>
                  <input
                    type="color"
                    value={state.config.watch_float.style.border_color}
                    onChange={(event) => updateWatchFloatStyle({ border_color: event.target.value })}
                  />
                </label>
                <label className="watch-float-style-toggle">
                  <span>{t("settings.showBorder")}</span>
                  <input
                    type="checkbox"
                    checked={state.config.watch_float.style.show_border}
                    onChange={(event) => updateWatchFloatStyle({ show_border: event.target.checked })}
                  />
                </label>
              </div>
            </div>
            <div className="watch-float-settings-block">
              <span className="watch-float-settings-label">{t("settings.watchlistProfile")}</span>
              <div className="watch-float-profile-row">
                <label className="settings-field compact">
                  <span>{t("settings.watchlistProfile")}</span>
                  <select
                    value={state.config.watch_float.active_profile}
                    onChange={(event) => applyWatchFloatProfile(event.target.value)}
                  >
                    {watchFloatProfiles.map((name) => (
                      <option value={name} key={name}>{watchFloatProfileLabel(name)}</option>
                    ))}
                    {!state.config.watch_float.profiles[state.config.watch_float.active_profile] && (
                      <option value={state.config.watch_float.active_profile}>{state.config.watch_float.active_profile}</option>
                    )}
                  </select>
                </label>
                <label className="settings-field compact">
                  <span>{t("settings.profileName")}</span>
                  <input
                    value={watchFloatProfileName}
                    placeholder={t("settings.profileName")}
                    onChange={(event) => setWatchFloatProfileName(event.target.value)}
                  />
                </label>
                <div className="watch-float-profile-actions">
                  <button
                    className="tool-button"
                    type="button"
                    disabled={!watchFloatProfileName.trim() || builtInWatchFloatProfileNames.has(watchFloatProfileName.trim())}
                    onClick={saveWatchFloatProfile}
                  >
                    {t("settings.saveProfile")}
                  </button>
                  <button className="tool-button" type="button" onClick={resetWatchFloatProfile}>{t("settings.resetDefault")}</button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (view === "camouflage-float") {
    return (
      <div className="settings-page">
        <SettingsPageHeader view={view} />
        <section className="settings-section">
          <div className="settings-section-title">
            <h3>{t("settings.camouflageFloat")}</h3>
            <p>{t("settings.camouflageDescription")}</p>
          </div>
          <div className="settings-motto-actions">
            <button className="tool-button" onClick={onToggleFloatWindow}>
              <Maximize2 size={14} />
              {t("side.toggleCamouflageFloat")}
            </button>
          </div>
          <div className="camouflage-preview">
            <span>{t("settings.displayMode")}</span>
            <strong>CPU / NET / I/O</strong>
            <small>{t("settings.camouflagePreview")}</small>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="settings-page">
      <SettingsPageHeader view={view} />
      <section className="settings-section">
        <div className="settings-section-title">
          <h3>{t("side.motto")}</h3>
          <p>{t("settings.mottoDescription")}</p>
        </div>
        <div className="settings-motto-actions">
          <button className="tool-button" onClick={onToggleMottoWindow}>
            <Maximize2 size={14} />
            {t("side.toggleMottoFloat")}
          </button>
        </div>
        <textarea
          className="settings-textarea"
          value={mottoDraft.text}
          onChange={(event) => onMottoDraftChange({ text: event.target.value })}
          placeholder={t("side.mottoPlaceholder")}
        />
        <div className="motto-style-grid">
          <label>
            <span>{t("side.font")}</span>
            <input value={mottoDraft.font_family} onChange={(event) => onMottoDraftChange({ font_family: event.target.value })} />
          </label>
          <label>
            <span>{t("side.size")}</span>
            <input
              type="number"
              min="10"
              max="36"
              step="1"
              value={mottoDraft.font_size || ""}
              onChange={(event) => onMottoDraftChange({ font_size: event.target.value === "" ? 0 : clamp(Number(event.target.value), 10, 36) })}
            />
          </label>
          <label>
            <span>{t("side.color")}</span>
            <input type="color" value={mottoDraft.color} onChange={(event) => onMottoDraftChange({ color: event.target.value })} />
          </label>
        </div>
        <div className="motto-actions">
          {mottoDirty && <span className="edit-state">{t("side.unsavedMotto")}</span>}
          {mottoError && <span className="save-error">{mottoError}</span>}
          <button className="tool-button" onClick={onCancelMotto} disabled={!mottoDirty || mottoSaving || sameMotto(mottoDraft, savedMotto)}>
            {t("common.cancel")}
          </button>
          <button className="tool-button accent" onClick={onSaveMotto} disabled={!mottoDirty || mottoSaving}>
            {mottoSaving ? t("common.saving") : t("side.saveMotto")}
          </button>
        </div>
      </section>
    </div>
  );
}

type PortfolioSortKey = "market_value" | "holding_ratio" | "position_ratio" | "day_profit" | "total_profit" | "change" | "name";
type PortfolioSortDirection = "desc" | "asc";

const portfolioSortOptions: Array<{ value: PortfolioSortKey; labelKey: TranslationKey }> = [
  { value: "market_value", labelKey: "portfolio.marketValue" },
  { value: "holding_ratio", labelKey: "portfolio.holdingRatio" },
  { value: "position_ratio", labelKey: "portfolio.positionRatio" },
  { value: "day_profit", labelKey: "portfolio.dayProfit" },
  { value: "total_profit", labelKey: "portfolio.totalProfit" },
  { value: "change", labelKey: "portfolio.change" },
  { value: "name", labelKey: "portfolio.stock" }
];

function PortfolioManagementView({
  state,
  stocks,
  theme,
  onOpenDetails
}: {
  state: AppState;
  stocks: StockStatus[];
  theme: Theme;
  onOpenDetails: (stock: StockStatus) => void;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [sortKey, setSortKey] = useState<PortfolioSortKey>("market_value");
  const [sortDirection, setSortDirection] = useState<PortfolioSortDirection>("desc");
  const [editingCode, setEditingCode] = useState("");
  const [draft, setDraft] = useState<Position[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const totalMarketValue = sumPortfolioMarketValue(stocks);
  const totalInvestment = state.config.total_investment;
  const totalPositionRatio = ratioPercent(totalMarketValue, totalInvestment);
  const allTags = useMemo(
    () => [...new Set(stocks.flatMap((stock) => stock.config.tags))].sort((left, right) => left.localeCompare(right)),
    [stocks]
  );
  const normalizedQuery = query.trim().toLowerCase();
  const selectedTagSet = useMemo(() => new Set(selectedTags.map((tag) => tag.toLowerCase())), [selectedTags]);
  const visibleRows = useMemo(() => {
    const rows = stocks.filter((stock) => {
      const text = [
        stock.config.code,
        stock.config.alias ?? "",
        stock.market?.name ?? "",
        displayName(stock),
        ...stock.config.tags
      ].join(" ").toLowerCase();
      const queryMatched = !normalizedQuery || text.includes(normalizedQuery);
      const tagMatched = selectedTagSet.size === 0 || stock.config.tags.some((tag) => selectedTagSet.has(tag.toLowerCase()));
      return queryMatched && tagMatched;
    });
    return rows.sort((left, right) => comparePortfolioRows(left, right, sortKey, sortDirection, totalInvestment));
  }, [normalizedQuery, selectedTagSet, sortDirection, sortKey, stocks, totalInvestment]);

  const startEdit = (stock: StockStatus) => {
    setEditingCode(stock.config.code);
    setDraft(stock.config.positions.map((position) => ({ ...position })));
    setDirty(false);
    setError("");
  };
  const closeEdit = () => {
    setEditingCode("");
    setDraft([]);
    setDirty(false);
    setError("");
  };
  const updateDraft = (index: number, patch: Partial<Position>) => {
    setDirty(true);
    setError("");
    setDraft((items) => items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));
  };
  const addPosition = () => {
    setDirty(true);
    setError("");
    setDraft((items) => [...items, { account: "", shares: 0, cost: 0 }]);
  };
  const removePosition = (index: number) => {
    setDirty(true);
    setError("");
    setDraft((items) => items.filter((_, itemIndex) => itemIndex !== index));
  };
  const savePositions = async () => {
    if (!editingCode) return;
    setSaving(true);
    setError("");
    try {
      await api.updateStockPositions(editingCode, draft);
      setDirty(false);
      closeEdit();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t("error.savePositionsFailed"));
    } finally {
      setSaving(false);
    }
  };
  const toggleTagFilter = (tag: string) => {
    setSelectedTags((items) => items.includes(tag) ? items.filter((item) => item !== tag) : [...items, tag]);
  };

  return (
    <div className="portfolio-management-view">
      <header className="portfolio-management-header">
        <div>
          <h2>{t("portfolio.title")}</h2>
          <p>{t("portfolio.description")}</p>
        </div>
        <div className="portfolio-summary-grid">
          <PortfolioSummaryItem label={t("portfolio.totalMarketValue")} value={formatMaybe(totalMarketValue, 0)} />
          <PortfolioSummaryItem label={t("portfolio.totalInvestment")} value={formatMaybe(totalInvestment, 0)} />
          <PortfolioSummaryItem label={t("portfolio.cash")} value={formatMaybe(state.config.cash, 0)} />
          <PortfolioSummaryItem label={t("portfolio.totalPosition")} value={formatPercent(totalPositionRatio)} />
        </div>
      </header>
      <section className="portfolio-toolbar">
        <label className="portfolio-search">
          <span>{t("portfolio.query")}</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("portfolio.queryPlaceholder")}
          />
        </label>
        <label className="portfolio-sort">
          <span>{t("portfolio.sort")}</span>
          <select value={sortKey} onChange={(event) => setSortKey(event.target.value as PortfolioSortKey)}>
            {portfolioSortOptions.map((option) => (
              <option value={option.value} key={option.value}>{t(option.labelKey)}</option>
            ))}
          </select>
        </label>
        <button className="tool-button" onClick={() => setSortDirection((value) => value === "desc" ? "asc" : "desc")}>
          {sortDirection === "desc" ? t("portfolio.sortDesc") : t("portfolio.sortAsc")}
        </button>
      </section>
      <section className="portfolio-tag-filters" aria-label={t("portfolio.tagFilterLabel")}>
        <span>{t("portfolio.tagFilterLabel")}</span>
        {allTags.length === 0 ? (
          <small className="muted">{t("portfolio.noTags")}</small>
        ) : (
          allTags.map((tag) => (
            <button className={`tag-chip ${selectedTags.includes(tag) ? "active" : ""}`} onClick={() => toggleTagFilter(tag)} key={tag}>
              <Tag size={13} />
              <span>{tag}</span>
            </button>
          ))
        )}
        {selectedTags.length > 0 && <button className="tool-button compact-text" onClick={() => setSelectedTags([])}>{t("portfolio.clear")}</button>}
      </section>
      <section className="portfolio-table-wrap">
        <div className="portfolio-table" role="table" aria-label={t("portfolio.tableLabel")}>
          <div className="portfolio-table-head" role="row">
            <span>{t("portfolio.stock")}</span>
            <span>{t("portfolio.tags")}</span>
            <span>{t("portfolio.shares")}</span>
            <span>{t("portfolio.currentPrice")}</span>
            <span>{t("portfolio.marketValue")}</span>
            <span>{t("portfolio.costValue")}</span>
            <span>{t("portfolio.holdingRatio")}</span>
            <span>{t("portfolio.dayProfit")}</span>
            <span>{t("portfolio.totalProfit")}</span>
            <span>{t("portfolio.change")}</span>
            <span>{t("portfolio.actions")}</span>
          </div>
          {visibleRows.length === 0 ? (
            <div className="portfolio-empty">{t("portfolio.noMatches")}</div>
          ) : visibleRows.map((stock) => {
            const value = rowMarketValue(stock);
            const rowRatio = ratioPercent(value, totalInvestment);
            const percent = stockPercent(stock);
            const profit = totalProfit(stock);
            const editing = editingCode.toLowerCase() === stock.config.code.toLowerCase();
            return (
              <div className="portfolio-row-block" key={stock.config.code}>
                <div className="portfolio-table-row" role="row">
                  <button className="portfolio-stock-name" onClick={() => onOpenDetails(stock)}>
                    <strong>{displayName(stock)}</strong>
                    <small>{stock.config.code}{stock.market?.name && stock.market.name !== displayName(stock) ? ` · ${stock.market.name}` : ""}</small>
                  </button>
                  <span className="portfolio-tags">
                    {stock.config.tags.length ? stock.config.tags.map((tag) => <small key={tag}>{tag}</small>) : <small className="muted">--</small>}
                  </span>
                  <span>{totalShares(stock) || "--"}</span>
                  <span>{formatStockPrice(effectivePrice(stock.market), stock.config.code)}</span>
                  <span>{formatMaybe(value, 0)}</span>
                  <span>{formatMaybe(totalCost(stock), 0)}</span>
                  <span>{formatPercent(rowRatio)}</span>
                  <SignedMetric value={dayProfit(stock)} digits={0} theme={theme} />
                  <SignedMetric value={profit} digits={0} theme={theme} />
                  <SignedMetric value={percent} digits={2} suffix="%" theme={theme} />
                  <span className="portfolio-actions">
                    <button className="tool-button compact-text" onClick={() => editing ? closeEdit() : startEdit(stock)}>
                      {editing ? t("portfolio.collapse") : t("portfolio.edit")}
                    </button>
                  </span>
                </div>
                {editing && (
                  <section className="positions-editor portfolio-position-editor">
                    <div className="positions-title">
                      <span>{t("portfolio.editPositions")} · {displayName(stock)}</span>
                      <button className="tool-button" onClick={addPosition}>
                        <Plus size={14} />
                        {t("portfolio.addRow")}
                      </button>
                    </div>
                    <div className="positions-grid">
                      <span>{t("portfolio.account")}</span>
                      <span>{t("portfolio.shares")}</span>
                      <span>{t("portfolio.cost")}</span>
                      <span />
                      {draft.length === 0 ? (
                        <div className="positions-empty">{t("portfolio.noPositions")}</div>
                      ) : draft.map((position, index) => (
                        <div className="position-row" key={`${stock.config.code}-${index}`}>
                          <input value={position.account ?? ""} onChange={(event) => updateDraft(index, { account: event.target.value })} />
                          <input type="number" step="1" value={position.shares} onChange={(event) => updateDraft(index, { shares: Number(event.target.value) })} />
                          <input type="number" step="0.001" value={position.cost} onChange={(event) => updateDraft(index, { cost: Number(event.target.value) })} />
                          <button className="icon-tool compact" onClick={() => removePosition(index)} aria-label={t("portfolio.removePosition")}>
                            <X size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="positions-actions">
                      {dirty && <span className="edit-state">{t("portfolio.unsavedPositions")}</span>}
                      {error && <span className="save-error">{error}</span>}
                      <button className="tool-button" onClick={closeEdit} disabled={saving}>{t("common.cancel")}</button>
                      <button className="tool-button accent" onClick={() => void savePositions()} disabled={!dirty || saving}>
                        {saving ? t("common.saving") : t("portfolio.savePositions")}
                      </button>
                    </div>
                  </section>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function PortfolioSummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="portfolio-summary-item">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function rowMarketValue(stock: StockStatus): number | undefined {
  if (totalShares(stock) === 0) return 0;
  return marketValue(stock);
}

function sumPortfolioMarketValue(stocks: StockStatus[]): number | undefined {
  let total = 0;
  for (const stock of stocks) {
    const value = rowMarketValue(stock);
    if (value === undefined) return undefined;
    total += value;
  }
  return total;
}

function ratioPercent(value: number | undefined, denominator: number | undefined): number | undefined {
  if (value === undefined || denominator === undefined || denominator <= 0) return undefined;
  return (value / denominator) * 100;
}

function formatPercent(value: number | undefined) {
  return value === undefined ? "--" : `${value.toFixed(2)}%`;
}

function comparePortfolioRows(
  left: StockStatus,
  right: StockStatus,
  sortKey: PortfolioSortKey,
  direction: PortfolioSortDirection,
  totalInvestment: number | undefined
) {
  const multiplier = direction === "desc" ? -1 : 1;
  if (sortKey === "name") {
    return displayName(left).localeCompare(displayName(right)) * multiplier;
  }
  const leftValue = portfolioSortValue(left, sortKey, totalInvestment);
  const rightValue = portfolioSortValue(right, sortKey, totalInvestment);
  if (leftValue === undefined && rightValue === undefined) return displayName(left).localeCompare(displayName(right));
  if (leftValue === undefined) return 1;
  if (rightValue === undefined) return -1;
  if (leftValue === rightValue) return displayName(left).localeCompare(displayName(right));
  return (leftValue - rightValue) * multiplier;
}

function portfolioSortValue(stock: StockStatus, sortKey: PortfolioSortKey, totalInvestment: number | undefined): number | undefined {
  if (sortKey === "market_value") return rowMarketValue(stock);
  if (sortKey === "holding_ratio" || sortKey === "position_ratio") return ratioPercent(rowMarketValue(stock), totalInvestment);
  if (sortKey === "day_profit") return dayProfit(stock);
  if (sortKey === "total_profit") return totalProfit(stock);
  if (sortKey === "change") return stockPercent(stock);
  return undefined;
}

function DetailItem({ label, value, color, strong = false }: { label: string; value: ReactNode; color?: string; strong?: boolean }) {
  return (
    <div className="detail-item">
      <span>{label}</span>
      <span className={`detail-value ${strong ? "strong" : ""}`} style={{ color }}>{value}</span>
    </div>
  );
}

function DetailCurtainSection({ title, collapsed, onToggle, children }: { title: string; collapsed?: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section className={`detail-curtain-section ${collapsed ? "collapsed" : ""}`}>
      <button className="detail-curtain-title" type="button" onClick={onToggle}>
        <ChevronRight size={14} />
        <span>{title}</span>
      </button>
      {!collapsed && <div className="detail-curtain-body">{children}</div>}
    </section>
  );
}

function SignedMetric({
  value,
  digits,
  suffix = "",
  theme
}: {
  value: number | undefined;
  digits: number;
  suffix?: string;
  theme: Pick<Theme, "color_up" | "color_down">;
}) {
  if (value === undefined) return <span className="muted">--</span>;
  return <span style={{ color: profitColor(theme, value) }}>{formatSigned(value, digits)}{suffix}</span>;
}

function formatOptionalSigned(value: number | undefined, digits: number, suffix = "") {
  return value === undefined ? "--" : `${formatSigned(value, digits)}${suffix}`;
}

function formatLargeAmount(value: number | undefined, digits = 2) {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return "--";
  if (value >= 100000000) return `${(value / 100000000).toFixed(digits)}亿`;
  if (value >= 10000) return `${(value / 10000).toFixed(digits)}万`;
  return value.toFixed(0);
}

function formatShareVolume(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return "--";
  if (value >= 100000000) return `${(value / 100000000).toFixed(2)}亿股`;
  if (value >= 10000) return `${(value / 10000).toFixed(2)}万股`;
  return `${value.toFixed(0)}股`;
}

function formatThemeName(themeName: string) {
  return themeName
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

function normalizeTags(tags: string[]) {
  return [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))].sort((left, right) => left.localeCompare(right));
}

