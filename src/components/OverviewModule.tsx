import { ArrowUpRight, Box, CheckCircle2, FolderCheck, GitCommitHorizontal, Play, ServerCrash, Workflow } from 'lucide-react';
import type { DeploymentStatusResponse, GitHubStatusResponse, JenkinsStatusResponse } from '../types/devops';
import { BuildDurationChart, OutcomeBreakdownChart } from './Charts';

interface OverviewModuleProps {
  github: GitHubStatusResponse | null;
  jenkins: JenkinsStatusResponse | null;
  deployments: DeploymentStatusResponse | null;
  onOpen3D: () => void;
  onRunLocalDeploy: () => void;
  onTriggerJenkins: () => void;
  isTriggeringJenkins: boolean;
  onNavigate: (tab: 'pipeline' | 'github' | 'jenkins' | 'deployments' | 'logs' | 'settings') => void;
}

export function OverviewModule({
  github,
  jenkins,
  deployments,
  onOpen3D,
  onRunLocalDeploy,
  onTriggerJenkins,
  isTriggeringJenkins,
  onNavigate,
}: OverviewModuleProps) {
  const useJenkinsStats = Boolean(jenkins?.connected && jenkins.stats.totalBuilds > 0);
  const localHistory = deployments?.history || [];
  const localSuccess = localHistory.filter((d) => d.status === 'SUCCESS').length;
  const localFailed = localHistory.filter((d) => d.status === 'FAILED').length;

  const totalBuilds = useJenkinsStats ? jenkins!.stats.totalBuilds : localHistory.length;
  const successBuilds = useJenkinsStats ? jenkins!.stats.successCount : localSuccess;
  const failedBuilds = useJenkinsStats ? jenkins!.stats.failedCount : localFailed;
  const otherBuilds = useJenkinsStats
    ? jenkins!.stats.abortedCount + jenkins!.stats.buildingCount
    : 0;

  const avgDurationMs = useJenkinsStats
    ? jenkins!.stats.avgDurationMs
    : localHistory.length > 0
      ? Math.round(localHistory.reduce((sum, item) => sum + item.durationMs, 0) / localHistory.length)
      : null;

  const latestDeploy = deployments?.manifest;
  const pipelineHealthLabel = !jenkins?.connected
    ? deployments?.hasIndexHtml
      ? 'Jenkins Offline · Local Target Live'
      : 'Jenkins Offline'
    : jenkins.stats.buildingCount > 0
      ? 'Pipeline Executing'
      : failedBuilds > 0 && successBuilds === 0
        ? 'Degraded'
        : 'Healthy';

  return (
    <div className="space-y-6">
      {/* Top Action Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Deployment Control Overview
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            {github?.repo?.fullName ? `${github.repo.fullName} · ${github.branch}` : 'GitHub not configured'}
            {' · '}
            {jenkins?.connected ? `Jenkins ${jenkins.version || 'Connected'}` : 'Jenkins Offline'}
            {' · '}
            {deployments?.deployDir || './deployed-site'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={onOpen3D}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors whitespace-nowrap shrink-0"
          >
            <Box className="w-4 h-4 text-[var(--accent)]" />
            Launch 3D Topology
          </button>
          <button
            onClick={onRunLocalDeploy}
            disabled={Boolean(deployments?.isDeploying)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FolderCheck className="w-4 h-4" />
            {deployments?.isDeploying ? 'Deploying...' : 'Run Local Deploy'}
          </button>
          <button
            onClick={onTriggerJenkins}
            disabled={isTriggeringJenkins}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            {isTriggeringJenkins ? 'Triggering...' : 'Trigger Jenkins Build'}
          </button>
        </div>
      </div>

      {/* Explicit Jenkins Offline Notice when unreachable */}
      {jenkins && !jenkins.connected && (
        <div className="p-4 rounded-xl border border-red-500/30 bg-red-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ServerCrash className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                Jenkins Server Offline ({jenkins.errorCode || 'UNREACHABLE'})
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">{jenkins.error}</p>
            </div>
          </div>
          <button
            onClick={() => onNavigate('jenkins')}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-red-500/30 bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap shrink-0"
          >
            Inspect Diagnostics
          </button>
        </div>
      )}

      {/* 4-Column Actual Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="text-xs text-[var(--text-secondary)]">Total Recorded Builds</div>
          <div className="text-3xl font-bold font-display tabular-nums mt-2 text-[var(--text-primary)]">
            {totalBuilds}
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-2 font-mono">
            {useJenkinsStats ? `Source: Jenkins (${jenkins?.jobName})` : 'Source: Local Execution History'}
          </div>
        </div>

        <div className="p-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="text-xs text-[var(--text-secondary)]">Successful / Failed</div>
          <div className="text-3xl font-bold font-display tabular-nums mt-2 text-[var(--text-primary)]">
            {successBuilds} <span className="text-lg font-normal text-[var(--text-muted)]">/ {failedBuilds}</span>
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-2 font-mono tabular-nums">
            {avgDurationMs !== null ? `Avg duration ${(avgDurationMs / 1000).toFixed(1)}s` : 'No completed durations'}
          </div>
        </div>

        <div className="p-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="text-xs text-[var(--text-secondary)]">Latest Deployment</div>
          <div className="text-xl font-bold font-display tabular-nums mt-2 text-[var(--text-primary)] truncate">
            {latestDeploy ? `Build #${latestDeploy.buildNumber}` : 'Not Deployed'}
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-2 font-mono truncate">
            {latestDeploy
              ? `${latestDeploy.commitShort} · ${new Date(latestDeploy.deployedAt).toLocaleTimeString()}`
              : 'Run pipeline to populate target'}
          </div>
        </div>

        <div className="p-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="text-xs text-[var(--text-secondary)]">Pipeline Health</div>
          <div className="text-xl font-bold font-display mt-2 text-[var(--text-primary)] flex items-center gap-2">
            {jenkins?.connected ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
            ) : (
              <Workflow className="w-5 h-5 text-[var(--accent)] shrink-0" />
            )}
            <span className="truncate">{pipelineHealthLabel}</span>
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-2 font-mono">
            {deployments?.hasIndexHtml
              ? `Live site: ${deployments.fileCount} files`
              : 'Target directory awaiting index.html'}
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 p-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Build Duration Telemetry</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Execution seconds across recent {useJenkinsStats ? 'Jenkins' : 'local'} pipeline runs
              </p>
            </div>
            <button
              onClick={() => onNavigate('pipeline')}
              className="text-xs font-medium text-[var(--accent)] hover:underline underline-offset-4 whitespace-nowrap"
            >
              Inspect Stages
            </button>
          </div>
          <BuildDurationChart jenkinsBuilds={jenkins?.builds || []} localHistory={localHistory} />
        </div>

        <div className="p-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Pipeline Pass Rate</h2>
            <p className="text-xs text-[var(--text-secondary)]">Actual outcome ratio from recorded runs</p>
          </div>
          <OutcomeBreakdownChart successCount={successBuilds} failedCount={failedBuilds} otherCount={otherBuilds} />
        </div>
      </div>

      {/* Bottom Summary Split: Latest GitHub Commit + Local Deployment Verification */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 mb-3">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Latest Source Commit</h2>
              <button
                onClick={() => onNavigate('github')}
                className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                GitHub Module
              </button>
            </div>
            {github?.headCommit ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                  <GitCommitHorizontal className="w-4 h-4 text-[var(--accent)] shrink-0" />
                  <span className="truncate">{github.headCommit.message}</span>
                </div>
                <div className="text-xs text-[var(--text-secondary)] font-mono">
                  {github.headCommit.shortSha} · {github.headCommit.authorName} ·{' '}
                  {new Date(github.headCommit.date).toLocaleString()}
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">
                {github?.error || 'No commit history fetched yet.'}
              </p>
            )}
          </div>
          <div className="mt-5 pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Auto-Poll Watcher: {github?.watcher.autoPollEnabled ? 'Enabled' : 'Manual'}</span>
            <span className="font-mono tabular-nums">Detections: {github?.watcher.detectionsCount ?? 0}</span>
          </div>
        </div>

        <div className="p-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 mb-3">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Local Website Target</h2>
              <button
                onClick={() => onNavigate('deployments')}
                className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Deployment Manager
              </button>
            </div>
            <div className="text-xs font-mono text-[var(--text-secondary)] break-all">
              {deployments?.resolvedPath || './deployed-site'}
            </div>
            <div className="mt-3 text-sm text-[var(--text-primary)]">
              {deployments?.hasIndexHtml
                ? `Active bundle verified (${deployments.fileCount} files · ${(deployments.totalBytes / 1024).toFixed(1)} KB)`
                : 'Target directory does not contain an active index.html build yet.'}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-4">
            <span className="text-xs font-mono text-[var(--text-muted)] truncate">
              {latestDeploy ? `SHA-256: ${latestDeploy.indexSha256.slice(0, 14)}...` : 'No manifest checksum'}
            </span>
            {deployments?.hasIndexHtml && (
              <a
                href="/deployed-site/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                Open Live Site
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
