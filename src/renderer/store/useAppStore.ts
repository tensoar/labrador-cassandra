import { create } from 'zustand';
import type {
  AppSettings,
  ClusterOverview,
  ConnectionConfig,
  ConnectionInput,
  KeyspaceInfo,
  QueryHistoryItem,
  QueryResult,
} from '../../shared/types';
import { applyThemeVariables } from '../utils/theme';

export type WorkspaceTab = 'overview' | 'console' | 'filter' | 'schema';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

export interface VisualWhereCondition {
  column: string;
  operator: '=' | '>' | '<' | '>=' | '<=' | 'IN';
  value: string;
}

export interface VisualFilterState {
  selectedKs: string;
  selectedTable: string;
  conditions: VisualWhereCondition[];
  limit: number;
  allowFiltering: boolean;
}

export const DEFAULT_VISUAL_FILTER_STATE: VisualFilterState = {
  selectedKs: '',
  selectedTable: '',
  conditions: [],
  limit: 100,
  allowFiltering: true,
};

export interface QueryTab {
  id: string;
  title: string;
  cql: string;
  result: QueryResult | null;
  error: string | null;
  executing: boolean;
  dirty?: boolean;
}

export const EMPTY_EDITOR_CQL = '';

const DEFAULT_SETTINGS: AppSettings = {
  themeMode: 'light',
  locale: 'zh-CN',
  brandPresetId: 'teal',
  defaultPageSize: 50,
  editorFontSize: 14,
  maxHistoryPerConnection: 2000,
};

interface AppState {
  initialized: boolean;
  connections: ConnectionConfig[];
  selectedConnectionId: string | null;
  connectedMap: Record<string, ClusterOverview>;
  connectingMap: Record<string, boolean>;
  schemaMap: Record<string, KeyspaceInfo[]>;
  schemaLoadingMap: Record<string, boolean>;

  activeTab: WorkspaceTab;
  activeTabMap: Record<string, WorkspaceTab>;
  cqlDraftMap: Record<string, string>;
  queryResultMap: Record<string, QueryResult | null>;
  queryErrorMap: Record<string, string | null>;
  executingMap: Record<string, boolean>;
  queryTabsMap: Record<string, QueryTab[]>;
  activeQueryTabMap: Record<string, string>;
  queryTabsDirtyMap: Record<string, boolean>;
  filterStateMap: Record<string, VisualFilterState>;

  settings: AppSettings;
  history: QueryHistoryItem[];
  sidebarCollapsed: boolean;

  // Modals
  connectionModalOpen: boolean;
  editingConnection: ConnectionConfig | null;
  settingsModalOpen: boolean;
  historyModalOpen: boolean;
  toasts: ToastMessage[];

  // Actions
  init: () => Promise<void>;
  toast: (type: ToastMessage['type'], text: string) => void;
  dismissToast: (id: string) => void;

  setSelectedConnection: (id: string | null) => void;
  setActiveTab: (tab: WorkspaceTab) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;

  openNewConnectionModal: () => void;
  openEditConnectionModal: (conn: ConnectionConfig) => void;
  closeConnectionModal: () => void;
  setSettingsModalOpen: (open: boolean) => void;
  setHistoryModalOpen: (open: boolean) => void;

  saveConnection: (input: ConnectionInput, id?: string) => Promise<ConnectionConfig>;
  deleteConnection: (id: string) => Promise<void>;
  connectCluster: (id: string) => Promise<ClusterOverview>;
  disconnectCluster: (id: string) => Promise<void>;
  refreshSchema: (id: string, forceRefresh?: boolean) => Promise<void>;

