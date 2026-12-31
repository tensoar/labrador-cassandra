import fs from 'fs';
import { BrowserWindow, dialog, ipcMain } from 'electron';
import { CassandraManager } from '../cassandra/CassandraManager';
import { DatabaseService } from '../storage/DatabaseService';
import type {
  AppSettings,
  ConnectionInput,
  ExportSaveRequest,
  QueryHistoryItem,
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
  ipcMain.handle('cassandra:schema', (_e, id: string, forceRefresh = false) =>
    CassandraManager.getSchemaTree(id, forceRefresh)
  );
  ipcMain.handle('cassandra:execute', (_e, id: string, cql: string) =>
    CassandraManager.executeCql(id, cql)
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
}
