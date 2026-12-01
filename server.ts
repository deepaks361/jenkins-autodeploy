import express from 'express';
import type { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import dotenv from 'dotenv';
import type {
  AutoDeploySettings,
  ConnectionTestResult,
  DeliverableFile,
  DeploymentManifest,
  DeploymentRecord,
  GitHubCommitItem,
  GitHubStatusResponse,
  JenkinsBuildItem,
  JenkinsStageItem,
  JenkinsStatusResponse,
  LogEntry,
  ThemePreset,
} from './src/types/devops.ts';

dotenv.config();

const execFileAsync = promisify(execFile);
const runNpmScript = (script: string, timeout: number) => {
  if (process.platform === 'win32') {
    return execFileAsync(
      'cmd.exe',
      ['/d', '/s', '/c', `npm run ${script}`],
      { cwd: ROOT_DIR, timeout }
    );
  }

  return execFileAsync(
    'npm',
    ['run', script],
    { cwd: ROOT_DIR, timeout }
  );
};
const ROOT_DIR = process.cwd();
const CONFIG_PATH = path.resolve(ROOT_DIR, '.autodeploy-config.json');
const HISTORY_PATH = path.resolve(ROOT_DIR, '.autodeploy-history.json');
const LOGS_PATH = path.resolve(ROOT_DIR, '.autodeploy-logs.json');
const PORT = 9000;
const BOOT_TIME = Date.now();

interface PersistedConfig {
  jenkinsUrl: string;
  jenkinsJob: string;
  jenkinsUser: string;
  githubOwner: string;
  githubRepo: string;
  githubBranch: string;
  deployDir: string;
  autoPollEnabled: boolean;
  autoPollIntervalSec: number;
  theme: ThemePreset;
}

const VALID_THEMES: ThemePreset[] = ['crimson-dark', 'gold-dark', 'gold-light', 'crimson-light'];
const BLOCKED_SYS_DIRS = ['/etc', '/usr', '/bin', '/sbin', '/boot', '/dev', '/proc', '/sys'];

const memorySecrets = {
  jenkinsApiToken: process.env.JENKINS_API_TOKEN || '',
  githubToken: process.env.GITHUB_TOKEN || '',
  webhookSecret: process.env.GITHUB_WEBHOOK_SECRET || '',
};

const watcherState = {
  lastCheckedAt: null as string | null,
  lastSeenSha: null as string | null,
  detectionsCount: 0,
  lastEventMessage: null as string | null,
};

let isLocalDeploying = false;
let pollTimer: ReturnType<typeof setInterval> | null = null;

function defaultConfig(): PersistedConfig {
  return {
    jenkinsUrl: process.env.JENKINS_URL || 'http://localhost:8080',
    jenkinsJob: process.env.JENKINS_JOB || 'jenkins-autodeploy-website',
    jenkinsUser: process.env.JENKINS_USER || 'admin',
    githubOwner: process.env.GITHUB_OWNER || 'octocat',
    githubRepo: process.env.GITHUB_REPO || 'Hello-World',
    githubBranch: process.env.GITHUB_BRANCH || 'master',
    deployDir: process.env.DEPLOY_DIR || './deployed-site',
    autoPollEnabled: false,
    autoPollIntervalSec: 60,
    theme: 'crimson-dark',
  };
}

function readConfig(): PersistedConfig {
  const defaults = defaultConfig();
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      return {
        jenkinsUrl: typeof raw.jenkinsUrl === 'string' ? raw.jenkinsUrl : defaults.jenkinsUrl,
        jenkinsJob: typeof raw.jenkinsJob === 'string' ? raw.jenkinsJob : defaults.jenkinsJob,
        jenkinsUser: typeof raw.jenkinsUser === 'string' ? raw.jenkinsUser : defaults.jenkinsUser,
        githubOwner: typeof raw.githubOwner === 'string' ? raw.githubOwner : defaults.githubOwner,
        githubRepo: typeof raw.githubRepo === 'string' ? raw.githubRepo : defaults.githubRepo,
        githubBranch: typeof raw.githubBranch === 'string' ? raw.githubBranch : defaults.githubBranch,
        deployDir: typeof raw.deployDir === 'string' ? raw.deployDir : defaults.deployDir,
        autoPollEnabled: typeof raw.autoPollEnabled === 'boolean' ? raw.autoPollEnabled : defaults.autoPollEnabled,
        autoPollIntervalSec:
          typeof raw.autoPollIntervalSec === 'number' && raw.autoPollIntervalSec >= 15
            ? Math.min(3600, raw.autoPollIntervalSec)
            : defaults.autoPollIntervalSec,
        theme: VALID_THEMES.includes(raw.theme) ? raw.theme : defaults.theme,
      };
    }
  } catch {
    // Fallback to defaults if config JSON is malformed
  }
  return defaults;
}

function writeConfig(cfg: PersistedConfig): void {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
}

function toPublicSettings(cfg: PersistedConfig): AutoDeploySettings {
  return {
    ...cfg,
    hasJenkinsToken: Boolean(memorySecrets.jenkinsApiToken),
    hasGithubToken: Boolean(memorySecrets.githubToken),
    hasWebhookSecret: Boolean(memorySecrets.webhookSecret),
  };
}

