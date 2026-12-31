import { EntitySchema } from 'typeorm';

export interface ConnectionRecord {
  id: string;
  name: string;
  hosts: string;
  port: number;
  datacenter: string;
  username: string | null;
  password: string | null;
  ssl: boolean;
  connectTimeout: number;
  colorTag: string | null;
  isFavorite: boolean;
  lastConnectedAt: number | null;
  createdAt: number;
  updatedAt: number;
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
 * while providing full TypeORM repository, query builder, index, and migration support.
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
    hosts: {
      type: 'text',
      nullable: false,
    },
    port: {
      type: 'integer',
      default: 9042,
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
  indices: [
    { name: 'idx_connections_updated_at', columns: ['updatedAt'] },
    { name: 'idx_connections_favorite', columns: ['isFavorite'] },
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
  AppSettingSchema,
  QueryHistorySchema,
];
