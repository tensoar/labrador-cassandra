import fs from 'fs';
import { DatabaseService } from '../storage/DatabaseService';
import type { ConnectionOptions as TlsConnectionOptions } from 'tls';
import { Client, auth, types as cassandraTypes } from 'cassandra-driver';
import dayjs from 'dayjs';
import type {
  ClusterHostInfo,
  ClusterOverview,
  ClusterSchemaSummary,
  ReplicationRiskItem,
  TableSizeEstimate,
  ColumnInfo,
  ConnectionConfig,
  ConnectionInput,
  ConnectionTestResult,
  CreateKeyspaceInput,
  KeyspaceDetail,
  TableDetail,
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
    nodes: (config.nodes || []).map((n) => ({
      host: n.host.trim(),
      port: Number(n.port),
    })),
    datacenter: config.datacenter.trim(),
    username: config.username?.trim() || '',
    password: config.password || '',
    ssl: Boolean(config.ssl),
    sslRejectUnauthorized: Boolean(config.sslRejectUnauthorized),
    sslCaPath: config.sslCaPath?.trim() || '',
    sslCertPath: config.sslCertPath?.trim() || '',
    sslKeyPath: config.sslKeyPath?.trim() || '',
    sslKeyPassphrase: config.sslKeyPassphrase || '',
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
  const contactPoints = (config.nodes || [])
    .map((n) => {
      const host = n.host.trim();
      const port = Number(n.port);
      if (!host || !Number.isFinite(port)) return '';
      return `${host}:${port}`;
    })
    .filter(Boolean);

  if (contactPoints.length === 0) {
    throw new Error('At least one valid cluster node (host:port) is required');
  }

  const timeoutMs = config.connectTimeout ?? 8000;
  const options: ConstructorParameters<typeof Client>[0] = {
    contactPoints,
    localDataCenter: config.datacenter.trim() || 'datacenter1',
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
    const readCertFile = (filePath: string, label: string): Buffer => {
      if (!fs.existsSync(filePath)) {
        throw new Error(`${label} file not found: ${filePath}`);
      }
      try {
        return fs.readFileSync(filePath);
      } catch (err) {
        throw new Error(
          `Failed to read ${label} file (${filePath}): ${
            err instanceof Error ? err.message : String(err)
          }`
        );
      }
    };

    const caPath = config.sslCaPath?.trim();
    const certPath = config.sslCertPath?.trim();
    const keyPath = config.sslKeyPath?.trim();

    if ((certPath && !keyPath) || (!certPath && keyPath)) {
      throw new Error(
        'Both client certificate and client private key are required for mutual TLS (mTLS)'
      );
    }

    const sslOptions: TlsConnectionOptions = {
      rejectUnauthorized: Boolean(config.sslRejectUnauthorized),
    };

    if (caPath) {
      sslOptions.ca = readCertFile(caPath, 'CA certificate');
    }
    if (certPath) {
      sslOptions.cert = readCertFile(certPath, 'Client certificate');
    }
    if (keyPath) {
      sslOptions.key = readCertFile(keyPath, 'Client private key');
    }
    if (config.sslKeyPassphrase) {
      sslOptions.passphrase = config.sslKeyPassphrase;
    }

    options.sslOptions = sslOptions;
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
    let cqlVersion: string | undefined;
    let nativeProtocolVersion: string | undefined;
    let partitioner: string | undefined;
    let localSchemaVersion: string | undefined;
    let localHostId: string | undefined;
    let localTokenCount = 0;

    try {
      const localRes = await client.execute(
        'SELECT cluster_name, cql_version, native_protocol_version, partitioner, schema_version, host_id, tokens FROM system.local'
      );
      const row = localRes.first();
      if (row) {
        if (row.get('cluster_name')) clusterName = String(row.get('cluster_name'));
        if (row.get('cql_version')) cqlVersion = String(row.get('cql_version'));
        if (row.get('native_protocol_version') !== null && row.get('native_protocol_version') !== undefined) {
          nativeProtocolVersion = `v${String(row.get('native_protocol_version'))}`;
        }
        if (row.get('partitioner')) {
          const rawPart = String(row.get('partitioner'));
          partitioner = rawPart.split('.').pop() || rawPart;
        }
        if (row.get('schema_version')) {
          localSchemaVersion = String(row.get('schema_version'));
        }
        if (row.get('host_id')) {
          localHostId = String(row.get('host_id'));
        }
        const tokens = row.get('tokens');
        if (Array.isArray(tokens)) {
          localTokenCount = tokens.length;
        } else if (tokens && typeof tokens.size === 'number') {
          localTokenCount = tokens.size;
        }
      }
    } catch {
      // Fallback gracefully if system.local columns differ on legacy versions
    }

    // Read peer metadata (prefer peers_v2 on Cassandra 4.x+, fallback to peers on 3.x)
    const peerByHostId = new Map<
      string,
      { schemaVersion?: string; tokenCount?: number }
    >();
    const peerByAddr = new Map<
      string,
      { hostId?: string; schemaVersion?: string; tokenCount?: number }
    >();
    const readPeers = async (query: string) => {
      const res = await client.execute(query);
      for (const r of res.rows) {
        const hostId = r.get('host_id') ? String(r.get('host_id')) : undefined;
        const schemaVer = r.get('schema_version')
          ? String(r.get('schema_version'))
          : undefined;
        const tokens = r.get('tokens');
        const tokenCount = Array.isArray(tokens)
          ? tokens.length
          : tokens && typeof tokens.size === 'number'
          ? tokens.size
          : undefined;
        if (hostId) {
          peerByHostId.set(hostId, { schemaVersion: schemaVer, tokenCount });
        }
        const peerAddr = r.get('peer') ? String(r.get('peer')) : undefined;
        if (peerAddr) {
          peerByAddr.set(peerAddr, { hostId, schemaVersion: schemaVer, tokenCount });
        }
      }
    };
    try {
      await readPeers(
        'SELECT peer, host_id, schema_version, tokens FROM system.peers_v2'
      );
    } catch {
      try {
        await readPeers(
          'SELECT peer, host_id, schema_version, tokens FROM system.peers'
        );
      } catch {
        // Ignore if peers table is restricted
      }
    }

    const connectedHost = client.getState().getConnectedHosts()[0];
    const coordinatorAddress = connectedHost?.address;

    let schemaConsistent = true;
    const hosts: ClusterHostInfo[] = client.hosts.values().map((host) => {
      const ipOnly = host.address.split(':')[0];
      const hostId = (host as unknown as { hostId?: string }).hostId
        ? String((host as unknown as { hostId?: string }).hostId)
        : undefined;

      const isLocalMatch =
        (localHostId && hostId === localHostId) ||
        (coordinatorAddress && host.address === coordinatorAddress);

      const peerInfo =
        (hostId ? peerByHostId.get(hostId) : undefined) ||
        peerByAddr.get(ipOnly) ||
        peerByAddr.get(host.address);

      const schemaVersion = isLocalMatch
        ? localSchemaVersion
        : peerInfo?.schemaVersion;
      const tokenCount = isLocalMatch ? localTokenCount : peerInfo?.tokenCount;
      const schemaMismatch = Boolean(
        localSchemaVersion &&
          schemaVersion &&
          schemaVersion !== localSchemaVersion
      );
      if (schemaMismatch) schemaConsistent = false;

      return {
        address: host.address,
        datacenter: host.datacenter || config.datacenter,
        rack: host.rack || '-',
        cassandraVersion: host.cassandraVersion || '-',
        isUp: host.isUp(),
        hostId: hostId || peerInfo?.hostId,
        schemaVersion,
        tokenCount,
        schemaMismatch,
      };
    });

    // Schema object counts & replication risk check (metadata only, O(schema size))
    const ksNames = Object.keys(client.metadata.keyspaces || {});
    let userKeyspaceCount = 0;
    let systemKeyspaceCount = 0;
    const replicationRisks: ReplicationRiskItem[] = [];

    for (const ksName of ksNames) {
      if (SYSTEM_KEYSPACES.has(ksName)) {
        systemKeyspaceCount += 1;
        continue;
      }
      userKeyspaceCount += 1;
      const ksMeta = client.metadata.keyspaces[ksName];
      const stratRaw = String(ksMeta?.strategy || '');
      const stratShort = stratRaw.split('.').pop() || stratRaw || 'Unknown';
      const opts = (ksMeta?.strategyOptions || {}) as Record<string, unknown>;

      if (stratShort === 'SimpleStrategy') {
        const rf = String(opts.replication_factor ?? '?');
        replicationRisks.push({
          keyspace: ksName,
          strategy: stratShort,
          detail: `RF=${rf}`,
          level: rf === '1' ? 'warning' : 'info',
        });
      } else if (stratShort === 'NetworkTopologyStrategy') {
        const lowRfDcs = Object.entries(opts)
          .filter(([k, v]) => k !== 'class' && String(v) === '1')
          .map(([k]) => `${k}=1`);
        if (lowRfDcs.length > 0) {
          replicationRisks.push({
            keyspace: ksName,
            strategy: stratShort,
            detail: lowRfDcs.join(', '),
            level: 'warning',
          });
        }
      }
    }

    const safeCount = async (query: string): Promise<number> => {
      try {
        const r = await client.execute(query);
        return r.rowLength || 0;
      } catch {
        return 0;
      }
    };

    const [tableCount, viewCount, indexCount, typeCount] = await Promise.all([
      safeCount('SELECT table_name FROM system_schema.tables'),
      safeCount('SELECT view_name FROM system_schema.views'),
      safeCount('SELECT index_name FROM system_schema.indexes'),
      safeCount('SELECT type_name FROM system_schema.types'),
    ]);

    const schemaSummary: ClusterSchemaSummary = {
      userKeyspaceCount,
      systemKeyspaceCount,
      tableCount,
      viewCount,
      indexCount,
      typeCount,
      replicationRisks,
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
      schemaSummary,
    };
  }

  static async refreshOverview(connectionId: string): Promise<ClusterOverview> {
    const session = this.requireSession(connectionId);
    const config = (await DatabaseService.getConnection(connectionId)) ?? {
      id: connectionId,
      name: session.overview.clusterName,
      nodes: [],
      datacenter: session.overview.datacenter,
      createdAt: Date.now(),
      updatedAt: Date.now(),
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

  static async getSizeEstimates(
    connectionId: string,
    keyspace: string
  ): Promise<TableSizeEstimate[]> {
    const session = this.requireSession(connectionId);
    const res = await session.client.execute(
      'SELECT keyspace_name, table_name, partitions_count, mean_partition_size FROM system.size_estimates WHERE keyspace_name = ?',
      [keyspace],
      { prepare: true }
    );

    const agg = new Map<
      string,
      {
        rangeCount: number;
        partitionsCount: number;
        totalBytes: number;
      }
    >();

    for (const row of res.rows) {
      const table = String(row.get('table_name'));
      const partCount = Number(row.get('partitions_count') ?? 0) || 0;
      const meanSize = Number(row.get('mean_partition_size') ?? 0) || 0;
      const cur = agg.get(table) ?? {
        rangeCount: 0,
        partitionsCount: 0,
        totalBytes: 0,
      };
      cur.rangeCount += 1;
      cur.partitionsCount += partCount;
      cur.totalBytes += partCount * meanSize;
      agg.set(table, cur);
    }

    return Array.from(agg.entries())
      .map(([table, v]) => ({
        keyspace,
        table,
        rangeCount: v.rangeCount,
        partitionsCount: Math.round(v.partitionsCount),
        meanPartitionSize:
          v.partitionsCount > 0 ? Math.round(v.totalBytes / v.partitionsCount) : 0,
        estimatedBytes: Math.round(v.totalBytes),
      }))
      .sort((a, b) => b.estimatedBytes - a.estimatedBytes);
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

  // --- Schema & Database Management ---

  static async listKeyspaceDetails(connectionId: string): Promise<KeyspaceDetail[]> {
    const session = this.requireSession(connectionId);
    const { client } = session;

    const ksRes = await client.execute(
      'SELECT keyspace_name, durable_writes, replication FROM system_schema.keyspaces'
    );
    const tblRes = await client.execute(
      'SELECT keyspace_name FROM system_schema.tables'
    );
    const tableCounts = new Map<string, number>();
    for (const row of tblRes.rows) {
      const ksName = String(row.get('keyspace_name'));
      tableCounts.set(ksName, (tableCounts.get(ksName) ?? 0) + 1);
    }

    const details: KeyspaceDetail[] = ksRes.rows.map((row) => {
      const name = String(row.get('keyspace_name'));
      const durableWrites = Boolean(row.get('durable_writes'));
      const rawRep = row.get('replication') as Record<string, string> | null;
      const replication: Record<string, string> = {};
      if (rawRep && typeof rawRep === 'object') {
        for (const [k, v] of Object.entries(rawRep)) {
          replication[k] = String(v);
        }
      }
      const repEntries = Object.entries(replication)
        .map(([k, v]) => `'${k}': ${/^\d+$/.test(v) ? v : `'${v}'`}`)
        .join(', ');
      const ddl = `CREATE KEYSPACE "${name}"\n  WITH replication = {${repEntries}}\n  AND durable_writes = ${durableWrites};`;

      return {
        name,
        durableWrites,
        replication,
        tableCount: tableCounts.get(name) ?? 0,
        isSystem: SYSTEM_KEYSPACES.has(name),
        ddl,
      };
    });

    return details.sort((a, b) => {
      if (a.isSystem !== b.isSystem) return a.isSystem ? 1 : -1;
      return a.name.localeCompare(b.name);
    });
  }

  static async getTableDetail(
    connectionId: string,
    keyspace: string,
    table: string
  ): Promise<TableDetail> {
    const session = this.requireSession(connectionId);
    const { client } = session;

    const tableMeta = await client.metadata.getTable(keyspace, table);
    const pkNames = (tableMeta?.partitionKeys || []).map((c) => c.name);
    const ckNames = (tableMeta?.clusteringKeys || []).map((c) => c.name);
    const pkSet = new Set(pkNames);
    const ckSet = new Set(ckNames);

    const columns: ColumnInfo[] = (tableMeta?.columns || []).map((col) => ({
      name: col.name,
      typeCode: col.type.code,
      typeName: getTypeName(col.type.code),
      isPartitionKey: pkSet.has(col.name),
      isClusteringKey: ckSet.has(col.name),
    }));

    // Build accurate CQL DDL from metadata + system_schema.tables options
    const colLines = columns.map((c) => `  "${c.name}" ${c.typeName}`);
    const pkPart =
      pkNames.length > 1
        ? `(${pkNames.map((n) => `"${n}"`).join(', ')})`
        : pkNames.map((n) => `"${n}"`).join(', ');
    const fullPk = [pkPart, ...ckNames.map((n) => `"${n}"`)].filter(Boolean).join(', ');
    if (fullPk) {
      colLines.push(`  PRIMARY KEY (${fullPk})`);
    }

    const withClauses: string[] = [];
    if (ckNames.length > 0 && tableMeta?.clusteringOrder?.length) {
      const orders = ckNames
        .map((n, i) => `"${n}" ${String(tableMeta.clusteringOrder[i] || 'ASC').toUpperCase()}`)
        .join(', ');
      withClauses.push(`CLUSTERING ORDER BY (${orders})`);
    }

    try {
      const optRes = await client.execute(
        'SELECT comment, default_time_to_live, gc_grace_seconds FROM system_schema.tables WHERE keyspace_name = ? AND table_name = ?',
        [keyspace, table],
        { prepare: true }
      );
      const optRow = optRes.first();
      if (optRow) {
        const comment = optRow.get('comment');
        const defaultTtl = optRow.get('default_time_to_live');
        const gcGrace = optRow.get('gc_grace_seconds');
        if (comment) {
          withClauses.push(`comment = '${String(comment).replace(/'/g, "''")}'`);
        }
        if (typeof defaultTtl === 'number' && defaultTtl > 0) {
          withClauses.push(`default_time_to_live = ${defaultTtl}`);
        }
        if (typeof gcGrace === 'number') {
          withClauses.push(`gc_grace_seconds = ${gcGrace}`);
        }
      }
    } catch {
      // Optional table metadata options
    }

    let ddl = `CREATE TABLE "${keyspace}"."${table}" (\n${colLines.join(',\n')}\n)`;
    if (withClauses.length > 0) {
      ddl += `\n  WITH ${withClauses.join('\n   AND ')}`;
    }
    ddl += ';';

    return {
      keyspace,
      name: table,
      columns,
      partitionKeys: pkNames,
      clusteringKeys: ckNames,
      ddl,
    };
  }

  static async createKeyspace(
    connectionId: string,
    input: CreateKeyspaceInput
  ): Promise<QueryResult> {
    const safeName = input.name.trim().replace(/"/g, '');
    if (!safeName || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(safeName)) {
      throw new Error('Invalid keyspace name (use letters, digits, underscores)');
    }
    const rf = Math.max(1, Math.round(Number(input.replicationFactor) || 1));
    const repMap =
      input.replicationClass === 'NetworkTopologyStrategy'
        ? `'class': 'NetworkTopologyStrategy', '${(input.datacenter || 'datacenter1').trim()}': ${rf}`
        : `'class': 'SimpleStrategy', 'replication_factor': ${rf}`;
    const cql = `CREATE KEYSPACE "${safeName}" WITH replication = {${repMap}} AND durable_writes = ${Boolean(
      input.durableWrites
    )};`;
    const res = await this.executeCql(connectionId, cql);
    this.invalidateSchemaCache(connectionId);
    return res;
  }

  static async dropKeyspace(connectionId: string, keyspace: string): Promise<QueryResult> {
    if (SYSTEM_KEYSPACES.has(keyspace)) {
      throw new Error(`Cannot drop system keyspace "${keyspace}"`);
    }
    const res = await this.executeCql(
      connectionId,
      `DROP KEYSPACE IF EXISTS "${keyspace.replace(/"/g, '')}";`
    );
    this.invalidateSchemaCache(connectionId);
    return res;
  }

  static async truncateTable(
    connectionId: string,
    keyspace: string,
    table: string
  ): Promise<QueryResult> {
    return this.executeCql(
      connectionId,
      `TRUNCATE TABLE "${keyspace.replace(/"/g, '')}"."${table.replace(/"/g, '')}";`
    );
  }

  static async dropTable(
    connectionId: string,
    keyspace: string,
    table: string
  ): Promise<QueryResult> {
    const res = await this.executeCql(
      connectionId,
      `DROP TABLE IF EXISTS "${keyspace.replace(/"/g, '')}"."${table.replace(/"/g, '')}";`
    );
    this.invalidateSchemaCache(connectionId);
    return res;
  }

}
