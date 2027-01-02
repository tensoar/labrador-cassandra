"use strict";
var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
require("reflect-metadata");
const path = require("path");
const electron = require("electron");
const fs = require("fs");
const crypto = require("crypto");
const os = require("os");
const typeorm = require("typeorm");
const cassandraDriver = require("cassandra-driver");
const dayjs = require("dayjs");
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
    sslRejectUnauthorized: {
      type: "boolean",
      default: false
    },
    sslCaPath: {
      type: "text",
      nullable: true
    },
    sslCertPath: {
      type: "text",
      nullable: true
    },
    sslKeyPath: {
      type: "text",
      nullable: true
    },
    sslKeyPassphrase: {
      type: String,
      length: 512,
      nullable: true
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
  relations: {
    nodes: {
      type: "one-to-many",
      target: "ConnectionNode",
      inverseSide: "connection",
      cascade: ["insert", "update", "remove"]
    }
  },
  indices: [
    { name: "idx_connections_updated_at", columns: ["updatedAt"] },
    { name: "idx_connections_favorite", columns: ["isFavorite"] }
  ]
});
const ConnectionNodeSchema = new typeorm.EntitySchema({
  name: "ConnectionNode",
  tableName: "connection_nodes",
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
    host: {
      type: String,
      length: 255,
      nullable: false
    },
    port: {
      type: "integer",
      nullable: false
    },
    sortOrder: {
      type: "integer",
      default: 0
    }
  },
  relations: {
    connection: {
      type: "many-to-one",
      target: "Connection",
      inverseSide: "nodes",
      joinColumn: { name: "connectionId", referencedColumnName: "id" },
      onDelete: "CASCADE"
    }
  },
  indices: [
    { name: "idx_connection_nodes_conn_id", columns: ["connectionId"] }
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
  ConnectionNodeSchema,
  AppSettingSchema,
  QueryHistorySchema
];
const DEFAULT_MAX_HISTORY_PER_CONNECTION = 2e3;
function sanitizeMaxHistory(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_MAX_HISTORY_PER_CONNECTION;
  return Math.min(2e4, Math.max(50, Math.round(num)));
}
const DEFAULT_SETTINGS = {
  themeMode: "light",
  locale: "zh-CN",
  brandPresetId: "teal",
  defaultPageSize: 50,
  editorFontSize: 14,
  maxHistoryPerConnection: DEFAULT_MAX_HISTORY_PER_CONNECTION,
  loadSizeEstimatesOnConnect: true
};
function resolveDatabasePath() {
  var _a;
  const dir = ((_a = electron.app) == null ? void 0 : _a.isReady()) ? path.join(electron.app.getPath("userData"), "storage") : path.join(os.homedir(), ".labrador-cassandra");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return path.join(dir, "labrador.sqlite");
}
function toConnectionConfig(record, nodeRecords = []) {
  const ordered = [...nodeRecords].sort((a, b) => a.sortOrder - b.sortOrder);
  return {
    id: record.id,
    name: record.name,
    nodes: ordered.map((n) => ({
      host: n.host,
      port: Number(n.port)
    })),
    datacenter: record.datacenter,
    username: record.username || void 0,
    password: record.password || void 0,
    ssl: Boolean(record.ssl),
    sslRejectUnauthorized: Boolean(record.sslRejectUnauthorized),
    sslCaPath: record.sslCaPath || void 0,
    sslCertPath: record.sslCertPath || void 0,
    sslKeyPath: record.sslKeyPath || void 0,
    sslKeyPassphrase: record.sslKeyPassphrase || void 0,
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
      relations: ["nodes"],
      order: { isFavorite: "DESC", lastConnectedAt: "DESC", updatedAt: "DESC" }
    });
    return rows.map((row) => toConnectionConfig(row, row.nodes || []));
  }
  static async getConnection(id) {
    const repo = await this.connRepo();
    const row = await repo.findOne({
      where: { id },
      relations: ["nodes"]
    });
    return row ? toConnectionConfig(row, row.nodes || []) : null;
  }
  static async saveConnection(input, id) {
    const ds = await this.init();
    const now = Date.now();
    const sanitizedNodes = (input.nodes || []).map((n) => ({
      host: n.host.trim(),
      port: Math.min(65535, Math.max(1, Number(n.port)))
    })).filter((n) => n.host.length > 0 && Number.isFinite(n.port));
    if (sanitizedNodes.length === 0) {
      throw new Error("At least one valid cluster node (host and port) is required");
    }
    return ds.transaction(async (manager) => {
      var _a, _b, _c, _d;
      const connRepo = manager.getRepository(ConnectionSchema);
      const nodeRepo = manager.getRepository(ConnectionNodeSchema);
      const existing = id ? await connRepo.findOneBy({ id }) : null;
      const connId = (existing == null ? void 0 : existing.id) || id || crypto.randomUUID();
      const record = {
        id: connId,
        name: input.name.trim(),
        datacenter: input.datacenter.trim() || "datacenter1",
        username: ((_a = input.username) == null ? void 0 : _a.trim()) || null,
        password: input.password ?? null,
        ssl: Boolean(input.ssl),
        sslRejectUnauthorized: Boolean(input.sslRejectUnauthorized),
        sslCaPath: ((_b = input.sslCaPath) == null ? void 0 : _b.trim()) || null,
        sslCertPath: ((_c = input.sslCertPath) == null ? void 0 : _c.trim()) || null,
        sslKeyPath: ((_d = input.sslKeyPath) == null ? void 0 : _d.trim()) || null,
        sslKeyPassphrase: input.sslKeyPassphrase || null,
        connectTimeout: Number(input.connectTimeout) || 8e3,
        colorTag: input.colorTag || null,
        isFavorite: Boolean(input.isFavorite ?? (existing == null ? void 0 : existing.isFavorite) ?? false),
        lastConnectedAt: (existing == null ? void 0 : existing.lastConnectedAt) ?? null,
        createdAt: (existing == null ? void 0 : existing.createdAt) ?? now,
        updatedAt: now
      };
      const saved = await connRepo.save(record);
      await nodeRepo.delete({ connectionId: connId });
      const nodeRecords = sanitizedNodes.map((n, idx) => ({
        id: crypto.randomUUID(),
        connectionId: connId,
        host: n.host,
        port: n.port,
        sortOrder: idx
      }));
      await nodeRepo.insert(nodeRecords);
      return toConnectionConfig(saved, nodeRecords);
    });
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
  // --- Query History (auto-pruned per connection inside transaction) ---
  static async listHistory(limitPerConnection) {
    const repo = await this.historyRepo();
    const settings = await this.getSettings();
    const maxPerConn = sanitizeMaxHistory(
      limitPerConnection ?? settings.maxHistoryPerConnection
    );
    const rows = await repo.find({
      order: { executedAt: "DESC" }
    });
    const perConnCount = /* @__PURE__ */ new Map();
    const kept = [];
    for (const row of rows) {
      const count = perConnCount.get(row.connectionId) ?? 0;
      if (count >= maxPerConn) continue;
      perConnCount.set(row.connectionId, count + 1);
      kept.push(row);
    }
    return kept.map(toHistoryItem);
  }
  static async addHistory(item) {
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
        executedAt: item.executedAt || Date.now()
      });
      const stale = await repo.createQueryBuilder("h").select("h.id").where("h.connectionId = :connectionId", { connectionId: item.connectionId }).orderBy("h.executedAt", "DESC").skip(maxPerConn).take(5e3).getMany();
      if (stale.length > 0) {
        await repo.delete(stale.map((r) => r.id));
      }
    });
    return this.listHistory(maxPerConn);
  }
  static async clearHistory() {
    const repo = await this.historyRepo();
    await repo.clear();
    return true;
  }
}
__publicField(DatabaseService, "dataSource", null);
__publicField(DatabaseService, "initPromise", null);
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
  var _a, _b, _c, _d;
  return JSON.stringify({
    nodes: (config.nodes || []).map((n) => ({
      host: n.host.trim(),
      port: Number(n.port)
    })),
    datacenter: config.datacenter.trim(),
    username: ((_a = config.username) == null ? void 0 : _a.trim()) || "",
    password: config.password || "",
    ssl: Boolean(config.ssl),
    sslRejectUnauthorized: Boolean(config.sslRejectUnauthorized),
    sslCaPath: ((_b = config.sslCaPath) == null ? void 0 : _b.trim()) || "",
    sslCertPath: ((_c = config.sslCertPath) == null ? void 0 : _c.trim()) || "",
    sslKeyPath: ((_d = config.sslKeyPath) == null ? void 0 : _d.trim()) || "",
    sslKeyPassphrase: config.sslKeyPassphrase || ""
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
  var _a, _b, _c;
  const contactPoints = (config.nodes || []).map((n) => {
    const host = n.host.trim();
    const port = Number(n.port);
    if (!host || !Number.isFinite(port)) return "";
    return `${host}:${port}`;
  }).filter(Boolean);
  if (contactPoints.length === 0) {
    throw new Error("At least one valid cluster node (host:port) is required");
  }
  const timeoutMs = config.connectTimeout ?? 8e3;
  const options = {
    contactPoints,
    localDataCenter: config.datacenter.trim() || "datacenter1",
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
    const readCertFile = (filePath, label) => {
      if (!fs.existsSync(filePath)) {
        throw new Error(`${label} file not found: ${filePath}`);
      }
      try {
        return fs.readFileSync(filePath);
      } catch (err) {
        throw new Error(
          `Failed to read ${label} file (${filePath}): ${err instanceof Error ? err.message : String(err)}`
        );
      }
    };
    const caPath = (_a = config.sslCaPath) == null ? void 0 : _a.trim();
    const certPath = (_b = config.sslCertPath) == null ? void 0 : _b.trim();
    const keyPath = (_c = config.sslKeyPath) == null ? void 0 : _c.trim();
    if (certPath && !keyPath || !certPath && keyPath) {
      throw new Error(
        "Both client certificate and client private key are required for mutual TLS (mTLS)"
      );
    }
    const sslOptions = {
      rejectUnauthorized: Boolean(config.sslRejectUnauthorized)
    };
    if (caPath) {
      sslOptions.ca = readCertFile(caPath, "CA certificate");
    }
    if (certPath) {
      sslOptions.cert = readCertFile(certPath, "Client certificate");
    }
    if (keyPath) {
      sslOptions.key = readCertFile(keyPath, "Client private key");
    }
    if (config.sslKeyPassphrase) {
      sslOptions.passphrase = config.sslKeyPassphrase;
    }
    options.sslOptions = sslOptions;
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
    let clusterName = config.name;
    let cqlVersion;
    let nativeProtocolVersion;
    let partitioner;
    let localSchemaVersion;
    let localHostId;
    let localTokenCount = 0;
    try {
      const localRes = await client.execute(
        "SELECT cluster_name, cql_version, native_protocol_version, partitioner, schema_version, host_id, tokens FROM system.local"
      );
      const row = localRes.first();
      if (row) {
        if (row.get("cluster_name")) clusterName = String(row.get("cluster_name"));
        if (row.get("cql_version")) cqlVersion = String(row.get("cql_version"));
        if (row.get("native_protocol_version") !== null && row.get("native_protocol_version") !== void 0) {
          nativeProtocolVersion = `v${String(row.get("native_protocol_version"))}`;
        }
        if (row.get("partitioner")) {
          const rawPart = String(row.get("partitioner"));
          partitioner = rawPart.split(".").pop() || rawPart;
        }
        if (row.get("schema_version")) {
          localSchemaVersion = String(row.get("schema_version"));
        }
        if (row.get("host_id")) {
          localHostId = String(row.get("host_id"));
        }
        const tokens = row.get("tokens");
        if (Array.isArray(tokens)) {
          localTokenCount = tokens.length;
        } else if (tokens && typeof tokens.size === "number") {
          localTokenCount = tokens.size;
        }
      }
    } catch {
    }
    const peerByHostId = /* @__PURE__ */ new Map();
    const peerByAddr = /* @__PURE__ */ new Map();
    const readPeers = async (query) => {
      const res = await client.execute(query);
      for (const r of res.rows) {
        const hostId = r.get("host_id") ? String(r.get("host_id")) : void 0;
        const schemaVer = r.get("schema_version") ? String(r.get("schema_version")) : void 0;
        const tokens = r.get("tokens");
        const tokenCount = Array.isArray(tokens) ? tokens.length : tokens && typeof tokens.size === "number" ? tokens.size : void 0;
        if (hostId) {
          peerByHostId.set(hostId, { schemaVersion: schemaVer, tokenCount });
        }
        const peerAddr = r.get("peer") ? String(r.get("peer")) : void 0;
        if (peerAddr) {
          peerByAddr.set(peerAddr, { hostId, schemaVersion: schemaVer, tokenCount });
        }
      }
    };
    try {
      await readPeers(
        "SELECT peer, host_id, schema_version, tokens FROM system.peers_v2"
      );
    } catch {
      try {
        await readPeers(
          "SELECT peer, host_id, schema_version, tokens FROM system.peers"
        );
      } catch {
      }
    }
    const connectedHost = client.getState().getConnectedHosts()[0];
    const coordinatorAddress = connectedHost == null ? void 0 : connectedHost.address;
    let schemaConsistent = true;
    const hosts = client.hosts.values().map((host) => {
      const ipOnly = host.address.split(":")[0];
      const hostId = host.hostId ? String(host.hostId) : void 0;
      const isLocalMatch = localHostId && hostId === localHostId || coordinatorAddress && host.address === coordinatorAddress;
      const peerInfo = (hostId ? peerByHostId.get(hostId) : void 0) || peerByAddr.get(ipOnly) || peerByAddr.get(host.address);
      const schemaVersion = isLocalMatch ? localSchemaVersion : peerInfo == null ? void 0 : peerInfo.schemaVersion;
      const tokenCount = isLocalMatch ? localTokenCount : peerInfo == null ? void 0 : peerInfo.tokenCount;
      const schemaMismatch = Boolean(
        localSchemaVersion && schemaVersion && schemaVersion !== localSchemaVersion
      );
      if (schemaMismatch) schemaConsistent = false;
      return {
        address: host.address,
        datacenter: host.datacenter || config.datacenter,
        rack: host.rack || "-",
        cassandraVersion: host.cassandraVersion || "-",
        isUp: host.isUp(),
        hostId: hostId || (peerInfo == null ? void 0 : peerInfo.hostId),
        schemaVersion,
        tokenCount,
        schemaMismatch
      };
    });
    const ksNames = Object.keys(client.metadata.keyspaces || {});
    let userKeyspaceCount = 0;
    let systemKeyspaceCount = 0;
    const replicationRisks = [];
    for (const ksName of ksNames) {
      if (SYSTEM_KEYSPACES.has(ksName)) {
        systemKeyspaceCount += 1;
        continue;
      }
      userKeyspaceCount += 1;
      const ksMeta = client.metadata.keyspaces[ksName];
      const stratRaw = String((ksMeta == null ? void 0 : ksMeta.strategy) || "");
      const stratShort = stratRaw.split(".").pop() || stratRaw || "Unknown";
      const opts = (ksMeta == null ? void 0 : ksMeta.strategyOptions) || {};
      if (stratShort === "SimpleStrategy") {
        const rf = String(opts.replication_factor ?? "?");
        replicationRisks.push({
          keyspace: ksName,
          strategy: stratShort,
          detail: `RF=${rf}`,
          level: rf === "1" ? "warning" : "info"
        });
      } else if (stratShort === "NetworkTopologyStrategy") {
        const lowRfDcs = Object.entries(opts).filter(([k, v]) => k !== "class" && String(v) === "1").map(([k]) => `${k}=1`);
        if (lowRfDcs.length > 0) {
          replicationRisks.push({
            keyspace: ksName,
            strategy: stratShort,
            detail: lowRfDcs.join(", "),
            level: "warning"
          });
        }
      }
    }
    const safeCount = async (query) => {
      try {
        const r = await client.execute(query);
        return r.rowLength || 0;
      } catch {
        return 0;
      }
    };
    const [tableCount, viewCount, indexCount, typeCount] = await Promise.all([
      safeCount("SELECT table_name FROM system_schema.tables"),
      safeCount("SELECT view_name FROM system_schema.views"),
      safeCount("SELECT index_name FROM system_schema.indexes"),
      safeCount("SELECT type_name FROM system_schema.types")
    ]);
    const schemaSummary = {
      userKeyspaceCount,
      systemKeyspaceCount,
      tableCount,
      viewCount,
      indexCount,
      typeCount,
      replicationRisks
    };
    return {
      connectionId: config.id,
      clusterName,
      datacenter: config.datacenter,
      keyspaceCount: ksNames.length,
      hostCount: hosts.length,
      hosts,
      connectedAt: Date.now(),
      latencyMs,
      cqlVersion,
      nativeProtocolVersion,
      partitioner,
      schemaVersion: localSchemaVersion,
      schemaConsistent,
      coordinatorAddress,
      sslEnabled: Boolean(config.ssl),
      sslMtls: Boolean(config.ssl && config.sslCertPath && config.sslKeyPath),
      schemaSummary
    };
  }
  static async refreshOverview(connectionId) {
    const session = this.requireSession(connectionId);
    const config = await DatabaseService.getConnection(connectionId) ?? {
      id: connectionId,
      name: session.overview.clusterName,
      nodes: [],
      datacenter: session.overview.datacenter,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    const pingRes = await this.ping(connectionId);
    const overview = await this.buildOverview(
      session.client,
      config,
      pingRes.latencyMs ?? session.overview.latencyMs
    );
    session.overview = overview;
    return overview;
  }
  static async getSizeEstimates(connectionId, keyspace) {
    const session = this.requireSession(connectionId);
    const res = await session.client.execute(
      "SELECT keyspace_name, table_name, partitions_count, mean_partition_size FROM system.size_estimates WHERE keyspace_name = ?",
      [keyspace],
      { prepare: true }
    );
    const agg = /* @__PURE__ */ new Map();
    for (const row of res.rows) {
      const table = String(row.get("table_name"));
      const partCount = Number(row.get("partitions_count") ?? 0) || 0;
      const meanSize = Number(row.get("mean_partition_size") ?? 0) || 0;
      const cur = agg.get(table) ?? {
        rangeCount: 0,
        partitionsCount: 0,
        totalBytes: 0
      };
      cur.rangeCount += 1;
      cur.partitionsCount += partCount;
      cur.totalBytes += partCount * meanSize;
      agg.set(table, cur);
    }
    return Array.from(agg.entries()).map(([table, v]) => ({
      keyspace,
      table,
      rangeCount: v.rangeCount,
      partitionsCount: Math.round(v.partitionsCount),
      meanPartitionSize: v.partitionsCount > 0 ? Math.round(v.totalBytes / v.partitionsCount) : 0,
      estimatedBytes: Math.round(v.totalBytes)
    })).sort((a, b) => b.estimatedBytes - a.estimatedBytes);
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
  // --- Schema & Database Management ---
  static async listKeyspaceDetails(connectionId) {
    const session = this.requireSession(connectionId);
    const { client } = session;
    const ksRes = await client.execute(
      "SELECT keyspace_name, durable_writes, replication FROM system_schema.keyspaces"
    );
    const tblRes = await client.execute(
      "SELECT keyspace_name FROM system_schema.tables"
    );
    const tableCounts = /* @__PURE__ */ new Map();
    for (const row of tblRes.rows) {
      const ksName = String(row.get("keyspace_name"));
      tableCounts.set(ksName, (tableCounts.get(ksName) ?? 0) + 1);
    }
    const details = ksRes.rows.map((row) => {
      const name = String(row.get("keyspace_name"));
      const durableWrites = Boolean(row.get("durable_writes"));
      const rawRep = row.get("replication");
      const replication = {};
      if (rawRep && typeof rawRep === "object") {
        for (const [k, v] of Object.entries(rawRep)) {
          replication[k] = String(v);
        }
      }
      const repEntries = Object.entries(replication).map(([k, v]) => `'${k}': ${/^\d+$/.test(v) ? v : `'${v}'`}`).join(", ");
      const ddl = `CREATE KEYSPACE "${name}"
  WITH replication = {${repEntries}}
  AND durable_writes = ${durableWrites};`;
      return {
        name,
        durableWrites,
        replication,
        tableCount: tableCounts.get(name) ?? 0,
        isSystem: SYSTEM_KEYSPACES.has(name),
        ddl
      };
    });
    return details.sort((a, b) => {
      if (a.isSystem !== b.isSystem) return a.isSystem ? 1 : -1;
      return a.name.localeCompare(b.name);
    });
  }
  static async getTableDetail(connectionId, keyspace, table) {
    var _a;
    const session = this.requireSession(connectionId);
    const { client } = session;
    const tableMeta = await client.metadata.getTable(keyspace, table);
    const pkNames = ((tableMeta == null ? void 0 : tableMeta.partitionKeys) || []).map((c) => c.name);
    const ckNames = ((tableMeta == null ? void 0 : tableMeta.clusteringKeys) || []).map((c) => c.name);
    const pkSet = new Set(pkNames);
    const ckSet = new Set(ckNames);
    const columns = ((tableMeta == null ? void 0 : tableMeta.columns) || []).map((col) => ({
      name: col.name,
      typeCode: col.type.code,
      typeName: getTypeName(col.type.code),
      isPartitionKey: pkSet.has(col.name),
      isClusteringKey: ckSet.has(col.name)
    }));
    const colLines = columns.map((c) => `  "${c.name}" ${c.typeName}`);
    const pkPart = pkNames.length > 1 ? `(${pkNames.map((n) => `"${n}"`).join(", ")})` : pkNames.map((n) => `"${n}"`).join(", ");
    const fullPk = [pkPart, ...ckNames.map((n) => `"${n}"`)].filter(Boolean).join(", ");
    if (fullPk) {
      colLines.push(`  PRIMARY KEY (${fullPk})`);
    }
    const withClauses = [];
    if (ckNames.length > 0 && ((_a = tableMeta == null ? void 0 : tableMeta.clusteringOrder) == null ? void 0 : _a.length)) {
      const orders = ckNames.map((n, i) => `"${n}" ${String(tableMeta.clusteringOrder[i] || "ASC").toUpperCase()}`).join(", ");
      withClauses.push(`CLUSTERING ORDER BY (${orders})`);
    }
    try {
      const optRes = await client.execute(
        "SELECT comment, default_time_to_live, gc_grace_seconds FROM system_schema.tables WHERE keyspace_name = ? AND table_name = ?",
        [keyspace, table],
        { prepare: true }
      );
      const optRow = optRes.first();
      if (optRow) {
        const comment = optRow.get("comment");
        const defaultTtl = optRow.get("default_time_to_live");
        const gcGrace = optRow.get("gc_grace_seconds");
        if (comment) {
          withClauses.push(`comment = '${String(comment).replace(/'/g, "''")}'`);
        }
        if (typeof defaultTtl === "number" && defaultTtl > 0) {
          withClauses.push(`default_time_to_live = ${defaultTtl}`);
        }
        if (typeof gcGrace === "number") {
          withClauses.push(`gc_grace_seconds = ${gcGrace}`);
        }
      }
    } catch {
    }
    let ddl = `CREATE TABLE "${keyspace}"."${table}" (
${colLines.join(",\n")}
)`;
    if (withClauses.length > 0) {
      ddl += `
  WITH ${withClauses.join("\n   AND ")}`;
    }
    ddl += ";";
    return {
      keyspace,
      name: table,
      columns,
      partitionKeys: pkNames,
      clusteringKeys: ckNames,
      ddl
    };
  }
  static async createKeyspace(connectionId, input) {
    const safeName = input.name.trim().replace(/"/g, "");
    if (!safeName || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(safeName)) {
      throw new Error("Invalid keyspace name (use letters, digits, underscores)");
    }
    const rf = Math.max(1, Math.round(Number(input.replicationFactor) || 1));
    const repMap = input.replicationClass === "NetworkTopologyStrategy" ? `'class': 'NetworkTopologyStrategy', '${(input.datacenter || "datacenter1").trim()}': ${rf}` : `'class': 'SimpleStrategy', 'replication_factor': ${rf}`;
    const cql = `CREATE KEYSPACE "${safeName}" WITH replication = {${repMap}} AND durable_writes = ${Boolean(
      input.durableWrites
    )};`;
    const res = await this.executeCql(connectionId, cql);
    this.invalidateSchemaCache(connectionId);
    return res;
  }
  static async dropKeyspace(connectionId, keyspace) {
    if (SYSTEM_KEYSPACES.has(keyspace)) {
      throw new Error(`Cannot drop system keyspace "${keyspace}"`);
    }
    const res = await this.executeCql(
      connectionId,
      `DROP KEYSPACE IF EXISTS "${keyspace.replace(/"/g, "")}";`
    );
    this.invalidateSchemaCache(connectionId);
    return res;
  }
  static async truncateTable(connectionId, keyspace, table) {
    return this.executeCql(
      connectionId,
      `TRUNCATE TABLE "${keyspace.replace(/"/g, "")}"."${table.replace(/"/g, "")}";`
    );
  }
  static async dropTable(connectionId, keyspace, table) {
    const res = await this.executeCql(
      connectionId,
      `DROP TABLE IF EXISTS "${keyspace.replace(/"/g, "")}"."${table.replace(/"/g, "")}";`
    );
    this.invalidateSchemaCache(connectionId);
    return res;
  }
}
__publicField(CassandraManager, "sessions", /* @__PURE__ */ new Map());
__publicField(CassandraManager, "inflightConnects", /* @__PURE__ */ new Map());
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
    "cassandra:refresh-overview",
    (_e, id) => CassandraManager.refreshOverview(id)
  );
  electron.ipcMain.handle(
    "cassandra:size-estimates",
    (_e, id, keyspace) => CassandraManager.getSizeEstimates(id, keyspace)
  );
  electron.ipcMain.handle(
    "cassandra:schema",
    (_e, id, forceRefresh = false) => CassandraManager.getSchemaTree(id, forceRefresh)
  );
  electron.ipcMain.handle(
    "cassandra:execute",
    (_e, id, cql) => CassandraManager.executeCql(id, cql)
  );
  electron.ipcMain.handle(
    "cassandra:keyspace-details",
    (_e, id) => CassandraManager.listKeyspaceDetails(id)
  );
  electron.ipcMain.handle(
    "cassandra:table-detail",
    (_e, id, keyspace, table) => CassandraManager.getTableDetail(id, keyspace, table)
  );
  electron.ipcMain.handle(
    "cassandra:create-keyspace",
    (_e, id, input) => CassandraManager.createKeyspace(id, input)
  );
  electron.ipcMain.handle(
    "cassandra:drop-keyspace",
    (_e, id, keyspace) => CassandraManager.dropKeyspace(id, keyspace)
  );
  electron.ipcMain.handle(
    "cassandra:truncate-table",
    (_e, id, keyspace, table) => CassandraManager.truncateTable(id, keyspace, table)
  );
  electron.ipcMain.handle(
    "cassandra:drop-table",
    (_e, id, keyspace, table) => CassandraManager.dropTable(id, keyspace, table)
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
  const resolveCqlTabsDir = (customDir) => {
    const cleaned = customDir == null ? void 0 : customDir.trim();
    return cleaned ? cleaned : path.join(electron.app.getPath("userData"), "cql-tabs");
  };
  const getCqlTabsFilePath = (connectionId, customDir) => {
    const safeId = connectionId.replace(/[^a-zA-Z0-9_-]/g, "_");
    return path.join(resolveCqlTabsDir(customDir), `${safeId}.json`);
  };
  electron.ipcMain.handle(
    "dialog:pick-file",
    async (_e, opts) => {
      const win = getMainWindow() ?? electron.BrowserWindow.getFocusedWindow();
      const filters = (opts == null ? void 0 : opts.extensions) && opts.extensions.length > 0 ? [
        { name: "Certificate / Key Files", extensions: opts.extensions },
        { name: "All Files", extensions: ["*"] }
      ] : void 0;
      const options = {
        title: opts == null ? void 0 : opts.title,
        defaultPath: (opts == null ? void 0 : opts.defaultPath) || electron.app.getPath("home"),
        properties: ["openFile"],
        filters
      };
      const result = win ? await electron.dialog.showOpenDialog(win, options) : await electron.dialog.showOpenDialog(options);
      if (result.canceled || result.filePaths.length === 0) return null;
      return result.filePaths[0];
    }
  );
  electron.ipcMain.handle("dialog:pick-directory", async (_e, defaultPath) => {
    const win = getMainWindow() ?? electron.BrowserWindow.getFocusedWindow();
    const options = {
      defaultPath: defaultPath || electron.app.getPath("userData"),
      properties: ["openDirectory", "createDirectory"]
    };
    const result = win ? await electron.dialog.showOpenDialog(win, options) : await electron.dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });
  electron.ipcMain.handle("cql-tabs:default-dir", () => resolveCqlTabsDir());
  electron.ipcMain.handle(
    "cql-tabs:save",
    (_e, connectionId, tabs, activeTabId, dir) => {
      try {
        const targetDir = resolveCqlTabsDir(dir);
        fs.mkdirSync(targetDir, { recursive: true });
        const filePath = getCqlTabsFilePath(connectionId, dir);
        const payload = {
          version: 1,
          connectionId,
          activeTabId,
          updatedAt: Date.now(),
          tabs: tabs.map((t) => ({ id: t.id, title: t.title, cql: t.cql }))
        };
        fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), "utf-8");
        return { saved: true, filePath };
      } catch (err) {
        return {
          saved: false,
          error: err instanceof Error ? err.message : String(err)
        };
      }
    }
  );
  electron.ipcMain.handle("cql-tabs:load", (_e, connectionId, dir) => {
    try {
      const filePath = getCqlTabsFilePath(connectionId, dir);
      if (!fs.existsSync(filePath)) return null;
      const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      if (!Array.isArray(raw.tabs) || raw.tabs.length === 0) return null;
      const tabs = raw.tabs.filter((t) => t && typeof t.cql === "string").map((t, i) => ({
        id: typeof t.id === "string" && t.id ? t.id : `qtab-loaded-${i}`,
        title: typeof t.title === "string" && t.title.trim() ? t.title : `Query ${i + 1}`,
        cql: t.cql
      }));
      if (tabs.length === 0) return null;
      return { tabs, activeTabId: raw.activeTabId };
    } catch {
      return null;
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
