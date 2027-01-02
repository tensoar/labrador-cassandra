import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { app } from 'electron';
import { DataSource, Repository } from 'typeorm';
import type {
  AppSettings,
  ConnectionConfig,
  ConnectionInput,
  QueryHistoryItem,
} from '../../shared/types';
import {
  ALL_ENTITY_SCHEMAS,
  AppSettingSchema,
  ConnectionNodeSchema,
  ConnectionSchema,
  QueryHistorySchema,
  type AppSettingRecord,
  type ConnectionNodeRecord,
  type ConnectionRecord,
  type QueryHistoryRecord,
} from './entities';

const DEFAULT_MAX_HISTORY_PER_CONNECTION = 2000;

function sanitizeMaxHistory(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_MAX_HISTORY_PER_CONNECTION;
  return Math.min(20000, Math.max(50, Math.round(num)));
}

export const DEFAULT_SETTINGS: AppSettings = {
  themeMode: 'light',
  locale: 'zh-CN',
  brandPresetId: 'teal',
  defaultPageSize: 50,
  editorFontSize: 14,
  maxHistoryPerConnection: DEFAULT_MAX_HISTORY_PER_CONNECTION,
  loadSizeEstimatesOnConnect: true,
};

function resolveDatabasePath(): string {
  const dir = app?.isReady()
    ? path.join(app.getPath('userData'), 'storage')
    : path.join(os.homedir(), '.labrador-cassandra');

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return path.join(dir, 'labrador.sqlite');
}

function toConnectionConfig(
  record: ConnectionRecord,
  nodeRecords: ConnectionNodeRecord[] = []
): ConnectionConfig {
  const ordered = [...nodeRecords].sort((a, b) => a.sortOrder - b.sortOrder);
  return {
    id: record.id,
    name: record.name,
    nodes: ordered.map((n) => ({
      host: n.host,
      port: Number(n.port),
    })),
    datacenter: record.datacenter,
    username: record.username || undefined,
    password: record.password || undefined,
    ssl: Boolean(record.ssl),
    sslRejectUnauthorized: Boolean(record.sslRejectUnauthorized),
    sslCaPath: record.sslCaPath || undefined,
    sslCertPath: record.sslCertPath || undefined,
    sslKeyPath: record.sslKeyPath || undefined,
    sslKeyPassphrase: record.sslKeyPassphrase || undefined,
    connectTimeout: Number(record.connectTimeout) || 8000,
    colorTag: record.colorTag || undefined,
    isFavorite: Boolean(record.isFavorite),
    lastConnectedAt: record.lastConnectedAt ? Number(record.lastConnectedAt) : null,
    createdAt: Number(record.createdAt),
    updatedAt: Number(record.updatedAt),
  };
}

function toHistoryItem(record: QueryHistoryRecord): QueryHistoryItem {
  return {
    id: record.id,
    connectionId: record.connectionId,
    connectionName: record.connectionName,
    cql: record.cql,
    durationMs: Number(record.durationMs) || 0,
    rowCount: Number(record.rowCount) || 0,
    status: record.status,
    errorMessage: record.errorMessage || undefined,
    executedAt: Number(record.executedAt),
  };
}

/**
 * Singleton TypeORM + better-sqlite3 storage service.
 * Uses WAL journal mode, strict indexes, and transactional history pruning.
 */
export class DatabaseService {
  private static dataSource: DataSource | null = null;
  private static initPromise: Promise<DataSource> | null = null;

  static async init(): Promise<DataSource> {
    if (this.dataSource?.isInitialized) {
      return this.dataSource;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      const dbPath = resolveDatabasePath();
      const ds = new DataSource({
        type: 'better-sqlite3',
        database: dbPath,
        entities: ALL_ENTITY_SCHEMAS,
        synchronize: true,
        logging: false,
      });

      await ds.initialize();
      // Enable WAL for faster concurrent reads/writes and safer crash recovery
      await ds.query('PRAGMA journal_mode = WAL;');
      await ds.query('PRAGMA synchronous = NORMAL;');
      await ds.query('PRAGMA foreign_keys = ON;');

      this.dataSource = ds;
      return ds;
    })();

