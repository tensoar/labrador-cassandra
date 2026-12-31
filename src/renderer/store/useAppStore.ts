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

export type WorkspaceTab = 'overview' | 'console' | 'filter';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

const DEFAULT_SETTINGS: AppSettings = {
  themeMode: 'light',
  locale: 'zh-CN',
  brandPresetId: 'teal',
  defaultPageSize: 50,
  editorFontSize: 14,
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
  cqlDraftMap: Record<string, string>;
  queryResultMap: Record<string, QueryResult | null>;
  queryErrorMap: Record<string, string | null>;
  executingMap: Record<string, boolean>;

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
  executeQuery: (connectionId: string, cql: string) => Promise<QueryResult | null>;
  clearHistory: () => Promise<void>;

  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  connections: [],
  selectedConnectionId: null,
  connectedMap: {},
  connectingMap: {},
  schemaMap: {},
  schemaLoadingMap: {},

  activeTab: 'console',
  cqlDraftMap: {},
  queryResultMap: {},
  queryErrorMap: {},
  executingMap: {},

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
    set((s) => ({
      selectedConnectionId: id,
      activeTab: id && s.connectedMap[id] ? s.activeTab : 'overview',
    })),

  setActiveTab: (tab) => set({ activeTab: tab }),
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
      delete nextConnected[id];
      delete nextSchema[id];
      return {
        connections: nextList,
        connectedMap: nextConnected,
        schemaMap: nextSchema,
        selectedConnectionId:
          s.selectedConnectionId === id ? nextList[0]?.id ?? null : s.selectedConnectionId,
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
      set((s) => ({
        connectedMap: { ...s.connectedMap, [id]: overview },
        connectingMap: { ...s.connectingMap, [id]: false },
        activeTab: 'console',
      }));
      await get().refreshSchema(id);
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

  setCqlDraft: (connectionId, cql) =>
    set((s) => ({ cqlDraftMap: { ...s.cqlDraftMap, [connectionId]: cql } })),

  executeQuery: async (connectionId, cql) => {
    const conn = get().connections.find((c) => c.id === connectionId);
    set((s) => ({
      executingMap: { ...s.executingMap, [connectionId]: true },
      queryErrorMap: { ...s.queryErrorMap, [connectionId]: null },
    }));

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

      set((s) => ({
        queryResultMap: { ...s.queryResultMap, [connectionId]: res },
        executingMap: { ...s.executingMap, [connectionId]: false },
        history: nextHistory,
      }));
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
      set((s) => ({
        queryErrorMap: { ...s.queryErrorMap, [connectionId]: message },
        executingMap: { ...s.executingMap, [connectionId]: false },
      }));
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