function readLogs(): LogEntry[] {
  try {
    if (fs.existsSync(LOGS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(LOGS_PATH, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore malformed logs
  }
  return [];
}

function appendLog(
  level: LogEntry['level'],
  source: LogEntry['source'],
  message: string,
  extra?: { durationMs?: number; details?: string }
): LogEntry {
  const entry: LogEntry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    level,
    source,
    message,
    ...(extra?.durationMs !== undefined ? { durationMs: extra.durationMs } : {}),
    ...(extra?.details ? { details: extra.details } : {}),
  };
  const existing = readLogs();
  const next = [entry, ...existing].slice(0, 250);
  try {
    fs.writeFileSync(LOGS_PATH, JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // ignore disk log errors
  }
  return entry;
}

function readDeployHistory(): DeploymentRecord[] {
  try {
    if (fs.existsSync(HISTORY_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function appendDeployHistory(record: DeploymentRecord): void {
  const existing = readDeployHistory();
  const next = [record, ...existing].slice(0, 50);
  fs.writeFileSync(HISTORY_PATH, JSON.stringify(next, null, 2), 'utf8');
}

function validateSafeHttpUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { ok: false, error: 'URL cannot be empty.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid URL format. Include http:// or https://.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// and https:// protocols are permitted.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === '169.254.169.254' ||
    host.startsWith('169.254.') ||
    host === 'metadata.google.internal' ||
    host === 'metadata'
  ) {
    return { ok: false, error: 'Cloud metadata addresses are blocked.' };
  }
  return { ok: true, url: parsed };
}

function validateSafeSegment(value: string, pattern: RegExp, label: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || !pattern.test(trimmed)) {
    return `Invalid ${label}.`;
  }
  return null;
}

function resolveDeployDirectory(rawDir: string): { ok: true; resolved: string } | { ok: false; error: string } {
  const trimmed = rawDir.trim();
  if (!trimmed) return { ok: false, error: 'Deployment directory cannot be empty.' };
  const resolved = path.resolve(ROOT_DIR, trimmed);
  if (resolved === path.parse(resolved).root) {
    return { ok: false, error: 'Cannot deploy directly to filesystem root.' };
  }
  const normalizedLower = resolved.toLowerCase();
  for (const blocked of BLOCKED_SYS_DIRS) {
    if (normalizedLower === blocked || normalizedLower.startsWith(blocked + path.sep)) {
      return { ok: false, error: `System directory "${blocked}" is protected.` };
    }
  }
  if (normalizedLower.includes(':\\windows')) {
    return { ok: false, error: 'Windows system directory is protected.' };
  }
  return { ok: true, resolved };
}

function jenkinsHeaders(cfg: PersistedConfig): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (cfg.jenkinsUser && memorySecrets.jenkinsApiToken) {
    const basic = Buffer.from(`${cfg.jenkinsUser}:${memorySecrets.jenkinsApiToken}`).toString('base64');
    headers.Authorization = `Basic ${basic}`;
  }
  return headers;
}

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Jenkins-AutoDeploy-ControlPlane',
  };
  if (memorySecrets.githubToken) {
    headers.Authorization = `Bearer ${memorySecrets.githubToken}`;
  }
  return headers;
}

function formatNetworkError(err: unknown, targetUrl: string): { message: string; code: string } {
  if (err && typeof err === 'object') {
    const e = err as { name?: string; message?: string; cause?: { code?: string; message?: string }; code?: string };
    const code = e.cause?.code || e.code || e.name || 'NETWORK_ERROR';
    if (code === 'TimeoutError' || code === 'AbortError') {
      return { message: `Connection to ${targetUrl} timed out after 5s.`, code: 'ETIMEDOUT' };
    }
    if (code === 'ECONNREFUSED') {
      return {
        message: `Jenkins is unreachable at ${targetUrl} (ECONNREFUSED). Start Jenkins via 'docker compose up -d' or verify the URL in Settings.`,
        code: 'ECONNREFUSED',
      };
    }
    if (code === 'ENOTFOUND') {
      return { message: `Host not found for ${targetUrl} (ENOTFOUND).`, code: 'ENOTFOUND' };
    }
    return { message: e.cause?.message || e.message || `Failed to reach ${targetUrl}`, code: String(code) };
  }
  return { message: `Failed to reach ${targetUrl}`, code: 'UNKNOWN_ERROR' };
}

async function fetchGitHubData(cfg: PersistedConfig): Promise<GitHubStatusResponse> {
  const owner = cfg.githubOwner.trim();
  const repo = cfg.githubRepo.trim();
  const branch = cfg.githubBranch.trim() || 'main';

  if (!owner || !repo) {
    return {
      configured: false,
      connected: false,
      error: 'GitHub repository owner and name are not configured.',
      repo: null,
      branch,
      headCommit: null,
      commits: [],
      watcher: { ...watcherState, autoPollEnabled: cfg.autoPollEnabled, intervalSec: cfg.autoPollIntervalSec },
    };
  }

  try {
    const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    const [repoRes, commitsRes] = await Promise.all([
      fetch(base, { headers: githubHeaders(), signal: AbortSignal.timeout(6000), redirect: 'manual' }),
      fetch(`${base}/commits?sha=${encodeURIComponent(branch)}&per_page=15`, {
        headers: githubHeaders(),
        signal: AbortSignal.timeout(6000),
        redirect: 'manual',
      }),
    ]);

    if (!repoRes.ok) {
      const errBody = await repoRes.json().catch(() => ({}));
      const msg = (errBody as { message?: string }).message || `GitHub API returned HTTP ${repoRes.status}`;
      return {
        configured: true,
        connected: false,
        error: msg,
        repo: null,
        branch,
        headCommit: null,
        commits: [],
        watcher: { ...watcherState, autoPollEnabled: cfg.autoPollEnabled, intervalSec: cfg.autoPollIntervalSec },
      };
    }

    const repoData = (await repoRes.json()) as {
      full_name: string;
      description: string | null;
      default_branch: string;
      private: boolean;
      stargazers_count: number;
      forks_count: number;
      open_issues_count: number;
      pushed_at: string;
      html_url: string;
    };

    let commits: GitHubCommitItem[] = [];
    let commitErr: string | null = null;

    if (commitsRes.ok) {
      const rawCommits = (await commitsRes.json()) as Array<{
        sha: string;
        html_url: string;
        commit: { message: string; author: { name: string; date: string } };
        author: { login: string; avatar_url: string } | null;
      }>;
      commits = rawCommits.map((c) => ({
        sha: c.sha,
        shortSha: c.sha.slice(0, 7),
        message: c.commit.message.split('\n')[0],
        authorName: c.commit.author?.name || 'Unknown',
        authorLogin: c.author?.login || null,
        authorAvatar: c.author?.avatar_url || null,
        date: c.commit.author?.date || '',
        htmlUrl: c.html_url,
      }));
    } else {
      const errBody = await commitsRes.json().catch(() => ({}));
      commitErr = (errBody as { message?: string }).message || `Branch "${branch}" returned HTTP ${commitsRes.status}`;
    }

    if (commits.length > 0 && !watcherState.lastSeenSha) {
      watcherState.lastSeenSha = commits[0].sha;
    }

    return {
      configured: true,
      connected: true,
      error: commitErr,
      repo: {
        fullName: repoData.full_name,
        description: repoData.description,
        defaultBranch: repoData.default_branch,
        visibility: repoData.private ? 'private' : 'public',
        stars: repoData.stargazers_count,
        forks: repoData.forks_count,
        openIssues: repoData.open_issues_count,
        pushedAt: repoData.pushed_at,
        htmlUrl: repoData.html_url,
      },
      branch,
      headCommit: commits[0] || null,
      commits,
      watcher: { ...watcherState, autoPollEnabled: cfg.autoPollEnabled, intervalSec: cfg.autoPollIntervalSec },
    };
  } catch (err) {
    const formatted = formatNetworkError(err, 'https://api.github.com');
    return {
      configured: true,
      connected: false,
      error: formatted.message,
      repo: null,
      branch,
      headCommit: null,
      commits: [],
      watcher: { ...watcherState, autoPollEnabled: cfg.autoPollEnabled, intervalSec: cfg.autoPollIntervalSec },
    };
  }
}

async function fetchJenkinsStatus(cfg: PersistedConfig): Promise<JenkinsStatusResponse> {
  const emptyStats = {
    totalBuilds: 0,
    successCount: 0,
    failedCount: 0,
    abortedCount: 0,
    buildingCount: 0,
    successRate: null,
    avgDurationMs: null,
    latestBuild: null,
  };

  const urlCheck = validateSafeHttpUrl(cfg.jenkinsUrl);
  if (!urlCheck.ok) {
    return {
      configured: false,
      connected: false,
      error: urlCheck.error,
      errorCode: 'INVALID_URL',
      version: null,
      mode: null,
      jobName: cfg.jenkinsJob,
      jobExists: false,
      inQueue: false,
      builds: [],
      stats: emptyStats,
    };
  }

  const baseUrl = urlCheck.url.origin + urlCheck.url.pathname.replace(/\/+$/, '');
  const headers = jenkinsHeaders(cfg);

  try {
    const rootRes = await fetch(`${baseUrl}/api/json`, {
      headers,
      signal: AbortSignal.timeout(4500),
      redirect: 'manual',
    });

    const version = rootRes.headers.get('x-jenkins');
    if (rootRes.status === 401 || rootRes.status === 403) {
      return {
        configured: true,
        connected: false,
        error: `Jenkins authentication failed (HTTP ${rootRes.status}). Provide valid username and API token in Settings.`,
        errorCode: `HTTP_${rootRes.status}`,
        version,
        mode: null,
        jobName: cfg.jenkinsJob,
        jobExists: false,
        inQueue: false,
        builds: [],
        stats: emptyStats,
      };
    }

    if (!rootRes.ok) {
      return {
        configured: true,
        connected: false,
        error: `Jenkins returned HTTP ${rootRes.status} from ${baseUrl}/api/json.`,
        errorCode: `HTTP_${rootRes.status}`,
        version,
        mode: null,
        jobName: cfg.jenkinsJob,
        jobExists: false,
        inQueue: false,
        builds: [],
        stats: emptyStats,
      };
    }

    const rootData = (await rootRes.json()) as { mode?: string };
    const jobUrl = `${baseUrl}/job/${encodeURIComponent(cfg.jenkinsJob)}/api/json?tree=inQueue,builds[number,result,timestamp,duration,url,building,changeSet[items[commitId,msg,author[fullName]]]]`;
    const jobRes = await fetch(jobUrl, { headers, signal: AbortSignal.timeout(4500), redirect: 'manual' });

    if (jobRes.status === 404) {
      return {
        configured: true,
        connected: true,
        error: `Connected to Jenkins, but pipeline job "${cfg.jenkinsJob}" was not found (HTTP 404). Create the job in Jenkins first.`,
        errorCode: 'JOB_NOT_FOUND',
        version,
        mode: rootData.mode || null,
        jobName: cfg.jenkinsJob,
        jobExists: false,
        inQueue: false,
        builds: [],
        stats: emptyStats,
      };
    }

    if (!jobRes.ok) {
      return {
        configured: true,
        connected: true,
        error: `Connected to Jenkins, but querying job "${cfg.jenkinsJob}" failed with HTTP ${jobRes.status}.`,
        errorCode: `HTTP_${jobRes.status}`,
        version,
        mode: rootData.mode || null,
        jobName: cfg.jenkinsJob,
        jobExists: false,
        inQueue: false,
        builds: [],
        stats: emptyStats,
      };
    }

    const jobData = (await jobRes.json()) as {
      inQueue?: boolean;
      builds?: Array<{
        number: number;
        result: string | null;
        building: boolean;
        timestamp: number;
        duration: number;
        url: string;
        changeSet?: { items?: Array<{ commitId?: string; msg?: string; author?: { fullName?: string } }> };
      }>;
    };

    const builds: JenkinsBuildItem[] = (jobData.builds || []).slice(0, 25).map((b) => {
      const firstChange = b.changeSet?.items?.[0];
      const normalizedResult: JenkinsBuildItem['result'] = b.building
        ? 'BUILDING'
        : b.result === 'SUCCESS' || b.result === 'FAILURE' || b.result === 'ABORTED' || b.result === 'UNSTABLE'
          ? b.result
          : 'UNKNOWN';

      return {
        number: b.number,
        result: normalizedResult,
        building: Boolean(b.building),
        timestamp: b.timestamp,
        durationMs: b.duration || 0,
        url: b.url,
        commitShort: firstChange?.commitId ? firstChange.commitId.slice(0, 7) : null,
        commitMessage: firstChange?.msg ? firstChange.msg.split('\n')[0] : null,
        author: firstChange?.author?.fullName || null,
      };
    });

    const completed = builds.filter((b) => !b.building);
    const successCount = completed.filter((b) => b.result === 'SUCCESS').length;
    const failedCount = completed.filter((b) => b.result === 'FAILURE' || b.result === 'UNSTABLE').length;
    const abortedCount = completed.filter((b) => b.result === 'ABORTED').length;
    const buildingCount = builds.filter((b) => b.building).length;
    const avgDurationMs =
      completed.length > 0 ? Math.round(completed.reduce((acc, b) => acc + b.durationMs, 0) / completed.length) : null;
    const successRate = completed.length > 0 ? Math.round((successCount / completed.length) * 100) : null;

    return {
      configured: true,
      connected: true,
      error: null,
      errorCode: null,
      version,
      mode: rootData.mode || null,
      jobName: cfg.jenkinsJob,
      jobExists: true,
      inQueue: Boolean(jobData.inQueue),
      builds,
      stats: {
        totalBuilds: builds.length,
        successCount,
        failedCount,
        abortedCount,
        buildingCount,
        successRate,
        avgDurationMs,
        latestBuild: builds[0] || null,
      },
    };
  } catch (err) {
    const formatted = formatNetworkError(err, baseUrl);
    return {
      configured: true,
      connected: false,
      error: formatted.message,
      errorCode: formatted.code,
      version: null,
      mode: null,
      jobName: cfg.jenkinsJob,
      jobExists: false,
      inQueue: false,
      builds: [],
      stats: emptyStats,
    };
  }
}

async function triggerJenkinsBuild(cfg: PersistedConfig, reason: string): Promise<{ ok: boolean; error?: string; status?: number }> {
  const urlCheck = validateSafeHttpUrl(cfg.jenkinsUrl);
  if (!urlCheck.ok) return { ok: false, error: urlCheck.error };

  const baseUrl = urlCheck.url.origin + urlCheck.url.pathname.replace(/\/+$/, '');
  const headers = jenkinsHeaders(cfg);

  try {
    // Obtain CSRF Crumb if enabled on Jenkins
    const crumbRes = await fetch(`${baseUrl}/crumbIssuer/api/json`, {
      headers,
      signal: AbortSignal.timeout(4000),
      redirect: 'manual',
    }).catch(() => null);

    const postHeaders: Record<string, string> = { ...headers };
    if (crumbRes && crumbRes.ok) {
      const crumbData = (await crumbRes.json()) as { crumbRequestField?: string; crumb?: string };
      if (crumbData.crumbRequestField && crumbData.crumb) {
        postHeaders[crumbData.crumbRequestField] = crumbData.crumb;
      }
    }

    const triggerRes = await fetch(
      `${baseUrl}/job/${encodeURIComponent(cfg.jenkinsJob)}/build?cause=${encodeURIComponent(reason)}`,
      {
        method: 'POST',
        headers: postHeaders,
        signal: AbortSignal.timeout(5000),
        redirect: 'manual',
      }
    );

    if (triggerRes.status === 201 || triggerRes.status === 200 || triggerRes.status === 302) {
      appendLog('success', 'Jenkins', `Triggered Jenkins build for "${cfg.jenkinsJob}" (${reason}).`);
      return { ok: true, status: triggerRes.status };
    }

    const msg = `Jenkins rejected build trigger with HTTP ${triggerRes.status}. Verify credentials, CSRF settings, and job "${cfg.jenkinsJob}".`;
    appendLog('error', 'Jenkins', msg);
    return { ok: false, error: msg, status: triggerRes.status };
  } catch (err) {
    const formatted = formatNetworkError(err, baseUrl);
    appendLog('error', 'Jenkins', `Trigger failed: ${formatted.message}`);
    return { ok: false, error: formatted.message };
  }
}

async function inspectDeployDir(rawDir: string) {
  const resolvedCheck = resolveDeployDirectory(rawDir);
  if (!resolvedCheck.ok) {
    return {
      deployDir: rawDir,
      resolvedPath: rawDir,
      exists: false,
      hasIndexHtml: false,
      fileCount: 0,
      totalBytes: 0,
      lastModifiedAt: null,
      manifest: null,
      files: [] as Array<{ name: string; size: number; isDirectory: boolean; modifiedAt: string }>,
    };
  }

  const resolvedPath = resolvedCheck.resolved;
  if (!fs.existsSync(resolvedPath)) {
    return {
      deployDir: rawDir,
      resolvedPath,
      exists: false,
      hasIndexHtml: false,
      fileCount: 0,
      totalBytes: 0,
      lastModifiedAt: null,
      manifest: null,
      files: [],
    };
  }

  const entries = await fsp.readdir(resolvedPath, { withFileTypes: true });
  const files: Array<{ name: string; size: number; isDirectory: boolean; modifiedAt: string }> = [];
  let totalBytes = 0;
  let fileCount = 0;
  let latestMs = 0;

  async function walkStats(dir: string) {
    const items = await fsp.readdir(dir, { withFileTypes: true });
    for (const item of items) {
      const full = path.join(dir, item.name);
      const st = await fsp.stat(full);
      if (st.mtimeMs > latestMs) latestMs = st.mtimeMs;
      if (item.isDirectory()) {
        await walkStats(full);
      } else {
        fileCount += 1;
        totalBytes += st.size;
      }
    }
  }

  for (const entry of entries) {
    const full = path.join(resolvedPath, entry.name);
    const st = await fsp.stat(full);
    files.push({
      name: entry.name,
      size: st.size,
      isDirectory: entry.isDirectory(),
      modifiedAt: st.mtime.toISOString(),
    });
  }

  await walkStats(resolvedPath);

  const hasIndexHtml = fs.existsSync(path.join(resolvedPath, 'index.html'));
  let manifest: DeploymentManifest | null = null;
  const manifestPath = path.join(resolvedPath, '.deploy-manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      manifest = JSON.parse(await fsp.readFile(manifestPath, 'utf8')) as DeploymentManifest;
    } catch {
      manifest = null;
    }
  }

  return {
    deployDir: rawDir,
    resolvedPath,
    exists: true,
    hasIndexHtml,
    fileCount,
    totalBytes,
    lastModifiedAt: latestMs > 0 ? new Date(latestMs).toISOString() : null,
    manifest,
    files: files.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name)),
  };
}

