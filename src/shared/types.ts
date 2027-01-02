export type ThemeMode = 'light' | 'dark';
export type Locale = 'zh-CN' | 'en-US';

export interface BrandColorPreset {
  id: string;
  labelKey: string;
  lightPrimary: string;
  lightEnd: string;
  darkPrimary: string;
  darkEnd: string;
}

export interface AppSettings {
  themeMode: ThemeMode;
  locale: Locale;
  brandPresetId: string;
  customLightPrimary?: string;
  customDarkPrimary?: string;
  defaultPageSize: number;
  editorFontSize: number;
  maxHistoryPerConnection: number;
  loadSizeEstimatesOnConnect: boolean;
  cqlTabsDir?: string;
}

export interface SavedQueryTab {
  id: string;
  title: string;
  cql: string;
}

export interface ConnectionNode {
  host: string;
  port: number;
}

export function formatConnectionNodes(nodes?: ConnectionNode[] | null): string {
  if (!Array.isArray(nodes) || nodes.length === 0) return '';
  return nodes.map((n) => `${n.host}:${n.port}`).join(', ');
}

export interface ConnectionConfig {
  id: string;
  name: string;
  nodes: ConnectionNode[];
  datacenter: string;
  username?: string;
  password?: string;
  ssl?: boolean;
  sslRejectUnauthorized?: boolean;
  sslCaPath?: string;
  sslCertPath?: string;
  sslKeyPath?: string;
  sslKeyPassphrase?: string;
  connectTimeout?: number;
  colorTag?: string;
  isFavorite?: boolean;
  lastConnectedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export type ConnectionInput = Omit<
  ConnectionConfig,
  'id' | 'lastConnectedAt' | 'createdAt' | 'updatedAt'
>;

export interface ConnectionTestResult {
  ok: boolean;
  latencyMs?: number;
  clusterName?: string;
  keyspaceCount?: number;
  hostCount?: number;
  error?: string;
}

export interface ClusterHostInfo {
  address: string;
  datacenter: string;
  rack: string;
  cassandraVersion: string;
  isUp: boolean;
  hostId?: string;
  schemaVersion?: string;
  tokenCount?: number;
  schemaMismatch?: boolean;
}

export interface ReplicationRiskItem {
  keyspace: string;
  strategy: string;
  detail: string;
  level: 'warning' | 'info';
}

export interface ClusterSchemaSummary {
  userKeyspaceCount: number;
  systemKeyspaceCount: number;
  tableCount: number;
  viewCount: number;
  indexCount: number;
  typeCount: number;
  replicationRisks: ReplicationRiskItem[];
}

export interface TableSizeEstimate {
  keyspace: string;
  table: string;
  rangeCount: number;
  partitionsCount: number;
  meanPartitionSize: number;
  estimatedBytes: number;
}

export interface ClusterOverview {
  connectionId: string;
  clusterName: string;
  datacenter: string;
  keyspaceCount: number;
  hostCount: number;
  hosts: ClusterHostInfo[];
  connectedAt: number;
  latencyMs: number;
  cqlVersion?: string;
  nativeProtocolVersion?: string;
  partitioner?: string;
  schemaVersion?: string;
  schemaConsistent?: boolean;
  coordinatorAddress?: string;
  sslEnabled?: boolean;
  sslMtls?: boolean;
  schemaSummary?: ClusterSchemaSummary;
}

export interface ColumnInfo {
  name: string;
  typeCode: number;
  typeName: string;
  isPartitionKey: boolean;
  isClusteringKey: boolean;
}

export interface TableInfo {
  name: string;
  keyspace: string;
  columns: ColumnInfo[];
}

export interface KeyspaceInfo {
  name: string;
  tables: TableInfo[];
  isSystem: boolean;
}

export interface KeyspaceDetail {
  name: string;
  durableWrites: boolean;
  replication: Record<string, string>;
  tableCount: number;
  isSystem: boolean;
  ddl: string;
}

export interface TableDetail {
  keyspace: string;
  name: string;
  columns: ColumnInfo[];
  partitionKeys: string[];
  clusteringKeys: string[];
  ddl: string;
}

export interface CreateKeyspaceInput {
  name: string;
  replicationClass: 'SimpleStrategy' | 'NetworkTopologyStrategy';
  replicationFactor: number;
  durableWrites: boolean;
  datacenter?: string;
}

export interface QueryResult {
  query: string;
  isSelect: boolean;
  columns: string[];
  rows: Record<string, string | number | boolean | null>[];
  rowCount: number;
  durationMs: number;
  executedAt: number;
  queriedHost?: string;
  warnings?: string[];
  statementCount?: number;
  message?: string;
}

export interface QueryHistoryItem {
  id: string;
  connectionId: string;
  connectionName: string;
  cql: string;
  durationMs: number;
  rowCount: number;
  status: 'success' | 'error';
  errorMessage?: string;
  executedAt: number;
}

export interface ExportSaveRequest {
  defaultFilename: string;
  format: 'xlsx' | 'csv';
  contentBase64?: string;
  contentText?: string;
}

export interface ExportSaveResult {
  saved: boolean;
  canceled?: boolean;
  filePath?: string;
  error?: string;
}

export interface LabradorAPI {
  // Connections (TypeORM + SQLite)
  listConnections: () => Promise<ConnectionConfig[]>;
  saveConnection: (input: ConnectionInput, id?: string) => Promise<ConnectionConfig>;
  deleteConnection: (id: string) => Promise<boolean>;

