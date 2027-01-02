import fs from 'fs';
import path from 'path';
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { CassandraManager } from '../cassandra/CassandraManager';
import { DatabaseService } from '../storage/DatabaseService';
import type {
  AppSettings,
  ConnectionInput,
  CreateKeyspaceInput,
  ExportSaveRequest,
  QueryHistoryItem,
  SavedQueryTab,
} from '../../shared/types';

export function registerIpcHandlers(getMainWindow: () => BrowserWindow | null): void {
  // Connections (TypeORM + SQLite)
  ipcMain.handle('connections:list', () => DatabaseService.listConnections());
  ipcMain.handle('connections:save', (_e, input: ConnectionInput, id?: string) =>
    DatabaseService.saveConnection(input, id)
  );
  ipcMain.handle('connections:delete', async (_e, id: string) => {
    await CassandraManager.disconnect(id);
    return DatabaseService.deleteConnection(id);
  });

  // Cassandra runtime (pooled session manager)
  ipcMain.handle('cassandra:test', (_e, input: ConnectionInput) =>
    CassandraManager.testConnection(input)
  );
  ipcMain.handle('cassandra:connect', async (_e, id: string) => {
    const config = await DatabaseService.getConnection(id);
    if (!config) {
      throw new Error('Connection configuration not found');
    }
    const overview = await CassandraManager.connect(config);
    await DatabaseService.markConnectionActive(id);
    return overview;
  });
  ipcMain.handle('cassandra:disconnect', (_e, id: string) =>
    CassandraManager.disconnect(id)
  );
  ipcMain.handle('cassandra:ping', (_e, id: string) => CassandraManager.ping(id));
  ipcMain.handle('cassandra:refresh-overview', (_e, id: string) =>
    CassandraManager.refreshOverview(id)
  );
  ipcMain.handle('cassandra:size-estimates', (_e, id: string, keyspace: string) =>
    CassandraManager.getSizeEstimates(id, keyspace)
  );
  ipcMain.handle('cassandra:schema', (_e, id: string, forceRefresh = false) =>
    CassandraManager.getSchemaTree(id, forceRefresh)
  );
  ipcMain.handle('cassandra:execute', (_e, id: string, cql: string) =>
    CassandraManager.executeCql(id, cql)
  );

  // Schema / Database management
  ipcMain.handle('cassandra:keyspace-details', (_e, id: string) =>
    CassandraManager.listKeyspaceDetails(id)
  );
  ipcMain.handle(
    'cassandra:table-detail',
    (_e, id: string, keyspace: string, table: string) =>
      CassandraManager.getTableDetail(id, keyspace, table)
  );
  ipcMain.handle(
    'cassandra:create-keyspace',
    (_e, id: string, input: CreateKeyspaceInput) =>
      CassandraManager.createKeyspace(id, input)
  );
  ipcMain.handle('cassandra:drop-keyspace', (_e, id: string, keyspace: string) =>
    CassandraManager.dropKeyspace(id, keyspace)
  );
  ipcMain.handle(
    'cassandra:truncate-table',
    (_e, id: string, keyspace: string, table: string) =>
      CassandraManager.truncateTable(id, keyspace, table)
  );
  ipcMain.handle(
    'cassandra:drop-table',
    (_e, id: string, keyspace: string, table: string) =>
      CassandraManager.dropTable(id, keyspace, table)
  );

  // Settings & History (TypeORM + SQLite)
  ipcMain.handle('settings:get', () => DatabaseService.getSettings());
  ipcMain.handle('settings:save', (_e, patch: Partial<AppSettings>) =>
    DatabaseService.saveSettings(patch)
  );
  ipcMain.handle('history:list', () => DatabaseService.listHistory());
  ipcMain.handle('history:add', (_e, item: Omit<QueryHistoryItem, 'id'>) =>
    DatabaseService.addHistory(item)
  );
  ipcMain.handle('history:clear', () => DatabaseService.clearHistory());

  // File export with native Save Dialog
  ipcMain.handle('file:save-export', async (_e, req: ExportSaveRequest) => {
    const win = getMainWindow() ?? BrowserWindow.getFocusedWindow();
    const filters =
      req.format === 'xlsx'
        ? [{ name: 'Excel Workbook (*.xlsx)', extensions: ['xlsx'] }]
        : [{ name: 'CSV File (*.csv)', extensions: ['csv'] }];

    const result = win
      ? await dialog.showSaveDialog(win, { defaultPath: req.defaultFilename, filters })
      : await dialog.showSaveDialog({ defaultPath: req.defaultFilename, filters });

    if (result.canceled || !result.filePath) {
      return { saved: false, canceled: true };
    }

    try {
      if (req.format === 'xlsx' && req.contentBase64) {
        fs.writeFileSync(result.filePath, Buffer.from(req.contentBase64, 'base64'));
      } else if (req.format === 'csv' && typeof req.contentText === 'string') {
        fs.writeFileSync(result.filePath, req.contentText, 'utf-8');
      } else {
        return { saved: false, error: 'Missing export content' };
      }
      return { saved: true, filePath: result.filePath };
    } catch (err) {
      return {
        saved: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });

  // Directory picker & CQL query tabs persistence
  const resolveCqlTabsDir = (customDir?: string): string => {
    const cleaned = customDir?.trim();
    return cleaned ? cleaned : path.join(app.getPath('userData'), 'cql-tabs');
  };

  const getCqlTabsFilePath = (connectionId: string, customDir?: string): string => {
    const safeId = connectionId.replace(/[^a-zA-Z0-9_-]/g, '_');
    return path.join(resolveCqlTabsDir(customDir), `${safeId}.json`);
  };

  ipcMain.handle(
    'dialog:pick-file',
    async (
      _e,
      opts?: { title?: string; extensions?: string[]; defaultPath?: string }
    ) => {
      const win = getMainWindow() ?? BrowserWindow.getFocusedWindow();
      const filters =
        opts?.extensions && opts.extensions.length > 0
          ? [
              { name: 'Certificate / Key Files', extensions: opts.extensions },
              { name: 'All Files', extensions: ['*'] },
            ]
          : undefined;
      const options: Electron.OpenDialogOptions = {
        title: opts?.title,
        defaultPath: opts?.defaultPath || app.getPath('home'),
        properties: ['openFile'],
        filters,
      };
      const result = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options);
      if (result.canceled || result.filePaths.length === 0) return null;
      return result.filePaths[0];
    }
  );

  ipcMain.handle('dialog:pick-directory', async (_e, defaultPath?: string) => {
    const win = getMainWindow() ?? BrowserWindow.getFocusedWindow();
    const options: Electron.OpenDialogOptions = {
      defaultPath: defaultPath || app.getPath('userData'),
      properties: ['openDirectory', 'createDirectory'],
    };
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('cql-tabs:default-dir', () => resolveCqlTabsDir());

  ipcMain.handle(
    'cql-tabs:save',
    (
      _e,
      connectionId: string,
      tabs: SavedQueryTab[],
      activeTabId: string,
      dir?: string
    ) => {
      try {
        const targetDir = resolveCqlTabsDir(dir);
        fs.mkdirSync(targetDir, { recursive: true });
        const filePath = getCqlTabsFilePath(connectionId, dir);
        const payload = {
          version: 1,
          connectionId,
          activeTabId,
          updatedAt: Date.now(),
          tabs: tabs.map((t) => ({ id: t.id, title: t.title, cql: t.cql })),
        };
        fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf-8');
        return { saved: true, filePath };
      } catch (err) {
        return {
          saved: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }
  );

  ipcMain.handle('cql-tabs:load', (_e, connectionId: string, dir?: string) => {
    try {
      const filePath = getCqlTabsFilePath(connectionId, dir);
      if (!fs.existsSync(filePath)) return null;
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as {
        tabs?: SavedQueryTab[];
        activeTabId?: string;
      };
      if (!Array.isArray(raw.tabs) || raw.tabs.length === 0) return null;
      const tabs = raw.tabs
        .filter((t) => t && typeof t.cql === 'string')
        .map((t, i) => ({
          id: typeof t.id === 'string' && t.id ? t.id : `qtab-loaded-${i}`,
          title: typeof t.title === 'string' && t.title.trim() ? t.title : `Query ${i + 1}`,
          cql: t.cql,
        }));
      if (tabs.length === 0) return null;
      return { tabs, activeTabId: raw.activeTabId };
    } catch {
      return null;
    }
  });
}
