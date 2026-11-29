import { CheckCircle2, Clock, FolderCheck, GitBranch, Play, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { DeploymentStatusResponse, GitHubStatusResponse, JenkinsStageItem, JenkinsStatusResponse } from '../types/devops';

interface PipelineModuleProps {
  github: GitHubStatusResponse | null;
  jenkins: JenkinsStatusResponse | null;
  deployments: DeploymentStatusResponse | null;
  onRunLocalDeploy: () => Promise<Array<{ stage: string; status: 'SUCCESS' | 'FAILED'; durationMs: number; output: string }> | null>;
  onTriggerJenkins: () => Promise<void>;
  isTriggeringJenkins: boolean;
}

const CANONICAL_STAGES = [
  { id: 'checkout', name: 'Source Checkout', description: 'Clone GitHub branch and record commit SHA & author.' },
  { id: 'install', name: 'Install & Typecheck', description: 'Run npm ci and TypeScript verification (tsc --noEmit).' },
  { id: 'build', name: 'Build Website', description: 'Compile production React + Vite assets into dist/.' },
  { id: 'validate', name: 'Validate Artifact', description: 'Check dist/index.html integrity and compute SHA-256 manifest.' },
  { id: 'deploy', name: 'Deploy to Local Host', description: 'Sync verified assets atomically into local Windows target.' },
];

export function PipelineModule({
  github,
  jenkins,
  deployments,
  onRunLocalDeploy,
  onTriggerJenkins,
  isTriggeringJenkins,
}: PipelineModuleProps) {
  const [localSteps, setLocalSteps] = useState<
    Array<{ stage: string; status: 'SUCCESS' | 'FAILED'; durationMs: number; output: string }>
  >([]);
  const [jenkinsStages, setJenkinsStages] = useState<JenkinsStageItem[]>([]);
  const [loadingStagesFor, setLoadingStagesFor] = useState<number | null>(null);

  const latestJenkinsBuild = jenkins?.builds[0] || null;
  const latestLocalDeploy = deployments?.history[0] || null;

  const handleRunLocal = async () => {
    const result = await onRunLocalDeploy();
    if (result) {
      setLocalSteps(result);
    }
  };

  const inspectJenkinsStages = async (buildNumber: number) => {
    setLoadingStagesFor(buildNumber);
    try {
      const res = await fetch(`/api/jenkins/build/${buildNumber}`);
      if (res.ok) {
        const data = (await res.json()) as { stages: JenkinsStageItem[] };
        setJenkinsStages(data.stages || []);
      }
    } finally {
      setLoadingStagesFor(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">CI/CD Pipeline Execution</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Declarative workflow from GitHub repository checkout to local website deployment
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleRunLocal}
            disabled={Boolean(deployments?.isDeploying)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <FolderCheck className="w-4 h-4" />
            {deployments?.isDeploying ? 'Running Local Pipeline...' : 'Execute Local Pipeline'}
          </button>
          <button
            onClick={onTriggerJenkins}
            disabled={isTriggeringJenkins}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            {isTriggeringJenkins ? 'Queueing Jenkins...' : 'Run on Jenkins'}
          </button>
        </div>
      </div>

      {/* 5-Stage Pipeline Topology Matrix */}
      <div className="p-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Declarative Pipeline Stages</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Branch {github?.branch || 'main'} · Target {deployments?.deployDir || './deployed-site'}
            </p>
          </div>
          {latestJenkinsBuild && (
            <button
              onClick={() => inspectJenkinsStages(latestJenkinsBuild.number)}
              disabled={loadingStagesFor === latestJenkinsBuild.number}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-hairline)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] whitespace-nowrap"
            >
              {loadingStagesFor === latestJenkinsBuild.number
                ? 'Loading Stages...'
                : `Load Jenkins Build #${latestJenkinsBuild.number} Stages`}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {CANONICAL_STAGES.map((stage, idx) => {
            const matchedLocal = localSteps.find((s) =>
              s.stage.toLowerCase().includes(stage.name.split(' ')[0].toLowerCase())
            );
            const matchedJenkins = jenkinsStages.find((s) =>
              s.name.toLowerCase().includes(stage.name.split(' ')[0].toLowerCase())
            );

            const status = matchedLocal
              ? matchedLocal.status
              : matchedJenkins
                ? matchedJenkins.status
                : latestLocalDeploy && latestLocalDeploy.status === 'SUCCESS'
                  ? 'READY'
                  : 'IDLE';

            const durationMs = matchedLocal?.durationMs ?? matchedJenkins?.durationMillis ?? null;

            return (
              <div
                key={stage.id}
                className="p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)] font-mono">
                    <span>0{idx + 1}</span>
                    {status === 'SUCCESS' && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                    {status === 'FAILED' && <XCircle className="w-4 h-4 text-red-500" />}
                    {(status === 'IDLE' || status === 'READY') && <Clock className="w-4 h-4 text-[var(--text-muted)]" />}
                  </div>
                  <div className="text-sm font-semibold text-[var(--text-primary)] mt-2">{stage.name}</div>
                  <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">{stage.description}</p>
                </div>
                <div className="mt-4 pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                  <span>{status}</span>
                  <span>{durationMs !== null ? `${(durationMs / 1000).toFixed(2)}s` : '—'}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Real Execution Output Log from Local Runner or Jenkins Stages */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <h2 className="text-base font-semibold text-[var(--text-primary)] mb-1">Local Pipeline Execution Output</h2>
          <p className="text-xs text-[var(--text-secondary)] mb-4">
            Real stdout/stderr captured from running TypeScript lint, Vite build, artifact SHA-256 check, and local directory sync
          </p>

          {localSteps.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-[var(--border-hairline)] rounded-lg">
              <GitBranch className="w-5 h-5 mx-auto text-[var(--text-muted)] mb-2" />
              <p className="text-xs text-[var(--text-secondary)]">
                Click <strong>Execute Local Pipeline</strong> above to run a real build and inspect stage output.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {localSteps.map((step, i) => (
                <div key={i} className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="text-[var(--text-primary)]">{step.stage}</span>
                    <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                      {step.status} · {(step.durationMs / 1000).toFixed(2)}s
                    </span>
                  </div>
                  <pre className="mt-2 text-[11px] font-mono text-[var(--text-secondary)] whitespace-pre-wrap break-words max-h-36 overflow-y-auto">
                    {step.output}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <h2 className="text-base font-semibold text-[var(--text-primary)] mb-1">Jenkins Declarative Stage Breakdown</h2>
          <p className="text-xs text-[var(--text-secondary)] mb-4">
            Live stage timing fetched from Jenkins Pipeline REST API (`/wfapi/describe`)
          </p>

          {!jenkins?.connected ? (
            <div className="py-10 px-4 text-center border border-dashed border-[var(--border-hairline)] rounded-lg">
              <p className="text-sm font-medium text-[var(--text-primary)]">Jenkins Offline</p>
              <p className="text-xs text-[var(--text-secondary)] mt-1">{jenkins?.error}</p>
            </div>
          ) : jenkinsStages.length === 0 ? (
            <div className="py-10 px-4 text-center border border-dashed border-[var(--border-hairline)] rounded-lg">
              <p className="text-xs text-[var(--text-secondary)]">
                {latestJenkinsBuild
                  ? `Click "Load Jenkins Build #${latestJenkinsBuild.number} Stages" to inspect Jenkins stage timing.`
                  : `No builds recorded yet for job "${jenkins.jobName}".`}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {jenkinsStages.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                >
                  <span className="text-xs font-medium text-[var(--text-primary)]">{s.name}</span>
                  <span className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                    {s.status} · {(s.durationMillis / 1000).toFixed(2)}s
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
