import { Check, Copy, ExternalLink, GitBranch, GitCommitHorizontal, RefreshCw, Webhook } from 'lucide-react';
import { useState } from 'react';
import type { GitHubStatusResponse } from '../types/devops';

interface GitHubModuleProps {
  github: GitHubStatusResponse | null;
  onRefresh: () => Promise<void>;
  onCheckNow: (triggerIfChanged: boolean) => Promise<{
    detected: boolean;
    triggeredJenkins: boolean;
    error: string | null;
  }>;
}

export function GitHubModule({ github, onRefresh, onCheckNow }: GitHubModuleProps) {
  const [checking, setChecking] = useState(false);
  const [checkMsg, setCheckMsg] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const webhookUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/webhooks/github` : '/api/webhooks/github';

  const handleCheckCommits = async (forceTrigger: boolean) => {
    setChecking(true);
    setCheckMsg(null);
    try {
      const res = await onCheckNow(forceTrigger);
      if (res.error) {
        setCheckMsg(res.error);
      } else if (res.detected) {
        setCheckMsg(
          res.triggeredJenkins
            ? 'New commit detected and Jenkins build triggered.'
            : 'New commit detected on branch.'
        );
      } else if (forceTrigger && res.triggeredJenkins) {
        setCheckMsg('Synced HEAD commit and triggered Jenkins build.');
      } else {
        setCheckMsg('Repository is up to date — no new commits since last check.');
      }
      await onRefresh();
    } finally {
      setChecking(false);
    }
  };

  const copyWebhook = () => {
    void navigator.clipboard.writeText(webhookUrl);
    setCopiedWebhook(true);
    setTimeout(() => setCopiedWebhook(false), 1800);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">GitHub Integration</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Live repository metadata, branch commit history, webhook receiver, and automated push detection
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => handleCheckCommits(false)}
            disabled={checking}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            Detect New Commits
          </button>
          <button
            onClick={() => handleCheckCommits(true)}
            disabled={checking}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            Sync & Trigger Build
          </button>
        </div>
      </div>

      {checkMsg && (
        <div className="px-4 py-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]">
          {checkMsg}
        </div>
      )}

      {github?.error && (
        <div className="p-4 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-[var(--text-primary)]">
          <strong>GitHub API Error:</strong> {github.error}
        </div>
      )}

      {/* Repository & Webhook Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                {github?.repo?.fullName || 'Repository Not Connected'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                {github?.repo?.description || 'Configure owner, repository, and branch in Settings.'}
              </p>
            </div>
            {github?.repo?.htmlUrl && (
              <a
                href={github.repo.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline whitespace-nowrap shrink-0"
              >
                Open Repo
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-4 border-t border-[var(--border-hairline)]">
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">Tracked Branch</div>
              <div className="text-sm font-mono font-semibold text-[var(--text-primary)] mt-1 flex items-center gap-1">
                <GitBranch className="w-3.5 h-3.5 text-[var(--accent)]" />
                {github?.branch || '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">Visibility</div>
              <div className="text-sm font-mono font-semibold text-[var(--text-primary)] mt-1">
                {github?.repo?.visibility || '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">Stars / Forks</div>
              <div className="text-sm font-mono font-semibold tabular-nums text-[var(--text-primary)] mt-1">
                {github?.repo ? `${github.repo.stars} / ${github.repo.forks}` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">Last Push</div>
              <div className="text-xs font-mono tabular-nums text-[var(--text-primary)] mt-1.5">
                {github?.repo?.pushedAt ? new Date(github.repo.pushedAt).toLocaleDateString() : '—'}
              </div>
            </div>
          </div>
        </div>

        <div className="p-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Webhook className="w-4 h-4 text-[var(--accent)]" />
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Automated Push Detection</h2>
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Point a GitHub Repository Webhook (<code className="font-mono">application/json</code>) to this endpoint or enable automatic polling in Settings.
            </p>

            <div className="mt-4 flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={webhookUrl}
                aria-label="GitHub webhook endpoint URL"
                className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
              />
              <button
                onClick={copyWebhook}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:opacity-90 whitespace-nowrap"
              >
                {copiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedWebhook ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)] font-mono">
            <span>
              Watcher: {github?.watcher.autoPollEnabled ? `Polling every ${github.watcher.intervalSec}s` : 'Manual Check'}
            </span>
            <span>
              Last Check: {github?.watcher.lastCheckedAt ? new Date(github.watcher.lastCheckedAt).toLocaleTimeString() : 'Never'}
            </span>
          </div>
        </div>
      </div>

      {/* Commit History Table */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Commit History ({github?.branch || 'branch'})</h2>
          <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
            {github?.commits.length ?? 0} recent commits
          </span>
        </div>

        {!github?.commits || github.commits.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
            No commits loaded. Verify GitHub repository and branch configuration in Settings.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)]">
                  <th className="py-3 px-6 font-medium">Commit</th>
                  <th className="py-3 px-4 font-medium">Message</th>
                  <th className="py-3 px-4 font-medium">Author</th>
                  <th className="py-3 px-6 font-medium text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-xs">
                {github.commits.map((c) => (
                  <tr key={c.sha} className="hover:bg-[var(--bg-elevated)] transition-colors">
                    <td className="py-3 px-6 font-mono whitespace-nowrap">
                      <a
                        href={c.htmlUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-[var(--accent)] hover:underline"
                      >
                        <GitCommitHorizontal className="w-3.5 h-3.5" />
                        {c.shortSha}
                      </a>
                    </td>
                    <td className="py-3 px-4 text-[var(--text-primary)] max-w-md truncate">{c.message}</td>
                    <td className="py-3 px-4 text-[var(--text-secondary)] whitespace-nowrap">
                      {c.authorLogin || c.authorName}
                    </td>
                    <td className="py-3 px-6 font-mono tabular-nums text-[var(--text-muted)] text-right whitespace-nowrap">
                      {c.date ? new Date(c.date).toLocaleString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
