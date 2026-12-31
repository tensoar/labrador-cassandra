import { useEffect } from 'react';
import { I18nProvider } from './i18n';
import { useAppStore } from './store/useAppStore';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { WelcomeView } from './components/WelcomeView';
import { OverviewTab } from './components/OverviewTab';
import { CommandTab } from './components/CommandTab';
import { FilterTab } from './components/FilterTab';
import { SchemaManagerTab } from './components/SchemaManagerTab';
import { ConnectionModal } from './components/modals/ConnectionModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { HistoryModal } from './components/modals/HistoryModal';
import { ToastContainer } from './components/ToastContainer';

export function App() {
  const { initialized, init, settings, selectedConnectionId, activeTab } = useAppStore();

  useEffect(() => {
    void init();
  }, [init]);

  if (!initialized) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-surface-canvas">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-soft border-t-brand" />
      </div>
    );
  }

  return (
    <I18nProvider locale={settings.locale}>
      <div className="flex h-full w-full overflow-hidden bg-surface-canvas text-ink">
        <Sidebar />

        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar />

          <main className="min-h-0 flex-1 overflow-hidden">
            {!selectedConnectionId ? (
              <WelcomeView />
            ) : activeTab === 'overview' ? (
              <OverviewTab />
            ) : activeTab === 'filter' ? (
              <FilterTab />
            ) : activeTab === 'schema' ? (
              <SchemaManagerTab />
            ) : (
              <CommandTab />
            )}
          </main>
        </div>
      </div>

      {/* Global Modals & Notifications */}
      <ConnectionModal />
      <SettingsModal />
      <HistoryModal />
      <ToastContainer />
    </I18nProvider>
  );
}
export default App;
