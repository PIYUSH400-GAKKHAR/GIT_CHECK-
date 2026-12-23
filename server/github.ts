import type { RepoFetchPreview } from '../src/types/audit.ts';

const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com';
const SEGMENT_REGEX = /^[A-Za-z0-9._-]+$/;
const BRANCH_REGEX = /^[A-Za-z0-9._/-]+$/;

const MAX_FILES_TO_FETCH = 18;
const MAX_SINGLE_FILE_BYTES = 28_000;
const MAX_TOTAL_CONTENT_BYTES = 160_000;
const MAX_TREE_ENTRIES = 260;

const IGNORED_PATH_PATTERNS = [
  /(^|\/)(node_modules|dist|build|out|\.next|\.git|\.venv|venv|__pycache__|target|vendor|coverage|\.cache)(\/|$)/i,
  /\.(png|jpg|jpeg|gif|webp|ico|svg|pdf|zip|tar|gz|lock|woff2?|ttf|eot|mp4|mp3|wav|sqlite|db|wasm|exe|dll|so|dylib|pyc|class|jar)$/i,
  /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lock|bun\.lockb|Cargo\.lock|poetry\.lock)$/i,
  /\.min\.(js|css)$/i,
];

type FilePriority = 'manifest' | 'readme' | 'source' | 'config' | 'workflow';

function classifyFile(filePath: string): { priority: FilePriority; score: number } | null {
  if (IGNORED_PATH_PATTERNS.some((re) => re.test(filePath))) return null;

  const lower = filePath.toLowerCase();
  const base = lower.split('/').pop() ?? lower;
  const depth = filePath.split('/').length;

  if (base === 'readme.md' || base === 'readme.rst' || base === 'readme.txt') {
    return { priority: 'readme', score: 100 - depth * 5 };
  }
  if (
    [
      'package.json',
      'requirements.txt',
      'pyproject.toml',
      'go.mod',
      'cargo.toml',
      'pom.xml',
      'build.gradle',
      'gemfile',
      'composer.json',
    ].includes(base)
  ) {
    return { priority: 'manifest', score: 95 - depth * 5 };
  }
  if (lower.startsWith('.github/workflows/') && (lower.endsWith('.yml') || lower.endsWith('.yaml'))) {
    return { priority: 'workflow', score: 78 };
  }
  if (
    [
      'dockerfile',
      'docker-compose.yml',
      'docker-compose.yaml',
      '.env.example',
      'tsconfig.json',
      'vite.config.ts',
      'vite.config.js',
      'next.config.js',
      'next.config.mjs',
      'next.config.ts',
      'eslint.config.js',
      'ruff.toml',
      '.semgrep.yml',
      'makefile',
    ].includes(base)
  ) {
    return { priority: 'config', score: 82 - depth * 4 };
  }

  const isSourceExt =
    /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|rb|php|cs|c|cpp|h|hpp|sql|sh|yaml|yml)$/i.test(lower);
  if (!isSourceExt) return null;

  const isTest = /(^|\/)(__tests__|tests?|spec|e2e)(\/|$)|\.(test|spec)\./i.test(lower);
  let score = 60 - depth * 6;
  if (isTest) score -= 22;

  if (
    /^(main|index|app|server|api|auth|login|security|db|database|config|settings|router|routes|handler|controller|middleware|client|service)\./i.test(
      base
    )
  ) {
    score += 24;
  }
  if (/(auth|security|crypto|token|jwt|session|sql|query|db|exec|shell|upload|file|fetch|proxy|middleware|api|route|server|admin|permission|role)/i.test(lower)) {
    score += 14;
  }
  if (depth <= 2) score += 8;

  return { priority: 'source', score };
}