  setCqlDraft: (connectionId: string, cql: string) => void;
  setVisualFilterState: (
    connectionId: string,
    patch:
      | Partial<VisualFilterState>
      | ((prev: VisualFilterState) => Partial<VisualFilterState>)
  ) => void;
  addQueryTab: (connectionId: string, initialCql?: string, title?: string) => string;
  closeQueryTab: (connectionId: string, tabId: string) => void;
  setActiveQueryTab: (connectionId: string, tabId: string) => void;
  renameQueryTab: (connectionId: string, tabId: string, title: string) => void;
  setQueryTabCql: (connectionId: string, tabId: string, cql: string) => void;
  saveQueryTabs: (
    connectionId: string
  ) => Promise<{ saved: boolean; filePath?: string; error?: string }>;
  loadQueryTabs: (connectionId: string) => Promise<boolean>;
  executeQuery: (
    connectionId: string,
    cql: string,
    tabId?: string
  ) => Promise<QueryResult | null>;
  clearHistory: () => Promise<void>;

  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function createQueryTab(title: string, initialCql = EMPTY_EDITOR_CQL): QueryTab {
  return {
    id: `qtab-${uid()}`,
    title,
    cql: initialCql,
    result: null,
    error: null,
    executing: false,
  };
}

function ensureTabs(
  tabsMap: Record<string, QueryTab[]>,
  activeMap: Record<string, string>,
  connectionId: string,
  fallbackCql = ''
): { tabs: QueryTab[]; activeTabId: string } {
  const existing = tabsMap[connectionId];
  if (existing && existing.length > 0) {
    const activeId =
      activeMap[connectionId] && existing.some((t) => t.id === activeMap[connectionId])
        ? activeMap[connectionId]
        : existing[0].id;
    return { tabs: existing, activeTabId: activeId };
  }
  const firstTab = createQueryTab('Query 1', fallbackCql);
  return { tabs: [firstTab], activeTabId: firstTab.id };
}

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  connections: [],
  selectedConnectionId: null,
  connectedMap: {},
  connectingMap: {},
  schemaMap: {},
  schemaLoadingMap: {},

  activeTab: 'console',
  activeTabMap: {},
  cqlDraftMap: {},
  queryResultMap: {},
  queryErrorMap: {},
  executingMap: {},
  queryTabsMap: {},
  activeQueryTabMap: {},
  queryTabsDirtyMap: {},
  filterStateMap: {},

  settings: DEFAULT_SETTINGS,
  history: [],
  sidebarCollapsed: false,

  connectionModalOpen: false,
  editingConnection: null,
  settingsModalOpen: false,
  historyModalOpen: false,
  toasts: [],

  init: async () => {
    try {
      const [connections, settings, history] = await Promise.all([
        window.labrador?.listConnections() ?? Promise.resolve([]),
        window.labrador?.getSettings() ?? Promise.resolve(DEFAULT_SETTINGS),
        window.labrador?.listHistory() ?? Promise.resolve([]),
      ]);
      const mergedSettings = { ...DEFAULT_SETTINGS, ...settings };
      applyThemeVariables(mergedSettings);
      set({
        initialized: true,
        connections,
        settings: mergedSettings,
        history,
        selectedConnectionId: connections[0]?.id ?? null,
      });
    } catch {
      applyThemeVariables(DEFAULT_SETTINGS);
      set({ initialized: true });
    }
  },