async function runGitHubChangeCheck(triggerIfChanged: boolean, forceTrigger = false) {
  const cfg = readConfig();
  const gh = await fetchGitHubData(cfg);
  watcherState.lastCheckedAt = new Date().toISOString();

  if (!gh.connected || !gh.headCommit) {
    watcherState.lastEventMessage = gh.error || 'Unable to inspect GitHub commits.';
    return { detected: false, triggeredJenkins: false, error: watcherState.lastEventMessage, headCommit: null };
  }

  const latestSha = gh.headCommit.sha;
  const changed = watcherState.lastSeenSha !== null && watcherState.lastSeenSha !== latestSha;
  watcherState.lastSeenSha = latestSha;

  if (changed || forceTrigger) {
    if (changed) {
      watcherState.detectionsCount += 1;
    }
    const reason = changed
      ? `Detected new GitHub commit ${gh.headCommit.shortSha}: ${gh.headCommit.message}`
      : `Manual GitHub sync check at ${gh.headCommit.shortSha}`;
    watcherState.lastEventMessage = reason;
    appendLog('info', 'GitHub', reason);

    if (triggerIfChanged) {
      const trig = await triggerJenkinsBuild(cfg, reason);
      return {
        detected: changed,
        triggeredJenkins: trig.ok,
        error: trig.error || null,
        headCommit: gh.headCommit,
      };
    }
    return { detected: changed, triggeredJenkins: false, error: null, headCommit: gh.headCommit };
  }

  watcherState.lastEventMessage = `No new commits on ${cfg.githubBranch} (HEAD ${gh.headCommit.shortSha}).`;
  return { detected: false, triggeredJenkins: false, error: null, headCommit: gh.headCommit };
}