  // Cassandra runtime (pooled session manager)
  testConnection: (input: ConnectionInput) => Promise<ConnectionTestResult>;
  connect: (id: string) => Promise<ClusterOverview>;
  refreshOverview: (id: string) => Promise<ClusterOverview>;
  getSizeEstimates: (id: string, keyspace: string) => Promise<TableSizeEstimate[]>;
  disconnect: (id: string) => Promise<boolean>;
  ping: (id: string) => Promise<{ ok: boolean; latencyMs?: number }>;
  getSchemaTree: (id: string, forceRefresh?: boolean) => Promise<KeyspaceInfo[]>;
  executeCql: (id: string, cql: string) => Promise<QueryResult>;

  // Schema / Database management
  listKeyspaceDetails: (id: string) => Promise<KeyspaceDetail[]>;
  getTableDetail: (id: string, keyspace: string, table: string) => Promise<TableDetail>;
  createKeyspace: (id: string, input: CreateKeyspaceInput) => Promise<QueryResult>;
  dropKeyspace: (id: string, keyspace: string) => Promise<QueryResult>;
  truncateTable: (id: string, keyspace: string, table: string) => Promise<QueryResult>;
  dropTable: (id: string, keyspace: string, table: string) => Promise<QueryResult>;

  // Settings & History (TypeORM + SQLite)
  getSettings: () => Promise<AppSettings>;
  saveSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  listHistory: () => Promise<QueryHistoryItem[]>;
  addHistory: (item: Omit<QueryHistoryItem, 'id'>) => Promise<QueryHistoryItem[]>;
  clearHistory: () => Promise<boolean>;

  // File export & CQL tabs persistence
  saveExportFile: (req: ExportSaveRequest) => Promise<ExportSaveResult>;
  pickDirectory: (defaultPath?: string) => Promise<string | null>;
  pickFile: (options?: { title?: string; extensions?: string[]; defaultPath?: string }) => Promise<string | null>;
  getDefaultCqlTabsDir: () => Promise<string>;
  saveCqlTabs: (
    connectionId: string,
    tabs: SavedQueryTab[],
    activeTabId: string,
    dir?: string
  ) => Promise<{ saved: boolean; filePath?: string; error?: string }>;
  loadCqlTabs: (
    connectionId: string,
    dir?: string
  ) => Promise<{ tabs: SavedQueryTab[]; activeTabId?: string } | null>;
}
