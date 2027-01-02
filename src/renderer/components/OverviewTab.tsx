import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  HardDrive,
  Layers,
  Loader2,
  Pencil,
  Plug,
  PlugZap,
  RefreshCw,
  Server,
  ShieldCheck,
  Copy,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import { formatConnectionNodes, type ReplicationRiskItem, type TableSizeEstimate } from '../../shared/types';
import { ConfirmModal } from './modals/ConfirmModal';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(2)} ${units[idx]}`;
}

export function OverviewTab() {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh-CN';
  const {
    connections,
    selectedConnectionId,
    connectedMap,
    connectingMap,
    schemaMap,
    settings,
    connectCluster,
    disconnectCluster,
    openEditConnectionModal,
    deleteConnection,
    toast,
  } = useAppStore();

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activeRisk, setActiveRisk] = useState<ReplicationRiskItem | null>(null);

  // On-demand size_estimates state (never auto-runs on connect)
  const [estKeyspace, setEstKeyspace] = useState('');
  const [estLoading, setEstLoading] = useState(false);
  const [estRows, setEstRows] = useState<TableSizeEstimate[] | null>(null);
  const [estLoadedKs, setEstLoadedKs] = useState('');

  const conn = connections.find((c) => c.id === selectedConnectionId) || null;
  const overview = conn ? connectedMap[conn.id] || null : null;
  const isConnected = Boolean(overview);
  const isConnecting = conn ? Boolean(connectingMap[conn.id]) : false;

  const userKeyspaces = useMemo(() => {
    if (!conn) return [];
    const list = schemaMap[conn.id] || [];
    return list.filter((ks) => !ks.isSystem).map((ks) => ks.name);
  }, [conn, schemaMap]);

  const allKeyspaces = useMemo(() => {
    if (!conn) return [];
    return (schemaMap[conn.id] || []).map((ks) => ks.name);
  }, [conn, schemaMap]);

  useEffect(() => {
    setEstRows(null);
    setEstLoadedKs('');
  }, [conn?.id]);

  useEffect(() => {
    if (!estKeyspace) {
      if (userKeyspaces.length > 0) setEstKeyspace(userKeyspaces[0]);
      else if (allKeyspaces.length > 0) setEstKeyspace(allKeyspaces[0]);
    } else if (allKeyspaces.length > 0 && !allKeyspaces.includes(estKeyspace)) {
      setEstKeyspace(userKeyspaces[0] || allKeyspaces[0] || '');
    }
  }, [userKeyspaces, allKeyspaces, estKeyspace]);

  const dcSummary = useMemo(() => {
    if (!overview) return [];
    const map = new Map<string, { up: number; total: number }>();
    for (const h of overview.hosts) {
      const cur = map.get(h.datacenter) ?? { up: 0, total: 0 };
      cur.total += 1;
      if (h.isUp) cur.up += 1;
      map.set(h.datacenter, cur);
    }
    return Array.from(map.entries());
  }, [overview]);

  const upHostCount = useMemo(
    () => (overview ? overview.hosts.filter((h) => h.isUp).length : 0),
    [overview]
  );

  const autoLoadSizeEstimates = settings.loadSizeEstimatesOnConnect !== false;
  useEffect(() => {
    if (!window.labrador || !isConnected || !autoLoadSizeEstimates || !estKeyspace || !conn?.id) return;
    if (estLoadedKs === estKeyspace) return;
    let cancelled = false;
    setEstLoading(true);
    window.labrador
      .getSizeEstimates(conn.id, estKeyspace)
      .then((rows) => {
        if (!cancelled) {
          setEstRows(rows);
          setEstLoadedKs(estKeyspace);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          toast('error', err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setEstLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isConnected, autoLoadSizeEstimates, estKeyspace, conn?.id, estLoadedKs, toast]);

  if (!conn) return null;

  const handleConnect = async () => {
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

  const handleRefreshOverview = async () => {
    if (!window.labrador || !isConnected || refreshing) return;
    setRefreshing(true);
    try {
      const fresh = await window.labrador.refreshOverview(conn.id);
      useAppStore.setState((s) => ({
        connectedMap: { ...s.connectedMap, [conn.id]: fresh },
      }));
      toast('success', isZh ? '集群概览已刷新' : 'Cluster overview refreshed');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setRefreshing(false);
    }
  };

  const loadSizeEstimatesFor = async (targetKs: string) => {
    if (!window.labrador || !targetKs || !conn) return;
    setEstLoading(true);
    try {
      const rows = await window.labrador.getSizeEstimates(conn.id, targetKs);
      setEstRows(rows);
      setEstLoadedKs(targetKs);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setEstLoading(false);
    }
  };

  const handleLoadSizeEstimates = async () => {
    if (!estKeyspace || estLoading) return;
    await loadSizeEstimatesFor(estKeyspace);
  };

  const summary = overview?.schemaSummary;
  const risks = summary?.replicationRisks || [];

  return (
    <div className="h-full overflow-y-auto bg-surface-canvas p-3">
      <div className="w-full space-y-3">
        {/* Hero Card */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3.5 shadow-soft">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-glow"
              style={{ backgroundImage: 'var(--brand-gradient)' }}
            >
              <Server className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-base font-bold text-ink">{conn.name}</h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    isConnected
                      ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                      : 'bg-surface-muted text-ink-muted'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isConnected ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  />
                  {isConnected ? t('nav.connected') : t('nav.disconnected')}
                </span>
                {overview?.sslEnabled && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="h-3 w-3" />
                    {overview.sslMtls ? 'mTLS' : 'SSL/TLS'}
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate font-mono text-[11px] text-ink-secondary">
                {formatConnectionNodes(conn.nodes)} · {conn.datacenter}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isConnected && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void handleRefreshOverview()}
                className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-brand' : ''}`} />
                <span>{t('common.refresh')}</span>
              </button>
            )}
            {isConnected ? (
              <button
                type="button"
                onClick={async () => {
                  await disconnectCluster(conn.id);
                  toast('info', t('connection.disconnectedSuccess'));
                }}
                className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
              >
                <PlugZap className="h-3.5 w-3.5" />
                <span>{t('connection.disconnect')}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isConnecting}
                onClick={handleConnect}
                className="btn-brand flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold shadow-soft disabled:opacity-60"
              >
                <Plug className="h-3.5 w-3.5" />
                <span>
                  {isConnecting ? t('nav.connecting') : t('connection.connect')}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => openEditConnectionModal(conn)}
              className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>{t('common.edit')}</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-rose-500 hover:border-rose-500/30 hover:bg-rose-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t('common.delete')}</span>
            </button>
          </div>
        </div>

        {/* Metrics Grid */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: t('connection.clusterName'),
              value: overview?.clusterName || '—',
              sub: overview?.coordinatorAddress
                ? `Coordinator: ${overview.coordinatorAddress}`
                : undefined,
              icon: Server,
            },
            {
              label: t('connection.keyspaceCount'),
              value: overview ? String(overview.keyspaceCount) : '—',
              sub: summary
                ? isZh
                  ? `业务 ${summary.userKeyspaceCount} · 系统 ${summary.systemKeyspaceCount}`
                  : `User ${summary.userKeyspaceCount} · Sys ${summary.systemKeyspaceCount}`
                : undefined,
              icon: Database,
            },
            {
              label: t('connection.hostCount'),
              value: overview ? `${upHostCount}/${overview.hostCount}` : '—',
              sub: overview ? `UP · ${overview.latencyMs} ms` : undefined,
              icon: Activity,
            },
            {
              label: isZh ? '表与 Schema 对象' : 'Tables & Schema',
              value: summary ? String(summary.tableCount) : '—',
              sub: summary
                ? isZh
                  ? `视图 ${summary.viewCount} · 索引 ${summary.indexCount} · UDT ${summary.typeCount}`
                  : `Views ${summary.viewCount} · Idx ${summary.indexCount} · UDT ${summary.typeCount}`
                : undefined,
              icon: Layers,
            },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className="rounded-xl border border-line bg-surface px-4 py-3 shadow-soft"
              >
                <div className="flex items-center justify-between text-ink-muted">
                  <span className="text-[11px] font-medium">{kpi.label}</span>
                  <Icon className="h-3.5 w-3.5 text-brand" />
                </div>
                <div className="mt-1 truncate font-mono text-xl font-bold text-ink">
                  {kpi.value}
                </div>
                {kpi.sub && (
                  <div className="mt-0.5 truncate font-mono text-[10px] text-ink-muted">
                    {kpi.sub}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {isConnected && overview ? (
          <>
            {/* 1. Protocol & Consistency Strip + 3. Replication Risk */}
            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-xl border border-line bg-surface px-4 py-3 shadow-soft">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-ink">
                    {isZh ? '协议与 Schema 一致性' : 'Protocol & Schema Consistency'}
                  </h2>
                  {overview.schemaConsistent === false ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="h-3 w-3" />
                      {isZh ? 'Schema 不一致' : 'Schema Mismatch'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-3 w-3" />
                      {isZh ? '各节点一致' : 'Consistent'}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                  <div className="min-w-[82px] shrink-0 rounded-lg bg-surface-muted/60 px-3 py-2">
                    <div className="text-[11px] text-ink-muted">CQL</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-ink">
                      {overview.cqlVersion || '—'}
                    </div>
                  </div>
                  <div className="min-w-[82px] shrink-0 rounded-lg bg-surface-muted/60 px-3 py-2">
                    <div className="text-[11px] text-ink-muted">
                      {isZh ? '原生协议' : 'Protocol'}
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-ink">
                      {overview.nativeProtocolVersion || '—'}
                    </div>
                  </div>
                  <div className="min-w-[160px] flex-[1.5] rounded-lg bg-surface-muted/60 px-3 py-2">
                    <div className="text-[11px] text-ink-muted">Partitioner</div>
                    <div
                      className="mt-0.5 truncate font-mono text-sm font-semibold text-ink"
                      title={overview.partitioner}
                    >
                      {overview.partitioner || '—'}
                    </div>
                  </div>
                  <div className="min-w-[120px] flex-1 rounded-lg bg-surface-muted/60 px-3 py-2">
                    <div className="text-[11px] text-ink-muted">Schema Ver</div>
                    <div
                      className="mt-0.5 truncate font-mono text-sm font-semibold text-ink"
                      title={overview.schemaVersion}
                    >
                      {overview.schemaVersion ? overview.schemaVersion.slice(0, 8) : '—'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-line bg-surface px-4 py-3 shadow-soft">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-ink">
                    {isZh ? '复制策略体检' : 'Replication Check'}
                  </h2>
                  {risks.length === 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-3 w-3" />
                      {isZh ? '无风险项' : 'Healthy'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="h-3 w-3" />
                      {risks.length} {isZh ? '项提醒' : 'Notice(s)'}
                    </span>
                  )}
                </div>
                {risks.length === 0 ? (
                  <p className="text-xs text-ink-secondary">
                    {isZh
                      ? '所有业务 Keyspace 均使用 NetworkTopologyStrategy 且 RF ≥ 2。'
                      : 'All user keyspaces use NetworkTopologyStrategy with RF ≥ 2.'}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {risks.slice(0, 8).map((r) => (
                      <button
                        key={r.keyspace}
                        type="button"
                        onClick={() => setActiveRisk(r)}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] transition-all hover:brightness-95 ${
                          r.level === 'warning'
                            ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                            : 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                        }`}
                      >
                        <span className="font-semibold">{r.keyspace}</span>
                        <span className="opacity-75">
                          ({r.strategy} · {r.detail})
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 2. Enhanced Host Topology */}
            <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-soft">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
                <h2 className="text-xs font-semibold text-ink">
                  {t('connection.hostTopology')}
                </h2>
                <div className="flex flex-wrap items-center gap-1.5">
                  {dcSummary.map(([dc, stats]) => (
                    <span
                      key={dc}
                      className="rounded-md bg-surface-muted px-2 py-0.5 font-mono text-[10px] font-medium text-ink-secondary"
                    >
                      {dc}: {stats.up}/{stats.total} UP
                    </span>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-muted/60 text-ink-secondary">
                    <tr>
                      <th className="px-4 py-2 font-semibold">
                        {t('connection.address')}
                      </th>
                      <th className="px-4 py-2 font-semibold">
                        {t('connection.datacenter')}
                      </th>
                      <th className="px-4 py-2 font-semibold">
                        {t('connection.rack')}
                      </th>
                      <th className="px-4 py-2 font-semibold">
                        {t('connection.version')}
                      </th>
                      <th className="px-4 py-2 font-semibold">Tokens</th>
                      <th className="px-4 py-2 font-semibold">Schema</th>
                      <th className="px-4 py-2 font-semibold">Host ID</th>
                      <th className="px-4 py-2 font-semibold">
                        {t('connection.nodeState')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.hosts.map((host) => (
                      <tr
                        key={host.address}
                        className="border-t border-line/70 hover:bg-surface-muted/40"
                      >
                        <td className="px-4 py-2 font-mono text-ink">{host.address}</td>
                        <td className="px-4 py-2 font-mono text-ink-secondary">
                          {host.datacenter}
                        </td>
                        <td className="px-4 py-2 font-mono text-ink-secondary">
                          {host.rack}
                        </td>
                        <td className="px-4 py-2 font-mono text-ink-secondary">
                          {host.cassandraVersion}
                        </td>
                        <td className="px-4 py-2 font-mono text-ink-secondary">
                          {host.tokenCount !== undefined ? host.tokenCount : '—'}
                        </td>
                        <td className="px-4 py-2 font-mono">
                          {host.schemaVersion ? (
                            <span
                              title={host.schemaVersion}
                              className={
                                host.schemaMismatch
                                  ? 'rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400'
                                  : 'text-ink-secondary'
                              }
                            >
                              {host.schemaVersion.slice(0, 8)}
                            </span>
                          ) : (
                            <span className="text-ink-muted">—</span>
                          )}
                        </td>
                        <td
                          className="px-4 py-2 font-mono text-[11px] text-ink-muted"
                          title={host.hostId}
                        >
                          {host.hostId ? host.hostId.slice(0, 8) : '—'}
                        </td>
                        <td className="px-4 py-2">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              host.isUp
                                ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                                : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                host.isUp ? 'bg-emerald-500' : 'bg-rose-500'
                              }`}
                            />
                            {host.isUp ? t('connection.up') : t('connection.down')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 4. On-Demand Table Size Estimates (system.size_estimates) */}
            <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-soft">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <HardDrive className="h-3.5 w-3.5 text-brand" />
                  <h2 className="text-xs font-semibold text-ink">
                    {isZh
                      ? '表规模估算（查询 system.size_estimates 估算，可在设置中关闭）'
                      : 'Table Size Estimates (queries system.size_estimates; toggle in Settings)'}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={estKeyspace}
                    onChange={(e) => setEstKeyspace(e.target.value)}
                    disabled={allKeyspaces.length === 0}
                    className="rounded-lg border border-line bg-surface-muted px-2.5 py-1 font-mono text-[11px] text-ink focus:border-brand focus:outline-none"
                  >
                    {allKeyspaces.map((ks) => (
                      <option key={ks} value={ks}>
                        {ks}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!estKeyspace || estLoading}
                    onClick={() => void handleLoadSizeEstimates()}
                    className="btn-brand flex items-center gap-1.5 rounded-lg px-3 py-1 text-[11px] font-semibold disabled:opacity-50"
                  >
                    {estLoading ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <HardDrive className="h-3 w-3" />
                    )}
                    <span>{isZh ? '查询估算' : 'Estimate'}</span>
                  </button>
                </div>
              </div>

              {estRows === null ? (
                <div className="px-4 py-5 text-center text-xs text-ink-muted">
                  {isZh
                    ? autoLoadSizeEstimates
                      ? '正在准备估算数据，或点击右上角「查询估算」手动刷新。'
                      : '已在设置中关闭连接时自动加载；请选择单个 Keyspace 后点击「查询估算」。'
                    : autoLoadSizeEstimates
                    ? 'Ready to load estimates, or click Estimate to refresh.'
                    : 'Auto-load is disabled in Settings. Select a keyspace and click Estimate.'}
                </div>
              ) : estRows.length === 0 ? (
                <div className="px-4 py-5 text-center text-xs text-ink-muted">
                  {isZh
                    ? `${estLoadedKs} 暂无估算数据（刚建表或当前节点暂无该库分区范围时可能为空）。`
                    : `No size estimate rows found for "${estLoadedKs}".`}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-muted/60 text-ink-secondary">
                      <tr>
                        <th className="px-4 py-2 font-semibold">
                          {isZh ? '表名' : 'Table'}
                        </th>
                        <th className="px-4 py-2 font-semibold">
                          {isZh ? '分片范围数' : 'Ranges'}
                        </th>
                        <th className="px-4 py-2 font-semibold">
                          {isZh ? '估算分区数' : 'Est. Partitions'}
                        </th>
                        <th className="px-4 py-2 font-semibold">
                          {isZh ? '平均分区大小' : 'Mean Partition'}
                        </th>
                        <th className="px-4 py-2 font-semibold">
                          {isZh ? '估算体积' : 'Est. Size'}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {estRows.map((row) => (
                        <tr
                          key={`${row.keyspace}.${row.table}`}
                          className="border-t border-line/70 hover:bg-surface-muted/40"
                        >
                          <td className="px-4 py-2 font-mono font-medium text-ink">
                            {row.table}
                          </td>
                          <td className="px-4 py-2 font-mono text-ink-secondary">
                            {row.rangeCount.toLocaleString()}
                          </td>
                          <td className="px-4 py-2 font-mono text-ink-secondary">
                            {row.partitionsCount.toLocaleString()}
                          </td>
                          <td className="px-4 py-2 font-mono text-ink-secondary">
                            {formatBytes(row.meanPartitionSize)}
                          </td>
                          <td className="px-4 py-2 font-mono font-semibold text-brand">
                            {formatBytes(row.estimatedBytes)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="rounded-xl border border-dashed border-line bg-surface p-8 text-center text-sm text-ink-secondary">
            {t('connection.notConnectedHint')}
          </div>
        )}
      </div>

      {/* Replication Risk Detail Modal */}
      {activeRisk && (() => {
        const isSimple = activeRisk.strategy === 'SimpleStrategy';
        const isRf1 = activeRisk.detail.includes('=1');
        const dcName = overview?.datacenter || conn.datacenter || 'datacenter1';
        const recommendedCql = `ALTER KEYSPACE "${activeRisk.keyspace}" WITH replication = {'class': 'NetworkTopologyStrategy', '${dcName}': 3};`;
        const summaryText = isZh
          ? isSimple && isRf1
            ? `Keyspace「${activeRisk.keyspace}」同时存在 SimpleStrategy 与单副本（RF=1）风险。`
            : isSimple
            ? `Keyspace「${activeRisk.keyspace}」当前使用的是 SimpleStrategy 复制策略。`
            : `Keyspace「${activeRisk.keyspace}」在数据中心中存在单副本（${activeRisk.detail}）配置。`
          : isSimple && isRf1
          ? `Keyspace "${activeRisk.keyspace}" uses SimpleStrategy with RF=1.`
          : isSimple
          ? `Keyspace "${activeRisk.keyspace}" currently uses SimpleStrategy.`
          : `Keyspace "${activeRisk.keyspace}" has single-replica (${activeRisk.detail}) configuration.`;
        const impactText = isZh
          ? isRf1
            ? '当集群中任意一个承载该分区数据的节点宕机或磁盘损坏时，对应数据将立即不可读写甚至永久丢失，无法满足生产高可用要求。'
            : 'SimpleStrategy 仅适用于单数据中心开发/测试环境，不感知机架（Rack）与多数据中心拓扑，后续扩展多 DC 时迁移成本较高。'
          : isRf1
          ? 'If a single node owning a partition goes down, data becomes unavailable or lost. Not recommended for production.'
          : 'SimpleStrategy is intended for single-DC dev/test setups and is not rack- or multi-DC-aware.';
        const adviceText = isZh
          ? '建议生产环境改为 NetworkTopologyStrategy，并将副本数（RF）调整为 ≥ 3（至少 ≥ 2）；修改后需在各节点执行 nodetool repair 同步历史副本。'
          : 'Use NetworkTopologyStrategy with RF >= 3 (at least 2) for production, then run nodetool repair to sync replicas.';

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              onClick={() => setActiveRisk(null)}
              className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm"
            />
            <div className="relative z-10 w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-surface-elevated shadow-card">
              <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <AlertTriangle
                    className={`h-4 w-4 ${
                      activeRisk.level === 'warning' ? 'text-amber-500' : 'text-sky-500'
                    }`}
                  />
                  <div>
                    <h3 className="text-sm font-semibold text-ink">
                      {isZh ? '复制策略风险说明' : 'Replication Notice Details'}
                    </h3>
                    <p className="font-mono text-[11px] text-brand">
                      {activeRisk.keyspace} · {activeRisk.strategy} ({activeRisk.detail})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveRisk(null)}
                  className="rounded-lg p-1 text-ink-muted hover:bg-surface-hover hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3.5 px-5 py-4 text-xs leading-relaxed text-ink-secondary">
                <div>
                  <div className="mb-1 font-semibold text-ink">
                    {isZh ? '检测原因' : 'Why Flagged'}
                  </div>
                  <p>{summaryText}</p>
                </div>
                <div>
                  <div className="mb-1 font-semibold text-ink">
                    {isZh ? '潜在影响' : 'Potential Impact'}
                  </div>
                  <p>{impactText}</p>
                </div>
                <div>
                  <div className="mb-1 font-semibold text-ink">
                    {isZh ? '优化建议' : 'Recommendation'}
                  </div>
                  <p>{adviceText}</p>
                </div>
                <div className="rounded-xl border border-line bg-surface-muted/70 p-3">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                      {isZh ? '参考 CQL（请按实际节点数调整 RF）' : 'Example CQL'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(recommendedCql);
                        toast('success', t('common.copied'));
                      }}
                      className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-brand hover:bg-brand-soft"
                    >
                      <Copy className="h-3 w-3" />
                      <span>{t('common.copy')}</span>
                    </button>
                  </div>
                  <pre className="whitespace-pre-wrap break-all font-mono text-[11px] text-ink">
                    {recommendedCql}
                  </pre>
                </div>
              </div>

              <div className="flex justify-end border-t border-line bg-surface-muted/40 px-5 py-3">
                <button
                  type="button"
                  onClick={() => setActiveRisk(null)}
                  className="btn-brand rounded-lg px-4 py-1.5 text-xs font-semibold"
                >
                  {t('common.close')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      <ConfirmModal
        open={confirmDelete}
        title={t('connection.deleteConfirmTitle')}
        message={t('connection.deleteConfirmMessage', { name: conn.name })}
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await deleteConnection(conn.id);
          toast('success', t('connection.deletedSuccess'));
          setConfirmDelete(false);
        }}
      />
    </div>
  );
}
