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
}

export interface ConnectionConfig {
  id: string;
  name: string;
  hosts: string;
  port: number;
  datacenter: string;
  username?: string;
  password?: string;
  ssl?: boolean;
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

export interface ClusterOverview {
  connectionId: string;
  clusterName: string;
  datacenter: string;
  keyspaceCount: number;
  hostCount: number;
  hosts: Array<{
    address: string;
    datacenter: string;
    rack: string;
    cassandraVersion: string;
    isUp: boolean;
  }>;
  connectedAt: number;
  latencyMs: number;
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
  disconnect: (id: string) => Promise<boolean>;
  ping: (id: string) => Promise<{ ok: boolean; latencyMs?: number }>;
  getSchemaTree: (id: string, forceRefresh?: boolean) => Promise<KeyspaceInfo[]>;
  executeCql: (id: string, cql: string) => Promise<QueryResult>;

  // Settings & History (TypeORM + SQLite)
  getSettings: () => Promise<AppSettings>;
  saveSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  listHistory: () => Promise<QueryHistoryItem[]>;
  addHistory: (item: Omit<QueryHistoryItem, 'id'>) => Promise<QueryHistoryItem[]>;
  clearHistory: () => Promise<boolean>;

  // File export
  saveExportFile: (req: ExportSaveRequest) => Promise<ExportSaveResult>;
}