    try {
      return await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  static async destroy(): Promise<void> {
    if (this.dataSource?.isInitialized) {
      await this.dataSource.destroy();
      this.dataSource = null;
    }
  }

  private static async connRepo(): Promise<Repository<ConnectionRecord>> {
    const ds = await this.init();
    return ds.getRepository(ConnectionSchema);
  }

  private static async settingRepo(): Promise<Repository<AppSettingRecord>> {
    const ds = await this.init();
    return ds.getRepository(AppSettingSchema);
  }

  private static async historyRepo(): Promise<Repository<QueryHistoryRecord>> {
    const ds = await this.init();
    return ds.getRepository(QueryHistorySchema);
  }

  // --- Connections CRUD ---

  static async listConnections(): Promise<ConnectionConfig[]> {
    const repo = await this.connRepo();
    const rows = await repo.find({
      relations: ['nodes'],
      order: { isFavorite: 'DESC', lastConnectedAt: 'DESC', updatedAt: 'DESC' },
    });
    return rows.map((row) => toConnectionConfig(row, row.nodes || []));
  }

  static async getConnection(id: string): Promise<ConnectionConfig | null> {
    const repo = await this.connRepo();
    const row = await repo.findOne({
      where: { id },
      relations: ['nodes'],
    });
    return row ? toConnectionConfig(row, row.nodes || []) : null;
  }

  static async saveConnection(
    input: ConnectionInput,
    id?: string
  ): Promise<ConnectionConfig> {
    const ds = await this.init();
    const now = Date.now();

    const sanitizedNodes = (input.nodes || [])
      .map((n) => ({
        host: n.host.trim(),
        port: Math.min(65535, Math.max(1, Number(n.port))),
      }))
      .filter((n) => n.host.length > 0 && Number.isFinite(n.port));

    if (sanitizedNodes.length === 0) {
      throw new Error('At least one valid cluster node (host and port) is required');
    }

    return ds.transaction(async (manager) => {
      const connRepo = manager.getRepository(ConnectionSchema);
      const nodeRepo = manager.getRepository(ConnectionNodeSchema);
      const existing = id ? await connRepo.findOneBy({ id }) : null;
      const connId = existing?.id || id || crypto.randomUUID();

      const record: ConnectionRecord = {
        id: connId,
        name: input.name.trim(),
        datacenter: input.datacenter.trim() || 'datacenter1',
        username: input.username?.trim() || null,
        password: input.password ?? null,
        ssl: Boolean(input.ssl),
        sslRejectUnauthorized: Boolean(input.sslRejectUnauthorized),
        sslCaPath: input.sslCaPath?.trim() || null,
        sslCertPath: input.sslCertPath?.trim() || null,
        sslKeyPath: input.sslKeyPath?.trim() || null,
        sslKeyPassphrase: input.sslKeyPassphrase || null,
        connectTimeout: Number(input.connectTimeout) || 8000,
        colorTag: input.colorTag || null,
        isFavorite: Boolean(input.isFavorite ?? existing?.isFavorite ?? false),
        lastConnectedAt: existing?.lastConnectedAt ?? null,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      const saved = await connRepo.save(record);

      await nodeRepo.delete({ connectionId: connId });
      const nodeRecords: ConnectionNodeRecord[] = sanitizedNodes.map((n, idx) => ({
        id: crypto.randomUUID(),
        connectionId: connId,
        host: n.host,
        port: n.port,
        sortOrder: idx,
      }));
      await nodeRepo.insert(nodeRecords);

      return toConnectionConfig(saved, nodeRecords);
    });
  }

  static async markConnectionActive(id: string): Promise<void> {
    const repo = await this.connRepo();
    await repo.update({ id }, { lastConnectedAt: Date.now() });
  }

  static async deleteConnection(id: string): Promise<boolean> {
    const repo = await this.connRepo();
    const res = await repo.delete({ id });
    return (res.affected ?? 0) > 0;
  }

  // --- App Settings (Key-Value JSON rows) ---

  static async getSettings(): Promise<AppSettings> {
    const repo = await this.settingRepo();
    const rows = await repo.find();
    const result: Record<string, unknown> = { ...DEFAULT_SETTINGS };

    for (const row of rows) {
      try {
        result[row.key] = JSON.parse(row.value);
      } catch {
        // Ignore malformed setting entry
      }
    }

    return result as unknown as AppSettings;
  }

  static async saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    const ds = await this.init();
    const now = Date.now();

    await ds.transaction(async (manager) => {
      const repo = manager.getRepository(AppSettingSchema);
      const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
      for (const [key, value] of entries) {
        await repo.save({
          key,
          value: JSON.stringify(value),
          updatedAt: now,
        });
      }
    });

    return this.getSettings();
  }

  // --- Query History (auto-pruned per connection inside transaction) ---

  static async listHistory(limitPerConnection?: number): Promise<QueryHistoryItem[]> {
    const repo = await this.historyRepo();
    const settings = await this.getSettings();
    const maxPerConn = sanitizeMaxHistory(
      limitPerConnection ?? settings.maxHistoryPerConnection
    );

    const rows = await repo.find({
      order: { executedAt: 'DESC' },
    });

    const perConnCount = new Map<string, number>();
    const kept: QueryHistoryRecord[] = [];
    for (const row of rows) {
      const count = perConnCount.get(row.connectionId) ?? 0;
      if (count >= maxPerConn) continue;
      perConnCount.set(row.connectionId, count + 1);
      kept.push(row);
    }
    return kept.map(toHistoryItem);
  }

  static async addHistory(item: Omit<QueryHistoryItem, 'id'>): Promise<QueryHistoryItem[]> {
    const ds = await this.init();
    const settings = await this.getSettings();
    const maxPerConn = sanitizeMaxHistory(settings.maxHistoryPerConnection);

    await ds.transaction(async (manager) => {
      const repo = manager.getRepository(QueryHistorySchema);
      await repo.insert({
        id: crypto.randomUUID(),
        connectionId: item.connectionId,
        connectionName: item.connectionName,
        cql: item.cql,
        durationMs: Math.max(0, Math.round(item.durationMs)),
        rowCount: Math.max(0, Math.round(item.rowCount)),
        status: item.status,
        errorMessage: item.errorMessage ?? null,
        executedAt: item.executedAt || Date.now(),
      });

      // Prune rows beyond maxPerConn for this connection only
      const stale = await repo
        .createQueryBuilder('h')
        .select('h.id')
        .where('h.connectionId = :connectionId', { connectionId: item.connectionId })
        .orderBy('h.executedAt', 'DESC')
        .skip(maxPerConn)
        .take(5000)
        .getMany();

      if (stale.length > 0) {
        await repo.delete(stale.map((r) => r.id));
      }
    });

    return this.listHistory(maxPerConn);
  }

  static async clearHistory(): Promise<boolean> {
    const repo = await this.historyRepo();
    await repo.clear();
    return true;
  }
}
