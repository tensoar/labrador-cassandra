import { EntitySchema } from 'typeorm';

export interface ConnectionRecord {
  id: string;
  name: string;
  datacenter: string;
  username: string | null;
  password: string | null;
  ssl: boolean;
  sslRejectUnauthorized: boolean;
  sslCaPath: string | null;
  sslCertPath: string | null;
  sslKeyPath: string | null;
  sslKeyPassphrase: string | null;
  connectTimeout: number;
  colorTag: string | null;
  isFavorite: boolean;
  lastConnectedAt: number | null;
  createdAt: number;
  updatedAt: number;
  nodes?: ConnectionNodeRecord[];
}

export interface ConnectionNodeRecord {
  id: string;
  connectionId: string;
  host: string;
  port: number;
  sortOrder: number;
  connection?: ConnectionRecord;
}

export interface AppSettingRecord {
  key: string;
  value: string;
  updatedAt: number;
}

export interface QueryHistoryRecord {
  id: string;
  connectionId: string;
  connectionName: string;
  cql: string;
  durationMs: number;
  rowCount: number;
  status: 'success' | 'error';
  errorMessage: string | null;
  executedAt: number;
}

/**
 * Using EntitySchema avoids emitDecoratorMetadata issues under Vite / esbuild / Rollup
 * while providing full TypeORM repository, relation, index, and transaction support.
 */
export const ConnectionSchema = new EntitySchema<ConnectionRecord>({
  name: 'Connection',
  tableName: 'connections',
  columns: {
    id: {
      type: String,
      primary: true,
    },
    name: {
      type: String,
      length: 255,
      nullable: false,
    },
    datacenter: {
      type: String,
      length: 255,
      default: 'datacenter1',
    },
    username: {
      type: String,
      length: 255,
      nullable: true,
    },
    password: {
      type: String,
      length: 512,
      nullable: true,
    },
    ssl: {
      type: 'boolean',
      default: false,
    },
    sslRejectUnauthorized: {
      type: 'boolean',
      default: false,
    },
    sslCaPath: {
      type: 'text',
      nullable: true,
    },
    sslCertPath: {
      type: 'text',
      nullable: true,
    },
    sslKeyPath: {
      type: 'text',
      nullable: true,
    },
    sslKeyPassphrase: {
      type: String,
      length: 512,
      nullable: true,
    },
    connectTimeout: {
      type: 'integer',
      default: 8000,
    },
    colorTag: {
      type: String,
      length: 32,
      nullable: true,
    },
    isFavorite: {
      type: 'boolean',
      default: false,
    },
    lastConnectedAt: {
      type: 'bigint',
      nullable: true,
    },
    createdAt: {
      type: 'bigint',
      nullable: false,
    },
    updatedAt: {
      type: 'bigint',
      nullable: false,
    },
  },
  relations: {
    nodes: {
      type: 'one-to-many',
      target: 'ConnectionNode',
      inverseSide: 'connection',
      cascade: ['insert', 'update', 'remove'],
    },
  },
  indices: [
    { name: 'idx_connections_updated_at', columns: ['updatedAt'] },
    { name: 'idx_connections_favorite', columns: ['isFavorite'] },
  ],
});

export const ConnectionNodeSchema = new EntitySchema<ConnectionNodeRecord>({
  name: 'ConnectionNode',
  tableName: 'connection_nodes',
  columns: {
    id: {
      type: String,
      primary: true,
    },
    connectionId: {
      type: String,
      length: 64,
      nullable: false,
    },
    host: {
      type: String,
      length: 255,
      nullable: false,
    },
    port: {
      type: 'integer',
      nullable: false,
    },
    sortOrder: {
      type: 'integer',
      default: 0,
    },
  },
  relations: {
    connection: {
      type: 'many-to-one',
      target: 'Connection',
      inverseSide: 'nodes',
      joinColumn: { name: 'connectionId', referencedColumnName: 'id' },
      onDelete: 'CASCADE',
    },
  },
  indices: [
    { name: 'idx_connection_nodes_conn_id', columns: ['connectionId'] },
  ],
});

export const AppSettingSchema = new EntitySchema<AppSettingRecord>({
  name: 'AppSetting',
  tableName: 'app_settings',
  columns: {
    key: {
      type: String,
      primary: true,
      length: 128,
    },
    value: {
      type: 'text',
      nullable: false,
    },
    updatedAt: {
      type: 'bigint',
      nullable: false,
    },
  },
});

export const QueryHistorySchema = new EntitySchema<QueryHistoryRecord>({
  name: 'QueryHistory',
  tableName: 'query_history',
  columns: {
    id: {
      type: String,
      primary: true,
    },
    connectionId: {
      type: String,
      length: 64,
      nullable: false,
    },
    connectionName: {
      type: String,
      length: 255,
      nullable: false,
    },
    cql: {
      type: 'text',
      nullable: false,
    },
    durationMs: {
      type: 'integer',
      default: 0,
    },
    rowCount: {
      type: 'integer',
      default: 0,
    },
    status: {
      type: String,
      length: 16,
      default: 'success',
    },
    errorMessage: {
      type: 'text',
      nullable: true,
    },
    executedAt: {
      type: 'bigint',
      nullable: false,
    },
  },
  indices: [
    { name: 'idx_history_executed_at', columns: ['executedAt'] },
    { name: 'idx_history_connection_id', columns: ['connectionId'] },
  ],
});

export const ALL_ENTITY_SCHEMAS = [
  ConnectionSchema,
  ConnectionNodeSchema,
  AppSettingSchema,
  QueryHistorySchema,
];
