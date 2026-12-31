import { useState } from 'react';
import {
  Activity,
  Database,
  Filter,
  Pencil,
  Plug,
  PlugZap,
  Server,
  TerminalSquare,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import { formatConnectionNodes } from '../../shared/types';
import { ConfirmModal } from './modals/ConfirmModal';

export function OverviewTab() {
  const { t } = useI18n();
  const {
    connections,
    selectedConnectionId,
    connectedMap,
    connectingMap,
    connectCluster,
    disconnectCluster,
    openEditConnectionModal,
    deleteConnection,
    setActiveTab,
    toast,
  } = useAppStore();

  const [confirmDelete, setConfirmDelete] = useState(false);

  const conn = connections.find((c) => c.id === selectedConnectionId) || null;
  if (!conn) return null;

  const overview = connectedMap[conn.id] || null;
  const isConnected = Boolean(overview);
  const isConnecting = Boolean(connectingMap[conn.id]);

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

  return (
    <div className="h-full overflow-y-auto bg-surface-canvas p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Hero Card */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-6 shadow-soft">
          <div className="flex items-center gap-4">
            <div
              className="flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-glow"
              style={{ backgroundImage: 'var(--brand-gradient)' }}
            >
              <Server className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl font-bold text-ink">{conn.name}</h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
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
              </div>
              <p className="mt-1 font-mono text-xs text-ink-secondary">
                {formatConnectionNodes(conn.nodes)} · {conn.datacenter}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isConnected ? (
              <button
                type="button"
                onClick={async () => {
                  await disconnectCluster(conn.id);
                  toast('info', t('connection.disconnectedSuccess'));
                }}
                className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
              >
                <PlugZap className="h-3.5 w-3.5" />
                <span>{t('connection.disconnect')}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isConnecting}
                onClick={handleConnect}
                className="btn-brand flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-soft disabled:opacity-60"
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
              className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>{t('common.edit')}</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-rose-500 hover:border-rose-500/30 hover:bg-rose-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t('common.delete')}</span>
            </button>
          </div>
        </div>

        {/* Metrics Grid */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: t('connection.clusterName'),
              value: overview?.clusterName || '—',
              icon: Server,
            },
            {
              label: t('connection.keyspaceCount'),
              value: overview ? String(overview.keyspaceCount) : '—',
              icon: Database,
            },
            {
              label: t('connection.hostCount'),
              value: overview ? String(overview.hostCount) : '—',
              icon: Activity,
            },
            {
              label: t('connection.latency'),
              value: overview ? `${overview.latencyMs} ms` : '—',
              icon: Activity,
            },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className="rounded-2xl border border-line bg-surface p-4 shadow-soft"
              >
                <div className="flex items-center justify-between text-ink-muted">
                  <span className="text-xs font-medium">{kpi.label}</span>
                  <Icon className="h-4 w-4 text-brand" />
                </div>
                <div className="mt-2 truncate font-mono text-2xl font-bold text-ink">
                  {kpi.value}
                </div>
              </div>
            );
          })}
        </div>

        {/* Quick Actions when connected */}
        {isConnected ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setActiveTab('console')}
                className="group flex items-center gap-4 rounded-2xl border border-line bg-surface p-5 text-left shadow-soft transition-all hover:border-brand-border hover:bg-brand-soft/40"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <TerminalSquare className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    {t('connection.openConsole')}
                  </h3>
                  <p className="mt-0.5 text-xs text-ink-secondary">
                    {t('welcome.featureQueryDesc')}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('filter')}
                className="group flex items-center gap-4 rounded-2xl border border-line bg-surface p-5 text-left shadow-soft transition-all hover:border-brand-border hover:bg-brand-soft/40"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <Filter className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    {t('connection.openVisualFilter')}
                  </h3>
                  <p className="mt-0.5 text-xs text-ink-secondary">
                    {t('query.visualTitle')}
                  </p>
                </div>
              </button>
            </div>

            {/* Host Topology */}
            <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
              <div className="border-b border-line px-5 py-3.5">
                <h2 className="text-sm font-semibold text-ink">
                  {t('connection.hostTopology')}
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-muted/60 text-ink-secondary">
                    <tr>
                      <th className="px-5 py-2.5 font-semibold">
                        {t('connection.address')}
                      </th>
                      <th className="px-5 py-2.5 font-semibold">
                        {t('connection.datacenter')}
                      </th>
                      <th className="px-5 py-2.5 font-semibold">
                        {t('connection.rack')}
                      </th>
                      <th className="px-5 py-2.5 font-semibold">
                        {t('connection.version')}
                      </th>
                      <th className="px-5 py-2.5 font-semibold">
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
                        <td className="px-5 py-2.5 font-mono text-ink">
                          {host.address}
                        </td>
                        <td className="px-5 py-2.5 font-mono text-ink-secondary">
                          {host.datacenter}
                        </td>
                        <td className="px-5 py-2.5 font-mono text-ink-secondary">
                          {host.rack}
                        </td>
                        <td className="px-5 py-2.5 font-mono text-ink-secondary">
                          {host.cassandraVersion}
                        </td>
                        <td className="px-5 py-2.5">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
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
          </>
        ) : (
          <div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center text-sm text-ink-secondary">
            {t('connection.notConnectedHint')}
          </div>
        )}
      </div>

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
