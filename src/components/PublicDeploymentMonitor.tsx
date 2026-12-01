import { useCallback, useEffect, useState } from 'react';

type Build = {
  number: number;
  result: string | null;
  building: boolean;
  timestamp: number;
  durationMs: number;
  commitShort?: string | null;
};

type Status = {
  generatedAt: string;
  jenkins: {
    connected: boolean;
    version: string | null;
    mode: string | null;
    jobName: string;
    jobExists: boolean;
    inQueue: boolean;
    error: string | null;
    builds: Build[];
    stats: {
      totalBuilds: number;
      successCount: number;
      failedCount: number;
      abortedCount: number;
      buildingCount: number;
      successRate: number | null;
      avgDurationMs: number | null;
    };
  };
};

type Manifest = {
  appName?: string;
  buildNumber?: number;
  commitSha?: string;
  commitShort?: string;
  branch?: string;
  deployedAt?: string;
  fileCount?: number;
  indexSha256?: string;
};

const dateText = (value?: string | number | null) => {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not available' : date.toLocaleString();
};

const durationText = (value?: number | null) =>
  value == null ? '—' : value < 1000 ? `${value} ms` : `${(value / 1000).toFixed(1)} sec`;

export function PublicDeploymentMonitor() {
  const [data, setData] = useState<Status | null>(null);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [error, setError] = useState('');
  const [checkedAt, setCheckedAt] = useState('');
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/public/status', { cache: 'no-store' });
      if (!response.ok) throw new Error(`Status service returned HTTP ${response.status}`);
      setData(await response.json());
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Jenkins status');
    }

    try {
      const response = await fetch('/.deploy-manifest.json', { cache: 'no-store' });
      if (response.ok) setManifest(await response.json());
    } catch {
      // Deployment metadata is optional; Jenkins status remains useful without it.
    }
    setCheckedAt(new Date().toLocaleString());
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const j = data?.jenkins;
  const connected = j?.connected === true;

  return (
    <main className="min-h-screen bg-[#09090b] px-4 py-8 text-zinc-100 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <p className="mb-2 text-xs font-bold tracking-[.25em] text-red-400">CI/CD DEPLOYMENT MONITOR</p>
            <h1 className="text-3xl font-bold sm:text-4xl">Jenkins AutoDeploy</h1>
            <p className="mt-2 text-sm text-zinc-400">Live build status and deployed release information</p>
          </div>
          <button onClick={() => void refresh()} disabled={loading}
            className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-sm hover:border-red-400 disabled:opacity-50">
            {loading ? 'Refreshing…' : 'Refresh status'}
          </button>
        </header>

        <section className="mt-6 grid gap-4 sm:grid-cols-2">
          <article className="rounded-2xl border border-white/10 bg-[#141417] p-5">
            <p className="text-sm text-zinc-400">Jenkins connection</p>
            <div className="mt-3 flex items-center gap-3">
              <span className={`h-3 w-3 rounded-full ${connected ? 'bg-emerald-400' : 'bg-red-400'}`} />
              <strong className="text-2xl">{error ? 'UNAVAILABLE' : connected ? 'ONLINE' : 'OFFLINE'}</strong>
            </div>
            <p className="mt-2 text-xs text-zinc-500">{error || j?.error || (j ? `Jenkins ${j.version || ''} · ${j.mode || ''}` : 'Waiting for status…')}</p>
          </article>

          <article className="rounded-2xl border border-white/10 bg-[#141417] p-5">
            <p className="text-sm text-zinc-400">Latest deployed version</p>
            <strong className="mt-3 block text-2xl">{manifest?.buildNumber ? `Build #${manifest.buildNumber}` : 'Manifest unavailable'}</strong>
            <p className="mt-2 text-xs text-zinc-500">{manifest ? `Commit ${manifest.commitShort || '—'} · ${manifest.branch || 'branch unknown'}` : 'No deployment metadata found'}</p>
          </article>
        </section>

        <section className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Total builds', j?.stats.totalBuilds ?? '—'],
            ['Successful', j?.stats.successCount ?? '—'],
            ['Failed', j?.stats.failedCount ?? '—'],
            ['Success rate', j?.stats.successRate == null ? '—' : `${j.stats.successRate}%`],
          ].map(([label, value]) => (
            <article key={label} className="rounded-xl border border-white/10 bg-[#141417] p-4">
              <p className="text-xs uppercase tracking-wider text-zinc-500">{label}</p>
              <p className="mt-2 text-2xl font-semibold">{value}</p>
            </article>
          ))}
        </section>

        <section className="mt-6 grid gap-4 lg:grid-cols-2">
          <article className="rounded-2xl border border-white/10 bg-[#141417] p-5">
            <h2 className="text-lg font-semibold">Deployment details</h2>
            <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-xs text-zinc-500">Application</dt><dd className="mt-1">{manifest?.appName || 'jenkins-autodeploy'}</dd></div>
              <div><dt className="text-xs text-zinc-500">Branch</dt><dd className="mt-1">{manifest?.branch || '—'}</dd></div>
              <div><dt className="text-xs text-zinc-500">Commit SHA</dt><dd className="mt-1 break-all font-mono text-xs">{manifest?.commitSha || '—'}</dd></div>
              <div><dt className="text-xs text-zinc-500">Files deployed</dt><dd className="mt-1">{manifest?.fileCount ?? '—'}</dd></div>
              <div className="col-span-2"><dt className="text-xs text-zinc-500">Deployment time</dt><dd className="mt-1">{dateText(manifest?.deployedAt)}</dd></div>
            </dl>
          </article>

          <article className="rounded-2xl border border-white/10 bg-[#141417] p-5">
            <h2 className="text-lg font-semibold">Recent Jenkins builds</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[400px] text-left text-sm">
                <thead className="text-xs text-zinc-500"><tr><th className="pb-2">Build</th><th className="pb-2">Result</th><th className="pb-2">Duration</th></tr></thead>
                <tbody>
                  {(j?.builds || []).map((build) => (
                    <tr key={build.number} className="border-t border-white/5">
                      <td className="py-2">#{build.number}</td>
                      <td className={`py-2 font-semibold ${build.building ? 'text-sky-400' : build.result === 'SUCCESS' ? 'text-emerald-400' : 'text-red-400'}`}>{build.building ? 'BUILDING' : build.result || '—'}</td>
                      <td className="py-2 text-zinc-400">{durationText(build.durationMs)}</td>
                    </tr>
                  ))}
                  {!j?.builds?.length && <tr><td colSpan={3} className="py-5 text-zinc-500">No build history available.</td></tr>}
                </tbody>
              </table>
            </div>
          </article>
        </section>

        <footer className="mt-6 border-t border-white/10 pt-4 text-xs text-zinc-500">
          Read-only monitor · Auto-refresh every 15 seconds · Last checked: {checkedAt || '—'}
        </footer>
      </div>
    </main>
  );
}
