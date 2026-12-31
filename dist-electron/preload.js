"use strict";
const electron = require("electron");
const api = {
  listConnections: () => electron.ipcRenderer.invoke("connections:list"),
  saveConnection: (input, id) => electron.ipcRenderer.invoke("connections:save", input, id),
  deleteConnection: (id) => electron.ipcRenderer.invoke("connections:delete", id),
  testConnection: (input) => electron.ipcRenderer.invoke("cassandra:test", input),
  connect: (id) => electron.ipcRenderer.invoke("cassandra:connect", id),
  disconnect: (id) => electron.ipcRenderer.invoke("cassandra:disconnect", id),
  ping: (id) => electron.ipcRenderer.invoke("cassandra:ping", id),
  getSchemaTree: (id, forceRefresh = false) => electron.ipcRenderer.invoke("cassandra:schema", id, forceRefresh),
  executeCql: (id, cql) => electron.ipcRenderer.invoke("cassandra:execute", id, cql),
  getSettings: () => electron.ipcRenderer.invoke("settings:get"),
  saveSettings: (patch) => electron.ipcRenderer.invoke("settings:save", patch),
  listHistory: () => electron.ipcRenderer.invoke("history:list"),
  addHistory: (item) => electron.ipcRenderer.invoke("history:add", item),
  clearHistory: () => electron.ipcRenderer.invoke("history:clear"),
  saveExportFile: (req) => electron.ipcRenderer.invoke("file:save-export", req)
};
electron.contextBridge.exposeInMainWorld("labrador", api);
