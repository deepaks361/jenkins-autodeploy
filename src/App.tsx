import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Box,
  FolderCheck,
  GitBranch,
  LayoutDashboard,
  Menu,
  RefreshCw,
  ScrollText,
  Server,
  Settings,
  SunMoon,
  Workflow,
  X,
} from 'lucide-react';
import { DeploymentsModule } from './components/DeploymentsModule';
import { GitHubModule } from './components/GitHubModule';
import { JenkinsModule } from './components/JenkinsModule';
import { LogsModule } from './components/LogsModule';
import { OverviewModule } from './components/OverviewModule';
import { PipelineModule } from './components/PipelineModule';
import { PipelineTopology3D } from './components/PipelineTopology3D';
import { SettingsModule } from './components/SettingsModule';
import type {
  AutoDeploySettings,
  DeploymentStatusResponse,
  GitHubStatusResponse,
  JenkinsStatusResponse,
  LogEntry,
  ThemePreset,
} from './types/devops';

type NavTabId =
  | 'overview'
  | 'pipeline'
  | 'github'
  | 'jenkins'
  | 'deployments'
  | 'logs'
  | 'settings'
  | 'topology';

const NAV_ITEMS: Array<{ id: NavTabId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'pipeline', label: 'CI/CD Pipeline', icon: Workflow },
  { id: 'github', label: 'GitHub', icon: GitBranch },
  { id: 'jenkins', label: 'Jenkins', icon: Server },
  { id: 'deployments', label: 'Deployments', icon: FolderCheck },
  { id: 'logs', label: 'Logs & Monitoring', icon: ScrollText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function applyThemeToDocument(theme: ThemePreset) {
  const root = document.documentElement;
  if (theme.endsWith('dark')) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  root.dataset.accent = theme.startsWith('gold') ? 'gold' : 'crimson';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTabId>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [settings, setSettings] = useState<AutoDeploySettings | null>(null);
  const [theme, setTheme] = useState<ThemePreset>('crimson-dark');
  const [github, setGithub] = useState<GitHubStatusResponse | null>(null);
  const [jenkins, setJenkins] = useState<JenkinsStatusResponse | null>(null);
  const [deployments, setDeployments] = useState<DeploymentStatusResponse | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isTriggeringJenkins, setIsTriggeringJenkins] = useState(false);
  const [jenkinsTriggerError, setJenkinsTriggerError] = useState<string | null>(null);
  const [localDeployError, setLocalDeployError] = useState<string | null>(null);

  const fetchSettings = useCallback(async () => {
    const res = await fetch('/api/settings');
    if (res.ok) {
      const data = (await res.json()) as AutoDeploySettings;
      setSettings(data);
      setTheme(data.theme);
      applyThemeToDocument(data.theme);
    }
  }, []);

  const fetchGitHub = useCallback(async () => {
    const res = await fetch('/api/github/status');
    if (res.ok) {
      setGithub((await res.json()) as GitHubStatusResponse);
    }
  }, []);

  const fetchJenkins = useCallback(async () => {
    const res = await fetch('/api/jenkins/status');
    if (res.ok) {
      setJenkins((await res.json()) as JenkinsStatusResponse);
    }
  }, []);

  const fetchDeployments = useCallback(async () => {
    const res = await fetch('/api/deployments');
    if (res.ok) {
      setDeployments((await res.json()) as DeploymentStatusResponse);
    }
  }, []);

  const fetchLogs = useCallback(async () => {
    const res = await fetch('/api/logs');
    if (res.ok) {
      const data = (await res.json()) as { logs: LogEntry[] };
      setLogs(data.logs || []);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([fetchSettings(), fetchGitHub(), fetchJenkins(), fetchDeployments(), fetchLogs()]);
    } finally {
      setIsRefreshing(false);
    }
  }, [fetchSettings, fetchGitHub, fetchJenkins, fetchDeployments, fetchLogs]);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  useEffect(() => {
    void refreshAll();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void Promise.all([fetchJenkins(), fetchDeployments(), fetchLogs()]);
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [refreshAll, fetchJenkins, fetchDeployments, fetchLogs]);

  const handleSaveSettings = async (payload: Record<string, unknown>) => {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as AutoDeploySettings & { error?: string };
    if (!res.ok) {
      return { ok: false, error: data.error || 'Failed to save settings.' };
    }
    setSettings(data);
    setTheme(data.theme);
    applyThemeToDocument(data.theme);
    await Promise.all([fetchGitHub(), fetchJenkins(), fetchDeployments(), fetchLogs()]);
    return { ok: true };
  };

  const handleThemeToggle = async (nextTheme: ThemePreset) => {
    setTheme(nextTheme);
    applyThemeToDocument(nextTheme);
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme: nextTheme }),
    });
  };

  const handleTriggerJenkins = async () => {
    setIsTriggeringJenkins(true);
    setJenkinsTriggerError(null);
    try {
      const res = await fetch('/api/jenkins/trigger', { method: 'POST' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setJenkinsTriggerError(data.error || `Trigger failed (HTTP ${res.status}).`);
      }
      await Promise.all([fetchJenkins(), fetchLogs()]);
    } catch (err) {
      setJenkinsTriggerError(err instanceof Error ? err.message : 'Failed to reach AutoDeploy backend.');
    } finally {
      setIsTriggeringJenkins(false);
    }
  };

  const handleRunLocalDeploy = async () => {
    setLocalDeployError(null);
    setDeployments((prev) => (prev ? { ...prev, isDeploying: true } : prev));
    try {
      const res = await fetch('/api/deployments/local-deploy', { method: 'POST' });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        steps?: Array<{ stage: string; status: 'SUCCESS' | 'FAILED'; durationMs: number; output: string }>;
      };
      if (!res.ok) {
        setLocalDeployError(data.error || 'Local deployment failed.');
      }
      await Promise.all([fetchDeployments(), fetchLogs()]);
      return data.steps || null;
    } catch (err) {
      setLocalDeployError(err instanceof Error ? err.message : 'Local deployment request failed.');
      await fetchDeployments();
      return null;
    }
  };

  const handleCheckGitHubNow = async (triggerIfChanged: boolean) => {
    const res = await fetch('/api/github/check-now', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ triggerIfChanged }),
    });
    const data = (await res.json()) as {
      detected: boolean;
      triggeredJenkins: boolean;
      error: string | null;
    };
    await Promise.all([fetchGitHub(), fetchJenkins(), fetchLogs()]);
    return data;
  };

  const handleClearLogs = async () => {
    const res = await fetch('/api/logs', { method: 'DELETE' });
    if (res.ok) {
      const data = (await res.json()) as { logs: LogEntry[] };
      setLogs(data.logs || []);
    }
  };

  if (activeTab === 'topology') {
    return (
      <PipelineTopology3D
        github={github}
        jenkins={jenkins}
        deployments={deployments}
        theme={theme}
        onExit={() => setActiveTab('overview')}
        onNavigateTab={(tab) => setActiveTab(tab)}
      />
    );
  }

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Overview';

  const cycleQuickTheme = () => {
    const order: ThemePreset[] = ['crimson-dark', 'gold-dark', 'gold-light', 'crimson-light'];
    const idx = order.indexOf(theme);
    const next = order[(idx + 1) % order.length];
    void handleThemeToggle(next);
  };

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-200">
      {/* Desktop Sidebar Navigation */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] z-20">
        <div className="h-16 px-6 flex items-center border-b border-[var(--border-hairline)]">
          <button
            onClick={() => setActiveTab('overview')}
            className="text-lg font-bold tracking-tight font-display text-[var(--text-primary)] whitespace-nowrap shrink-0"
          >
            Jenkins AutoDeploy
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-[var(--border-hairline)]">
            <button
              onClick={() => setActiveTab('topology')}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors whitespace-nowrap shrink-0"
            >
              <Box className="w-4 h-4 shrink-0 text-[var(--accent)]" />
              <span>3D Topology View</span>
            </button>
          </div>
        </nav>

        <div className="p-4 border-t border-[var(--border-hairline)] space-y-2.5">
          <button
            onClick={cycleQuickTheme}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
          >
            <span className="inline-flex items-center gap-2">
              <SunMoon className="w-3.5 h-3.5 text-[var(--accent)]" />
              Theme Mode
            </span>
            <span className="font-mono text-[11px]">{theme}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileNavOpen(false)} />
          <div className="relative w-64 max-w-[80vw] bg-[var(--bg-surface)] border-r border-[var(--border-hairline)] flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-[var(--border-hairline)]">
              <span className="text-base font-bold font-display whitespace-nowrap">Jenkins AutoDeploy</span>
              <button
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg whitespace-nowrap ${
                      activeTab === item.id
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <button
                onClick={() => {
                  setActiveTab('topology');
                  setMobileNavOpen(false);
                }}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap"
              >
                <Box className="w-4 h-4 shrink-0 text-[var(--accent)]" />
                <span>3D Topology View</span>
              </button>
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Clean Single-Row Top Header */}
        <header className="h-16 px-4 sm:px-8 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-between gap-6 sticky top-0 z-10">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg border border-[var(--border-hairline)] text-[var(--text-primary)]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] truncate">
              <Activity className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
              <span className="whitespace-nowrap">AutoDeploy</span>
              <span aria-hidden="true">/</span>
              <span className="font-medium text-[var(--text-primary)] whitespace-nowrap">{activeNavLabel}</span>
            </div>
          </div>

          <button
            onClick={() => void refreshAll()}
            disabled={isRefreshing}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            {isRefreshing ? 'Syncing...' : 'Sync Telemetry'}
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewModule
              github={github}
              jenkins={jenkins}
              deployments={deployments}
              onOpen3D={() => setActiveTab('topology')}
              onRunLocalDeploy={() => void handleRunLocalDeploy()}
              onTriggerJenkins={() => void handleTriggerJenkins()}
              isTriggeringJenkins={isTriggeringJenkins}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'pipeline' && (
            <PipelineModule
              github={github}
              jenkins={jenkins}
              deployments={deployments}
              onRunLocalDeploy={handleRunLocalDeploy}
              onTriggerJenkins={handleTriggerJenkins}
              isTriggeringJenkins={isTriggeringJenkins}
            />
          )}

          {activeTab === 'github' && (
            <GitHubModule
              github={github}
              onRefresh={fetchGitHub}
              onCheckNow={handleCheckGitHubNow}
            />
          )}

          {activeTab === 'jenkins' && (
            <JenkinsModule
              jenkins={jenkins}
              onRefresh={fetchJenkins}
              onTriggerBuild={handleTriggerJenkins}
              isTriggering={isTriggeringJenkins}
              triggerError={jenkinsTriggerError}
              onOpenSettings={() => setActiveTab('settings')}
            />
          )}

          {activeTab === 'deployments' && (
            <DeploymentsModule
              deployments={deployments}
              onRefresh={fetchDeployments}
              onRunLocalDeploy={handleRunLocalDeploy}
              deployError={localDeployError}
            />
          )}

          {activeTab === 'logs' && (
            <LogsModule
              logs={logs}
              onRefresh={fetchLogs}
              onClear={handleClearLogs}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsModule
              settings={settings}
              onSaveSettings={handleSaveSettings}
              onThemeChange={(nextTheme) => void handleThemeToggle(nextTheme)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
