import type { DeploymentRecord, JenkinsBuildItem } from '../types/devops';

interface DurationPoint {
  label: string;
  durationSec: number;
  status: 'SUCCESS' | 'FAILURE' | 'ABORTED' | 'UNSTABLE' | 'BUILDING' | 'UNKNOWN';
  source: string;
}

export function BuildDurationChart({
  jenkinsBuilds,
  localHistory,
}: {
  jenkinsBuilds: JenkinsBuildItem[];
  localHistory: DeploymentRecord[];
}) {
  const points: DurationPoint[] =
    jenkinsBuilds.length > 0
      ? [...jenkinsBuilds]
          .slice(0, 14)
          .reverse()
          .map((b) => ({
            label: `#${b.number}`,
            durationSec: Number((b.durationMs / 1000).toFixed(1)),
            status: b.result,
            source: 'Jenkins',
          }))
      : [...localHistory]
          .slice(0, 14)
          .reverse()
          .map((d) => ({
            label: `#${d.buildNumber}`,
            durationSec: Number((d.durationMs / 1000).toFixed(1)),
            status: d.status === 'SUCCESS' ? 'SUCCESS' : 'FAILURE',
            source: 'Local',
          }));

  if (points.length === 0) {
    return (
      <div className="h-56 flex flex-col items-center justify-center text-center px-4 border border-dashed border-[var(--border-hairline)] rounded-lg">
        <p className="text-sm font-medium text-[var(--text-primary)]">No Build Duration Telemetry Yet</p>
        <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-sm">
          Connect Jenkins or execute a local deployment to record actual build duration metrics.
        </p>
      </div>
    );
  }

  const maxSec = Math.max(...points.map((p) => p.durationSec), 1);
  const svgW = 600;
  const svgH = 200;
  const padL = 42;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const chartW = svgW - padL - padR;
  const chartH = svgH - padT - padB;
  const barGap = chartW / points.length;
  const barW = Math.min(28, Math.max(10, barGap * 0.56));

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-56 overflow-visible" role="img" aria-label="Build duration history bar chart">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padT + chartH * (1 - t);
          const val = (maxSec * t).toFixed(1);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={svgW - padR} y2={y} stroke="var(--border-hairline)" strokeDasharray="3 3" />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[var(--text-muted)] text-[10px] font-mono tabular-nums"
              >
                {val}s
              </text>
            </g>
          );
        })}

        {points.map((p, i) => {
          const h = Math.max(3, (p.durationSec / maxSec) * chartH);
          const x = padL + i * barGap + (barGap - barW) / 2;
          const y = padT + chartH - h;
          const fill =
            p.status === 'SUCCESS'
              ? 'var(--accent)'
              : p.status === 'BUILDING'
                ? '#eab308'
                : '#71717a';

          return (
            <g key={`${p.source}-${p.label}-${i}`}>
              <title>{`${p.source} Build ${p.label}: ${p.durationSec}s (${p.status})`}</title>
              <rect x={x} y={y} width={barW} height={h} rx={3} fill={fill} opacity={p.status === 'FAILURE' ? 0.55 : 0.92} />
              <text
                x={x + barW / 2}
                y={svgH - 8}
                textAnchor="middle"
                className="fill-[var(--text-muted)] text-[10px] font-mono tabular-nums"
              >
                {p.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function OutcomeBreakdownChart({
  successCount,
  failedCount,
  otherCount,
}: {
  successCount: number;
  failedCount: number;
  otherCount: number;
}) {
  const total = successCount + failedCount + otherCount;

  if (total === 0) {
    return (
      <div className="h-56 flex flex-col items-center justify-center text-center px-4 border border-dashed border-[var(--border-hairline)] rounded-lg">
        <p className="text-sm font-medium text-[var(--text-primary)]">No Execution Outcomes Recorded</p>
        <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-xs">
          Pass/fail distribution renders automatically once real pipeline runs are recorded.
        </p>
      </div>
    );
  }

  const pct = Math.round((successCount / total) * 100);
  const r = 56;
  const circ = 2 * Math.PI * r;
  const successDash = (successCount / total) * circ;
  const failDash = (failedCount / total) * circ;
  const otherDash = (otherCount / total) * circ;

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-6 py-2">
      <div className="relative w-40 h-40 shrink-0">
        <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" role="img" aria-label="Build success rate chart">
          <circle cx="70" cy="70" r={r} fill="none" stroke="var(--bg-elevated)" strokeWidth="14" />
          {successCount > 0 && (
            <circle
              cx="70"
              cy="70"
              r={r}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="14"
              strokeDasharray={`${successDash} ${circ}`}
              strokeDashoffset={0}
            />
          )}
          {failedCount > 0 && (
            <circle
              cx="70"
              cy="70"
              r={r}
              fill="none"
              stroke="#52525b"
              strokeWidth="14"
              strokeDasharray={`${failDash} ${circ}`}
              strokeDashoffset={-successDash}
            />
          )}
          {otherCount > 0 && (
            <circle
              cx="70"
              cy="70"
              r={r}
              fill="none"
              stroke="#a1a1aa"
              strokeWidth="14"
              strokeDasharray={`${otherDash} ${circ}`}
              strokeDashoffset={-(successDash + failDash)}
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold font-display tabular-nums text-[var(--text-primary)]">{pct}%</span>
          <span className="text-[11px] text-[var(--text-muted)]">Pass Rate</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-3">
        <div className="flex items-center justify-between py-2 border-b border-[var(--border-hairline)]">
          <span className="text-xs text-[var(--text-secondary)]">Successful Builds</span>
          <span className="text-sm font-mono font-semibold tabular-nums text-[var(--text-primary)]">{successCount}</span>
        </div>
        <div className="flex items-center justify-between py-2 border-b border-[var(--border-hairline)]">
          <span className="text-xs text-[var(--text-secondary)]">Failed Builds</span>
          <span className="text-sm font-mono font-semibold tabular-nums text-[var(--text-primary)]">{failedCount}</span>
        </div>
        <div className="flex items-center justify-between py-2">
          <span className="text-xs text-[var(--text-secondary)]">Aborted / Active</span>
          <span className="text-sm font-mono font-semibold tabular-nums text-[var(--text-primary)]">{otherCount}</span>
        </div>
      </div>
    </div>
  );
}
