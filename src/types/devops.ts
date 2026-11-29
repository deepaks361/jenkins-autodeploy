export type ThemePreset = 'crimson-dark' | 'gold-dark' | 'gold-light' | 'crimson-light';

export interface AutoDeploySettings {
  jenkinsUrl: string;
  jenkinsJob: string;
  jenkinsUser: string;
  hasJenkinsToken: boolean;
  githubOwner: string;
  githubRepo: string;
  githubBranch: string;
  hasGithubToken: boolean;
  hasWebhookSecret: boolean;
  deployDir: string;
  autoPollEnabled: boolean;
  autoPollIntervalSec: number;
  theme: ThemePreset;
}

export interface GitHubCommitItem {
  sha: string;
  shortSha: string;
  message: string;
  authorName: string;
  authorLogin: string | null;
  authorAvatar: string | null;
  date: string;
  htmlUrl: string;
}

export interface GitHubRepoInfo {
  fullName: string;
  description: string | null;
  defaultBranch: string;
  visibility: string;
  stars: number;
  forks: number;
  openIssues: number;
  pushedAt: string;
  htmlUrl: string;
}

export interface GitHubStatusResponse {
  configured: boolean;
  connected: boolean;
  error: string | null;
  repo: GitHubRepoInfo | null;
  branch: string;
  headCommit: GitHubCommitItem | null;
  commits: GitHubCommitItem[];
  watcher: {
    autoPollEnabled: boolean;
    intervalSec: number;
    lastCheckedAt: string | null;
    lastSeenSha: string | null;
    detectionsCount: number;
    lastEventMessage: string | null;
  };
}

export interface JenkinsBuildItem {
  number: number;
  result: 'SUCCESS' | 'FAILURE' | 'ABORTED' | 'UNSTABLE' | 'BUILDING' | 'UNKNOWN';
  building: boolean;
  timestamp: number;
  durationMs: number;
  url: string;
  commitShort: string | null;
  commitMessage: string | null;
  author: string | null;
}

export interface JenkinsStageItem {
  id: string;
  name: string;
  status: string;
  durationMillis: number;
  startTimeMillis: number;
}

export interface JenkinsStats {
  totalBuilds: number;
  successCount: number;
  failedCount: number;
  abortedCount: number;
  buildingCount: number;
  successRate: number | null;
  avgDurationMs: number | null;
  latestBuild: JenkinsBuildItem | null;
}

export interface JenkinsStatusResponse {
  configured: boolean;
  connected: boolean;
  error: string | null;
  errorCode: string | null;
  version: string | null;
  mode: string | null;
  jobName: string;
  jobExists: boolean;
  inQueue: boolean;
  builds: JenkinsBuildItem[];
  stats: JenkinsStats;
}

export interface DeploymentManifest {
  appName: string;
  buildNumber: number;
  commitSha: string;
  commitShort: string;
  branch: string;
  deployedAt: string;
  indexSha256: string;
  fileCount: number;
  source: 'jenkins' | 'local-runner';
}

export interface DeploymentRecord {
  id: string;
  buildNumber: number;
  source: 'jenkins' | 'local-runner';
  status: 'SUCCESS' | 'FAILED';
  deployedAt: string;
  durationMs: number;
  deployDir: string;
  commitShort: string;
  branch: string;
  fileCount: number;
  totalBytes: number;
  indexSha256: string | null;
  error: string | null;
}

export interface DeploymentStatusResponse {
  deployDir: string;
  resolvedPath: string;
  exists: boolean;
  hasIndexHtml: boolean;
  fileCount: number;
  totalBytes: number;
  lastModifiedAt: string | null;
  manifest: DeploymentManifest | null;
  files: Array<{ name: string; size: number; isDirectory: boolean; modifiedAt: string }>;
  history: DeploymentRecord[];
  isDeploying: boolean;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'success' | 'warn' | 'error';
  source: 'GitHub' | 'Jenkins' | 'Deploy' | 'Pipeline' | 'System';
  message: string;
  durationMs?: number;
  details?: string;
}

export interface ConnectionTestResult {
  testedAt: string;
  jenkins: {
    ok: boolean;
    latencyMs: number;
    version: string | null;
    jobFound: boolean;
    error: string | null;
  };
  github: {
    ok: boolean;
    latencyMs: number;
    fullName: string | null;
    error: string | null;
  };
  localTarget: {
    ok: boolean;
    resolvedPath: string;
    writable: boolean;
    hasIndexHtml: boolean;
    error: string | null;
  };
}

export interface DeliverableFile {
  id: string;
  filename: string;
  language: string;
  content: string;
}