export function parseGitHubRepoUrl(rawInput: string): { owner: string; repo: string; branchFromUrl?: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Please enter a GitHub repository URL or owner/repo.');
  }

  let candidate = trimmed;
  if (/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(trimmed)) {
    candidate = `https://github.com/${trimmed}`;
  } else if (!/^https?:\/\//i.test(trimmed)) {
    candidate = `https://${trimmed}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Invalid URL format. Expected https://github.com/owner/repo');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only https://github.com URLs are supported.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (hostname !== 'github.com' && hostname !== 'www.github.com') {
    throw new Error('Only public github.com repository URLs are allowed.');
  }

  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length < 2) {
    throw new Error('URL must include both owner and repository name (e.g. https://github.com/owner/repo).');
  }

  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, '');
  if (!SEGMENT_REGEX.test(owner) || !SEGMENT_REGEX.test(repo) || owner === '.' || owner === '..' || repo === '.' || repo === '..') {
    throw new Error('Invalid GitHub owner or repository name.');
  }

  let branchFromUrl: string | undefined;
  if (parts.length >= 4 && (parts[2] === 'tree' || parts[2] === 'blob')) {
    const rawBranch = decodeURIComponent(parts[3]);
    if (BRANCH_REGEX.test(rawBranch) && !rawBranch.includes('..')) {
      branchFromUrl = rawBranch;
    }
  }

  return { owner, repo, branchFromUrl };
}

function getGitHubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'RepoAudit-Analyzer',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const token = process.env.GITHUB_TOKEN;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchJsonWithTimeout(url: string, headers: Record<string, string>, timeoutMs = 12_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal, redirect: 'follow' });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 10_000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'RepoAudit-Analyzer' },
      signal: controller.signal,
      redirect: 'follow',
    });
    if (!res.ok) return null;
    const text = await res.text();
    return text.length > MAX_SINGLE_FILE_BYTES
      ? `${text.slice(0, MAX_SINGLE_FILE_BYTES)}\n\n... [truncated at ${MAX_SINGLE_FILE_BYTES} chars]`
      : text;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchGitHubRepository(rawUrl: string, requestedBranch?: string): Promise<RepoFetchPreview> {
  const { owner, repo, branchFromUrl } = parseGitHubRepoUrl(rawUrl);
  const headers = getGitHubHeaders();

  const metaUrl = `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const metaRes = await fetchJsonWithTimeout(metaUrl, headers);

  if (metaRes.status === 404) {
    throw new Error(
      `Repository "${owner}/${repo}" was not found or is private. If it is private, switch to the Code & Tree tab and paste your files directly.`
    );
  }
  if (metaRes.status === 403 || metaRes.status === 429) {
    throw new Error(
      'GitHub API rate limit reached for public requests. Wait a moment or use the Code & Tree tab to paste your directory tree and source files directly.'
    );
  }
  if (!metaRes.ok) {
    throw new Error(`Failed to fetch repository metadata from GitHub (HTTP ${metaRes.status}).`);
  }

  const meta = (await metaRes.json()) as {
    full_name: string;
    html_url: string;
    description: string | null;
    language: string | null;
    stargazers_count: number;
    forks_count: number;
    default_branch: string;
  };

  let targetBranch = meta.default_branch || 'main';
  const candidateBranch = requestedBranch?.trim() || branchFromUrl;
  if (candidateBranch) {
    if (!BRANCH_REGEX.test(candidateBranch) || candidateBranch.includes('..')) {
      throw new Error('Invalid branch name.');
    }
    targetBranch = candidateBranch;
  }

  const treeUrl = `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(targetBranch)}?recursive=1`;
  const treeRes = await fetchJsonWithTimeout(treeUrl, headers);

  if (treeRes.status === 404) {
    throw new Error(`Branch "${targetBranch}" not found in "${owner}/${repo}".`);
  }
  if (treeRes.status === 403 || treeRes.status === 429) {
    throw new Error(
      'GitHub API rate limit reached while reading the file tree. Try pasting files directly in the Code & Tree tab.'
    );
  }
  if (!treeRes.ok) {
    throw new Error(`Failed to fetch file tree from GitHub (HTTP ${treeRes.status}).`);
  }

  const treeData = (await treeRes.json()) as {
    truncated?: boolean;
    tree?: Array<{ path: string; type: string; size?: number }>;
  };

  const rawEntries = treeData.tree ?? [];
  const blobEntries = rawEntries.filter((e) => e.type === 'blob' && e.path);

  const displayTreePaths = rawEntries
    .slice(0, MAX_TREE_ENTRIES)
    .map((e) => (e.type === 'tree' ? `${e.path}/` : e.path));
  const treeText =
    displayTreePaths.join('\n') +
    (rawEntries.length > MAX_TREE_ENTRIES
      ? `\n... (${rawEntries.length - MAX_TREE_ENTRIES} more entries omitted)`
      : '');

  const ranked = blobEntries
    .map((entry) => {
      const classification = classifyFile(entry.path);
      if (!classification) return null;
      const size = entry.size ?? 0;
      if (size > 150_000) return null;
      return {
        path: entry.path,
        size,
        priority: classification.priority,
        score: classification.score,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => b.score - a.score);

  const selected = ranked.slice(0, MAX_FILES_TO_FETCH);
  let totalBytes = 0;

  const fetchPromises = selected.map(async (item) => {
    const encodedPath = item.path
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    const rawFileUrl = `${GITHUB_RAW_BASE}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(targetBranch)}/${encodedPath}`;
    const content = await fetchTextWithTimeout(rawFileUrl);
    if (content === null) return null;
    return {
      path: item.path,
      size: item.size || content.length,
      content,
      priority: item.priority,
    };
  });

  const fetchedResults = await Promise.all(fetchPromises);
  const files: RepoFetchPreview['files'] = [];
  let omittedForBudget = 0;

  for (const file of fetchedResults) {
    if (!file) continue;
    if (totalBytes + file.content.length > MAX_TOTAL_CONTENT_BYTES && files.length > 0) {
      omittedForBudget += 1;
      continue;
    }
    totalBytes += file.content.length;
    files.push(file);
  }

  let skippedNote: string | undefined;
  if (blobEntries.length > files.length || omittedForBudget > 0) {
    skippedNote = `Selected ${files.length} highest-signal files (README, manifests, configs, and key source/security paths) out of ${blobEntries.length} total files in the repository.`;
  }

  return {
    owner,
    repo,
    fullName: meta.full_name,
    url: meta.html_url,
    branch: targetBranch,
    description: meta.description,
    language: meta.language,
    stars: meta.stargazers_count ?? 0,
    forks: meta.forks_count ?? 0,
    defaultBranch: meta.default_branch,
    treeTruncated: Boolean(treeData.truncated || rawEntries.length > MAX_TREE_ENTRIES),
    totalFilesInRepo: blobEntries.length,
    treeText,
    files,
    skippedNote,
  };
}
