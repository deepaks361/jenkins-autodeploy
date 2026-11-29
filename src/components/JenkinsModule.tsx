import { CheckCircle2, Play, RefreshCw, Server, ServerCrash, Terminal, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { JenkinsBuildItem, JenkinsStatusResponse } from '../types/devops';

interface JenkinsModuleProps {
  jenkins: JenkinsStatusResponse | null;
  onRefresh: () => Promise<void>;
  onTriggerBuild: () => Promise<void>;
  isTriggering: boolean;
  triggerError: string | null;
  onOpenSettings: () => void;
}

export function JenkinsModule({
  jenkins,
  onRefresh,
  onTriggerBuild,
  isTriggering,
  triggerError,
  onOpenSettings,
}: JenkinsModuleProps) {
  const [selectedBuild, setSelectedBuild] = useState<number | null>(null);
  const [consoleText, setConsoleText] = useState<string>('');
  const [consoleError, setConsoleError] = useState<string | null>(null);
  const [loadingConsole, setLoadingConsole] = useState(false);

  const loadConsoleLog = async (build: JenkinsBuildItem) => {
    setSelectedBuild(build.number);
    setLoadingConsole(true);
    setConsoleError(null);
    try {
      const res = await fetch(`/api/jenkins/build/${build.number}`);
      const data = (await res.json()) as { consoleText?: string; error?: string };
      if (!res.ok) {
        setConsoleError(data.error || `Failed to load console log (HTTP ${res.status}).`);
        setConsoleText('');
      } else {
        setConsoleText(data.consoleText || '(Empty console output)');
      }
    } catch (err) {
      setConsoleError(err instanceof Error ? err.message : 'Failed to fetch Jenkins console output.');
    } finally {
      setLoadingConsole(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Jenkins Integration</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Live Jenkins REST API connection status, job build triggers, execution history, and raw console output
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => void onRefresh()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Status
          </button>
          <button
            onClick={() => void onTriggerBuild()}
            disabled={isTriggering}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            {isTriggering ? 'Triggering...' : 'Trigger Build'}
          </button>
        </div>
      </div>

      {triggerError && (
        <div className="p-4 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-[var(--text-primary)]">
          <strong>Build Trigger Error:</strong> {triggerError}
        </div>
      )}

      {/* Connection Status Panel */}
      <div className="p-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {jenkins?.connected ? (
              <Server className="w-5 h-5 text-emerald-500 mt-0.5 shrink-0" />
            ) : (
              <ServerCrash className="w-5 h-5 text-red-500 mt-0.5 shrink-0" />
            )}
            <div>
              <div className="text-base font-semibold text-[var(--text-primary)]">
                {jenkins?.connected
                  ? `Jenkins Online · Version ${jenkins.version || 'Unknown'}`
                  : `Jenkins Offline (${jenkins?.errorCode || 'DISCONNECTED'})`}
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                {jenkins?.connected
                  ? `Pipeline job "${jenkins.jobName}" ${jenkins.jobExists ? 'verified and ready' : 'not found on server'}.`
                  : jenkins?.error || 'Unable to connect to Jenkins server.'}
              </p>
            </div>
          </div>

          <button
            onClick={onOpenSettings}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--border-hairline)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] whitespace-nowrap shrink-0"
          >
            Configure Jenkins URL
          </button>
        </div>

        {!jenkins?.connected && (
          <div className="mt-5 pt-4 border-t border-[var(--border-hairline)] grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 rounded-lg bg-[var(--bg-elevated)]">
              <div className="font-semibold text-[var(--text-primary)]">1. Start Docker Container</div>
              <code className="block font-mono text-[11px] text-[var(--text-secondary)] mt-1.5">
                docker compose up -d --build
              </code>
            </div>
            <div className="p-3.5 rounded-lg bg-[var(--bg-elevated)]">
              <div className="font-semibold text-[var(--text-primary)]">2. Verify Port 8080</div>
              <p className="text-[var(--text-secondary)] mt-1">
                Confirm Jenkins UI responds at <span className="font-mono">http://localhost:8080</span> and API token is set.
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-[var(--bg-elevated)]">
              <div className="font-semibold text-[var(--text-primary)]">3. Honest Failure Mode</div>
              <p className="text-[var(--text-secondary)] mt-1">
                AutoDeploy never simulates fake Jenkins builds when Jenkins is offline.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Build History + Console Log Split */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Build History</h2>
            <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
              {jenkins?.builds.length ?? 0} builds
            </span>
          </div>

          {!jenkins?.builds || jenkins.builds.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
              {jenkins?.connected
                ? `No builds have executed yet for job "${jenkins.jobName}". Click Trigger Build to start #1.`
                : 'Build history is unavailable while Jenkins is offline.'}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {jenkins.builds.map((b) => (
                <button
                  key={b.number}
                  onClick={() => void loadConsoleLog(b)}
                  className={`w-full text-left px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-[var(--bg-elevated)] transition-colors ${
                    selectedBuild === b.number ? 'bg-[var(--bg-elevated)]' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                      {b.result === 'SUCCESS' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                      )}
                      <span className="font-mono tabular-nums">Build #{b.number}</span>
                      <span className="text-xs text-[var(--text-muted)] font-mono">· {b.result}</span>
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                      {b.commitMessage || 'Manual / SCM trigger'}
                    </div>
                  </div>

                  <div className="text-right shrink-0 font-mono text-xs tabular-nums text-[var(--text-muted)]">
                    <div>{(b.durationMs / 1000).toFixed(1)}s</div>
                    <div>{new Date(b.timestamp).toLocaleTimeString()}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-col overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[var(--accent)]" />
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                {selectedBuild ? `Console Output · Build #${selectedBuild}` : 'Jenkins Console Output'}
              </h2>
            </div>
          </div>

          <div className="p-4 flex-1 min-h-[300px] max-h-[460px] overflow-auto bg-[#0a0a0c] text-zinc-200 font-mono text-xs leading-relaxed">
            {loadingConsole ? (
              <div className="text-zinc-400">Fetching live consoleText from Jenkins...</div>
            ) : consoleError ? (
              <div className="text-red-400">{consoleError}</div>
            ) : consoleText ? (
              <pre className="whitespace-pre-wrap break-words">{consoleText}</pre>
            ) : (
              <div className="text-zinc-500">
                Select any build from the Build History list to inspect its real Jenkins console output.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
