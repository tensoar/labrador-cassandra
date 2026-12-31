import { Client, auth, types as cassandraTypes } from 'cassandra-driver';
import dayjs from 'dayjs';
import type {
  ClusterOverview,
  ColumnInfo,
  ConnectionConfig,
  ConnectionInput,
  ConnectionTestResult,
  KeyspaceInfo,
  QueryResult,
  TableInfo,
} from '../../shared/types';

const SCHEMA_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const METADATA_CONCURRENCY = 8;

const TYPE_CODE_MAP: Record<number, string> = {
  0x0000: 'custom',
  0x0001: 'ascii',
  0x0002: 'bigint',
  0x0003: 'blob',
  0x0004: 'boolean',
  0x0005: 'counter',
  0x0006: 'decimal',
  0x0007: 'double',
  0x0008: 'float',
  0x0009: 'int',
  0x000a: 'text',
  0x000b: 'timestamp',
  0x000c: 'uuid',
  0x000d: 'varchar',
  0x000e: 'varint',
  0x000f: 'timeuuid',
  0x0010: 'inet',
  0x0011: 'date',
  0x0012: 'time',
  0x0013: 'smallint',
  0x0014: 'tinyint',
  0x0020: 'list',
  0x0021: 'map',
  0x0022: 'set',
  0x0030: 'udt',
  0x0031: 'tuple',
};

const SYSTEM_KEYSPACES = new Set([
  'system',
  'system_auth',
  'system_distributed',
  'system_schema',
  'system_traces',
  'system_views',
  'system_virtual_schema',
]);

interface ManagedSession {
  id: string;
  client: Client;
  signature: string;
  overview: ClusterOverview;
  schemaCache: KeyspaceInfo[] | null;
  schemaCachedAt: number;
  lastUsedAt: number;
}

function getTypeName(code: number): string {
  return TYPE_CODE_MAP[code] || `type(${code})`;
}

function computeConfigSignature(config: ConnectionInput): string {
  return JSON.stringify({
    hosts: config.hosts.trim(),
    port: Number(config.port) || 9042,
    datacenter: config.datacenter.trim(),
    username: config.username?.trim() || '',
    password: config.password || '',
    ssl: Boolean(config.ssl),
  });
}

function serializeValue(val: unknown): string | number | boolean | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number' || typeof val === 'boolean' || typeof val === 'string') {
    return val;
  }
  if (val instanceof Date) {
    return dayjs(val).format('YYYY-MM-DD HH:mm:ss.SSS');
  }
  if (Buffer.isBuffer(val)) {
    return `0x${val.toString('hex')}`;
  }
  if (val instanceof Set) {
    return JSON.stringify(Array.from(val).map(serializeValue));
  }
  if (val instanceof Map) {
    const obj: Record<string, unknown> = {};
    val.forEach((v, k) => {
      obj[String(k)] = serializeValue(v);
    });
    return JSON.stringify(obj);
  }
  if (Array.isArray(val)) {
    return JSON.stringify(val.map(serializeValue));
  }
  if (
    val instanceof cassandraTypes.Long ||
    val instanceof cassandraTypes.Integer ||
    val instanceof cassandraTypes.BigDecimal
  ) {
    const str = val.toString();
    const num = Number(str);
    return Number.isSafeInteger(num) || (str.includes('.') && Number.isFinite(num))
      ? num
      : str;
  }
  if (
    val instanceof cassandraTypes.Uuid ||
    val instanceof cassandraTypes.TimeUuid ||
    val instanceof cassandraTypes.InetAddress ||
    val instanceof cassandraTypes.LocalDate ||
    val instanceof cassandraTypes.LocalTime
  ) {
    return val.toString();
  }
  if (typeof val === 'object') {
    try {
      return JSON.stringify(val);
    } catch {
      return String(val);
    }
  }
  return String(val);
}