  toast: (type, text) => {
    const id = uid();
    set((s) => ({ toasts: [...s.toasts, { id, type, text }].slice(-4) }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 3800);
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  setSelectedConnection: (id) =>
    set((s) => {
      const nextActiveTabMap = s.selectedConnectionId
        ? { ...s.activeTabMap, [s.selectedConnectionId]: s.activeTab }
        : { ...s.activeTabMap };
      const savedTab = id ? nextActiveTabMap[id] : undefined;
      const nextTab: WorkspaceTab = id
        ? savedTab ?? (s.connectedMap[id] ? 'console' : 'overview')
        : 'overview';
      return {
        selectedConnectionId: id,
        activeTab: nextTab,
        activeTabMap: nextActiveTabMap,
      };
    }),

  setActiveTab: (tab) =>
    set((s) => ({
      activeTab: tab,
      activeTabMap: s.selectedConnectionId
        ? { ...s.activeTabMap, [s.selectedConnectionId]: tab }
        : s.activeTabMap,
    })),
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),

  openNewConnectionModal: () =>
    set({ connectionModalOpen: true, editingConnection: null }),
  openEditConnectionModal: (conn) =>
    set({ connectionModalOpen: true, editingConnection: conn }),
  closeConnectionModal: () =>
    set({ connectionModalOpen: false, editingConnection: null }),
  setSettingsModalOpen: (open) => set({ settingsModalOpen: open }),
  setHistoryModalOpen: (open) => set({ historyModalOpen: open }),

  saveConnection: async (input, id) => {
    let saved: ConnectionConfig;
    if (window.labrador) {
      saved = await window.labrador.saveConnection(input, id);
    } else {
      const now = Date.now();
      saved = { ...input, id: id || uid(), createdAt: now, updatedAt: now };
    }

    set((s) => {
      const exists = s.connections.some((c) => c.id === saved.id);
      const nextList = exists
        ? s.connections.map((c) => (c.id === saved.id ? saved : c))
        : [saved, ...s.connections];
      return {
        connections: nextList,
        selectedConnectionId: saved.id,
      };
    });
    return saved;
  },

  deleteConnection: async (id) => {
    if (window.labrador) {
      await window.labrador.deleteConnection(id);
    }
    set((s) => {
      const nextList = s.connections.filter((c) => c.id !== id);
      const nextConnected = { ...s.connectedMap };
      const nextSchema = { ...s.schemaMap };
      const nextActiveTabMap = { ...s.activeTabMap };
      const nextQueryTabsMap = { ...s.queryTabsMap };
      const nextActiveQueryTabMap = { ...s.activeQueryTabMap };
      const nextQueryTabsDirtyMap = { ...s.queryTabsDirtyMap };
      delete nextConnected[id];
      delete nextSchema[id];
      delete nextActiveTabMap[id];
      delete nextQueryTabsMap[id];
      delete nextActiveQueryTabMap[id];
      delete nextQueryTabsDirtyMap[id];
      const nextSelectedId =
        s.selectedConnectionId === id ? nextList[0]?.id ?? null : s.selectedConnectionId;
      const nextTab: WorkspaceTab =
        s.selectedConnectionId === id
          ? (nextSelectedId ? nextActiveTabMap[nextSelectedId] ?? (nextConnected[nextSelectedId] ? 'console' : 'overview') : 'overview')
          : s.activeTab;
      return {
        connections: nextList,
        connectedMap: nextConnected,
        schemaMap: nextSchema,
        activeTabMap: nextActiveTabMap,
        queryTabsMap: nextQueryTabsMap,
        activeQueryTabMap: nextActiveQueryTabMap,
        queryTabsDirtyMap: nextQueryTabsDirtyMap,
        selectedConnectionId: nextSelectedId,
        activeTab: nextTab,
      };
    });
  },

  connectCluster: async (id) => {
    set((s) => ({
      connectingMap: { ...s.connectingMap, [id]: true },
      selectedConnectionId: id,
    }));
    try {
      if (!window.labrador) {
        throw new Error('Electron IPC bridge is unavailable in browser preview mode');
      }
      const overview = await window.labrador.connect(id);
      set((s) => {
        const savedTab = s.activeTabMap[id];
        const nextTabForCluster: WorkspaceTab =
          savedTab && savedTab !== 'overview' ? savedTab : 'console';
        return {
          connectedMap: { ...s.connectedMap, [id]: overview },
          connectingMap: { ...s.connectingMap, [id]: false },
          activeTabMap: { ...s.activeTabMap, [id]: nextTabForCluster },
          activeTab: s.selectedConnectionId === id ? nextTabForCluster : s.activeTab,
        };
      });
      await Promise.all([get().refreshSchema(id), get().loadQueryTabs(id)]);
      return overview;
    } catch (err) {
      set((s) => ({
        connectingMap: { ...s.connectingMap, [id]: false },
      }));
      throw err;
    }
  },

  disconnectCluster: async (id) => {
    if (window.labrador) {
      await window.labrador.disconnect(id);
    }
    set((s) => {
      const nextConnected = { ...s.connectedMap };
      const nextSchema = { ...s.schemaMap };
      delete nextConnected[id];
      delete nextSchema[id];
      return { connectedMap: nextConnected, schemaMap: nextSchema };
    });
  },

  refreshSchema: async (id, forceRefresh = false) => {
    if (!window.labrador) return;
    set((s) => ({ schemaLoadingMap: { ...s.schemaLoadingMap, [id]: true } }));
    try {
      const tree = await window.labrador.getSchemaTree(id, forceRefresh);
      set((s) => ({
        schemaMap: { ...s.schemaMap, [id]: tree },
        schemaLoadingMap: { ...s.schemaLoadingMap, [id]: false },
      }));
    } catch {
      set((s) => ({ schemaLoadingMap: { ...s.schemaLoadingMap, [id]: false } }));
    }
  },

  setVisualFilterState: (connectionId, patch) =>
    set((state) => {
      const prev = state.filterStateMap[connectionId] ?? DEFAULT_VISUAL_FILTER_STATE;
      const nextPatch = typeof patch === 'function' ? patch(prev) : patch;
      return {
        filterStateMap: {
          ...state.filterStateMap,
          [connectionId]: { ...prev, ...nextPatch },
        },
      };
    }),

  setCqlDraft: (connectionId, cql) =>
    set((s) => {
      const { tabs, activeTabId } = ensureTabs(
        s.queryTabsMap,
        s.activeQueryTabMap,
        connectionId,
        s.cqlDraftMap[connectionId] ?? EMPTY_EDITOR_CQL
      );
      const nextTabs = tabs.map((t) => (t.id === activeTabId ? { ...t, cql, dirty: true } : t));
      return {
        cqlDraftMap: { ...s.cqlDraftMap, [connectionId]: cql },
        queryTabsMap: { ...s.queryTabsMap, [connectionId]: nextTabs },
        activeQueryTabMap: { ...s.activeQueryTabMap, [connectionId]: activeTabId },
        queryTabsDirtyMap: { ...s.queryTabsDirtyMap, [connectionId]: true },
      };
    }),

  addQueryTab: (connectionId, initialCql = EMPTY_EDITOR_CQL, title) => {
    const s = get();
    const { tabs } = ensureTabs(
      s.queryTabsMap,
      s.activeQueryTabMap,
      connectionId,
      s.cqlDraftMap[connectionId] ?? ''
    );
    const nextNum = tabs.length + 1;
    const isZh = s.settings.locale === 'zh-CN';
    const newTab: QueryTab = {
      ...createQueryTab(
        title || (isZh ? `查询 ${nextNum}` : `Query ${nextNum}`),
        initialCql
      ),
      dirty: true,
    };
    set((state) => ({
      queryTabsMap: {
        ...state.queryTabsMap,
        [connectionId]: [...tabs, newTab],
      },
      activeQueryTabMap: {
        ...state.activeQueryTabMap,
        [connectionId]: newTab.id,
      },
      cqlDraftMap: {
        ...state.cqlDraftMap,
        [connectionId]: initialCql,
      },
      queryTabsDirtyMap: {
        ...state.queryTabsDirtyMap,
        [connectionId]: true,
      },
    }));
    return newTab.id;
  },

  closeQueryTab: (connectionId, tabId) =>
    set((s) => {
      const { tabs, activeTabId } = ensureTabs(
        s.queryTabsMap,
        s.activeQueryTabMap,
        connectionId,
        s.cqlDraftMap[connectionId] ?? ''
      );
      if (tabs.length <= 1) return s;
      const idx = tabs.findIndex((t) => t.id === tabId);
      const nextTabs = tabs.filter((t) => t.id !== tabId);
      const nextActiveId =
        activeTabId === tabId
          ? nextTabs[Math.min(Math.max(0, idx), nextTabs.length - 1)].id
          : activeTabId;
      const nextActiveTab = nextTabs.find((t) => t.id === nextActiveId);
      return {
        queryTabsMap: { ...s.queryTabsMap, [connectionId]: nextTabs },
        activeQueryTabMap: { ...s.activeQueryTabMap, [connectionId]: nextActiveId },
        cqlDraftMap: {
          ...s.cqlDraftMap,
          [connectionId]: nextActiveTab?.cql ?? '',
        },
        queryResultMap: {
          ...s.queryResultMap,
          [connectionId]: nextActiveTab?.result ?? null,
        },
        queryErrorMap: {
          ...s.queryErrorMap,
          [connectionId]: nextActiveTab?.error ?? null,
        },
        executingMap: {
          ...s.executingMap,
          [connectionId]: nextActiveTab?.executing ?? false,
        },
        queryTabsDirtyMap: {
          ...s.queryTabsDirtyMap,
          [connectionId]: true,
        },
      };
    }),

  setActiveQueryTab: (connectionId, tabId) =>
    set((s) => {
      const { tabs } = ensureTabs(
        s.queryTabsMap,
        s.activeQueryTabMap,
        connectionId,
        s.cqlDraftMap[connectionId] ?? ''
      );
      const target = tabs.find((t) => t.id === tabId);
      if (!target) return s;
      return {
        activeQueryTabMap: { ...s.activeQueryTabMap, [connectionId]: tabId },
        cqlDraftMap: { ...s.cqlDraftMap, [connectionId]: target.cql },
        queryResultMap: { ...s.queryResultMap, [connectionId]: target.result },
        queryErrorMap: { ...s.queryErrorMap, [connectionId]: target.error },
        executingMap: { ...s.executingMap, [connectionId]: target.executing },
      };
    }),

  renameQueryTab: (connectionId, tabId, title) =>
    set((s) => {
      const clean = title.trim();
      if (!clean) return s;
      const { tabs } = ensureTabs(
        s.queryTabsMap,
        s.activeQueryTabMap,
        connectionId,
        s.cqlDraftMap[connectionId] ?? ''
      );
      return {
        queryTabsMap: {
          ...s.queryTabsMap,
          [connectionId]: tabs.map((t) =>
            t.id === tabId ? { ...t, title: clean, dirty: true } : t
          ),
        },
        queryTabsDirtyMap: {
          ...s.queryTabsDirtyMap,
          [connectionId]: true,
        },
      };
    }),

  setQueryTabCql: (connectionId, tabId, cql) =>
    set((s) => {
      const { tabs, activeTabId } = ensureTabs(
        s.queryTabsMap,
        s.activeQueryTabMap,
        connectionId,
        s.cqlDraftMap[connectionId] ?? ''
      );
      const nextTabs = tabs.map((t) => (t.id === tabId ? { ...t, cql, dirty: true } : t));
      return {
        queryTabsMap: { ...s.queryTabsMap, [connectionId]: nextTabs },
        activeQueryTabMap: { ...s.activeQueryTabMap, [connectionId]: activeTabId },
        queryTabsDirtyMap: { ...s.queryTabsDirtyMap, [connectionId]: true },
        cqlDraftMap:
          activeTabId === tabId
            ? { ...s.cqlDraftMap, [connectionId]: cql }
            : s.cqlDraftMap,
      };
    }),

  saveQueryTabs: async (connectionId) => {
    if (!window.labrador) {
      return { saved: false, error: 'Electron IPC bridge is unavailable' };
    }
    const s = get();
    const { tabs, activeTabId } = ensureTabs(
      s.queryTabsMap,
      s.activeQueryTabMap,
      connectionId,
      s.cqlDraftMap[connectionId] ?? ''
    );
    const res = await window.labrador.saveCqlTabs(
      connectionId,
      tabs.map((t) => ({ id: t.id, title: t.title, cql: t.cql })),
      activeTabId,
      s.settings.cqlTabsDir
    );
    if (res.saved) {
      set((state) => ({
        queryTabsMap: {
          ...state.queryTabsMap,
          [connectionId]: (state.queryTabsMap[connectionId] || tabs).map((t) => ({
            ...t,
            dirty: false,
          })),
        },
        queryTabsDirtyMap: { ...state.queryTabsDirtyMap, [connectionId]: false },
      }));
    }
    return res;
  },

  loadQueryTabs: async (connectionId) => {
    if (!window.labrador) return false;
    const s = get();
    const loaded = await window.labrador.loadCqlTabs(
      connectionId,
      s.settings.cqlTabsDir
    );
    if (!loaded || loaded.tabs.length === 0) return false;

    const restoredTabs: QueryTab[] = loaded.tabs.map((t) => ({
      id: t.id,
      title: t.title,
      cql: t.cql || EMPTY_EDITOR_CQL,
      result: null,
      error: null,
      executing: false,
      dirty: false,
    }));
    const activeId =
      loaded.activeTabId && restoredTabs.some((t) => t.id === loaded.activeTabId)
        ? loaded.activeTabId
        : restoredTabs[0].id;
    const activeTab = restoredTabs.find((t) => t.id === activeId) ?? restoredTabs[0];

    set((state) => ({
      queryTabsMap: { ...state.queryTabsMap, [connectionId]: restoredTabs },
      activeQueryTabMap: { ...state.activeQueryTabMap, [connectionId]: activeId },
      cqlDraftMap: { ...state.cqlDraftMap, [connectionId]: activeTab.cql },
      queryTabsDirtyMap: { ...state.queryTabsDirtyMap, [connectionId]: false },
    }));
    return true;
  },

  executeQuery: async (connectionId, cql, tabId) => {
    const stateBefore = get();
    const conn = stateBefore.connections.find((c) => c.id === connectionId);
    const { tabs: initialTabs, activeTabId: defaultActiveTabId } = ensureTabs(
      stateBefore.queryTabsMap,
      stateBefore.activeQueryTabMap,
      connectionId,
      stateBefore.cqlDraftMap[connectionId] ?? ''
    );
    const targetTabId = tabId || defaultActiveTabId;

    set((s) => {
      const curTabs = s.queryTabsMap[connectionId] || initialTabs;
      const nextTabs = curTabs.map((t) =>
        t.id === targetTabId ? { ...t, executing: true, error: null } : t
      );
      const isTargetActive =
        (s.activeQueryTabMap[connectionId] || defaultActiveTabId) === targetTabId;
      return {
        queryTabsMap: { ...s.queryTabsMap, [connectionId]: nextTabs },
        activeQueryTabMap: {
          ...s.activeQueryTabMap,
          [connectionId]: s.activeQueryTabMap[connectionId] || defaultActiveTabId,
        },
        executingMap: isTargetActive
          ? { ...s.executingMap, [connectionId]: true }
          : s.executingMap,
        queryErrorMap: isTargetActive
          ? { ...s.queryErrorMap, [connectionId]: null }
          : s.queryErrorMap,
      };
    });

    const start = Date.now();
    try {
      if (!window.labrador) {
        throw new Error('Electron IPC bridge is unavailable in browser preview mode');
      }
      const res = await window.labrador.executeCql(connectionId, cql);
      const historyItem = {
        connectionId,
        connectionName: conn?.name || connectionId,
        cql: cql.trim(),
        durationMs: res.durationMs,
        rowCount: res.rowCount,
        status: 'success' as const,
        executedAt: Date.now(),
      };
      const nextHistory = await window.labrador.addHistory(historyItem);

      set((s) => {
        const curTabs = s.queryTabsMap[connectionId] || initialTabs;
        const nextTabs = curTabs.map((t) =>
          t.id === targetTabId
            ? { ...t, result: res, error: null, executing: false }
            : t
        );
        const isTargetActive =
          (s.activeQueryTabMap[connectionId] || defaultActiveTabId) === targetTabId;
        return {
          queryTabsMap: { ...s.queryTabsMap, [connectionId]: nextTabs },
          queryResultMap: isTargetActive
            ? { ...s.queryResultMap, [connectionId]: res }
            : s.queryResultMap,
          executingMap: isTargetActive
            ? { ...s.executingMap, [connectionId]: false }
            : s.executingMap,
          history: nextHistory,
        };
      });
      return res;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const durationMs = Date.now() - start;
      if (window.labrador) {
        const nextHistory = await window.labrador.addHistory({
          connectionId,
          connectionName: conn?.name || connectionId,
          cql: cql.trim(),
          durationMs,
          rowCount: 0,
          status: 'error',
          errorMessage: message,
          executedAt: Date.now(),
        });
        set({ history: nextHistory });
      }
      set((s) => {
        const curTabs = s.queryTabsMap[connectionId] || initialTabs;
        const nextTabs = curTabs.map((t) =>
          t.id === targetTabId ? { ...t, error: message, executing: false } : t
        );
        const isTargetActive =
          (s.activeQueryTabMap[connectionId] || defaultActiveTabId) === targetTabId;
        return {
          queryTabsMap: { ...s.queryTabsMap, [connectionId]: nextTabs },
          queryErrorMap: isTargetActive
            ? { ...s.queryErrorMap, [connectionId]: message }
            : s.queryErrorMap,
          executingMap: isTargetActive
            ? { ...s.executingMap, [connectionId]: false }
            : s.executingMap,
        };
      });
      return null;
    }
  },

  clearHistory: async () => {
    if (window.labrador) {
      await window.labrador.clearHistory();
    }
    set({ history: [] });
  },

  updateSettings: async (patch) => {
    const merged: AppSettings = { ...get().settings, ...patch };
    applyThemeVariables(merged);
    set({ settings: merged });
    if (window.labrador) {
      await window.labrador.saveSettings(patch);
    }
  },
}));
