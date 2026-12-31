"use strict";
var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
require("reflect-metadata");
const path = require("path");
const electron = require("electron");
const cassandraDriver = require("cassandra-driver");
const dayjs = require("dayjs");
const fs = require("fs");
const crypto = require("crypto");
const os = require("os");
const typeorm = require("typeorm");
const SCHEMA_CACHE_TTL_MS = 5 * 60 * 1e3;
const METADATA_CONCURRENCY = 8;
const TYPE_CODE_MAP = {
  0: "custom",
  1: "ascii",
  2: "bigint",
  3: "blob",
  4: "boolean",
  5: "counter",
  6: "decimal",
  7: "double",
  8: "float",
  9: "int",
  10: "text",
  11: "timestamp",
  12: "uuid",
  13: "varchar",
  14: "varint",
  15: "timeuuid",
  16: "inet",
  17: "date",
  18: "time",
  19: "smallint",
  20: "tinyint",
  32: "list",
  33: "map",
  34: "set",
  48: "udt",
  49: "tuple"
};
const SYSTEM_KEYSPACES = /* @__PURE__ */ new Set([
  "system",
  "system_auth",
  "system_distributed",
  "system_schema",
  "system_traces",
  "system_views",
  "system_virtual_schema"
]);
function getTypeName(code) {
  return TYPE_CODE_MAP[code] || `type(${code})`;
}
function computeConfigSignature(config) {
  var _a;
  return JSON.stringify({
    hosts: config.hosts.trim(),
    port: Number(config.port) || 9042,
    datacenter: config.datacenter.trim(),
    username: ((_a = config.username) == null ? void 0 : _a.trim()) || "",
    password: config.password || "",
    ssl: Boolean(config.ssl)
  });
}
function serializeValue(val) {
  if (val === null || val === void 0) return null;
  if (typeof val === "number" || typeof val === "boolean" || typeof val === "string") {
    return val;
  }
  if (val instanceof Date) {
    return dayjs(val).format("YYYY-MM-DD HH:mm:ss.SSS");
  }
  if (Buffer.isBuffer(val)) {
    return `0x${val.toString("hex")}`;
  }
  if (val instanceof Set) {
    return JSON.stringify(Array.from(val).map(serializeValue));
  }
  if (val instanceof Map) {
    const obj = {};
    val.forEach((v, k) => {
      obj[String(k)] = serializeValue(v);
    });
    return JSON.stringify(obj);
  }
  if (Array.isArray(val)) {
    return JSON.stringify(val.map(serializeValue));
  }
  if (val instanceof cassandraDriver.types.Long || val instanceof cassandraDriver.types.Integer || val instanceof cassandraDriver.types.BigDecimal) {
    const str = val.toString();
    const num = Number(str);
    return Number.isSafeInteger(num) || str.includes(".") && Number.isFinite(num) ? num : str;
  }
  if (val instanceof cassandraDriver.types.Uuid || val instanceof cassandraDriver.types.TimeUuid || val instanceof cassandraDriver.types.InetAddress || val instanceof cassandraDriver.types.LocalDate || val instanceof cassandraDriver.types.LocalTime) {
    return val.toString();
  }
  if (typeof val === "object") {
    try {
      return JSON.stringify(val);
    } catch {
      return String(val);
    }
  }
  return String(val);
}
function splitCqlStatements(raw) {
  const withoutBlockComments = raw.replace(/\/\*[\s\S]*?\*\//g, "");
  const withoutLineComments = withoutBlockComments.split("\n").filter((line) => !line.trim().startsWith("--")).join("\n");
  const statements = [];
  let current = "";
  let inSingleQuote = false;
  for (let i = 0; i < withoutLineComments.length; i += 1) {
    const ch = withoutLineComments[i];
    if (ch === "'" && withoutLineComments[i - 1] !== "\\") {
      inSingleQuote = !inSingleQuote;
    }
    if (ch === ";" && !inSingleQuote) {
      const trimmed = current.trim();
      if (trimmed.length > 0) statements.push(trimmed);
      current = "";
    } else {
      current += ch;
    }
  }
  const tail = current.trim();
  if (tail.length > 0) statements.push(tail);
  return statements;
}
function buildClientOptions(config) {
  const contactPoints = config.hosts.split(",").map((h) => h.trim()).filter(Boolean);
  if (contactPoints.length === 0) {
    throw new Error("At least one host / contact point is required");
  }
  const timeoutMs = config.connectTimeout ?? 8e3;
  const options = {
    contactPoints,
    localDataCenter: config.datacenter.trim() || "datacenter1",
    protocolOptions: {
      port: Number(config.port) || 9042
    },
    socketOptions: {
      connectTimeout: timeoutMs,
      readTimeout: Math.max(timeoutMs * 2, 15e3),
      keepAlive: true
    },
    queryOptions: {
      fetchSize: 5e3
    }
  };
  if (config.username && config.username.trim().length > 0) {
    options.authProvider = new cassandraDriver.auth.PlainTextAuthProvider(
      config.username.trim(),
      config.password ?? ""
    );
  }
  if (config.ssl) {
    options.sslOptions = {
      rejectUnauthorized: false
    };
  }
  return options;
}
async function mapWithConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await fn(items[index]);
    }
  }
  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => worker()
  );
  await Promise.all(workers);
  return results;
}
class CassandraManager {
  static async buildOverview(client, config, latencyMs) {
    var _a;
    let clusterName = config.name;
    try {
      const localRes = await client.execute("SELECT cluster_name FROM system.local");
      const name = (_a = localRes.first()) == null ? void 0 : _a.get("cluster_name");
      if (name) clusterName = String(name);
    } catch {
    }
    const hosts = client.hosts.values().map((host) => ({
      address: host.address,
      datacenter: host.datacenter || config.datacenter,
      rack: host.rack || "-",
      cassandraVersion: host.cassandraVersion || "-",
      isUp: host.isUp()
    }));
    return {
      connectionId: config.id,
      clusterName,
      datacenter: config.datacenter,
      keyspaceCount: Object.keys(client.metadata.keyspaces || {}).length,
      hostCount: hosts.length,
      hosts,
      connectedAt: Date.now(),
      latencyMs
    };
  }
  static async testConnection(input) {
    const start = Date.now();
    let tempClient = null;
    try {
      tempClient = new cassandraDriver.Client(buildClientOptions(input));
      await tempClient.connect();
      const latencyMs = Date.now() - start;
      const connectedHost = tempClient.getState().getConnectedHosts()[0];
      return {
        ok: true,
        latencyMs,
        clusterName: (connectedHost == null ? void 0 : connectedHost.datacenter) ? `${connectedHost.datacenter} Cluster` : "Cassandra Cluster",
        keyspaceCount: Object.keys(tempClient.metadata.keyspaces || {}).length,
        hostCount: tempClient.hosts.length
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      };
    } finally {
      if (tempClient) {
        await tempClient.shutdown().catch(() => {
        });
      }
    }
  }
  static async connect(config) {
    const signature = computeConfigSignature(config);
    const existing = this.sessions.get(config.id);
    if (existing && existing.signature === signature) {
      const check = await this.ping(config.id);
      if (check.ok) {
        existing.lastUsedAt = Date.now();
        existing.overview = {
          ...existing.overview,
          latencyMs: check.latencyMs ?? existing.overview.latencyMs
        };
        return existing.overview;
      }
      await this.disconnect(config.id);
    } else if (existing) {
      await this.disconnect(config.id);
    }
    const inflight = this.inflightConnects.get(config.id);
    if (inflight) {
      return inflight;
    }
    const connectTask = (async () => {
      const start = Date.now();
      const client = new cassandraDriver.Client(buildClientOptions(config));
      await client.connect();
      const latencyMs = Date.now() - start;
      const overview = await this.buildOverview(client, config, latencyMs);
      this.sessions.set(config.id, {
        id: config.id,
        client,
        signature,
        overview,
        schemaCache: null,
        schemaCachedAt: 0,
        lastUsedAt: Date.now()
      });
      return overview;
    })();
    this.inflightConnects.set(config.id, connectTask);
    try {
      return await connectTask;
    } finally {
      this.inflightConnects.delete(config.id);
    }
  }
  static async ping(connectionId) {
    const session = this.sessions.get(connectionId);
    if (!session) return { ok: false };
    const start = Date.now();
    try {
      await session.client.execute("SELECT now() FROM system.local");
      session.lastUsedAt = Date.now();
      return { ok: true, latencyMs: Date.now() - start };
    } catch {
      return { ok: false };
    }
  }
  static async disconnect(connectionId) {
    const session = this.sessions.get(connectionId);
    if (!session) return true;
    this.sessions.delete(connectionId);
    await session.client.shutdown().catch(() => {
    });
    return true;
  }
  static async disconnectAll() {
    const ids = Array.from(this.sessions.keys());
    await Promise.all(ids.map((id) => this.disconnect(id)));
  }
  static invalidateSchemaCache(connectionId) {
    const session = this.sessions.get(connectionId);
    if (session) {
      session.schemaCache = null;
      session.schemaCachedAt = 0;
    }
  }
  static requireSession(connectionId) {
    const session = this.sessions.get(connectionId);
    if (!session) {
      throw new Error("Not connected to Cassandra cluster");
    }
    session.lastUsedAt = Date.now();
    return session;
  }
  static async getSchemaTree(connectionId, forceRefresh = false) {
    const session = this.requireSession(connectionId);
    const cacheFresh = session.schemaCache && Date.now() - session.schemaCachedAt < SCHEMA_CACHE_TTL_MS;
    if (!forceRefresh && cacheFresh && session.schemaCache) {
      return session.schemaCache;
    }
    const { client } = session;
    const keyspaceNames = Object.keys(client.metadata.keyspaces || {}).sort((a, b) => {
      const aSys = SYSTEM_KEYSPACES.has(a) ? 1 : 0;
      const bSys = SYSTEM_KEYSPACES.has(b) ? 1 : 0;
      return aSys !== bSys ? aSys - bSys : a.localeCompare(b);
    });
    const result = await mapWithConcurrency(
      keyspaceNames,
      METADATA_CONCURRENCY,
      async (ks) => {
        try {
          const res = await client.execute(
            "SELECT table_name FROM system_schema.tables WHERE keyspace_name = ?",
            [ks],
            { prepare: true }
          );
          const tableNames = res.rows.map((r) => String(r.get("table_name"))).sort((a, b) => a.localeCompare(b));
          const tables = await mapWithConcurrency(
            tableNames,
            METADATA_CONCURRENCY,
            async (tableName) => {
              try {
                const tableMeta = await client.metadata.getTable(ks, tableName);
                const pkSet = new Set(
                  ((tableMeta == null ? void 0 : tableMeta.partitionKeys) || []).map((c) => c.name)
                );
                const ckSet = new Set(
                  ((tableMeta == null ? void 0 : tableMeta.clusteringKeys) || []).map((c) => c.name)
                );
                const columns = ((tableMeta == null ? void 0 : tableMeta.columns) || []).map((col) => ({
                  name: col.name,
                  typeCode: col.type.code,
                  typeName: getTypeName(col.type.code),
                  isPartitionKey: pkSet.has(col.name),
                  isClusteringKey: ckSet.has(col.name)
                }));
                columns.sort((a, b) => {
                  const rank = (c) => c.isPartitionKey ? 0 : c.isClusteringKey ? 1 : 2;
                  const diff = rank(a) - rank(b);
                  return diff !== 0 ? diff : a.name.localeCompare(b.name);
                });
                return { name: tableName, keyspace: ks, columns };
              } catch {
                return { name: tableName, keyspace: ks, columns: [] };
              }
            }
          );
          return { name: ks, tables, isSystem: SYSTEM_KEYSPACES.has(ks) };
        } catch {
          return { name: ks, tables: [], isSystem: SYSTEM_KEYSPACES.has(ks) };
        }
      }
    );
    session.schemaCache = result;
    session.schemaCachedAt = Date.now();
    return result;
  }
  static async executeCql(connectionId, rawCql) {
    var _a, _b, _c, _d;
    const session = this.requireSession(connectionId);
    const statements = splitCqlStatements(rawCql);
    if (statements.length === 0) {
      throw new Error("CQL query is empty");
    }
    const start = Date.now();
    let lastResult = null;
    let lastStatement = "";
    const warnings = [];
    for (const stmt of statements) {
      lastResult = await session.client.execute(stmt);
      lastStatement = stmt;
      if ((_b = (_a = lastResult.info) == null ? void 0 : _a.warnings) == null ? void 0 : _b.length) {
        warnings.push(...lastResult.info.warnings);
      }
    }
    const durationMs = Date.now() - start;
    const isSelect = /^\s*(select|list)\b/i.test(lastStatement);
    const isDdl = /^\s*(create|alter|drop)\b/i.test(lastStatement);
    if (isDdl) {
      this.invalidateSchemaCache(connectionId);
    }
    if (isSelect && lastResult) {
      const columns = (lastResult.columns || []).map((c) => c.name);
      const rows = (lastResult.rows || []).map((row) => {
        const record = {};
        const keys = columns.length > 0 ? columns : row.keys();
        for (const key of keys) {
          record[key] = serializeValue(row.get(key));
        }
        return record;
      });
      const resolvedCols = columns.length > 0 ? columns : rows.length > 0 ? Object.keys(rows[0]) : [];
      return {
        query: lastStatement,
        isSelect: true,
        columns: resolvedCols,
        rows,
        rowCount: rows.length,
        durationMs,
        executedAt: Date.now(),
        queriedHost: (_c = lastResult.info) == null ? void 0 : _c.queriedHost,
        warnings: warnings.length > 0 ? warnings : void 0,
        statementCount: statements.length
      };
    }
    return {
      query: lastStatement,
      isSelect: false,
      columns: [],
      rows: [],
      rowCount: 0,
      durationMs,
      executedAt: Date.now(),
      queriedHost: (_d = lastResult == null ? void 0 : lastResult.info) == null ? void 0 : _d.queriedHost,
      warnings: warnings.length > 0 ? warnings : void 0,
      statementCount: statements.length,
      message: `${statements.length} statement(s) executed successfully`
    };
  }
}
__publicField(CassandraManager, "sessions", /* @__PURE__ */ new Map());
__publicField(CassandraManager, "inflightConnects", /* @__PURE__ */ new Map());
const ConnectionSchema = new typeorm.EntitySchema({
  name: "Connection",
  tableName: "connections",
  columns: {
    id: {
      type: String,
      primary: true
    },
    name: {
      type: String,
      length: 255,
      nullable: false
    },
    hosts: {
      type: "text",
      nullable: false
    },
    port: {
      type: "integer",
      default: 9042
    },
    datacenter: {
      type: String,
      length: 255,
      default: "datacenter1"
    },
    username: {
      type: String,
      length: 255,
      nullable: true
    },
    password: {
      type: String,
      length: 512,
      nullable: true
    },
    ssl: {
      type: "boolean",
      default: false
    },
    connectTimeout: {
      type: "integer",
      default: 8e3
    },
    colorTag: {
      type: String,
      length: 32,
      nullable: true
    },
    isFavorite: {
      type: "boolean",
      default: false
    },
    lastConnectedAt: {
      type: "bigint",
      nullable: true
    },
    createdAt: {
      type: "bigint",
      nullable: false
    },
    updatedAt: {
      type: "bigint",
      nullable: false
    }
  },
  indices: [
    { name: "idx_connections_updated_at", columns: ["updatedAt"] },
    { name: "idx_connections_favorite", columns: ["isFavorite"] }
  ]
});
const AppSettingSchema = new typeorm.EntitySchema({
  name: "AppSetting",
  tableName: "app_settings",
  columns: {
    key: {
      type: String,
      primary: true,
      length: 128
    },
    value: {
      type: "text",
      nullable: false
    },
    updatedAt: {
      type: "bigint",
      nullable: false
    }
  }
});
const QueryHistorySchema = new typeorm.EntitySchema({
  name: "QueryHistory",
  tableName: "query_history",
  columns: {
    id: {
      type: String,
      primary: true
    },
    connectionId: {
      type: String,
      length: 64,
      nullable: false
    },
    connectionName: {
      type: String,
      length: 255,
      nullable: false
    },
    cql: {
      type: "text",
      nullable: false
    },
    durationMs: {
      type: "integer",
      default: 0
    },
    rowCount: {
      type: "integer",
      default: 0
    },
    status: {
      type: String,
      length: 16,
      default: "success"
    },
    errorMessage: {
      type: "text",
      nullable: true
    },
    executedAt: {
      type: "bigint",
      nullable: false
    }
  },
  indices: [
    { name: "idx_history_executed_at", columns: ["executedAt"] },
    { name: "idx_history_connection_id", columns: ["connectionId"] }
  ]
});
const ALL_ENTITY_SCHEMAS = [
  ConnectionSchema,
  AppSettingSchema,
  QueryHistorySchema
];
const MAX_HISTORY_ITEMS = 200;
const DEFAULT_SETTINGS = {
  themeMode: "light",
  locale: "zh-CN",
  brandPresetId: "teal",
  defaultPageSize: 50,
  editorFontSize: 14
};
function resolveDatabasePath() {
  var _a;
  const dir = ((_a = electron.app) == null ? void 0 : _a.isReady()) ? path.join(electron.app.getPath("userData"), "storage") : path.join(os.homedir(), ".labrador-cassandra");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return path.join(dir, "labrador.sqlite");
}
function toConnectionConfig(record) {
  return {
    id: record.id,
    name: record.name,
    hosts: record.hosts,
    port: Number(record.port) || 9042,
    datacenter: record.datacenter,
    username: record.username || void 0,
    password: record.password || void 0,
    ssl: Boolean(record.ssl),
    connectTimeout: Number(record.connectTimeout) || 8e3,
    colorTag: record.colorTag || void 0,
    isFavorite: Boolean(record.isFavorite),
    lastConnectedAt: record.lastConnectedAt ? Number(record.lastConnectedAt) : null,
    createdAt: Number(record.createdAt),
    updatedAt: Number(record.updatedAt)
  };
}
function toHistoryItem(record) {
  return {
    id: record.id,
    connectionId: record.connectionId,
    connectionName: record.connectionName,
    cql: record.cql,
    durationMs: Number(record.durationMs) || 0,
    rowCount: Number(record.rowCount) || 0,
    status: record.status,
    errorMessage: record.errorMessage || void 0,
    executedAt: Number(record.executedAt)
  };
}
class DatabaseService {
  static async init() {
    var _a;
    if ((_a = this.dataSource) == null ? void 0 : _a.isInitialized) {
      return this.dataSource;
    }
    if (this.initPromise) {
      return this.initPromise;
    }
    this.initPromise = (async () => {
      const dbPath = resolveDatabasePath();
      const ds = new typeorm.DataSource({
        type: "better-sqlite3",
        database: dbPath,
        entities: ALL_ENTITY_SCHEMAS,
        synchronize: true,
        logging: false
      });
      await ds.initialize();
      await ds.query("PRAGMA journal_mode = WAL;");
      await ds.query("PRAGMA synchronous = NORMAL;");
      await ds.query("PRAGMA foreign_keys = ON;");
      this.dataSource = ds;
      return ds;
    })();
    try {
      return await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }
  static async destroy() {
    var _a;
    if ((_a = this.dataSource) == null ? void 0 : _a.isInitialized) {
      await this.dataSource.destroy();
      this.dataSource = null;
    }
  }
  static async connRepo() {
    const ds = await this.init();
    return ds.getRepository(ConnectionSchema);
  }
  static async settingRepo() {
    const ds = await this.init();
    return ds.getRepository(AppSettingSchema);
  }
  static async historyRepo() {
    const ds = await this.init();
    return ds.getRepository(QueryHistorySchema);
  }
  // --- Connections CRUD ---
  static async listConnections() {
    const repo = await this.connRepo();
    const rows = await repo.find({
      order: { isFavorite: "DESC", lastConnectedAt: "DESC", updatedAt: "DESC" }
    });
    return rows.map(toConnectionConfig);
  }
  static async getConnection(id) {
    const repo = await this.connRepo();
    const row = await repo.findOneBy({ id });
    return row ? toConnectionConfig(row) : null;
  }
  static async saveConnection(input, id) {
    var _a;
    const repo = await this.connRepo();
    const now = Date.now();
    const existing = id ? await repo.findOneBy({ id }) : null;
    const record = {
      id: (existing == null ? void 0 : existing.id) || id || crypto.randomUUID(),
      name: input.name.trim(),
      hosts: input.hosts.trim(),
      port: Number(input.port) || 9042,
      datacenter: input.datacenter.trim() || "datacenter1",
      username: ((_a = input.username) == null ? void 0 : _a.trim()) || null,
      password: input.password ?? null,
      ssl: Boolean(input.ssl),
      connectTimeout: Number(input.connectTimeout) || 8e3,
      colorTag: input.colorTag || null,
      isFavorite: Boolean(input.isFavorite ?? (existing == null ? void 0 : existing.isFavorite) ?? false),
      lastConnectedAt: (existing == null ? void 0 : existing.lastConnectedAt) ?? null,
      createdAt: (existing == null ? void 0 : existing.createdAt) ?? now,
      updatedAt: now
    };
    const saved = await repo.save(record);
    return toConnectionConfig(saved);
  }
  static async markConnectionActive(id) {
    const repo = await this.connRepo();
    await repo.update({ id }, { lastConnectedAt: Date.now() });
  }
  static async deleteConnection(id) {
    const repo = await this.connRepo();
    const res = await repo.delete({ id });
    return (res.affected ?? 0) > 0;
  }
  // --- App Settings (Key-Value JSON rows) ---
  static async getSettings() {
    const repo = await this.settingRepo();
    const rows = await repo.find();
    const result = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      try {
        result[row.key] = JSON.parse(row.value);
      } catch {
      }
    }
    return result;
  }
  static async saveSettings(patch) {
    const ds = await this.init();
    const now = Date.now();
    await ds.transaction(async (manager) => {
      const repo = manager.getRepository(AppSettingSchema);
      const entries = Object.entries(patch).filter(([, v]) => v !== void 0);
      for (const [key, value] of entries) {
        await repo.save({
          key,
          value: JSON.stringify(value),
          updatedAt: now
        });
      }
    });
    return this.getSettings();
  }
  // --- Query History (auto-pruned inside transaction) ---
  static async listHistory(limit = MAX_HISTORY_ITEMS) {
    const repo = await this.historyRepo();
    const rows = await repo.find({
      order: { executedAt: "DESC" },
      take: limit
    });
    return rows.map(toHistoryItem);
  }
  static async addHistory(item) {
    const ds = await this.init();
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
        executedAt: item.executedAt || Date.now()
      });
      const stale = await repo.createQueryBuilder("h").select("h.id").orderBy("h.executedAt", "DESC").skip(MAX_HISTORY_ITEMS).take(500).getMany();
      if (stale.length > 0) {
        await repo.delete(stale.map((r) => r.id));
      }
    });
    return this.listHistory();
  }
  static async clearHistory() {
    const repo = await this.historyRepo();
    await repo.clear();
    return true;
  }
}
__publicField(DatabaseService, "dataSource", null);
__publicField(DatabaseService, "initPromise", null);
function registerIpcHandlers(getMainWindow) {
  electron.ipcMain.handle("connections:list", () => DatabaseService.listConnections());
  electron.ipcMain.handle(
    "connections:save",
    (_e, input, id) => DatabaseService.saveConnection(input, id)
  );
  electron.ipcMain.handle("connections:delete", async (_e, id) => {
    await CassandraManager.disconnect(id);
    return DatabaseService.deleteConnection(id);
  });
  electron.ipcMain.handle(
    "cassandra:test",
    (_e, input) => CassandraManager.testConnection(input)
  );
  electron.ipcMain.handle("cassandra:connect", async (_e, id) => {
    const config = await DatabaseService.getConnection(id);
    if (!config) {
      throw new Error("Connection configuration not found");
    }
    const overview = await CassandraManager.connect(config);
    await DatabaseService.markConnectionActive(id);
    return overview;
  });
  electron.ipcMain.handle(
    "cassandra:disconnect",
    (_e, id) => CassandraManager.disconnect(id)
  );
  electron.ipcMain.handle("cassandra:ping", (_e, id) => CassandraManager.ping(id));
  electron.ipcMain.handle(
    "cassandra:schema",
    (_e, id, forceRefresh = false) => CassandraManager.getSchemaTree(id, forceRefresh)
  );
  electron.ipcMain.handle(
    "cassandra:execute",
    (_e, id, cql) => CassandraManager.executeCql(id, cql)
  );
  electron.ipcMain.handle("settings:get", () => DatabaseService.getSettings());
  electron.ipcMain.handle(
    "settings:save",
    (_e, patch) => DatabaseService.saveSettings(patch)
  );
  electron.ipcMain.handle("history:list", () => DatabaseService.listHistory());
  electron.ipcMain.handle(
    "history:add",
    (_e, item) => DatabaseService.addHistory(item)
  );
  electron.ipcMain.handle("history:clear", () => DatabaseService.clearHistory());
  electron.ipcMain.handle("file:save-export", async (_e, req) => {
    const win = getMainWindow() ?? electron.BrowserWindow.getFocusedWindow();
    const filters = req.format === "xlsx" ? [{ name: "Excel Workbook (*.xlsx)", extensions: ["xlsx"] }] : [{ name: "CSV File (*.csv)", extensions: ["csv"] }];
    const result = win ? await electron.dialog.showSaveDialog(win, { defaultPath: req.defaultFilename, filters }) : await electron.dialog.showSaveDialog({ defaultPath: req.defaultFilename, filters });
    if (result.canceled || !result.filePath) {
      return { saved: false, canceled: true };
    }
    try {
      if (req.format === "xlsx" && req.contentBase64) {
        fs.writeFileSync(result.filePath, Buffer.from(req.contentBase64, "base64"));
      } else if (req.format === "csv" && typeof req.contentText === "string") {
        fs.writeFileSync(result.filePath, req.contentText, "utf-8");
      } else {
        return { saved: false, error: "Missing export content" };
      }
      return { saved: true, filePath: result.filePath };
    } catch (err) {
      return {
        saved: false,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  });
}
let mainWindow = null;
const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
function getAssetPath(...segments) {
  const base = electron.app.isPackaged ? path.join(process.resourcesPath, "assets") : path.join(__dirname, "../assets");
  return path.join(base, ...segments);
}
function createWindow() {
  mainWindow = new electron.BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    title: "Labrador Cassandra",
    backgroundColor: "#0f172a",
    icon: getAssetPath("icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  mainWindow.once("ready-to-show", () => {
    mainWindow == null ? void 0 : mainWindow.show();
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    electron.shell.openExternal(url);
    return { action: "deny" };
  });
  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  if (process.platform !== "darwin") {
    electron.Menu.setApplicationMenu(null);
  }
}
electron.app.whenReady().then(async () => {
  await DatabaseService.init();
  registerIpcHandlers(() => mainWindow);
  createWindow();
  electron.app.on("activate", () => {
    if (electron.BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});
electron.app.on("before-quit", async () => {
  await Promise.allSettled([
    CassandraManager.disconnectAll(),
    DatabaseService.destroy()
  ]);
});
electron.app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    electron.app.quit();
  }
});