function reconfigurePollWatcher(cfg: PersistedConfig) {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (cfg.autoPollEnabled) {
    const intervalMs = Math.max(15, cfg.autoPollIntervalSec) * 1000;
    pollTimer = setInterval(() => {
      void runGitHubChangeCheck(true, false);
    }, intervalMs);
  }
}

async function startServer() {
  const initialCfg = readConfig();
  if (!fs.existsSync(CONFIG_PATH)) {
    writeConfig(initialCfg);
  }
  reconfigurePollWatcher(initialCfg);
  appendLog('info', 'System', 'Jenkins AutoDeploy control plane initialized.');

  const app = express();
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      platform: process.platform,
      nodeVersion: process.version,
      uptimeSec: Math.round((Date.now() - BOOT_TIME) / 1000),
    });
  });

  app.get('/api/settings', (_req: Request, res: Response) => {
    res.json(toPublicSettings(readConfig()));
  });

  app.post('/api/settings', (req: Request, res: Response) => {
    const body = req.body as Partial<PersistedConfig> & {
      jenkinsApiToken?: string;
      githubToken?: string;
      webhookSecret?: string;
    };

    const current = readConfig();

    const nextUrl = typeof body.jenkinsUrl === 'string' ? body.jenkinsUrl.trim() : current.jenkinsUrl;
    const urlCheck = validateSafeHttpUrl(nextUrl);
    if (!urlCheck.ok) {
      res.status(400).json({ error: urlCheck.error });
      return;
    }

    const nextJob = typeof body.jenkinsJob === 'string' ? body.jenkinsJob.trim() : current.jenkinsJob;
    const jobErr = validateSafeSegment(nextJob, /^[a-zA-Z0-9._-]+$/, 'Jenkins job name');
    if (jobErr) {
      res.status(400).json({ error: jobErr });
      return;
    }

    const nextOwner = typeof body.githubOwner === 'string' ? body.githubOwner.trim() : current.githubOwner;
    const nextRepo = typeof body.githubRepo === 'string' ? body.githubRepo.trim() : current.githubRepo;
    const nextBranch = typeof body.githubBranch === 'string' ? body.githubBranch.trim() : current.githubBranch;

    if (nextOwner) {
      const e = validateSafeSegment(nextOwner, /^[a-zA-Z0-9._-]+$/, 'GitHub owner');
      if (e) {
        res.status(400).json({ error: e });
        return;
      }
    }
    if (nextRepo) {
      const e = validateSafeSegment(nextRepo, /^[a-zA-Z0-9._-]+$/, 'GitHub repository');
      if (e) {
        res.status(400).json({ error: e });
        return;
      }
    }
    if (nextBranch) {
      const e = validateSafeSegment(nextBranch, /^[a-zA-Z0-9._/-]+$/, 'GitHub branch');
      if (e) {
        res.status(400).json({ error: e });
        return;
      }
    }

    const nextDeployDir = typeof body.deployDir === 'string' ? body.deployDir.trim() : current.deployDir;
    const dirCheck = resolveDeployDirectory(nextDeployDir);
    if (!dirCheck.ok) {
      res.status(400).json({ error: dirCheck.error });
      return;
    }

    const nextTheme = body.theme && VALID_THEMES.includes(body.theme) ? body.theme : current.theme;

    const updated: PersistedConfig = {
      jenkinsUrl: nextUrl,
      jenkinsJob: nextJob,
      jenkinsUser: typeof body.jenkinsUser === 'string' ? body.jenkinsUser.trim() : current.jenkinsUser,
      githubOwner: nextOwner,
      githubRepo: nextRepo,
      githubBranch: nextBranch || 'main',
      deployDir: nextDeployDir,
      autoPollEnabled: typeof body.autoPollEnabled === 'boolean' ? body.autoPollEnabled : current.autoPollEnabled,
      autoPollIntervalSec:
        typeof body.autoPollIntervalSec === 'number'
          ? Math.max(15, Math.min(3600, Math.round(body.autoPollIntervalSec)))
          : current.autoPollIntervalSec,
      theme: nextTheme,
    };

    if (typeof body.jenkinsApiToken === 'string' && body.jenkinsApiToken.trim() !== '') {
      memorySecrets.jenkinsApiToken = body.jenkinsApiToken.trim();
    }
    if (typeof body.githubToken === 'string' && body.githubToken.trim() !== '') {
      memorySecrets.githubToken = body.githubToken.trim();
    }
    if (typeof body.webhookSecret === 'string' && body.webhookSecret.trim() !== '') {
      memorySecrets.webhookSecret = body.webhookSecret.trim();
    }

    if (updated.githubOwner !== current.githubOwner || updated.githubRepo !== current.githubRepo || updated.githubBranch !== current.githubBranch) {
      watcherState.lastSeenSha = null;
    }

    writeConfig(updated);
    reconfigurePollWatcher(updated);
    appendLog('info', 'System', `Configuration updated (Jenkins: ${updated.jenkinsUrl}, GitHub: ${updated.githubOwner}/${updated.githubRepo}@${updated.githubBranch}).`);
    res.json(toPublicSettings(updated));
  });

  app.post('/api/connections/test', async (_req: Request, res: Response) => {
    const cfg = readConfig();
    const jStart = Date.now();
    const jStatus = await fetchJenkinsStatus(cfg);
    const jLatency = Date.now() - jStart;

    const gStart = Date.now();
    const gStatus = await fetchGitHubData(cfg);
    const gLatency = Date.now() - gStart;

    const dirCheck = resolveDeployDirectory(cfg.deployDir);
    let writable = false;
    let hasIndexHtml = false;
    let dirError: string | null = null;
    const resolvedPath = dirCheck.ok ? dirCheck.resolved : cfg.deployDir;

    if (!dirCheck.ok) {
      dirError = dirCheck.error;
    } else {
      try {
        await fsp.mkdir(resolvedPath, { recursive: true });
        await fsp.access(resolvedPath, fs.constants.W_OK);
        writable = true;
        hasIndexHtml = fs.existsSync(path.join(resolvedPath, 'index.html'));
      } catch (err) {
        dirError = err instanceof Error ? err.message : 'Directory is not writable.';
      }
    }

    const result: ConnectionTestResult = {
      testedAt: new Date().toISOString(),
      jenkins: {
        ok: jStatus.connected,
        latencyMs: jLatency,
        version: jStatus.version,
        jobFound: jStatus.jobExists,
        error: jStatus.error,
      },
      github: {
        ok: gStatus.connected,
        latencyMs: gLatency,
        fullName: gStatus.repo?.fullName || null,
        error: gStatus.error,
      },
      localTarget: {
        ok: writable,
        resolvedPath,
        writable,
        hasIndexHtml,
        error: dirError,
      },
    };

    appendLog(
      jStatus.connected && gStatus.connected && writable ? 'success' : 'warn',
      'System',
      `Connection check: Jenkins=${jStatus.connected ? 'Online' : 'Offline'}, GitHub=${gStatus.connected ? 'Online' : 'Error'}, Target=${writable ? 'Ready' : 'Error'}.`
    );

    res.json(result);
  });

  app.get('/api/github/status', async (_req: Request, res: Response) => {
    const cfg = readConfig();
    const data = await fetchGitHubData(cfg);
    res.json(data);
  });

  app.post('/api/github/check-now', async (req: Request, res: Response) => {
    const forceTrigger = Boolean((req.body as { triggerIfChanged?: boolean })?.triggerIfChanged);
    const result = await runGitHubChangeCheck(true, forceTrigger);
    res.json(result);
  });

  app.post('/api/webhooks/github', async (req: Request, res: Response) => {
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    if (memorySecrets.webhookSecret) {
      const signature = req.header('x-hub-signature-256') || '';
      const expected = 'sha256=' + crypto.createHmac('sha256', memorySecrets.webhookSecret).update(rawBody || Buffer.from('')).digest('hex');
      const sigBuf = Buffer.from(signature);
      const expBuf = Buffer.from(expected);
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        appendLog('error', 'GitHub', 'Rejected GitHub webhook with invalid HMAC signature.');
        res.status(401).json({ error: 'Invalid webhook signature.' });
        return;
      }
    }

    const event = req.header('x-github-event') || 'push';
    if (event === 'ping') {
      appendLog('info', 'GitHub', 'Received GitHub webhook ping event.');
      res.json({ ok: true, event: 'ping' });
      return;
    }

    const payload = req.body as {
      ref?: string;
      after?: string;
      repository?: { full_name?: string };
      head_commit?: { id?: string; message?: string; author?: { name?: string } };
    };

    const cfg = readConfig();
    const refBranch = payload.ref ? payload.ref.replace('refs/heads/', '') : cfg.githubBranch;
    const shortSha = (payload.head_commit?.id || payload.after || 'unknown').slice(0, 7);
    const msg = payload.head_commit?.message?.split('\n')[0] || 'Push received';

    watcherState.lastCheckedAt = new Date().toISOString();
    if (payload.after) watcherState.lastSeenSha = payload.after;
    watcherState.detectionsCount += 1;
    watcherState.lastEventMessage = `Webhook push on ${refBranch} (${shortSha}): ${msg}`;

    appendLog('info', 'GitHub', watcherState.lastEventMessage);

    const trig = await triggerJenkinsBuild(cfg, `GitHub Webhook push ${shortSha}`);
    res.status(trig.ok ? 202 : 502).json({
      received: true,
      branch: refBranch,
      commit: shortSha,
      jenkinsTriggered: trig.ok,
      jenkinsError: trig.error || null,
    });
  });

  // Public, read-only status for the static deployment monitor.
  // Never expose settings, credentials, raw logs, or build-trigger operations here.
  app.get('/api/public/status', async (_req: Request, res: Response) => {
    const cfg = readConfig();
    const status = await fetchJenkinsStatus(cfg);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      generatedAt: new Date().toISOString(),
      jenkins: {
        connected: status.connected,
        version: status.version,
        mode: status.mode,
        jobName: status.jobName,
        jobExists: status.jobExists,
        inQueue: status.inQueue,
        error: status.connected ? null : status.error,
        builds: status.builds.slice(0, 10).map((build) => ({
          number: build.number,
          result: build.result,
          building: build.building,
          timestamp: build.timestamp,
          durationMs: build.durationMs,
          commitShort: build.commitShort,
        })),
        stats: {
          totalBuilds: status.stats.totalBuilds,
          successCount: status.stats.successCount,
          failedCount: status.stats.failedCount,
          abortedCount: status.stats.abortedCount,
          buildingCount: status.stats.buildingCount,
          successRate: status.stats.successRate,
          avgDurationMs: status.stats.avgDurationMs,
        },
      },
    });
  });

  app.get('/api/jenkins/status', async (_req: Request, res: Response) => {
    const cfg = readConfig();
    const status = await fetchJenkinsStatus(cfg);
    res.json(status);
  });

  app.get('/api/jenkins/build/:buildNumber', async (req: Request, res: Response) => {
    const buildNum = Number(req.params.buildNumber);
    if (!Number.isInteger(buildNum) || buildNum <= 0) {
      res.status(400).json({ error: 'Invalid build number.' });
      return;
    }
    const cfg = readConfig();
    const urlCheck = validateSafeHttpUrl(cfg.jenkinsUrl);
    if (!urlCheck.ok) {
      res.status(400).json({ error: urlCheck.error });
      return;
    }
    const baseUrl = urlCheck.url.origin + urlCheck.url.pathname.replace(/\/+$/, '');
    const headers = jenkinsHeaders(cfg);
    const jobPath = `${baseUrl}/job/${encodeURIComponent(cfg.jenkinsJob)}/${buildNum}`;

    try {
      const [wfRes, consoleRes] = await Promise.all([
        fetch(`${jobPath}/wfapi/describe`, { headers, signal: AbortSignal.timeout(4500), redirect: 'manual' }).catch(() => null),
        fetch(`${jobPath}/consoleText`, { headers, signal: AbortSignal.timeout(4500), redirect: 'manual' }),
      ]);

      let stages: JenkinsStageItem[] = [];
      if (wfRes && wfRes.ok) {
        const wfData = (await wfRes.json()) as { stages?: JenkinsStageItem[] };
        stages = wfData.stages || [];
      }

      if (!consoleRes.ok) {
        res.status(consoleRes.status).json({ error: `Jenkins consoleText returned HTTP ${consoleRes.status}.` });
        return;
      }

      const consoleText = await consoleRes.text();
      res.json({ buildNumber: buildNum, stages, consoleText });
    } catch (err) {
      const formatted = formatNetworkError(err, baseUrl);
      res.status(503).json({ error: formatted.message });
    }
  });

  app.post('/api/jenkins/trigger', async (_req: Request, res: Response) => {
    const cfg = readConfig();
    const result = await triggerJenkinsBuild(cfg, 'Triggered from AutoDeploy Control Plane');
    if (!result.ok) {
      res.status(result.status && result.status >= 400 ? result.status : 503).json({ error: result.error });
      return;
    }
    res.status(202).json({ ok: true, message: `Build queued for "${cfg.jenkinsJob}".` });
  });

  app.get('/api/deployments', async (_req: Request, res: Response) => {
    const cfg = readConfig();
    const inspection = await inspectDeployDir(cfg.deployDir);
    const history = readDeployHistory();
    res.json({
      ...inspection,
      history,
      isDeploying: isLocalDeploying,
    });
  });

  app.post('/api/deployments/local-deploy', async (_req: Request, res: Response) => {
    if (isLocalDeploying) {
      res.status(409).json({ error: 'A local deployment is already in progress.' });
      return;
    }

    const cfg = readConfig();
    const dirCheck = resolveDeployDirectory(cfg.deployDir);
    if (!dirCheck.ok) {
      res.status(400).json({ error: dirCheck.error });
      return;
    }

    isLocalDeploying = true;
    const startMs = Date.now();
    const targetDir = dirCheck.resolved;
    const history = readDeployHistory();
    const nextBuildNum = (history[0]?.buildNumber || 0) + 1;
    const steps: Array<{ stage: string; status: 'SUCCESS' | 'FAILED'; durationMs: number; output: string }> = [];

    appendLog('info', 'Pipeline', `Started local pipeline run #${nextBuildNum} -> ${targetDir}`);

    try {
      // Stage 1: Typecheck / Lint
      const s1Start = Date.now();
      const lintOut = await runNpmScript('lint', 60000);
      steps.push({
        stage: 'Typecheck & Lint',
        status: 'SUCCESS',
        durationMs: Date.now() - s1Start,
        output: (lintOut.stdout + lintOut.stderr).trim() || 'tsc --noEmit passed with zero errors.',
      });

      // Stage 2: Build Production Bundle
      const s2Start = Date.now();
      const buildOut = await runNpmScript('build', 120000);
      steps.push({
        stage: 'Build Website',
        status: 'SUCCESS',
        durationMs: Date.now() - s2Start,
        output: (buildOut.stdout + buildOut.stderr).trim() || 'Vite production bundle built in dist/.',
      });

      // Stage 3: Validate Artifact
      const s3Start = Date.now();
      const distDir = path.resolve(ROOT_DIR, 'dist');
      const distIndex = path.join(distDir, 'index.html');
      if (!fs.existsSync(distIndex)) {
        throw new Error('Validation failed: dist/index.html was not produced.');
      }
      const indexBytes = await fsp.readFile(distIndex);
      const indexSha256 = crypto.createHash('sha256').update(indexBytes).digest('hex');

      const gitSha = watcherState.lastSeenSha || 'local-workspace';
      const manifest: DeploymentManifest = {
        appName: 'jenkins-autodeploy',
        buildNumber: nextBuildNum,
        commitSha: gitSha,
        commitShort: gitSha.slice(0, 7),
        branch: cfg.githubBranch,
        deployedAt: new Date().toISOString(),
        indexSha256,
        fileCount: 0,
        source: 'local-runner',
      };
      steps.push({
        stage: 'Validate Artifact',
        status: 'SUCCESS',
        durationMs: Date.now() - s3Start,
        output: `Verified dist/index.html (sha256=${indexSha256.slice(0, 16)}...)`,
      });

      // Stage 4: Deploy to Local Directory
      const s4Start = Date.now();
      await fsp.mkdir(targetDir, { recursive: true });
      const existingEntries = await fsp.readdir(targetDir);
      for (const entry of existingEntries) {
        await fsp.rm(path.join(targetDir, entry), { recursive: true, force: true });
      }
      await fsp.cp(distDir, targetDir, { recursive: true, force: true });

      const inspected = await inspectDeployDir(cfg.deployDir);
      manifest.fileCount = inspected.fileCount;
      await fsp.writeFile(path.join(targetDir, '.deploy-manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

      steps.push({
        stage: 'Deploy to Local Directory',
        status: 'SUCCESS',
        durationMs: Date.now() - s4Start,
        output: `Deployed ${inspected.fileCount} files (${inspected.totalBytes} bytes) to ${targetDir}`,
      });

      const totalDuration = Date.now() - startMs;
      const record: DeploymentRecord = {
        id: crypto.randomUUID(),
        buildNumber: nextBuildNum,
        source: 'local-runner',
        status: 'SUCCESS',
        deployedAt: manifest.deployedAt,
        durationMs: totalDuration,
        deployDir: targetDir,
        commitShort: manifest.commitShort,
        branch: manifest.branch,
        fileCount: inspected.fileCount,
        totalBytes: inspected.totalBytes,
        indexSha256,
        error: null,
      };
      appendDeployHistory(record);
      appendLog('success', 'Deploy', `Local deployment #${nextBuildNum} succeeded (${inspected.fileCount} files -> ${targetDir}).`, {
        durationMs: totalDuration,
      });

      res.json({ ok: true, record, steps });
    } catch (err) {
      const totalDuration = Date.now() - startMs;
      const errMsg =
        err && typeof err === 'object' && 'stderr' in err
          ? String((err as { stderr?: string; message?: string }).stderr || (err as { message?: string }).message)
          : err instanceof Error
            ? err.message
            : 'Local deployment failed.';

      steps.push({
        stage: 'Pipeline Execution',
        status: 'FAILED',
        durationMs: totalDuration,
        output: errMsg,
      });

      const record: DeploymentRecord = {
        id: crypto.randomUUID(),
        buildNumber: nextBuildNum,
        source: 'local-runner',
        status: 'FAILED',
        deployedAt: new Date().toISOString(),
        durationMs: totalDuration,
        deployDir: targetDir,
        commitShort: (watcherState.lastSeenSha || 'local').slice(0, 7),
        branch: cfg.githubBranch,
        fileCount: 0,
        totalBytes: 0,
        indexSha256: null,
        error: errMsg,
      };
      appendDeployHistory(record);
      appendLog('error', 'Deploy', `Local deployment #${nextBuildNum} failed: ${errMsg.split('\n')[0]}`, {
        durationMs: totalDuration,
        details: errMsg,
      });

      res.status(500).json({ ok: false, error: errMsg, record, steps });
    } finally {
      isLocalDeploying = false;
    }
  });

  app.get('/api/logs', (_req: Request, res: Response) => {
    res.json({ logs: readLogs() });
  });

  app.delete('/api/logs', (_req: Request, res: Response) => {
    fs.writeFileSync(LOGS_PATH, '[]', 'utf8');
    const entry = appendLog('info', 'System', 'Activity logs cleared by operator.');
    res.json({ logs: [entry] });
  });

  app.get('/api/deliverables', async (_req: Request, res: Response) => {
    const targets: Array<{ id: string; filename: string; language: string }> = [
      { id: 'jenkinsfile', filename: 'Jenkinsfile', language: 'groovy' },
      { id: 'compose', filename: 'docker-compose.yml', language: 'yaml' },
      { id: 'dockerfile', filename: 'Dockerfile.jenkins', language: 'dockerfile' },
      { id: 'env', filename: '.env.example', language: 'bash' },
      { id: 'ps1', filename: 'deploy/windows-serve.ps1', language: 'powershell' },
      { id: 'readme', filename: 'README.md', language: 'markdown' },
    ];

    const files: DeliverableFile[] = await Promise.all(
      targets.map(async (t) => {
        const full = path.resolve(ROOT_DIR, t.filename);
        let content = '';
        try {
          content = await fsp.readFile(full, 'utf8');
        } catch {
          content = `File ${t.filename} not found.`;
        }
        return { ...t, content };
      })
    );
    res.json({ files });
  });

  // Safe live preview server for the currently deployed local website directory
  app.use('/deployed-site', (req: Request, res: Response) => {
    const cfg = readConfig();
    const dirCheck = resolveDeployDirectory(cfg.deployDir);
    if (!dirCheck.ok || !fs.existsSync(dirCheck.resolved)) {
      res.status(404).send(
        '<html><body style="font-family:sans-serif;background:#09090b;color:#fafafa;padding:40px;"><h2>No Deployed Website Found</h2><p>Deploy a build via Jenkins or run a Local Deployment first to populate the target directory.</p></body></html>'
      );
      return;
    }

    const baseDir = dirCheck.resolved;
    const reqPath = req.path === '/' ? '/index.html' : req.path;
    const candidate = path.resolve(baseDir, '.' + reqPath);
    if (candidate !== baseDir && !candidate.startsWith(baseDir + path.sep)) {
      res.status(403).send('Forbidden');
      return;
    }

    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      res.sendFile(candidate);
      return;
    }
    const fallbackIndex = path.join(baseDir, 'index.html');
    if (fs.existsSync(fallbackIndex)) {
      res.sendFile(fallbackIndex);
      return;
    }
    res.status(404).send('index.html not found in deployment directory.');
  });

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distPath));
    app.get('*splat', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Jenkins AutoDeploy server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
