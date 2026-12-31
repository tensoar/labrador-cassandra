import { motion } from 'framer-motion';
import {
  ArrowRight,
  Download,
  LineChart,
  Plus,
  Server,
  TerminalSquare,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import { formatConnectionNodes } from '../../shared/types';
import { Logo } from './Logo';

export function WelcomeView() {
  const { t } = useI18n();
  const { connections, openNewConnectionModal, connectCluster, toast } = useAppStore();

  const features = [
    {
      icon: TerminalSquare,
      title: t('welcome.featureQueryTitle'),
      desc: t('welcome.featureQueryDesc'),
    },
    {
      icon: LineChart,
      title: t('welcome.featureChartTitle'),
      desc: t('welcome.featureChartDesc'),
    },
    {
      icon: Download,
      title: t('welcome.featureExportTitle'),
      desc: t('welcome.featureExportDesc'),
    },
  ];

  const handleQuickConnect = async (id: string, name: string) => {
    try {
      await connectCluster(id);
      toast('success', t('connection.connectedSuccess', { name }));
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
    <div className="flex h-full w-full items-center justify-center overflow-y-auto bg-surface-canvas p-8">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="w-full max-w-3xl"
      >
        <div className="flex flex-col items-center text-center">
          <Logo size={58} />
          <h1 className="mt-5 text-3xl font-bold tracking-tight text-ink">
            {t('welcome.title')}
          </h1>
          <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-ink-secondary">
            {t('welcome.subtitle')}
          </p>

          <button
            type="button"
            onClick={openNewConnectionModal}
            className="btn-brand mt-6 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold shadow-glow"
          >
            <Plus className="h-4 w-4" />
            <span>{t('welcome.createConnection')}</span>
          </button>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          {features.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="rounded-2xl border border-line bg-surface p-5 shadow-soft transition-transform hover:-translate-y-0.5"
              >
                <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <h3 className="text-sm font-semibold text-ink">{feat.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                  {feat.desc}
                </p>
              </div>
            );
          })}
        </div>

        {connections.length > 0 && (
          <div className="mt-8 rounded-2xl border border-line bg-surface p-5 shadow-soft">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {t('welcome.recentConnections')}
            </h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {connections.slice(0, 4).map((conn) => (
                <button
                  key={conn.id}
                  type="button"
                  onClick={() => handleQuickConnect(conn.id, conn.name)}
                  className="group flex items-center justify-between rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-left transition-all hover:border-brand-border hover:bg-brand-soft"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Server className="h-4 w-4 shrink-0 text-brand" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-ink">
                        {conn.name}
                      </div>
                      <div className="truncate font-mono text-[10px] text-ink-muted">
                        {formatConnectionNodes(conn.nodes)} · {conn.datacenter}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
                </button>
              ))}
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}
