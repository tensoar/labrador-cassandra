import { useCallback, useEffect, useMemo, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { sql } from '@codemirror/lang-sql';
import { oneDark } from '@codemirror/theme-one-dark';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Columns3,
  Copy,
  Database,
  Eraser,
  FileCode2,
  KeyRound,
  Lock,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
  TerminalSquare,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type {
  ColumnInfo,
  CreateKeyspaceInput,
  KeyspaceDetail,
  TableDetail,
} from '../../shared/types';
import { useI18n } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import { ConfirmModal } from './modals/ConfirmModal';
import {
  cqlDialect,
  formatCreateTableCql,
  getCqlTypeBadgeClass,
  validateCreateTableCql,
} from '../utils/cqlDdlUtils';

const CQL_TYPES = [
  'text',
  'varchar',
  'ascii',
  'int',
  'bigint',
  'smallint',
  'tinyint',
  'varint',
  'float',
  'double',
  'decimal',
  'boolean',
  'timestamp',
  'date',
  'time',
  'uuid',
  'timeuuid',
  'inet',
  'blob',
  'counter',
] as const;

type KeyRole = 'none' | 'pk' | 'ck';

interface DraftNewColumn {
  id: string;
  name: string;
  type: string;
  role: KeyRole;
  order: 'ASC' | 'DESC';
}

interface EditExistingColumn {
  originalName: string;
  name: string;
  originalType: string;
  type: string;
  isPartitionKey: boolean;
  isClusteringKey: boolean;
  dropped: boolean;
}

interface EditAddedColumn {
  id: string;
  name: string;
  type: string;
}

const VALID_IDENT = /^[a-zA-Z][a-zA-Z0-9_]*$/;

function areTypesCompatible(fromType: string, toType: string): {
  ok: boolean;
  reason?: string;
} {
  const a = fromType.toLowerCase();
  const b = toType.toLowerCase();
  if (a === b) return { ok: true };
  // In Apache Cassandra, varchar and text are exact aliases
  if ((a === 'text' && b === 'varchar') || (a === 'varchar' && b === 'text')) {
    return { ok: true };
  }
  return {
    ok: false,
    reason: `Cassandra 3.0+ 不支持将列类型从 ${fromType} 修改为 ${toType}，如需变更类型请新建表或新增字段。`,
  };
}

const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

export function SchemaManagerTab() {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh-CN';

  const {
    selectedConnectionId,
    connectedMap,
    schemaMap,
    refreshSchema,
    setCqlDraft,
    setActiveTab,
    executeQuery,
    settings,
    toast,
  } = useAppStore();

  const connId = selectedConnectionId || '';
  const isConnected = Boolean(connId && connectedMap[connId]);
  const schemaTree = useMemo(() => schemaMap[connId] || [], [schemaMap, connId]);

  const [keyspaces, setKeyspaces] = useState<KeyspaceDetail[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedKs, setSelectedKs] = useState<string>('');
  const [ksSearch, setKsSearch] = useState('');
  const [tblSearch, setTblSearch] = useState('');
  const [showSystem, setShowSystem] = useState(false);

  // DDL Viewer Modal
  const [ddlModal, setDdlModal] = useState<{
    title: string;
    subtitle: string;
    cql: string;
  } | null>(null);

  // Create Keyspace Modal
  const [createKsOpen, setCreateKsOpen] = useState(false);
  const [newKsName, setNewKsName] = useState('');
  const [newKsStrategy, setNewKsStrategy] = useState<
    'SimpleStrategy' | 'NetworkTopologyStrategy'
  >('SimpleStrategy');
  const [newKsRf, setNewKsRf] = useState(1);
  const [newKsDc, setNewKsDc] = useState('datacenter1');
  const [newKsDurable, setNewKsDurable] = useState(true);
  const [submittingKs, setSubmittingKs] = useState(false);

  // Create Table Modal (Visual + CQL dual mode)
  const [createTblOpen, setCreateTblOpen] = useState(false);
  const [createTblMode, setCreateTblMode] = useState<'visual' | 'cql'>('visual');
  const [newTblName, setNewTblName] = useState('');
  const [newTblComment, setNewTblComment] = useState('');
  const [newTblTtl, setNewTblTtl] = useState('');
  const [newTblCols, setNewTblCols] = useState<DraftNewColumn[]>([]);
  const [newTblCql, setNewTblCql] = useState('');
  const [submittingTbl, setSubmittingTbl] = useState(false);

  // Edit Table Modal (Cassandra-strict ALTER TABLE editor)
  const [editTblTarget, setEditTblTarget] = useState<{
    keyspace: string;
    table: string;
  } | null>(null);
  const [editExistingCols, setEditExistingCols] = useState<EditExistingColumn[]>([]);
  const [editAddedCols, setEditAddedCols] = useState<EditAddedColumn[]>([]);
  const [submittingEdit, setSubmittingEdit] = useState(false);

  // Table structure inspector
  const [expandedTable, setExpandedTable] = useState<string | null>(null);
  const [tableDetailMap, setTableDetailMap] = useState<Record<string, TableDetail>>({});

  // Confirm actions
  const [confirmAction, setConfirmAction] = useState<{
    type: 'drop-ks' | 'drop-tbl' | 'truncate-tbl';
    keyspace: string;
    table?: string;
  } | null>(null);

  const loadAll = useCallback(
    async (forceRefresh = false) => {
      if (!connId || !isConnected || !window.labrador) return;
      setLoading(true);
      try {
        const [details] = await Promise.all([
          window.labrador.listKeyspaceDetails(connId),
          refreshSchema(connId, forceRefresh),
        ]);
        setKeyspaces(details);
        setSelectedKs((prev) => {
          if (prev && details.some((d) => d.name === prev)) return prev;
          const firstUser = details.find((d) => !d.isSystem) || details[0];
          return firstUser?.name || '';
        });
      } catch (err) {
        toast('error', err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [connId, isConnected, refreshSchema, toast]
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const filteredKeyspaces = useMemo(() => {
    const q = ksSearch.trim().toLowerCase();
    return keyspaces.filter((ks) => {
      if (!showSystem && ks.isSystem && !q) return false;
      if (!q) return true;
      return ks.name.toLowerCase().includes(q);
    });
  }, [keyspaces, ksSearch, showSystem]);

  const activeKsDetail = keyspaces.find((k) => k.name === selectedKs) || null;
  const activeKsTables = useMemo(() => {
    const ksNode = schemaTree.find((k) => k.name === selectedKs);
    const tables = ksNode?.tables || [];
    const q = tblSearch.trim().toLowerCase();
    if (!q) return tables;
    return tables.filter(
      (tb) =>
        tb.name.toLowerCase().includes(q) ||
        tb.columns.some((c) => c.name.toLowerCase().includes(q))
    );
  }, [schemaTree, selectedKs, tblSearch]);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast('success', t('common.copied'));
    } catch {
      // ignore
    }
  };

  // --- Visual Create Table Validation & Live CQL ---
  const createVisualState = useMemo(() => {
    const errors: string[] = [];
    const ksName = selectedKs || 'my_keyspace';
    const tblName = newTblName.trim();

    if (!tblName) {
      errors.push(isZh ? '请输入表名' : 'Table name is required');
    } else if (!VALID_IDENT.test(tblName)) {
      errors.push(
        isZh
          ? '表名必须以字母开头，且仅包含字母、数字和下划线'
          : 'Table name must start with a letter and contain only letters, digits, or underscores'
      );
    }

    const seen = new Set<string>();
    const pkCols: DraftNewColumn[] = [];
    const ckCols: DraftNewColumn[] = [];
    const regularCols: DraftNewColumn[] = [];

    for (const c of newTblCols) {
      const cn = c.name.trim();
      if (!cn) {
        errors.push(isZh ? '存在未填写名称的字段' : 'All columns must have a name');
        continue;
      }
      if (!VALID_IDENT.test(cn)) {
        errors.push(
          isZh
            ? `字段名「${cn}」不合法（仅允许字母开头及字母/数字/下划线）`
            : `Invalid column name "${cn}"`
        );
      }
      const lower = cn.toLowerCase();
      if (seen.has(lower)) {
        errors.push(
          isZh ? `字段名「${cn}」重复` : `Duplicate column name "${cn}"`
        );
      }
      seen.add(lower);

      if (c.role === 'pk') pkCols.push(c);
      else if (c.role === 'ck') ckCols.push(c);
      else regularCols.push(c);
    }

    if (pkCols.length === 0) {
      errors.push(
        isZh
          ? 'Cassandra 表至少需要指定 1 个分区键 (PK)'
          : 'Cassandra requires at least 1 Partition Key (PK)'
      );
    }

    const hasCounter = newTblCols.some((c) => c.type === 'counter');
    if (hasCounter) {
      const badPrimary = [...pkCols, ...ckCols].some((c) => c.type === 'counter');
      const badRegular = regularCols.some((c) => c.type !== 'counter');
      if (badPrimary) {
        errors.push(
          isZh
            ? 'counter 类型不能作为分区键 (PK) 或聚簇键 (CK)'
            : 'counter columns cannot be part of PRIMARY KEY'
        );
      }
      if (badRegular) {
        errors.push(
          isZh
            ? 'Cassandra 限制：包含 counter 列的表中，所有非主键字段都必须为 counter 类型'
            : 'In a counter table, all non-PRIMARY KEY columns must be type counter'
        );
      }
    }

    const colLines = newTblCols
      .filter((c) => c.name.trim())
      .map((c) => `  "${c.name.trim()}" ${c.type}`);

    const pkExpr =
      pkCols.length > 1
        ? `(${pkCols.map((c) => `"${c.name.trim()}"`).join(', ')})`
        : pkCols.map((c) => `"${c.name.trim()}"`).join(', ');
    const fullPk = [pkExpr, ...ckCols.map((c) => `"${c.name.trim()}"`)]
      .filter(Boolean)
      .join(', ');
    if (fullPk) {
      colLines.push(`  PRIMARY KEY (${fullPk})`);
    }

    const withClauses: string[] = [];
    if (ckCols.length > 0) {
      const orders = ckCols
        .map((c) => `"${c.name.trim()}" ${c.order}`)
        .join(', ');
      withClauses.push(`CLUSTERING ORDER BY (${orders})`);
    }
    if (newTblComment.trim()) {
      withClauses.push(
        `comment = '${newTblComment.trim().replace(/'/g, "''")}'`
      );
    }
    const ttlNum = Number(newTblTtl);
    if (newTblTtl.trim() && Number.isFinite(ttlNum) && ttlNum > 0) {
      withClauses.push(`default_time_to_live = ${Math.round(ttlNum)}`);
    }

    let cql = `CREATE TABLE "${ksName}"."${tblName || 'new_table'}" (\n${colLines.join(
      ',\n'
    )}\n)`;
    if (withClauses.length > 0) {
      cql += `\n  WITH ${withClauses.join('\n   AND ')}`;
    }
    cql += ';';

    return { cql, errors };
  }, [selectedKs, newTblName, newTblCols, newTblComment, newTblTtl, isZh]);

  const handleOpenCreateTable = () => {
    setCreateTblMode('visual');
    setNewTblName('new_table');
    setNewTblComment('');
    setNewTblTtl('');
    setNewTblCols([
      { id: makeId(), name: 'id', type: 'uuid', role: 'pk', order: 'ASC' },
      { id: makeId(), name: 'ts', type: 'timestamp', role: 'ck', order: 'DESC' },
      { id: makeId(), name: 'value', type: 'double', role: 'none', order: 'ASC' },
      { id: makeId(), name: 'label', type: 'text', role: 'none', order: 'ASC' },
    ]);
    setNewTblCql('');
    setCreateTblOpen(true);
  };

  const createCqlValidation = useMemo(
    () => validateCreateTableCql(newTblCql, isZh),
    [newTblCql, isZh]
  );

  const createCqlExtensions = useMemo(
    () => [
      sql({
        dialect: cqlDialect,
        upperCaseKeywords: true,
      }),
    ],
    []
  );

  const handleFormatCreateCql = () => {
    if (!newTblCql.trim()) return;
    const formatted = formatCreateTableCql(newTblCql);
    setNewTblCql(formatted);
    toast('info', isZh ? 'CQL 已格式化' : 'CQL formatted');
  };

  const handleSwitchCreateMode = (mode: 'visual' | 'cql') => {
    if (mode === 'cql' && createTblMode === 'visual') {
      setNewTblCql(formatCreateTableCql(createVisualState.cql));
    }
    setCreateTblMode(mode);
  };

  const handleCreateTable = async () => {
    if (!window.labrador) return;
    const cqlToRun = createTblMode === 'visual' ? createVisualState.cql : newTblCql;
    if (!cqlToRun.trim()) return;
    if (createTblMode === 'visual' && createVisualState.errors.length > 0) {
      toast('warning', createVisualState.errors[0]);
      return;
    }
    if (createTblMode === 'cql' && createCqlValidation.errors.length > 0) {
      toast('warning', createCqlValidation.errors[0]);
      return;
    }

    setSubmittingTbl(true);
    try {
      await window.labrador.executeCql(connId, cqlToRun);
      toast('success', t('schemaMgr.tableCreated'));
      setCreateTblOpen(false);
      await loadAll(true);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setSubmittingTbl(false);
    }
  };

  // --- Edit Table (ALTER TABLE) with strict Cassandra feasibility checks ---
  const handleOpenEditTable = (ks: string, table: string, cols: ColumnInfo[]) => {
    setEditTblTarget({ keyspace: ks, table });
    setEditExistingCols(
      cols.map((c) => ({
        originalName: c.name,
        name: c.name,
        originalType: c.typeName,
        type: c.typeName,
        isPartitionKey: c.isPartitionKey,
        isClusteringKey: c.isClusteringKey,
        dropped: false,
      }))
    );
    setEditAddedCols([]);
  };

  const editTableState = useMemo(() => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const statements: string[] = [];
    if (!editTblTarget) return { errors, warnings, statements };

    const fqName = `"${editTblTarget.keyspace}"."${editTblTarget.table}"`;
    const isCounterTable = editExistingCols.some(
      (c) => !c.isPartitionKey && !c.isClusteringKey && c.originalType === 'counter'
    );

    const activeExistingNames = new Set(
      editExistingCols
        .filter((c) => !c.dropped)
        .map((c) => c.name.trim().toLowerCase())
    );

    for (const col of editExistingCols) {
      if (col.dropped) {
        if (col.isPartitionKey || col.isClusteringKey) {
          errors.push(
            isZh
              ? `禁止删除主键列「${col.originalName}」`
              : `Cannot drop PRIMARY KEY column "${col.originalName}"`
          );
        } else {
          statements.push(`ALTER TABLE ${fqName} DROP "${col.originalName}";`);
          warnings.push(
            isZh
              ? `删除字段「${col.originalName}」后历史数据将不可见，且 Cassandra 禁止之后重新添加同名但不同类型的列。`
              : `Dropping "${col.originalName}" hides existing data and prevents re-adding it with a different type.`
          );
        }
        continue;
      }

      // Check rename rules (only clustering keys may be renamed in Cassandra!)
      if (col.name.trim() !== col.originalName) {
        if (!col.isClusteringKey) {
          errors.push(
            isZh
              ? `Cassandra 仅允许重命名聚簇键 (CK)，无法重命名「${col.originalName}」`
              : `Cassandra only allows renaming clustering key columns ("${col.originalName}")`
          );
        } else if (!VALID_IDENT.test(col.name.trim())) {
          errors.push(
            isZh
              ? `新列名「${col.name.trim()}」格式不合法`
              : `Invalid new column name "${col.name.trim()}"`
          );
        } else {
          statements.push(
            `ALTER TABLE ${fqName} RENAME "${col.originalName}" TO "${col.name.trim()}";`
          );
        }
      }

      // Check type compatibility
      if (col.type !== col.originalType) {
        const compat = areTypesCompatible(col.originalType, col.type);
        if (!compat.ok) {
          errors.push(compat.reason || 'Incompatible type change');
        } else {
          warnings.push(
            isZh
              ? `「${col.originalName}」的 ${col.originalType} 与 ${col.type} 在 CQL 中互为别名，无需执行变更。`
              : `"${col.originalName}": ${col.originalType} and ${col.type} are aliases in CQL.`
          );
        }
      }
    }

    // Check added columns
    const addedSeen = new Set<string>();
    for (const addCol of editAddedCols) {
      const name = addCol.name.trim();
      if (!name) {
        errors.push(isZh ? '新增字段名不能为空' : 'New column name is required');
        continue;
      }
      if (!VALID_IDENT.test(name)) {
        errors.push(
          isZh ? `新增字段名「${name}」格式不合法` : `Invalid column name "${name}"`
        );
        continue;
      }
      const lower = name.toLowerCase();
      if (activeExistingNames.has(lower) || addedSeen.has(lower)) {
        errors.push(
          isZh ? `字段名「${name}」已存在或重复` : `Column "${name}" already exists`
        );
        continue;
      }
      if (isCounterTable && addCol.type !== 'counter') {
        errors.push(
          isZh
            ? `当前表为 counter 表，新增字段「${name}」必须是 counter 类型`
            : `Counter table requires "${name}" to be type counter`
        );
        continue;
      }
      if (!isCounterTable && addCol.type === 'counter') {
        errors.push(
          isZh
            ? `普通表不能新增 counter 类型字段「${name}」`
            : `Cannot add counter column "${name}" to a non-counter table`
        );
        continue;
      }
      addedSeen.add(lower);
      statements.push(`ALTER TABLE ${fqName} ADD "${name}" ${addCol.type};`);
    }

    return { errors, warnings, statements };
  }, [editTblTarget, editExistingCols, editAddedCols, isZh]);

  const handleApplyTableEdit = async () => {
    if (!window.labrador || !editTblTarget) return;
    if (editTableState.errors.length > 0) {
      toast('warning', editTableState.errors[0]);
      return;
    }
    if (editTableState.statements.length === 0) {
      setEditTblTarget(null);
      return;
    }
    setSubmittingEdit(true);
    try {
      for (const stmt of editTableState.statements) {
        await window.labrador.executeCql(connId, stmt);
      }
      toast(
        'success',
        isZh
          ? `表结构已更新（执行 ${editTableState.statements.length} 条变更）`
          : `Table altered (${editTableState.statements.length} statement(s))`
      );
      setEditTblTarget(null);
      await loadAll(true);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setSubmittingEdit(false);
    }
  };

  const handleOpenTableDdl = async (ks: string, table: string) => {
    if (!window.labrador) return;
    try {
      const detail = await window.labrador.getTableDetail(connId, ks, table);
      setTableDetailMap((prev) => ({ ...prev, [`${ks}.${table}`]: detail }));
      setDdlModal({
        title: t('schemaMgr.tableDdlTitle'),
        subtitle: `${ks}.${table}`,
        cql: detail.ddl,
      });
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggleTableDetail = async (ks: string, table: string) => {
    const key = `${ks}.${table}`;
    if (expandedTable === key) {
      setExpandedTable(null);
      return;
    }
    setExpandedTable(key);
    if (!tableDetailMap[key] && window.labrador) {
      try {
        const detail = await window.labrador.getTableDetail(connId, ks, table);
        setTableDetailMap((prev) => ({ ...prev, [key]: detail }));
      } catch {
        // ignore
      }
    }
  };

  const handleCreateKeyspace = async () => {
    if (!window.labrador) return;
    setSubmittingKs(true);
    try {
      const payload: CreateKeyspaceInput = {
        name: newKsName.trim(),
        replicationClass: newKsStrategy,
        replicationFactor: Number(newKsRf) || 1,
        durableWrites: newKsDurable,
        datacenter: newKsDc.trim() || 'datacenter1',
      };
      await window.labrador.createKeyspace(connId, payload);
      toast('success', t('schemaMgr.keyspaceCreated', { name: payload.name }));
      setCreateKsOpen(false);
      setNewKsName('');
      await loadAll(true);
      setSelectedKs(payload.name);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setSubmittingKs(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmAction || !window.labrador) return;
    try {
      if (confirmAction.type === 'drop-ks') {
        await window.labrador.dropKeyspace(connId, confirmAction.keyspace);
        toast(
          'success',
          t('schemaMgr.keyspaceDropped', { name: confirmAction.keyspace })
        );
        if (selectedKs === confirmAction.keyspace) setSelectedKs('');
      } else if (confirmAction.type === 'drop-tbl' && confirmAction.table) {
        await window.labrador.dropTable(
          connId,
          confirmAction.keyspace,
          confirmAction.table
        );
        toast(
          'success',
          t('schemaMgr.tableDropped', {
            name: `${confirmAction.keyspace}.${confirmAction.table}`,
          })
        );
      } else if (confirmAction.type === 'truncate-tbl' && confirmAction.table) {
        await window.labrador.truncateTable(
          connId,
          confirmAction.keyspace,
          confirmAction.table
        );
        toast(
          'success',
          t('schemaMgr.tableTruncated', {
            name: `${confirmAction.keyspace}.${confirmAction.table}`,
          })
        );
      }
      setConfirmAction(null);
      await loadAll(true);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err));
    }
  };

  if (!isConnected) {
    return (
      <div className="flex h-full items-center justify-center bg-surface-canvas p-8 text-sm text-ink-secondary">
        {t('connection.notConnectedHint')}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-canvas md:flex-row">
      {/* Left: Keyspace Management List */}
      <div className="flex w-full shrink-0 flex-col border-b border-line bg-surface md:w-80 md:border-b-0 md:border-r">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-brand" />
            <h2 className="text-sm font-semibold text-ink">
              {t('schemaMgr.keyspacesTitle')} ({keyspaces.length})
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadAll(true)}
              title={t('common.refresh')}
              className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-brand' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={() => setCreateKsOpen(true)}
              title={t('schemaMgr.newKeyspace')}
              className="btn-brand flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t('common.add')}</span>
            </button>
          </div>
        </div>

        <div className="space-y-2 border-b border-line px-3 py-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              value={ksSearch}
              onChange={(e) => setKsSearch(e.target.value)}
              placeholder={t('schemaMgr.searchKeyspaces')}
              className="w-full rounded-lg border border-line bg-surface-muted py-1.5 pl-8 pr-2.5 text-xs text-ink focus:border-brand focus:bg-surface focus:outline-none"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-ink-muted">
            <input
              type="checkbox"
              checked={showSystem}
              onChange={(e) => setShowSystem(e.target.checked)}
              className="h-3 w-3 rounded accent-[var(--brand-primary)]"
            />
            <span>{t('nav.showSystemKeyspaces')}</span>
          </label>
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
          {filteredKeyspaces.map((ks) => {
            const active = ks.name === selectedKs;
            return (
              <div
                key={ks.name}
                onClick={() => setSelectedKs(ks.name)}
                className={`group cursor-pointer rounded-xl border p-3 transition-all ${
                  active
                    ? 'border-brand-border bg-brand-soft ring-1 ring-brand-border/50'
                    : 'border-line bg-surface-muted/30 hover:border-line-strong hover:bg-surface-hover'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-mono text-xs font-semibold text-ink">
                        {ks.name}
                      </span>
                      {ks.isSystem && (
                        <span className="rounded bg-surface-muted px-1 py-0.5 text-[9px] font-medium text-ink-muted">
                          SYS
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[10px] text-ink-muted">
                      <span>
                        {ks.tableCount} {t('schemaMgr.tablesUnit')}
                      </span>
                      <span>·</span>
                      <span className="truncate">
                        {ks.replication.class?.replace('Strategy', '') || '—'}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDdlModal({
                          title: t('schemaMgr.keyspaceDdlTitle'),
                          subtitle: ks.name,
                          cql: ks.ddl,
                        });
                      }}
                      title={t('schemaMgr.viewCql')}
                      className="rounded-md p-1 text-ink-muted hover:bg-surface hover:text-brand"
                    >
                      <FileCode2 className="h-3.5 w-3.5" />
                    </button>
                    {!ks.isSystem && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmAction({ type: 'drop-ks', keyspace: ks.name });
                        }}
                        title={t('common.delete')}
                        className="rounded-md p-1 text-ink-muted hover:bg-rose-500/10 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Tables & DDL Inspector */}
      <div className="flex min-h-0 flex-1 flex-col">
        {!activeKsDetail ? (
          <div className="flex flex-1 items-center justify-center p-8 text-sm text-ink-muted">
            {t('schemaMgr.selectKeyspaceHint')}
          </div>
        ) : (
          <>
            {/* Keyspace Header */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-5 py-3.5">
              <div>
                <div className="flex items-center gap-2">
                  <Database className="h-4.5 w-4.5 text-brand" />
                  <h1 className="font-mono text-base font-bold text-ink">
                    {activeKsDetail.name}
                  </h1>
                </div>
                <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                  durable_writes: {String(activeKsDetail.durableWrites)} ·{' '}
                  {Object.entries(activeKsDetail.replication)
                    .map(([k, v]) => `${k}=${v}`)
                    .join(', ')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="text"
                    value={tblSearch}
                    onChange={(e) => setTblSearch(e.target.value)}
                    placeholder={t('schemaMgr.searchTables')}
                    className="w-44 rounded-lg border border-line bg-surface-muted py-1.5 pl-8 pr-2.5 text-xs text-ink focus:border-brand focus:bg-surface focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDdlModal({
                      title: t('schemaMgr.keyspaceDdlTitle'),
                      subtitle: activeKsDetail.name,
                      cql: activeKsDetail.ddl,
                    })
                  }
                  className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:border-brand-border hover:text-brand"
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  <span>{t('schemaMgr.viewKeyspaceCql')}</span>
                </button>
                {!activeKsDetail.isSystem && (
                  <button
                    type="button"
                    onClick={handleOpenCreateTable}
                    className="btn-brand flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold shadow-soft"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t('schemaMgr.newTable')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Table Cards */}
            <div className="flex-1 overflow-y-auto p-5">
              {activeKsTables.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center text-sm text-ink-muted">
                  {t('common.empty')}
                </div>
              ) : (
                <div className="space-y-3">
                  {activeKsTables.map((tbl) => {
                    const key = `${activeKsDetail.name}.${tbl.name}`;
                    const isOpen = expandedTable === key;
                    return (
                      <div
                        key={key}
                        className="overflow-hidden rounded-2xl border border-line bg-surface shadow-soft transition-colors hover:border-brand-border/60"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                          {/* Clear, generously clickable expand toggle */}
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleTableDetail(activeKsDetail.name, tbl.name)
                            }
                            className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-1 text-left transition-colors hover:bg-surface-hover"
                          >
                            <span
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                                isOpen
                                  ? 'border-brand-border bg-brand-soft text-brand'
                                  : 'border-line bg-surface-muted text-ink-secondary group-hover:text-brand'
                              }`}
                            >
                              {isOpen ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronRight className="h-4 w-4" />
                              )}
                            </span>
                            <Table2 className="h-4 w-4 shrink-0 text-brand" />
                            <div className="min-w-0">
                              <div className="truncate font-mono text-sm font-semibold text-ink">
                                {tbl.name}
                              </div>
                              <div className="text-[11px] text-ink-muted">
                                {isOpen
                                  ? isZh
                                    ? `已展开 · 共 ${tbl.columns.length} 列（点击收起）`
                                    : `Expanded · ${tbl.columns.length} columns (click to collapse)`
                                  : isZh
                                  ? `点击展开查看 ${tbl.columns.length} 个字段`
                                  : `Click to inspect ${tbl.columns.length} columns`}
                              </div>
                            </div>
                          </button>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const cql = `SELECT * FROM "${activeKsDetail.name}"."${tbl.name}" LIMIT 100;`;
                                setCqlDraft(connId, cql);
                                setActiveTab('console');
                                void executeQuery(connId, cql);
                              }}
                              className="flex items-center gap-1 rounded-lg bg-brand-soft px-2.5 py-1.5 text-xs font-medium text-brand hover:brightness-95"
                            >
                              <Play className="h-3 w-3" />
                              <span>{t('query.quickSelect')}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                void handleToggleTableDetail(activeKsDetail.name, tbl.name)
                              }
                              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                isOpen
                                  ? 'border-brand-border bg-brand-soft text-brand'
                                  : 'border-line bg-surface text-ink-secondary hover:border-brand-border hover:text-brand'
                              }`}
                            >
                              <Columns3 className="h-3.5 w-3.5" />
                              <span>
                                {isOpen
                                  ? isZh
                                    ? '收起字段'
                                    : 'Hide Fields'
                                  : isZh
                                  ? '查看字段'
                                  : 'Fields'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                void handleOpenTableDdl(activeKsDetail.name, tbl.name)
                              }
                              className="flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:border-brand-border hover:text-brand"
                            >
                              <FileCode2 className="h-3.5 w-3.5" />
                              <span>{t('schemaMgr.viewCql')}</span>
                            </button>

                            {!activeKsDetail.isSystem && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenEditTable(
                                      activeKsDetail.name,
                                      tbl.name,
                                      tbl.columns
                                    )
                                  }
                                  className="flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:border-brand-border hover:text-brand"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  <span>{isZh ? '编辑表' : 'Edit'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmAction({
                                      type: 'truncate-tbl',
                                      keyspace: activeKsDetail.name,
                                      table: tbl.name,
                                    })
                                  }
                                  className="flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-amber-600 hover:border-amber-500/40 hover:bg-amber-500/10 dark:text-amber-400"
                                >
                                  <Eraser className="h-3.5 w-3.5" />
                                  <span>{t('schemaMgr.truncate')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmAction({
                                      type: 'drop-tbl',
                                      keyspace: activeKsDetail.name,
                                      table: tbl.name,
                                    })
                                  }
                                  className="flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-rose-500 hover:border-rose-500/40 hover:bg-rose-500/10"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>{t('common.delete')}</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {isOpen && (
                          <div className="border-t border-line bg-surface-muted/30 px-4 py-3.5">
                            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                              <div className="flex items-center gap-4">
                                <span className="flex items-center gap-1">
                                  <KeyRound className="h-3 w-3 text-amber-500" />
                                  {t('query.partitionKey')} (PK)
                                </span>
                                <span className="flex items-center gap-1">
                                  <KeyRound className="h-3 w-3 text-emerald-500" />
                                  {t('query.clusteringKey')} (CK)
                                </span>
                                <span className="flex items-center gap-1">
                                  <Columns3 className="h-3 w-3 text-ink-muted" />
                                  {isZh ? '普通列' : 'Regular'}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                <span className={`rounded border px-1.5 py-0.5 font-medium ${getCqlTypeBadgeClass('text')}`}>
                                  {isZh ? '字符' : 'Text'}
                                </span>
                                <span className={`rounded border px-1.5 py-0.5 font-medium ${getCqlTypeBadgeClass('int')}`}>
                                  {isZh ? '数值' : 'Number'}
                                </span>
                                <span className={`rounded border px-1.5 py-0.5 font-medium ${getCqlTypeBadgeClass('timestamp')}`}>
                                  {isZh ? '时间' : 'Time'}
                                </span>
                                <span className={`rounded border px-1.5 py-0.5 font-medium ${getCqlTypeBadgeClass('uuid')}`}>
                                  UUID
                                </span>
                                <span className={`rounded border px-1.5 py-0.5 font-medium ${getCqlTypeBadgeClass('boolean')}`}>
                                  {isZh ? '布尔' : 'Bool'}
                                </span>
                                <span className={`rounded border px-1.5 py-0.5 font-medium ${getCqlTypeBadgeClass('map')}`}>
                                  {isZh ? '集合' : 'Collection'}
                                </span>
                              </div>
                            </div>
                            <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                              {tbl.columns.map((col) => (
                                <div
                                  key={col.name}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs"
                                >
                                  <span className="flex min-w-0 items-center gap-1.5">
                                    {col.isPartitionKey ? (
                                      <KeyRound className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                                    ) : col.isClusteringKey ? (
                                      <KeyRound className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                                    ) : (
                                      <Columns3 className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                                    )}
                                    <span className="truncate font-mono text-ink">
                                      {col.name}
                                    </span>
                                  </span>
                                  <span className="flex shrink-0 items-center gap-1">
                                    <span
                                      className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${getCqlTypeBadgeClass(
                                        col.typeName
                                      )}`}
                                    >
                                      {col.typeName}
                                    </span>
                                    {col.isPartitionKey && (
                                      <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-1 py-0.5 font-mono text-[9px] font-bold text-amber-600 dark:text-amber-400">
                                        PK
                                      </span>
                                    )}
                                    {col.isClusteringKey && (
                                      <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1 py-0.5 font-mono text-[9px] font-bold text-emerald-600 dark:text-emerald-400">
                                        CK
                                      </span>
                                    )}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* DDL CQL Viewer Modal */}
      <AnimatePresence>
        {ddlModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDdlModal(null)}
              className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="relative z-10 flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-surface-elevated shadow-card"
            >
              <div className="flex items-center justify-between border-b border-line px-6 py-4">
                <div>
                  <h3 className="text-sm font-semibold text-ink">{ddlModal.title}</h3>
                  <p className="font-mono text-xs text-brand">{ddlModal.subtitle}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCqlDraft(connId, ddlModal.cql);
                      setActiveTab('console');
                      setDdlModal(null);
                    }}
                    className="flex items-center gap-1.5 rounded-lg bg-brand-soft px-2.5 py-1.5 text-xs font-medium text-brand hover:brightness-95"
                  >
                    <TerminalSquare className="h-3.5 w-3.5" />
                    <span>{t('history.loadToEditor')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy(ddlModal.cql)}
                    className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{t('common.copy')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDdlModal(null)}
                    className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-auto p-5">
                <pre className="whitespace-pre-wrap break-all rounded-xl border border-line bg-surface-muted p-4 font-mono text-xs leading-relaxed text-ink">
                  {ddlModal.cql}
                </pre>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Create Keyspace Modal */}
      <AnimatePresence>
        {createKsOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCreateKsOpen(false)}
              className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-line bg-surface-elevated shadow-card"
            >
              <div className="flex items-center justify-between border-b border-line px-6 py-4">
                <h3 className="text-sm font-semibold text-ink">
                  {t('schemaMgr.newKeyspace')}
                </h3>
                <button
                  type="button"
                  onClick={() => setCreateKsOpen(false)}
                  className="rounded-lg p-1 text-ink-muted hover:bg-surface-hover"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-4 px-6 py-5 text-xs">
                <div>
                  <label className="mb-1 block font-medium text-ink-secondary">
                    {t('query.keyspace')} *
                  </label>
                  <input
                    type="text"
                    value={newKsName}
                    onChange={(e) => setNewKsName(e.target.value)}
                    placeholder="iot_metrics"
                    className="w-full rounded-xl border border-line bg-surface-muted px-3 py-2 font-mono text-sm text-ink focus:border-brand focus:bg-surface focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-ink-secondary">
                    {t('schemaMgr.replicationStrategy')}
                  </label>
                  <select
                    value={newKsStrategy}
                    onChange={(e) =>
                      setNewKsStrategy(
                        e.target.value as 'SimpleStrategy' | 'NetworkTopologyStrategy'
                      )
                    }
                    className="w-full rounded-xl border border-line bg-surface-muted px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                  >
                    <option value="SimpleStrategy">SimpleStrategy</option>
                    <option value="NetworkTopologyStrategy">
                      NetworkTopologyStrategy
                    </option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-medium text-ink-secondary">
                      {t('schemaMgr.replicationFactor')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={newKsRf}
                      onChange={(e) => setNewKsRf(Number(e.target.value) || 1)}
                      className="w-full rounded-xl border border-line bg-surface-muted px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                    />
                  </div>
                  {newKsStrategy === 'NetworkTopologyStrategy' && (
                    <div>
                      <label className="mb-1 block font-medium text-ink-secondary">
                        DC
                      </label>
                      <input
                        type="text"
                        value={newKsDc}
                        onChange={(e) => setNewKsDc(e.target.value)}
                        className="w-full rounded-xl border border-line bg-surface-muted px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                      />
                    </div>
                  )}
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={newKsDurable}
                    onChange={(e) => setNewKsDurable(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-[var(--brand-primary)]"
                  />
                  <span className="font-mono">durable_writes</span>
                </label>
              </div>
              <div className="flex justify-end gap-2 border-t border-line bg-surface-muted/40 px-6 py-3.5">
                <button
                  type="button"
                  onClick={() => setCreateKsOpen(false)}
                  className="rounded-xl border border-line bg-surface px-4 py-2 text-xs font-medium text-ink-secondary"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={submittingKs || !newKsName.trim()}
                  onClick={() => void handleCreateKeyspace()}
                  className="btn-brand rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  {t('common.confirm')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Create Table Modal (Visual + CQL dual mode) */}
      <AnimatePresence>
        {createTblOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCreateTblOpen(false)}
              className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="relative z-10 flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line bg-surface-elevated shadow-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-6 py-4">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    {t('schemaMgr.newTable')}
                  </h3>
                  <p className="font-mono text-xs text-brand">{selectedKs}</p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex items-center rounded-xl border border-line bg-surface-muted p-0.5">
                    <button
                      type="button"
                      onClick={() => handleSwitchCreateMode('visual')}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium ${
                        createTblMode === 'visual'
                          ? 'bg-surface text-brand shadow-soft'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      <Columns3 className="h-3.5 w-3.5" />
                      <span>{isZh ? '可视化建表' : 'Visual'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchCreateMode('cql')}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium ${
                        createTblMode === 'cql'
                          ? 'bg-surface text-brand shadow-soft'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      <span>{isZh ? 'CQL 语句' : 'Raw CQL'}</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCreateTblOpen(false)}
                    className="rounded-lg p-1 text-ink-muted hover:bg-surface-hover"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
                {createTblMode === 'visual' ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="sm:col-span-1">
                        <label className="mb-1 block text-xs font-medium text-ink-secondary">
                          {isZh ? '表名' : 'Table Name'} *
                        </label>
                        <input
                          type="text"
                          value={newTblName}
                          onChange={(e) => setNewTblName(e.target.value)}
                          placeholder="sensor_data"
                          className="w-full rounded-xl border border-line bg-surface-muted px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:bg-surface focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="mb-1 block text-xs font-medium text-ink-secondary">
                          {isZh ? '默认 TTL（秒，可选）' : 'Default TTL (sec)'}
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={newTblTtl}
                          onChange={(e) => setNewTblTtl(e.target.value)}
                          placeholder="0"
                          className="w-full rounded-xl border border-line bg-surface-muted px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:bg-surface focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="mb-1 block text-xs font-medium text-ink-secondary">
                          {isZh ? '注释（可选）' : 'Comment'}
                        </label>
                        <input
                          type="text"
                          value={newTblComment}
                          onChange={(e) => setNewTblComment(e.target.value)}
                          className="w-full rounded-xl border border-line bg-surface-muted px-3 py-2 text-xs text-ink focus:border-brand focus:bg-surface focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-semibold text-ink-secondary">
                          {isZh ? '字段定义' : 'Columns'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setNewTblCols((prev) => [
                              ...prev,
                              {
                                id: makeId(),
                                name: '',
                                type: 'text',
                                role: 'none',
                                order: 'ASC',
                              },
                            ])
                          }
                          className="flex items-center gap-1 rounded-lg bg-brand-soft px-2.5 py-1 text-[11px] font-medium text-brand hover:brightness-95"
                        >
                          <Plus className="h-3 w-3" />
                          <span>{isZh ? '新增字段' : 'Add Column'}</span>
                        </button>
                      </div>

                      <div className="space-y-2">
                        {newTblCols.map((col) => (
                          <div
                            key={col.id}
                            className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-muted/40 p-2"
                          >
                            <input
                              type="text"
                              value={col.name}
                              onChange={(e) =>
                                setNewTblCols((prev) =>
                                  prev.map((c) =>
                                    c.id === col.id ? { ...c, name: e.target.value } : c
                                  )
                                )
                              }
                              placeholder={isZh ? '字段名' : 'column_name'}
                              className="min-w-[140px] flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                            />
                            <select
                              value={col.type}
                              onChange={(e) =>
                                setNewTblCols((prev) =>
                                  prev.map((c) =>
                                    c.id === col.id ? { ...c, type: e.target.value } : c
                                  )
                                )
                              }
                              className="w-28 rounded-lg border border-line bg-surface px-2 py-1.5 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                            >
                              {CQL_TYPES.map((tp) => (
                                <option key={tp} value={tp}>
                                  {tp}
                                </option>
                              ))}
                            </select>
                            <select
                              value={col.role}
                              onChange={(e) =>
                                setNewTblCols((prev) =>
                                  prev.map((c) =>
                                    c.id === col.id
                                      ? { ...c, role: e.target.value as KeyRole }
                                      : c
                                  )
                                )
                              }
                              className="w-32 rounded-lg border border-line bg-surface px-2 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
                            >
                              <option value="none">{isZh ? '普通列' : 'Regular'}</option>
                              <option value="pk">{isZh ? '分区键 (PK)' : 'Partition (PK)'}</option>
                              <option value="ck">{isZh ? '聚簇键 (CK)' : 'Clustering (CK)'}</option>
                            </select>
                            {col.role === 'ck' && (
                              <select
                                value={col.order}
                                onChange={(e) =>
                                  setNewTblCols((prev) =>
                                    prev.map((c) =>
                                      c.id === col.id
                                        ? {
                                            ...c,
                                            order: e.target.value as 'ASC' | 'DESC',
                                          }
                                        : c
                                    )
                                  )
                                }
                                className="w-20 rounded-lg border border-line bg-surface px-2 py-1.5 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                              >
                                <option value="ASC">ASC</option>
                                <option value="DESC">DESC</option>
                              </select>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setNewTblCols((prev) =>
                                  prev.filter((c) => c.id !== col.id)
                                )
                              }
                              className="rounded-lg p-1.5 text-ink-muted hover:bg-rose-500/10 hover:text-rose-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {createVisualState.errors.length > 0 && (
                      <div className="space-y-1 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
                        {createVisualState.errors.map((err, i) => (
                          <div key={i} className="flex items-start gap-2">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{err}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="rounded-xl border border-line bg-surface-muted/60 p-3">
                      <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                        {t('query.generatedCql')}
                      </div>
                      <pre className="whitespace-pre-wrap break-all font-mono text-xs text-brand">
                        {createVisualState.cql}
                      </pre>
                    </div>
                  </>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                        <span className="rounded-md border border-line bg-surface-muted px-2 py-0.5 font-mono">
                          {isZh
                            ? '支持 CQL 关键字与数据类型补全（Ctrl+Space）'
                            : 'CQL keyword & type autocomplete (Ctrl+Space)'}
                        </span>
                        {createCqlValidation.valid ? (
                          <span className="flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>{isZh ? '语法校验通过' : 'Valid'}</span>
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-medium text-rose-600 dark:text-rose-400">
                            <AlertTriangle className="h-3 w-3" />
                            <span>
                              {isZh
                                ? `${createCqlValidation.errors.length} 个错误`
                                : `${createCqlValidation.errors.length} error(s)`}
                            </span>
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={!newTblCql.trim()}
                        onClick={handleFormatCreateCql}
                        className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-brand-border hover:bg-surface-hover hover:text-ink disabled:opacity-40"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-brand" />
                        <span>{t('query.format')}</span>
                      </button>
                    </div>

                    <div className="overflow-hidden rounded-xl border border-line bg-surface-muted font-mono text-xs focus-within:border-brand">
                      <CodeMirror
                        value={newTblCql}
                        height="260px"
                        theme={settings.themeMode === 'dark' ? oneDark : 'light'}
                        extensions={createCqlExtensions}
                        onChange={(val) => setNewTblCql(val)}
                        basicSetup={{
                          lineNumbers: true,
                          highlightActiveLineGutter: true,
                          highlightActiveLine: true,
                          autocompletion: true,
                          bracketMatching: true,
                          closeBrackets: true,
                          indentOnInput: true,
                        }}
                        style={{
                          fontSize: `${Math.max(12, settings.editorFontSize - 1)}px`,
                          fontFamily:
                            "ui-monospace, SFMono-Regular, 'JetBrains Mono', 'Cascadia Code', Consolas, Menlo, monospace",
                        }}
                      />
                    </div>

                    {createCqlValidation.errors.length > 0 && (
                      <div className="space-y-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
                        <div className="font-semibold">
                          {isZh ? '校验未通过，请修正以下问题：' : 'Validation errors:'}
                        </div>
                        {createCqlValidation.errors.map((err, i) => (
                          <div key={i} className="flex items-start gap-2">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{err}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {createCqlValidation.warnings.length > 0 && (
                      <div className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                        {createCqlValidation.warnings.map((warn, i) => (
                          <div key={i} className="flex items-start gap-2">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{warn}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 border-t border-line bg-surface-muted/40 px-6 py-3.5">
                <button
                  type="button"
                  onClick={() => setCreateTblOpen(false)}
                  className="rounded-xl border border-line bg-surface px-4 py-2 text-xs font-medium text-ink-secondary"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={
                    submittingTbl ||
                    (createTblMode === 'visual'
                      ? createVisualState.errors.length > 0
                      : createCqlValidation.errors.length > 0)
                  }
                  onClick={() => void handleCreateTable()}
                  className="btn-brand rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  {t('query.execute')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit Table Modal (Cassandra-strict ALTER TABLE editor) */}
      <AnimatePresence>
        {editTblTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setEditTblTarget(null)}
              className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="relative z-10 flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line bg-surface-elevated shadow-card"
            >
              <div className="flex items-center justify-between border-b border-line px-6 py-4">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    {isZh ? '编辑表结构 (ALTER TABLE)' : 'Edit Table Schema'}
                  </h3>
                  <p className="font-mono text-xs text-brand">
                    {editTblTarget.keyspace}.{editTblTarget.table}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditTblTarget(null)}
                  className="rounded-lg p-1 text-ink-muted hover:bg-surface-hover"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
                <div className="rounded-xl border border-brand-border/50 bg-brand-soft/60 px-3.5 py-2.5 text-[11px] leading-relaxed text-ink-secondary">
                  {isZh
                    ? 'Cassandra 限制说明：主键（PK/CK）不可删除或改类型；仅聚簇键（CK）支持重命名；常规列支持删除或新增，且不支持跨类型修改（仅 text ↔ varchar 互为别名）。'
                    : 'Cassandra constraints: PRIMARY KEY columns cannot be dropped or retyped; only Clustering Keys (CK) can be renamed; regular columns can be added or dropped, not retyped (except text ↔ varchar aliases).'}
                </div>

                {/* Existing columns */}
                <div>
                  <div className="mb-2 text-xs font-semibold text-ink-secondary">
                    {isZh ? '已有字段' : 'Existing Columns'}
                  </div>
                  <div className="space-y-1.5">
                    {editExistingCols.map((col, idx) => {
                      const isKey = col.isPartitionKey || col.isClusteringKey;
                      return (
                        <div
                          key={col.originalName}
                          className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-opacity ${
                            col.dropped
                              ? 'border-rose-500/30 bg-rose-500/5 opacity-60'
                              : 'border-line bg-surface-muted/40'
                          }`}
                        >
                          <span className="flex w-20 shrink-0 items-center gap-1 text-[10px] font-semibold">
                            {col.isPartitionKey ? (
                              <span className="flex items-center gap-1 text-amber-500">
                                <Lock className="h-3 w-3" /> PK
                              </span>
                            ) : col.isClusteringKey ? (
                              <span className="flex items-center gap-1 text-emerald-500">
                                <KeyRound className="h-3 w-3" /> CK
                              </span>
                            ) : (
                              <span className="text-ink-muted">
                                {isZh ? '普通列' : 'REG'}
                              </span>
                            )}
                          </span>

                          <input
                            type="text"
                            value={col.name}
                            disabled={!col.isClusteringKey || col.dropped}
                            title={
                              col.isClusteringKey
                                ? isZh
                                  ? '聚簇键支持重命名'
                                  : 'Clustering key can be renamed'
                                : isZh
                                ? 'Cassandra 仅支持重命名聚簇键 (CK)'
                                : 'Only clustering keys can be renamed'
                            }
                            onChange={(e) =>
                              setEditExistingCols((prev) =>
                                prev.map((c, i) =>
                                  i === idx ? { ...c, name: e.target.value } : c
                                )
                              )
                            }
                            className={`min-w-[140px] flex-1 rounded-lg border border-line px-2.5 py-1.5 font-mono text-xs ${
                              col.isClusteringKey && !col.dropped
                                ? 'bg-surface text-ink focus:border-brand focus:outline-none'
                                : 'cursor-not-allowed bg-surface-muted text-ink-muted'
                            } ${col.dropped ? 'line-through' : ''}`}
                          />

                          <select
                            value={col.type}
                            disabled={isKey || col.dropped}
                            onChange={(e) =>
                              setEditExistingCols((prev) =>
                                prev.map((c, i) =>
                                  i === idx ? { ...c, type: e.target.value } : c
                                )
                              )
                            }
                            className={`w-32 rounded-lg border px-2 py-1.5 font-mono text-xs font-semibold ${getCqlTypeBadgeClass(
                              col.type
                            )} ${
                              !isKey && !col.dropped
                                ? 'focus:border-brand focus:outline-none'
                                : 'cursor-not-allowed opacity-85'
                            }`}
                          >
                            {Array.from(new Set([col.originalType, ...CQL_TYPES])).map(
                              (tp) => (
                                <option key={tp} value={tp}>
                                  {tp}
                                </option>
                              )
                            )}
                          </select>

                          {!isKey ? (
                            <button
                              type="button"
                              onClick={() =>
                                setEditExistingCols((prev) =>
                                  prev.map((c, i) =>
                                    i === idx ? { ...c, dropped: !c.dropped } : c
                                  )
                                )
                              }
                              title={col.dropped ? t('common.reset') : t('common.delete')}
                              className={`rounded-lg p-1.5 transition-colors ${
                                col.dropped
                                  ? 'text-brand hover:bg-brand-soft'
                                  : 'text-ink-muted hover:bg-rose-500/10 hover:text-rose-500'
                              }`}
                            >
                              {col.dropped ? (
                                <Undo2 className="h-3.5 w-3.5" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                            </button>
                          ) : (
                            <span
                              className="p-1.5 text-ink-muted/50"
                              title={isZh ? '主键列已锁定' : 'Primary key locked'}
                            >
                              <Lock className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Add new columns */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-ink-secondary">
                      {isZh ? '新增字段（仅支持普通非主键列）' : 'Add New Columns'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditAddedCols((prev) => [
                          ...prev,
                          { id: makeId(), name: '', type: 'text' },
                        ])
                      }
                      className="flex items-center gap-1 rounded-lg bg-brand-soft px-2.5 py-1 text-[11px] font-medium text-brand hover:brightness-95"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{isZh ? '新增字段' : 'Add Column'}</span>
                    </button>
                  </div>
                  {editAddedCols.length > 0 && (
                    <div className="space-y-1.5">
                      {editAddedCols.map((addCol) => (
                        <div
                          key={addCol.id}
                          className="flex items-center gap-2 rounded-xl border border-brand-border/40 bg-brand-soft/30 px-3 py-2"
                        >
                          <input
                            type="text"
                            value={addCol.name}
                            onChange={(e) =>
                              setEditAddedCols((prev) =>
                                prev.map((c) =>
                                  c.id === addCol.id ? { ...c, name: e.target.value } : c
                                )
                              )
                            }
                            placeholder={isZh ? '新字段名' : 'new_column'}
                            className="min-w-[140px] flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                          />
                          <select
                            value={addCol.type}
                            onChange={(e) =>
                              setEditAddedCols((prev) =>
                                prev.map((c) =>
                                  c.id === addCol.id ? { ...c, type: e.target.value } : c
                                )
                              )
                            }
                            className="w-28 rounded-lg border border-line bg-surface px-2 py-1.5 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                          >
                            {CQL_TYPES.map((tp) => (
                              <option key={tp} value={tp}>
                                {tp}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setEditAddedCols((prev) =>
                                prev.filter((c) => c.id !== addCol.id)
                              )
                            }
                            className="rounded-lg p-1.5 text-ink-muted hover:bg-rose-500/10 hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Feasibility Errors */}
                {editTableState.errors.length > 0 && (
                  <div className="space-y-1 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
                    {editTableState.errors.map((err, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{err}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Warnings */}
                {editTableState.warnings.length > 0 && (
                  <div className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                    {editTableState.warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Generated ALTER TABLE preview */}
                {editTableState.statements.length > 0 && (
                  <div className="rounded-xl border border-line bg-surface-muted/60 p-3">
                    <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                      {isZh ? '待执行 CQL 预览' : 'Pending ALTER TABLE Statements'}
                    </div>
                    <pre className="whitespace-pre-wrap break-all font-mono text-xs text-brand">
                      {editTableState.statements.join('\n')}
                    </pre>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 border-t border-line bg-surface-muted/40 px-6 py-3.5">
                <button
                  type="button"
                  onClick={() => setEditTblTarget(null)}
                  className="rounded-xl border border-line bg-surface px-4 py-2 text-xs font-medium text-ink-secondary"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={submittingEdit || editTableState.errors.length > 0}
                  onClick={() => void handleApplyTableEdit()}
                  className="btn-brand rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  {isZh ? '应用修改' : 'Apply Changes'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={
          confirmAction?.type === 'drop-ks'
            ? t('schemaMgr.dropKeyspaceTitle')
            : confirmAction?.type === 'truncate-tbl'
            ? t('schemaMgr.truncateTableTitle')
            : t('schemaMgr.dropTableTitle')
        }
        message={
          confirmAction?.type === 'drop-ks'
            ? t('schemaMgr.dropKeyspaceConfirm', { name: confirmAction.keyspace })
            : confirmAction?.type === 'truncate-tbl'
            ? t('schemaMgr.truncateTableConfirm', {
                name: `${confirmAction.keyspace}.${confirmAction.table}`,
              })
            : t('schemaMgr.dropTableConfirm', {
                name: `${confirmAction?.keyspace}.${confirmAction?.table}`,
              })
        }
        danger
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => void handleConfirmAction()}
      />
    </div>
  );
}
