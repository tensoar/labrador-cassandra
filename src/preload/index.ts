import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  ConnectionInput,
  CreateKeyspaceInput,
  ExportSaveRequest,
  LabradorAPI,
  QueryHistoryItem,
  SavedQueryTab,
} from '../shared/types';

const api: LabradorAPI = {
  listConnections: () => ipcRenderer.invoke('connections:list'),
  saveConnection: (input: ConnectionInput, id?: string) =>
    ipcRenderer.invoke('connections:save', input, id),
  deleteConnection: (id: string) => ipcRenderer.invoke('connections:delete', id),

  testConnection: (input: ConnectionInput) => ipcRenderer.invoke('cassandra:test', input),
  connect: (id: string) => ipcRenderer.invoke('cassandra:connect', id),
  refreshOverview: (id: string) =>
    ipcRenderer.invoke('cassandra:refresh-overview', id),
  getSizeEstimates: (id: string, keyspace: string) =>
    ipcRenderer.invoke('cassandra:size-estimates', id, keyspace),
  disconnect: (id: string) => ipcRenderer.invoke('cassandra:disconnect', id),
  ping: (id: string) => ipcRenderer.invoke('cassandra:ping', id),
  getSchemaTree: (id: string, forceRefresh = false) =>
    ipcRenderer.invoke('cassandra:schema', id, forceRefresh),
  executeCql: (id: string, cql: string) =>
    ipcRenderer.invoke('cassandra:execute', id, cql),

  listKeyspaceDetails: (id: string) =>
    ipcRenderer.invoke('cassandra:keyspace-details', id),
  getTableDetail: (id: string, keyspace: string, table: string) =>
    ipcRenderer.invoke('cassandra:table-detail', id, keyspace, table),
  createKeyspace: (id: string, input: CreateKeyspaceInput) =>
    ipcRenderer.invoke('cassandra:create-keyspace', id, input),
  dropKeyspace: (id: string, keyspace: string) =>
    ipcRenderer.invoke('cassandra:drop-keyspace', id, keyspace),
  truncateTable: (id: string, keyspace: string, table: string) =>
    ipcRenderer.invoke('cassandra:truncate-table', id, keyspace, table),
  dropTable: (id: string, keyspace: string, table: string) =>
    ipcRenderer.invoke('cassandra:drop-table', id, keyspace, table),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke('settings:save', patch),
  listHistory: () => ipcRenderer.invoke('history:list'),
  addHistory: (item: Omit<QueryHistoryItem, 'id'>) =>
    ipcRenderer.invoke('history:add', item),
  clearHistory: () => ipcRenderer.invoke('history:clear'),

  saveExportFile: (req: ExportSaveRequest) =>
    ipcRenderer.invoke('file:save-export', req),
  pickDirectory: (defaultPath?: string) =>
    ipcRenderer.invoke('dialog:pick-directory', defaultPath),
  pickFile: (options?: { title?: string; extensions?: string[]; defaultPath?: string }) =>
    ipcRenderer.invoke('dialog:pick-file', options),
  getDefaultCqlTabsDir: () => ipcRenderer.invoke('cql-tabs:default-dir'),
  saveCqlTabs: (
    connectionId: string,
    tabs: SavedQueryTab[],
    activeTabId: string,
    dir?: string
  ) => ipcRenderer.invoke('cql-tabs:save', connectionId, tabs, activeTabId, dir),
  loadCqlTabs: (connectionId: string, dir?: string) =>
    ipcRenderer.invoke('cql-tabs:load', connectionId, dir),
};

contextBridge.exposeInMainWorld('labrador', api);
