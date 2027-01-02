"use strict";
const electron = require("electron");
const api = {
  listConnections: () => electron.ipcRenderer.invoke("connections:list"),
  saveConnection: (input, id) => electron.ipcRenderer.invoke("connections:save", input, id),
  deleteConnection: (id) => electron.ipcRenderer.invoke("connections:delete", id),
  testConnection: (input) => electron.ipcRenderer.invoke("cassandra:test", input),
  connect: (id) => electron.ipcRenderer.invoke("cassandra:connect", id),
  refreshOverview: (id) => electron.ipcRenderer.invoke("cassandra:refresh-overview", id),
  getSizeEstimates: (id, keyspace) => electron.ipcRenderer.invoke("cassandra:size-estimates", id, keyspace),
  disconnect: (id) => electron.ipcRenderer.invoke("cassandra:disconnect", id),
  ping: (id) => electron.ipcRenderer.invoke("cassandra:ping", id),
  getSchemaTree: (id, forceRefresh = false) => electron.ipcRenderer.invoke("cassandra:schema", id, forceRefresh),
  executeCql: (id, cql) => electron.ipcRenderer.invoke("cassandra:execute", id, cql),
  listKeyspaceDetails: (id) => electron.ipcRenderer.invoke("cassandra:keyspace-details", id),
  getTableDetail: (id, keyspace, table) => electron.ipcRenderer.invoke("cassandra:table-detail", id, keyspace, table),
  createKeyspace: (id, input) => electron.ipcRenderer.invoke("cassandra:create-keyspace", id, input),
  dropKeyspace: (id, keyspace) => electron.ipcRenderer.invoke("cassandra:drop-keyspace", id, keyspace),
  truncateTable: (id, keyspace, table) => electron.ipcRenderer.invoke("cassandra:truncate-table", id, keyspace, table),
  dropTable: (id, keyspace, table) => electron.ipcRenderer.invoke("cassandra:drop-table", id, keyspace, table),
  getSettings: () => electron.ipcRenderer.invoke("settings:get"),
  saveSettings: (patch) => electron.ipcRenderer.invoke("settings:save", patch),
  listHistory: () => electron.ipcRenderer.invoke("history:list"),
  addHistory: (item) => electron.ipcRenderer.invoke("history:add", item),
  clearHistory: () => electron.ipcRenderer.invoke("history:clear"),
  saveExportFile: (req) => electron.ipcRenderer.invoke("file:save-export", req),
  pickDirectory: (defaultPath) => electron.ipcRenderer.invoke("dialog:pick-directory", defaultPath),
  pickFile: (options) => electron.ipcRenderer.invoke("dialog:pick-file", options),
  getDefaultCqlTabsDir: () => electron.ipcRenderer.invoke("cql-tabs:default-dir"),
  saveCqlTabs: (connectionId, tabs, activeTabId, dir) => electron.ipcRenderer.invoke("cql-tabs:save", connectionId, tabs, activeTabId, dir),
  loadCqlTabs: (connectionId, dir) => electron.ipcRenderer.invoke("cql-tabs:load", connectionId, dir)
};
electron.contextBridge.exposeInMainWorld("labrador", api);
