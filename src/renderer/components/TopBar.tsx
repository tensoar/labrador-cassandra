import {
  Database,
  Filter,
  Github,
  History,
  Languages,
  LayoutDashboard,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  PlugZap,
  Settings,
  Sun,
  TerminalSquare,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAppStore, type WorkspaceTab } from '../store/useAppStore';

const GITHUB_URL = 'https://github.com/tensoar/labrador-cassandra-desktop';

export function TopBar() {
  const { t } = useI18n();
  const {
    connections,
    selectedConnectionId,
    connectedMap,
    connectingMap,
    activeTab,
    settings,
    sidebarCollapsed,
    setActiveTab,
    setSidebarCollapsed,
    connectCluster,
    disconnectCluster,
    updateSettings,
    setSettingsModalOpen,
    setHistoryModalOpen,
    toast,
  } = useAppStore();

  const selectedConn = connections.find((c) => c.id === selectedConnectionId) || null;
  const isConnected = selectedConn ? Boolean(connectedMap[selectedConn.id]) : false;
  const isConnecting = selectedConn ? Boolean(connectingMap[selectedConn.id]) : false;

  const tabs: Array<{ id: WorkspaceTab; label: string; icon: typeof TerminalSquare }> = [
    { id: 'overview', label: t('nav.overview'), icon: LayoutDashboard },
    { id: 'console', label: t('nav.console'), icon: TerminalSquare },
    { id: 'filter', label: t('nav.visualQuery'), icon: Filter },
    { id: 'schema', label: t('nav.schemaManager'), icon: Database },
  ];

  const handleToggleConnect = async () => {
    if (!selectedConn) return;
    if (isConnected) {
      await disconnectCluster(selectedConn.id);
      toast('info', t('connection.disconnectedSuccess'));
    } else {
      try {
        await connectCluster(selectedConn.id);
        toast('success', t('connection.connectedSuccess', { name: selectedConn.name }));
      } catch (err) {
        toast(
          'error',
          t('connection.connectFailed', {
            error: err instanceof Error ? err.message : String(err),
          })
        );
      }
    }
  };

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-4">
      {/* Left: sidebar toggle + active cluster info */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          title={sidebarCollapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>

        {selectedConn ? (
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                isConnected
                  ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]'
                  : isConnecting
                  ? 'animate-pulse bg-amber-400'
                  : 'bg-slate-400/60'
              }`}
            />
            <span className="truncate text-sm font-semibold text-ink">
              {selectedConn.name}
            </span>
          </div>
        ) : (
          <span className="text-sm font-semibold text-ink-secondary">{t('app.name')}</span>
        )}
      </div>

      {/* Center: workspace mode tabs */}
      {selectedConn && (
        <nav className="flex items-center gap-1 rounded-xl border border-line bg-surface-muted p-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                  active
                    ? 'bg-surface text-brand shadow-soft'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Right: connect button + utility controls */}
      <div className="flex items-center gap-1.5">
        {selectedConn && (
          <button
            type="button"
            disabled={isConnecting}
            onClick={handleToggleConnect}
            className={`mr-1 flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-all disabled:opacity-60 ${
              isConnected
                ? 'border border-rose-500/30 bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 dark:text-rose-400'
                : 'btn-brand shadow-soft'
            }`}
          >
            {isConnected ? (
              <>
                <PlugZap className="h-3.5 w-3.5" />
                <span>{t('connection.disconnect')}</span>
              </>
            ) : (
              <>
                <Plug className="h-3.5 w-3.5" />
                <span>
                  {isConnecting ? t('nav.connecting') : t('connection.connect')}
                </span>
              </>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => setHistoryModalOpen(true)}
          title={t('nav.history')}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
        >
          <History className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() =>
            updateSettings({
              locale: settings.locale === 'zh-CN' ? 'en-US' : 'zh-CN',
            })
          }
          title={settings.locale === 'zh-CN' ? 'Switch to English' : '切换为中文'}
          className="flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
        >
          <Languages className="h-3.5 w-3.5" />
          <span>{settings.locale === 'zh-CN' ? '中' : 'EN'}</span>
        </button>

        <button
          type="button"
          onClick={() =>
            updateSettings({
              themeMode: settings.themeMode === 'dark' ? 'light' : 'dark',
            })
          }
          title={
            settings.themeMode === 'dark'
              ? t('settings.lightMode')
              : t('settings.darkMode')
          }
          className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
        >
          {settings.themeMode === 'dark' ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>

        <a
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          title="GitHub"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
        >
          <Github className="h-4 w-4" />
        </a>

        <button
          type="button"
          onClick={() => setSettingsModalOpen(true)}
          title={t('nav.settings')}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
