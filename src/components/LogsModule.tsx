import { RefreshCw, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { LogEntry } from '../types/devops';

interface LogsModuleProps {
  logs: LogEntry[];
  onRefresh: () => Promise<void>;
  onClear: () => Promise<void>;
}

export function LogsModule({ logs, onRefresh, onClear }: LogsModuleProps) {
  const [levelFilter, setLevelFilter] = useState<'all' | LogEntry['level']>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((entry) => {
      if (levelFilter !== 'all' && entry.level !== levelFilter) return false;
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        entry.source.toLowerCase().includes(q) ||
        (entry.details && entry.details.toLowerCase().includes(q))
      );
    });
  }, [logs, levelFilter, query]);

  const counts = useMemo(() => {
    return {
      all: logs.length,
      success: logs.filter((l) => l.level === 'success').length,
      error: logs.filter((l) => l.level === 'error').length,
      warn: logs.filter((l) => l.level === 'warn').length,
      info: logs.filter((l) => l.level === 'info').length,
    };
  }, [logs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Logs & Monitoring</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Real-time operational event stream across GitHub webhooks, Jenkins triggers, and local deployments
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => void onRefresh()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            onClick={() => void onClear()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Logs
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-x-auto">
          {(['all', 'success', 'error', 'warn', 'info'] as const).map((lvl) => (
            <button
              key={lvl}
              onClick={() => setLevelFilter(lvl)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap capitalize ${
                levelFilter === lvl
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {lvl} ({counts[lvl]})
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter logs by message or source..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
      </div>

      {/* Log Stream */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-[var(--text-secondary)]">
            No log entries match the active filter.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)] font-mono text-xs">
            {filtered.map((entry) => {
              const levelTextClass =
                entry.level === 'error'
                  ? 'text-red-500'
                  : entry.level === 'success'
                    ? 'text-emerald-500'
                    : entry.level === 'warn'
                      ? 'text-amber-500'
                      : 'text-[var(--text-muted)]';

              return (
                <div key={entry.id} className="px-5 py-3.5 hover:bg-[var(--bg-elevated)] transition-colors">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
                      <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                        {new Date(entry.timestamp).toLocaleTimeString()}
                      </span>
                      <span className={`text-[11px] font-semibold uppercase ${levelTextClass}`}>{entry.level}</span>
                      <span className="text-[11px] text-[var(--text-secondary)]">[{entry.source}]</span>
                      <span className="text-[var(--text-primary)] font-sans text-xs">{entry.message}</span>
                    </div>
                    {entry.durationMs !== undefined && (
                      <span className="text-[11px] tabular-nums text-[var(--text-muted)] shrink-0">
                        {(entry.durationMs / 1000).toFixed(2)}s
                      </span>
                    )}
                  </div>
                  {entry.details && (
                    <pre className="mt-2 p-2.5 rounded bg-[var(--bg-canvas)] text-[11px] text-red-400 whitespace-pre-wrap break-words">
                      {entry.details}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
