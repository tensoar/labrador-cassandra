import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronRight,
  Columns3,
  Copy,
  Database,
  Eraser,
  FileCode2,
  KeyRound,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  Table2,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import { formatConnectionNodes } from '../../shared/types';
import { Logo } from './Logo';
import type { ConnectionConfig } from '../../shared/types';
import { ConfirmModal } from './modals/ConfirmModal';
import {
  SchemaModals,
  type DdlModalState,
  type EditTableTarget,
  type SchemaConfirmAction,
} from './modals/SchemaModals';
import { getCqlTypeBadgeClass } from '../utils/cqlDdlUtils';

export function Sidebar() {
  const { t } = useI18n();
  const {
    connections,
    selectedConnectionId,
    connectedMap,
    connectingMap,
    schemaMap,
    schemaLoadingMap,
    sidebarCollapsed,
    setSelectedConnection,
    setActiveTab,
    openNewConnectionModal,
    openEditConnectionModal,
    deleteConnection,
    connectCluster,
    refreshSchema,
    setCqlDraft,
    executeQuery,
    toast,
  } = useAppStore();

  const [connSearch, setConnSearch] = useState('');
  const [schemaSearch, setSchemaSearch] = useState('');
  const [showSystem, setShowSystem] = useState(false);
  const [expandedKs, setExpandedKs] = useState<Record<string, boolean>>({});
  const [expandedTables, setExpandedTables] = useState<Record<string, boolean>>({});
  const [deleteTarget, setDeleteTarget] = useState<ConnectionConfig | null>(null);

  // Integrated Schema Management Modals
  const [ddlModal, setDdlModal] = useState<DdlModalState | null>(null);
  const [createKsOpen, setCreateKsOpen] = useState(false);
  const [createTblKeyspace, setCreateTblKeyspace] = useState<string | null>(null);
  const [editTblTarget, setEditTblTarget] = useState<EditTableTarget | null>(null);
  const [schemaConfirm, setSchemaConfirm] = useState<SchemaConfirmAction | null>(null);
  const [tooltip, setTooltip] = useState<{
    text: string;
    x: number;
    y: number;
  } | null>(null);

  const showTip = (text: string) => (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({
      text,
      x: rect.left + rect.width / 2,
      y: rect.top - 6,
    });
  };
  const hideTip = () => setTooltip(null);

  const filteredConnections = useMemo(() => {
    const q = connSearch.trim().toLowerCase();
    if (!q) return connections;
    return connections.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        formatConnectionNodes(c.nodes).toLowerCase().includes(q) ||
        c.datacenter.toLowerCase().includes(q)
    );
  }, [connections, connSearch]);

  const activeSchema = selectedConnectionId ? schemaMap[selectedConnectionId] || [] : [];
  const isSelectedConnected = Boolean(
    selectedConnectionId && connectedMap[selectedConnectionId]
  );
  const isSchemaLoading = Boolean(
    selectedConnectionId && schemaLoadingMap[selectedConnectionId]
  );

  const filteredSchema = useMemo(() => {
    const q = schemaSearch.trim().toLowerCase();
    return activeSchema
      .filter((ks) => showSystem || !ks.isSystem || q.length > 0)
      .map((ks) => {
        if (!q) return ks;
        const ksMatch = ks.name.toLowerCase().includes(q);
        const tables = ks.tables.filter(
          (tbl) =>
            ksMatch ||
            tbl.name.toLowerCase().includes(q) ||
            tbl.columns.some((col) => col.name.toLowerCase().includes(q))
        );
        if (!ksMatch && tables.length === 0) return null;
        return { ...ks, tables: ksMatch ? ks.tables : tables };
      })
      .filter((ks): ks is NonNullable<typeof ks> => ks !== null);
  }, [activeSchema, schemaSearch, showSystem]);

  if (sidebarCollapsed) return null;

  const handleQuickQuery = async (ksName: string, tableName: string) => {
    if (!selectedConnectionId) return;
    const cql = `SELECT * FROM "${ksName}"."${tableName}" LIMIT 100;`;
    setCqlDraft(selectedConnectionId, cql);
    setActiveTab('console');
    await executeQuery(selectedConnectionId, cql);
  };

  const handleOpenKeyspaceDdl = async (ksName: string) => {
    if (!selectedConnectionId || !window.labrador) return;
    try {
      const details = await window.labrador.listKeyspaceDetails(selectedConnectionId);
      const found = details.find((d) => d.name === ksName);
      if (!found) {
        toast('error', `Keyspace "${ksName}" not found`);
        return;
      }
      setDdlModal({
        title: t('schemaMgr.keyspaceDdlTitle'),
        subtitle: ksName,
        cql: found.ddl,
      });
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleOpenTableDdl = async (ksName: string, tableName: string) => {
    if (!selectedConnectionId || !window.labrador) return;
    try {
      const detail = await window.labrador.getTableDetail(
        selectedConnectionId,
        ksName,
        tableName
      );
      setDdlModal({
        title: t('schemaMgr.tableDdlTitle'),
        subtitle: `${ksName}.${tableName}`,
        cql: detail.ddl,
      });
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast('success', t('common.copied'));
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDoubleClickConn = async (conn: ConnectionConfig) => {
    if (connectedMap[conn.id]) {
      setSelectedConnection(conn.id);
      setActiveTab('console');
      return;
    }
    try {
      await connectCluster(conn.id);
      toast('success', t('connection.connectedSuccess', { name: conn.name }));
    } catch (err) {
      toast(
        'error',
        t('connection.connectFailed', {
          error: err instanceof Error ? err.message : String(err),
        })
      );
    }
  };

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-line bg-surface">
      {/* Brand Header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
        <div className="flex items-center gap-2.5">
          <Logo size={30} />
          <div className="leading-tight">
            <div className="text-sm font-bold tracking-tight text-ink">
              Labrador
            </div>
            <div className="text-[10px] font-medium uppercase tracking-widest text-brand">
              Cassandra
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={openNewConnectionModal}
          onMouseEnter={showTip(t('nav.newConnection'))} onMouseLeave={hideTip} aria-label={t('nav.newConnection')}
          className="btn-brand flex h-7 w-7 items-center justify-center rounded-lg shadow-soft"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      {/* Connections Section */}
      <div
        className={`flex flex-col border-b border-line ${
          isSelectedConnected ? 'max-h-[42%]' : 'flex-1'
        }`}
      >
        <div className="flex items-center justify-between px-3.5 pt-3 pb-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            {t('nav.connections')} ({connections.length})
          </span>
        </div>

        {connections.length > 3 && (
          <div className="px-3 pb-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              <input
                type="text"
                value={connSearch}
                onChange={(e) => setConnSearch(e.target.value)}
                placeholder={t('nav.searchConnections')}
                className="w-full rounded-lg border border-line bg-surface-muted py-1.5 pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
              />
            </div>
          </div>
        )}

        <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-2.5">
          {filteredConnections.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
              <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-surface-muted text-ink-muted">
                <Server className="h-5 w-5" />
              </div>
              <p className="text-xs font-medium text-ink-secondary">
                {t('nav.noConnections')}
              </p>
              <p className="mt-1 text-[11px] text-ink-muted">
                {t('nav.noConnectionsHint')}
              </p>
            </div>
          ) : (
            filteredConnections.map((conn) => {
              const selected = conn.id === selectedConnectionId;
              const isConn = Boolean(connectedMap[conn.id]);
              const isLoading = Boolean(connectingMap[conn.id]);
              return (
                <div
                  key={conn.id}
                  onClick={() => setSelectedConnection(conn.id)}
                  onDoubleClick={() => handleDoubleClickConn(conn)}
                  className={`group flex cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 transition-all ${
                    selected
                      ? 'bg-brand-soft text-brand ring-1 ring-brand-border'
                      : 'text-ink hover:bg-surface-hover'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-ink-secondary">
                      <Server className="h-4 w-4" />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-surface ${
                          isConn
                            ? 'bg-emerald-500'
                            : isLoading
                            ? 'animate-pulse bg-amber-400'
                            : 'bg-slate-400/70'
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-ink">
                        {conn.name}
                      </div>
                      <div className="truncate font-mono text-[10px] text-ink-muted">
                        {formatConnectionNodes(conn.nodes)}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditConnectionModal(conn);
                      }}
                      onMouseEnter={showTip(t('common.edit'))} onMouseLeave={hideTip} aria-label={t('common.edit')}
                      className="rounded-md p-1 text-ink-muted hover:bg-surface hover:text-ink"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTarget(conn);
                      }}
                      onMouseEnter={showTip(t('common.delete'))} onMouseLeave={hideTip} aria-label={t('common.delete')}
                      className="rounded-md p-1 text-ink-muted hover:bg-rose-500/10 hover:text-rose-500"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Schema Tree Section */}
      {isSelectedConnected && selectedConnectionId && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between px-3.5 pt-3 pb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              {t('nav.schema')}
            </span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setCreateKsOpen(true)}
                onMouseEnter={showTip(t('schemaMgr.newKeyspace'))} onMouseLeave={hideTip} aria-label={t('schemaMgr.newKeyspace')}
                className="rounded-md p-1 text-brand transition-colors hover:bg-brand-soft"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={isSchemaLoading}
                onClick={() => refreshSchema(selectedConnectionId, true)}
                onMouseEnter={showTip(t('common.refresh'))} onMouseLeave={hideTip} aria-label={t('common.refresh')}
                className="rounded-md p-1 text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSchemaLoading ? 'animate-spin text-brand' : ''}`}
                />
              </button>
            </div>
          </div>

          <div className="space-y-1.5 px-3 pb-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              <input
                type="text"
                value={schemaSearch}
                onChange={(e) => setSchemaSearch(e.target.value)}
                placeholder={t('nav.searchSchema')}
                className="w-full rounded-lg border border-line bg-surface-muted py-1.5 pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-1.5 px-0.5 text-[11px] text-ink-muted hover:text-ink-secondary">
              <input
                type="checkbox"
                checked={showSystem}
                onChange={(e) => setShowSystem(e.target.checked)}
                className="h-3 w-3 rounded accent-[var(--brand-primary)]"
              />
              <span>{t('nav.showSystemKeyspaces')}</span>
            </label>
          </div>

          <div className="flex-1 overflow-y-auto px-2 pb-3">
            {filteredSchema.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-ink-muted">
                {isSchemaLoading ? t('common.loading') : t('common.empty')}
              </div>
            ) : (
              <div className="space-y-0.5">
                {filteredSchema.map((ks) => {
                  const ksOpen = Boolean(expandedKs[ks.name] || schemaSearch.trim());
                  return (
                    <div key={ks.name}>
                      <div className="group flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-hover">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedKs((prev) => ({
                              ...prev,
                              [ks.name]: !prev[ks.name],
                            }))
                          }
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        >
                          {ksOpen ? (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                          )}
                          <Database className="h-3.5 w-3.5 shrink-0 text-brand" />
                          <span className="truncate flex-1">{ks.name}</span>
                          <span className="text-[10px] text-ink-muted group-hover:hidden">
                            {ks.tables.length}
                          </span>
                        </button>
                        <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
                          {!ks.isSystem && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCreateTblKeyspace(ks.name);
                              }}
                              onMouseEnter={showTip(t('schemaMgr.newTable'))} onMouseLeave={hideTip} aria-label={t('schemaMgr.newTable')}
                              className="rounded p-0.5 text-brand hover:bg-brand-soft"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleOpenKeyspaceDdl(ks.name);
                            }}
                            onMouseEnter={showTip(t('schemaMgr.viewKeyspaceCql'))} onMouseLeave={hideTip} aria-label={t('schemaMgr.viewKeyspaceCql')}
                            className="rounded p-0.5 text-ink-muted hover:bg-surface hover:text-brand"
                          >
                            <FileCode2 className="h-3 w-3" />
                          </button>
                          {!ks.isSystem && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSchemaConfirm({ type: 'drop-ks', keyspace: ks.name });
                              }}
                              onMouseEnter={showTip(t('common.delete'))} onMouseLeave={hideTip} aria-label={t('common.delete')}
                              className="rounded p-0.5 text-ink-muted hover:bg-rose-500/10 hover:text-rose-500"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {ksOpen && (
                        <div className="ml-3.5 space-y-0.5 border-l border-line pl-1.5">
                          {ks.tables.map((tbl) => {
                            const tblKey = `${ks.name}.${tbl.name}`;
                            const tblOpen = Boolean(expandedTables[tblKey]);
                            return (
                              <div key={tblKey}>
                                <div className="group flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-surface-hover">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedTables((prev) => ({
                                        ...prev,
                                        [tblKey]: !prev[tblKey],
                                      }))
                                    }
                                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                                  >
                                    {tblOpen ? (
                                      <ChevronDown className="h-3 w-3 shrink-0 text-ink-muted" />
                                    ) : (
                                      <ChevronRight className="h-3 w-3 shrink-0 text-ink-muted" />
                                    )}
                                    <Table2 className="h-3 w-3 shrink-0 text-sky-500" />
                                    <span className="truncate">{tbl.name}</span>
                                  </button>
                                  <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
                                    <button
                                      type="button"
                                      onClick={() => handleQuickQuery(ks.name, tbl.name)}
                                      onMouseEnter={showTip(t('query.quickSelect'))} onMouseLeave={hideTip} aria-label={t('query.quickSelect')}
                                      className="rounded p-0.5 text-brand hover:bg-brand-soft"
                                    >
                                      <Play className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleOpenTableDdl(ks.name, tbl.name)}
                                      onMouseEnter={showTip(t('schemaMgr.viewCql'))} onMouseLeave={hideTip} aria-label={t('schemaMgr.viewCql')}
                                      className="rounded p-0.5 text-indigo-500 hover:bg-indigo-500/10 dark:text-indigo-400"
                                    >
                                      <FileCode2 className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleCopyText(tblKey)}
                                      onMouseEnter={showTip(t('common.copy'))} onMouseLeave={hideTip} aria-label={t('common.copy')}
                                      className="rounded p-0.5 text-sky-500 hover:bg-sky-500/10 dark:text-sky-400"
                                    >
                                      <Copy className="h-3 w-3" />
                                    </button>
                                    {!ks.isSystem && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setEditTblTarget({
                                              keyspace: ks.name,
                                              table: tbl.name,
                                              columns: tbl.columns,
                                            })
                                          }
                                          onMouseEnter={showTip(t('common.edit'))} onMouseLeave={hideTip} aria-label={t('common.edit')}
                                          className="rounded p-0.5 text-amber-500 hover:bg-amber-500/10 dark:text-amber-400"
                                        >
                                          <Pencil className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSchemaConfirm({
                                              type: 'truncate-tbl',
                                              keyspace: ks.name,
                                              table: tbl.name,
                                            })
                                          }
                                          onMouseEnter={showTip(t('schemaMgr.truncate'))} onMouseLeave={hideTip} aria-label={t('schemaMgr.truncate')}
                                          className="rounded p-0.5 text-rose-500 hover:bg-rose-500/10 dark:text-rose-400"
                                        >
                                          <Eraser className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSchemaConfirm({
                                              type: 'drop-tbl',
                                              keyspace: ks.name,
                                              table: tbl.name,
                                            })
                                          }
                                          onMouseEnter={showTip(t('common.delete'))} onMouseLeave={hideTip} aria-label={t('common.delete')}
                                          className="rounded p-0.5 text-rose-500 hover:bg-rose-500/10 dark:text-rose-400"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>

                                {tblOpen && (
                                  <div className="ml-4 space-y-0.5 border-l border-line/70 py-0.5 pl-2">
                                    {tbl.columns.map((col) => (
                                      <button
                                        key={col.name}
                                        type="button"
                                        onClick={() => handleCopyText(col.name)}
                                        className="flex w-full items-center justify-between gap-1.5 rounded px-1.5 py-0.5 text-left text-[11px] font-medium text-ink hover:bg-surface-hover"
                                      >
                                        <span className="flex min-w-0 items-center gap-1.5">
                                          {col.isPartitionKey ? (
                                            <KeyRound className="h-3 w-3 shrink-0 text-amber-500" />
                                          ) : col.isClusteringKey ? (
                                            <KeyRound className="h-3 w-3 shrink-0 text-emerald-500" />
                                          ) : (
                                            <Columns3 className="h-3 w-3 shrink-0 text-ink-muted" />
                                          )}
                                          <span className="truncate font-mono">
                                            {col.name}
                                          </span>
                                        </span>
                                        <span
                                          className={`shrink-0 rounded border px-1 py-0.2 font-mono text-[9px] font-semibold ${getCqlTypeBadgeClass(
                                            col.typeName
                                          )}`}
                                        >
                                          {col.typeName}
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={t('connection.deleteConfirmTitle')}
        message={t('connection.deleteConfirmMessage', {
          name: deleteTarget?.name || '',
        })}
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteConnection(deleteTarget.id);
            toast('success', t('connection.deletedSuccess'));
            setDeleteTarget(null);
          }
        }}
      />

      {selectedConnectionId && (
        <SchemaModals
          connId={selectedConnectionId}
          ddlModal={ddlModal}
          onCloseDdl={() => setDdlModal(null)}
          createKsOpen={createKsOpen}
          onCloseCreateKs={() => setCreateKsOpen(false)}
          createTblKeyspace={createTblKeyspace}
          onCloseCreateTbl={() => setCreateTblKeyspace(null)}
          editTblTarget={editTblTarget}
          onCloseEditTbl={() => setEditTblTarget(null)}
          confirmAction={schemaConfirm}
          onCloseConfirm={() => setSchemaConfirm(null)}
          onSchemaChanged={() => refreshSchema(selectedConnectionId, true)}
        />
      )}
      {tooltip &&
        createPortal(
          <div
            className="pointer-events-none fixed z-[9999] -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border border-slate-700/80 bg-slate-900 px-2 py-1 text-[11px] font-medium text-white shadow-lg dark:border-line dark:bg-surface-elevated dark:text-ink"
            style={{ left: tooltip.x, top: Math.max(8, tooltip.y) }}
          >
            {tooltip.text}
          </div>,
          document.body
        )}
    </aside>
  );
}
