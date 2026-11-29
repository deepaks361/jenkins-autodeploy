import { Check, Copy, FileText, PlugZap, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AutoDeploySettings, ConnectionTestResult, DeliverableFile, ThemePreset } from '../types/devops';

interface SettingsModuleProps {
  settings: AutoDeploySettings | null;
  onSaveSettings: (payload: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>;
  onThemeChange: (theme: ThemePreset) => void;
}

const THEME_OPTIONS: Array<{ id: ThemePreset; label: string; desc: string }> = [
  { id: 'crimson-dark', label: 'Jet Black & Crimson', desc: 'Dark mode · Red accent' },
  { id: 'gold-dark', label: 'Obsidian & Gold', desc: 'Dark mode · Gold accent' },
  { id: 'gold-light', label: 'Alabaster & Gold', desc: 'Light mode · Gold accent' },
  { id: 'crimson-light', label: 'Alabaster & Crimson', desc: 'Light mode · Red accent' },
];

export function SettingsModule({ settings, onSaveSettings, onThemeChange }: SettingsModuleProps) {
  const [jenkinsUrl, setJenkinsUrl] = useState('');
  const [jenkinsJob, setJenkinsJob] = useState('');
  const [jenkinsUser, setJenkinsUser] = useState('');
  const [jenkinsApiToken, setJenkinsApiToken] = useState('');

  const [githubOwner, setGithubOwner] = useState('');
  const [githubRepo, setGithubRepo] = useState('');
  const [githubBranch, setGithubBranch] = useState('');
  const [githubToken, setGithubToken] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');

  const [deployDir, setDeployDir] = useState('');
  const [autoPollEnabled, setAutoPollEnabled] = useState(false);
  const [autoPollIntervalSec, setAutoPollIntervalSec] = useState(60);
  const [theme, setTheme] = useState<ThemePreset>('crimson-dark');

  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  const [deliverables, setDeliverables] = useState<DeliverableFile[]>([]);
  const [activeFileId, setActiveFileId] = useState('jenkinsfile');
  const [copiedDoc, setCopiedDoc] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setJenkinsUrl(settings.jenkinsUrl);
    setJenkinsJob(settings.jenkinsJob);
    setJenkinsUser(settings.jenkinsUser);
    setGithubOwner(settings.githubOwner);
    setGithubRepo(settings.githubRepo);
    setGithubBranch(settings.githubBranch);
    setDeployDir(settings.deployDir);
    setAutoPollEnabled(settings.autoPollEnabled);
    setAutoPollIntervalSec(settings.autoPollIntervalSec);
    setTheme(settings.theme);
  }, [settings]);

  useEffect(() => {
    void fetch('/api/deliverables')
      .then((r) => r.json())
      .then((d: { files?: DeliverableFile[] }) => {
        if (d.files) setDeliverables(d.files);
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveFeedback(null);
    const res = await onSaveSettings({
      jenkinsUrl,
      jenkinsJob,
      jenkinsUser,
      jenkinsApiToken,
      githubOwner,
      githubRepo,
      githubBranch,
      githubToken,
      webhookSecret,
      deployDir,
      autoPollEnabled,
      autoPollIntervalSec,
      theme,
    });
    setSaving(false);
    if (res.ok) {
      setJenkinsApiToken('');
      setGithubToken('');
      setWebhookSecret('');
      setSaveFeedback({ ok: true, message: 'Configuration saved and active on server.' });
    } else {
      setSaveFeedback({ ok: false, message: res.error || 'Failed to save configuration.' });
    }
  };

  const handleTestConnections = async () => {
    setTesting(true);
    try {
      const res = await fetch('/api/connections/test', { method: 'POST' });
      const data = (await res.json()) as ConnectionTestResult;
      setTestResult(data);
    } finally {
      setTesting(false);
    }
  };

  const activeDeliverable = deliverables.find((f) => f.id === activeFileId) || deliverables[0];

  const copyDeliverable = () => {
    if (!activeDeliverable) return;
    void navigator.clipboard.writeText(activeDeliverable.content);
    setCopiedDoc(true);
    setTimeout(() => setCopiedDoc(false), 1800);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Settings & DevOps Blueprints</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Configure Jenkins, GitHub, Windows target directory, high-contrast themes, and inspect runnable infrastructure files
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleTestConnections()}
          disabled={testing}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <PlugZap className="w-4 h-4 text-[var(--accent)]" />
          {testing ? 'Testing Connections...' : 'Test Connections'}
        </button>
      </div>

      {/* Live Connection Diagnostic Output */}
      {testResult && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Jenkins: {testResult.jenkins.ok ? 'Connected' : 'Offline'}
            </div>
            <div className="text-xs font-mono text-[var(--text-muted)] mt-1 tabular-nums">
              Latency: {testResult.jenkins.latencyMs}ms · {testResult.jenkins.version || 'No version header'}
            </div>
            {testResult.jenkins.error && <p className="text-xs text-red-500 mt-2">{testResult.jenkins.error}</p>}
          </div>

          <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              GitHub: {testResult.github.ok ? 'Connected' : 'Error'}
            </div>
            <div className="text-xs font-mono text-[var(--text-muted)] mt-1 tabular-nums">
              Latency: {testResult.github.latencyMs}ms · {testResult.github.fullName || 'Unresolved'}
            </div>
            {testResult.github.error && <p className="text-xs text-red-500 mt-2">{testResult.github.error}</p>}
          </div>

          <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Local Target: {testResult.localTarget.ok ? 'Writable' : 'Unavailable'}
            </div>
            <div className="text-xs font-mono text-[var(--text-muted)] mt-1 truncate">
              {testResult.localTarget.resolvedPath}
            </div>
            {testResult.localTarget.error && <p className="text-xs text-red-500 mt-2">{testResult.localTarget.error}</p>}
          </div>
        </div>
      )}

      {/* Configuration Form */}
      <form onSubmit={handleSave} className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Jenkins Config */}
          <div className="p-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-4">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Jenkins Server</h2>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Jenkins Base URL</label>
              <input
                type="url"
                value={jenkinsUrl}
                onChange={(e) => setJenkinsUrl(e.target.value)}
                placeholder="http://localhost:8080"
                required
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Pipeline Job Name</label>
                <input
                  type="text"
                  value={jenkinsJob}
                  onChange={(e) => setJenkinsJob(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Jenkins Username</label>
                <input
                  type="text"
                  value={jenkinsUser}
                  onChange={(e) => setJenkinsUser(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Jenkins API Token {settings?.hasJenkinsToken ? '(Configured in memory)' : '(Optional)'}
              </label>
              <input
                type="password"
                value={jenkinsApiToken}
                onChange={(e) => setJenkinsApiToken(e.target.value)}
                placeholder={settings?.hasJenkinsToken ? '•••••••• (leave blank to keep)' : 'Enter Jenkins API token'}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
              />
            </div>
          </div>

          {/* GitHub Config */}
          <div className="p-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-4">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">GitHub Repository</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Owner</label>
                <input
                  type="text"
                  value={githubOwner}
                  onChange={(e) => setGithubOwner(e.target.value)}
                  placeholder="octocat"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Repository</label>
                <input
                  type="text"
                  value={githubRepo}
                  onChange={(e) => setGithubRepo(e.target.value)}
                  placeholder="Hello-World"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Branch</label>
                <input
                  type="text"
                  value={githubBranch}
                  onChange={(e) => setGithubBranch(e.target.value)}
                  placeholder="main"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  GitHub Token {settings?.hasGithubToken ? '(Configured)' : '(Optional)'}
                </label>
                <input
                  type="password"
                  value={githubToken}
                  onChange={(e) => setGithubToken(e.target.value)}
                  placeholder={settings?.hasGithubToken ? '••••••••' : 'ghp_...'}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Webhook Secret {settings?.hasWebhookSecret ? '(Configured)' : '(Optional)'}
                </label>
                <input
                  type="password"
                  value={webhookSecret}
                  onChange={(e) => setWebhookSecret(e.target.value)}
                  placeholder={settings?.hasWebhookSecret ? '••••••••' : 'HMAC-SHA256 secret'}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoPollEnabled}
                  onChange={(e) => setAutoPollEnabled(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Enable automatic GitHub commit watcher
              </label>
              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span>Interval (sec)</span>
                <input
                  type="number"
                  min={15}
                  max={3600}
                  value={autoPollIntervalSec}
                  onChange={(e) => setAutoPollIntervalSec(Number(e.target.value))}
                  className="w-20 px-2.5 py-1.5 font-mono rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] tabular-nums"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Deployment Directory & Theme Customization */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-3">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Local Windows Deployment Directory</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Directory where validated website builds are published (e.g. <code className="font-mono">C:\AutoDeploy\www</code> on Windows or <code className="font-mono">./deployed-site</code>).
            </p>
            <input
              type="text"
              value={deployDir}
              onChange={(e) => setDeployDir(e.target.value)}
              required
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
            />
          </div>

          <div className="p-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-3">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Workspace Theme & Contrast Mode</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setTheme(opt.id);
                    onThemeChange(opt.id);
                  }}
                  className={`p-3 text-left rounded-lg border transition-colors ${
                    theme === opt.id
                      ? 'border-[var(--accent)] bg-[var(--accent-subtle)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[var(--text-primary)]">{opt.label}</div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs">
            {saveFeedback && (
              <span className={saveFeedback.ok ? 'text-emerald-500' : 'text-red-500'}>{saveFeedback.message}</span>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Configuration'}
          </button>
        </div>
      </form>

      {/* DevOps Infrastructure Files Viewer */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">DevOps Blueprints & Setup Guides</h2>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {deliverables.map((file) => (
              <button
                key={file.id}
                type="button"
                onClick={() => setActiveFileId(file.id)}
                className={`px-3 py-1.5 text-xs font-mono rounded-md transition-colors whitespace-nowrap ${
                  activeFileId === file.id
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {file.filename}
              </button>
            ))}
          </div>
        </div>

        {activeDeliverable && (
          <div className="relative">
            <button
              type="button"
              onClick={copyDeliverable}
              className="absolute top-3 right-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-white/15 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
            >
              {copiedDoc ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedDoc ? 'Copied' : 'Copy File'}
            </button>
            <pre className="p-5 bg-[#0a0a0c] text-zinc-200 font-mono text-xs leading-relaxed max-h-[420px] overflow-auto">
              {activeDeliverable.content}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