function splitCqlStatements(raw: string): string[] {
  const withoutBlockComments = raw.replace(/\/\*[\s\S]*?\*\//g, '');
  const withoutLineComments = withoutBlockComments
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

  const statements: string[] = [];
  let current = '';
  let inSingleQuote = false;

  for (let i = 0; i < withoutLineComments.length; i += 1) {
    const ch = withoutLineComments[i];
    if (ch === "'" && withoutLineComments[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
    }
    if (ch === ';' && !inSingleQuote) {
      const trimmed = current.trim();
      if (trimmed.length > 0) statements.push(trimmed);
      current = '';
    } else {
      current += ch;
    }
  }

  const tail = current.trim();
  if (tail.length > 0) statements.push(tail);
  return statements;
}

function buildClientOptions(config: ConnectionInput) {
  const contactPoints = config.hosts
    .split(',')
    .map((h) => h.trim())
    .filter(Boolean);

  if (contactPoints.length === 0) {
    throw new Error('At least one host / contact point is required');
  }

  const timeoutMs = config.connectTimeout ?? 8000;
  const options: ConstructorParameters<typeof Client>[0] = {
    contactPoints,
    localDataCenter: config.datacenter.trim() || 'datacenter1',
    protocolOptions: {
      port: Number(config.port) || 9042,
    },
    socketOptions: {
      connectTimeout: timeoutMs,
      readTimeout: Math.max(timeoutMs * 2, 15000),
      keepAlive: true,
    },
    queryOptions: {
      fetchSize: 5000,
    },
  };

  if (config.username && config.username.trim().length > 0) {
    options.authProvider = new auth.PlainTextAuthProvider(
      config.username.trim(),
      config.password ?? ''
    );
  }

  if (config.ssl) {
    options.sslOptions = {
      rejectUnauthorized: false,
    };
  }

  return options;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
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

/**
 * High-efficiency Cassandra session manager featuring:
 * - In-flight connect deduplication
 * - Config-signature session reuse
 * - TTL schema cache with bounded-concurrency metadata scanning
 * - Lightweight ping health check & execution diagnostics
 */
export class CassandraManager {
  private static sessions = new Map<string, ManagedSession>();
  private static inflightConnects = new Map<string, Promise<ClusterOverview>>();

  private static async buildOverview(
    client: Client,
    config: ConnectionConfig,
    latencyMs: number
  ): Promise<ClusterOverview> {
    let clusterName = config.name;
    try {
      const localRes = await client.execute('SELECT cluster_name FROM system.local');
      const name = localRes.first()?.get('cluster_name');
      if (name) clusterName = String(name);
    } catch {
      // Fallback to display name if system.local is restricted
    }

    const hosts = client.hosts.values().map((host) => ({
      address: host.address,
      datacenter: host.datacenter || config.datacenter,
      rack: host.rack || '-',
      cassandraVersion: host.cassandraVersion || '-',
      isUp: host.isUp(),
    }));

    return {
      connectionId: config.id,
      clusterName,
      datacenter: config.datacenter,
      keyspaceCount: Object.keys(client.metadata.keyspaces || {}).length,
      hostCount: hosts.length,
      hosts,
      connectedAt: Date.now(),
      latencyMs,
    };
  }

  static async testConnection(input: ConnectionInput): Promise<ConnectionTestResult> {
    const start = Date.now();
    let tempClient: Client | null = null;
    try {
      tempClient = new Client(buildClientOptions(input));
      await tempClient.connect();
      const latencyMs = Date.now() - start;
      const connectedHost = tempClient.getState().getConnectedHosts()[0];
      return {
        ok: true,
        latencyMs,
        clusterName: connectedHost?.datacenter
          ? `${connectedHost.datacenter} Cluster`
          : 'Cassandra Cluster',
        keyspaceCount: Object.keys(tempClient.metadata.keyspaces || {}).length,
        hostCount: tempClient.hosts.length,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      if (tempClient) {
        await tempClient.shutdown().catch(() => {});
      }
    }
  }

  static async connect(config: ConnectionConfig): Promise<ClusterOverview> {
    const signature = computeConfigSignature(config);
    const existing = this.sessions.get(config.id);

    // Reuse healthy existing session when configuration is unchanged
    if (existing && existing.signature === signature) {
      const check = await this.ping(config.id);
      if (check.ok) {
        existing.lastUsedAt = Date.now();
        existing.overview = {
          ...existing.overview,
          latencyMs: check.latencyMs ?? existing.overview.latencyMs,
        };
        return existing.overview;
      }
      await this.disconnect(config.id);
    } else if (existing) {
      await this.disconnect(config.id);
    }

    // Deduplicate concurrent connect calls for the same connection ID
    const inflight = this.inflightConnects.get(config.id);
    if (inflight) {
      return inflight;
    }

    const connectTask = (async () => {
      const start = Date.now();
      const client = new Client(buildClientOptions(config));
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
        lastUsedAt: Date.now(),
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

  static async ping(
    connectionId: string
  ): Promise<{ ok: boolean; latencyMs?: number }> {
    const session = this.sessions.get(connectionId);
    if (!session) return { ok: false };
    const start = Date.now();
    try {
      await session.client.execute('SELECT now() FROM system.local');
      session.lastUsedAt = Date.now();
      return { ok: true, latencyMs: Date.now() - start };
    } catch {
      return { ok: false };
    }
  }

  static async disconnect(connectionId: string): Promise<boolean> {
    const session = this.sessions.get(connectionId);
    if (!session) return true;
    this.sessions.delete(connectionId);
    await session.client.shutdown().catch(() => {});
    return true;
  }

  static async disconnectAll(): Promise<void> {
    const ids = Array.from(this.sessions.keys());
    await Promise.all(ids.map((id) => this.disconnect(id)));
  }

  static invalidateSchemaCache(connectionId: string): void {
    const session = this.sessions.get(connectionId);
    if (session) {
      session.schemaCache = null;
      session.schemaCachedAt = 0;
    }
  }

  private static requireSession(connectionId: string): ManagedSession {
    const session = this.sessions.get(connectionId);
    if (!session) {
      throw new Error('Not connected to Cassandra cluster');
    }
    session.lastUsedAt = Date.now();
    return session;
  }

  static async getSchemaTree(
    connectionId: string,
    forceRefresh = false
  ): Promise<KeyspaceInfo[]> {
    const session = this.requireSession(connectionId);
    const cacheFresh =
      session.schemaCache &&
      Date.now() - session.schemaCachedAt < SCHEMA_CACHE_TTL_MS;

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
      async (ks): Promise<KeyspaceInfo> => {
        try {
          const res = await client.execute(
            'SELECT table_name FROM system_schema.tables WHERE keyspace_name = ?',
            [ks],
            { prepare: true }
          );
          const tableNames = res.rows
            .map((r) => String(r.get('table_name')))
            .sort((a, b) => a.localeCompare(b));

          const tables = await mapWithConcurrency(
            tableNames,
            METADATA_CONCURRENCY,
            async (tableName): Promise<TableInfo> => {
              try {
                const tableMeta = await client.metadata.getTable(ks, tableName);
                const pkSet = new Set(
                  (tableMeta?.partitionKeys || []).map((c) => c.name)
                );
                const ckSet = new Set(
                  (tableMeta?.clusteringKeys || []).map((c) => c.name)
                );

                const columns: ColumnInfo[] = (tableMeta?.columns || []).map((col) => ({
                  name: col.name,
                  typeCode: col.type.code,
                  typeName: getTypeName(col.type.code),
                  isPartitionKey: pkSet.has(col.name),
                  isClusteringKey: ckSet.has(col.name),
                }));

                columns.sort((a, b) => {
                  const rank = (c: ColumnInfo) =>
                    c.isPartitionKey ? 0 : c.isClusteringKey ? 1 : 2;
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

  static async executeCql(connectionId: string, rawCql: string): Promise<QueryResult> {
    const session = this.requireSession(connectionId);
    const statements = splitCqlStatements(rawCql);

    if (statements.length === 0) {
      throw new Error('CQL query is empty');
    }

    const start = Date.now();
    let lastResult: Awaited<ReturnType<Client['execute']>> | null = null;
    let lastStatement = '';
    const warnings: string[] = [];

    for (const stmt of statements) {
      lastResult = await session.client.execute(stmt);
      lastStatement = stmt;
      if (lastResult.info?.warnings?.length) {
        warnings.push(...lastResult.info.warnings);
      }
    }

    const durationMs = Date.now() - start;
    const isSelect = /^\s*(select|list)\b/i.test(lastStatement);
    const isDdl = /^\s*(create|alter|drop)\b/i.test(lastStatement);

    // Automatically invalidate schema cache after DDL statements
    if (isDdl) {
      this.invalidateSchemaCache(connectionId);
    }

    if (isSelect && lastResult) {
      const columns = (lastResult.columns || []).map((c) => c.name);
      const rows = (lastResult.rows || []).map((row) => {
        const record: Record<string, string | number | boolean | null> = {};
        const keys = columns.length > 0 ? columns : row.keys();
        for (const key of keys) {
          record[key] = serializeValue(row.get(key));
        }
        return record;
      });

      const resolvedCols =
        columns.length > 0 ? columns : rows.length > 0 ? Object.keys(rows[0]) : [];

      return {
        query: lastStatement,
        isSelect: true,
        columns: resolvedCols,
        rows,
        rowCount: rows.length,
        durationMs,
        executedAt: Date.now(),
        queriedHost: lastResult.info?.queriedHost,
        warnings: warnings.length > 0 ? warnings : undefined,
        statementCount: statements.length,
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
      queriedHost: lastResult?.info?.queriedHost,
      warnings: warnings.length > 0 ? warnings : undefined,
      statementCount: statements.length,
      message: `${statements.length} statement(s) executed successfully`,
    };
  }
}
