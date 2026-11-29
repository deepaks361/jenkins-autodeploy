import { ArrowUpRight, CheckCircle2, FileCode2, Folder, FolderCheck, Play, RefreshCw, XCircle } from 'lucide-react';
import type { DeploymentStatusResponse } from '../types/devops';

interface DeploymentsModuleProps {
  deployments: DeploymentStatusResponse | null;
  onRefresh: () => Promise<void>;
  onRunLocalDeploy: () => Promise<unknown>;
  deployError: string | null;
}

export function DeploymentsModule({
  deployments,
  onRefresh,
  onRunLocalDeploy,
  deployError,
}: DeploymentsModuleProps) {
  const manifest = deployments?.manifest;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Deployment Management</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Inspect the local Windows/host deployment directory, verify live artifacts, and run repeatable builds
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => void onRefresh()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Inspect Disk
          </button>
          {deployments?.hasIndexHtml && (
            <a
              href="/deployed-site/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap shrink-0"
            >
              Open Deployed Site
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            onClick={() => void onRunLocalDeploy()}
            disabled={Boolean(deployments?.isDeploying)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            {deployments?.isDeploying ? 'Deploying Bundle...' : 'Deploy Now (Repeatable)'}
          </button>
        </div>
      </div>

      {deployError && (
        <div className="p-4 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-[var(--text-primary)]">
          <strong>Deployment Error:</strong> {deployError}
        </div>
      )}

      {/* Target Directory Status Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="text-xs text-[var(--text-secondary)]">Target Status</div>
          <div className="text-lg font-bold font-display mt-2 flex items-center gap-2 text-[var(--text-primary)]">
            {deployments?.hasIndexHtml ? (
              <FolderCheck className="w-5 h-5 text-emerald-500" />
            ) : (
              <Folder className="w-5 h-5 text-amber-500" />
            )}
            <span>{deployments?.hasIndexHtml ? 'Live & Verified' : 'Awaiting Build'}</span>
          </div>
          <div className="text-xs font-mono text-[var(--text-muted)] mt-2 break-all">
            {deployments?.resolvedPath || 'Not resolved'}
          </div>
        </div>

        <div className="p-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="text-xs text-[var(--text-secondary)]">Active Bundle Footprint</div>
          <div className="text-2xl font-bold font-display tabular-nums mt-2 text-[var(--text-primary)]">
            {deployments ? `${deployments.fileCount} files` : '0 files'}
          </div>
          <div className="text-xs font-mono tabular-nums text-[var(--text-muted)] mt-2">
            {deployments ? `${(deployments.totalBytes / 1024).toFixed(1)} KB total on disk` : '0.0 KB'}
          </div>
        </div>

        <div className="p-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="text-xs text-[var(--text-secondary)]">Verified Manifest</div>
          <div className="text-lg font-bold font-display tabular-nums mt-2 text-[var(--text-primary)]">
            {manifest ? `Build #${manifest.buildNumber} (${manifest.source})` : 'No Manifest'}
          </div>
          <div className="text-xs font-mono tabular-nums text-[var(--text-muted)] mt-2 truncate">
            {manifest
              ? `${new Date(manifest.deployedAt).toLocaleString()} · ${manifest.commitShort}`
              : 'Manifest created during validation stage'}
          </div>
        </div>
      </div>

      {/* Directory Contents + Previous Deployment History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Target Directory Contents</h2>
            <span className="text-xs font-mono text-[var(--text-muted)]">{deployments?.deployDir}</span>
          </div>

          {!deployments?.files || deployments.files.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
              Target directory is currently empty. Run a Jenkins pipeline or click <strong>Deploy Now</strong> above.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {deployments.files.map((f) => (
                <div key={f.name} className="px-6 py-3 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {f.isDirectory ? (
                      <Folder className="w-4 h-4 text-[var(--accent)] shrink-0" />
                    ) : (
                      <FileCode2 className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                    )}
                    <span className="font-mono text-[var(--text-primary)] truncate">{f.name}</span>
                  </div>
                  <div className="font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                    {f.isDirectory ? 'dir' : `${(f.size / 1024).toFixed(1)} KB`}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Deployment History</h2>
            <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
              {deployments?.history.length ?? 0} runs
            </span>
          </div>

          {!deployments?.history || deployments.history.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
              No local deployment runs recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {deployments.history.map((item) => (
                <div key={item.id} className="px-6 py-3.5 flex items-center justify-between gap-4 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                      {item.status === 'SUCCESS' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                      )}
                      <span className="font-mono tabular-nums">Deploy #{item.buildNumber}</span>
                      <span className="text-[var(--text-muted)] font-mono">· {item.commitShort}</span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5 font-mono">
                      {item.error
                        ? item.error
                        : `${item.fileCount} files · ${(item.totalBytes / 1024).toFixed(1)} KB · sha256 ${item.indexSha256?.slice(0, 10) || '—'}`}
                    </div>
                  </div>

                  <div className="text-right font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                    <div>{(item.durationMs / 1000).toFixed(1)}s</div>
                    <div>{new Date(item.deployedAt).toLocaleTimeString()}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
