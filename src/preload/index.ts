import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  ConnectionInput,
  ExportSaveRequest,
  LabradorAPI,
  QueryHistoryItem,
} from '../shared/types';

const api: LabradorAPI = {
  listConnections: () => ipcRenderer.invoke('connections:list'),
  saveConnection: (input: ConnectionInput, id?: string) =>
    ipcRenderer.invoke('connections:save', input, id),
  deleteConnection: (id: string) => ipcRenderer.invoke('connections:delete', id),

  testConnection: (input: ConnectionInput) => ipcRenderer.invoke('cassandra:test', input),
  connect: (id: string) => ipcRenderer.invoke('cassandra:connect', id),
  disconnect: (id: string) => ipcRenderer.invoke('cassandra:disconnect', id),
  ping: (id: string) => ipcRenderer.invoke('cassandra:ping', id),
  getSchemaTree: (id: string, forceRefresh = false) =>
    ipcRenderer.invoke('cassandra:schema', id, forceRefresh),
  executeCql: (id: string, cql: string) =>
    ipcRenderer.invoke('cassandra:execute', id, cql),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke('settings:save', patch),
  listHistory: () => ipcRenderer.invoke('history:list'),
  addHistory: (item: Omit<QueryHistoryItem, 'id'>) =>
    ipcRenderer.invoke('history:add', item),
  clearHistory: () => ipcRenderer.invoke('history:clear'),

  saveExportFile: (req: ExportSaveRequest) =>
    ipcRenderer.invoke('file:save-export', req),
};

contextBridge.exposeInMainWorld('labrador', api);
