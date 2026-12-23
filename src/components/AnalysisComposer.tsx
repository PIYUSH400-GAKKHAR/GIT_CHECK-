import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  FileCode2,
  FileText,
  GitBranch,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import { AUDIT_SAMPLES, FOCUS_AREA_OPTIONS, type AuditSample } from '../data/samples';
import type {
  AuditRequestPayload,
  InputMode,
  RepoFetchPreview,
  UploadedFileItem,
} from '../types/audit';
import { formatBytes } from '../utils/storage';

interface AnalysisComposerProps {
  onRunAudit: (payload: AuditRequestPayload, label: string) => Promise<void>;
  isSubmitting: boolean;
  error: string | null;
  onClearError: () => void;
}

const ACCEPTED_EXTENSIONS =
  '.ts,.tsx,.js,.jsx,.mjs,.cjs,.py,.go,.rs,.java,.kt,.rb,.php,.cs,.c,.cpp,.h,.hpp,.sql,.sh,.json,.toml,.yml,.yaml,.md,.txt,.env.example';

export function AnalysisComposer({
  onRunAudit,
  isSubmitting,
  error,
  onClearError,
}: AnalysisComposerProps) {
  const [mode, setMode] = useState<InputMode>('github');
  const [repoUrl, setRepoUrl] = useState('');
  const [branch, setBranch] = useState('');
  const [repoContext, setRepoContext] = useState('');
  const [scanLogs, setScanLogs] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileItem[]>([]);
  const [focusAreas, setFocusAreas] = useState<string[]>(['Security', 'Logic & Edge Cases']);

  const [preview, setPreview] = useState<RepoFetchPreview | null>(null);
  const [selectedPaths, setSelectedPaths] = useState<Record<string, boolean>>({});
  const [isFetchingRepo, setIsFetchingRepo] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const toggleFocusArea = (area: string) => {
    setFocusAreas((prev) =>
      prev.includes(area) ? prev.filter((item) => item !== area) : [...prev, area]
    );
  };

  const handleFetchPreview = async () => {
    if (!repoUrl.trim()) {
      setFetchError('Enter a public GitHub repository URL or owner/repo.');
      return;
    }
    setFetchError(null);
    onClearError();
    setIsFetchingRepo(true);
    try {
      const res = await fetch('/api/github/fetch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoUrl: repoUrl.trim(),
          branch: branch.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not fetch repository.');
      }
      const fetched = data as RepoFetchPreview;
      setPreview(fetched);
      const initialSelection: Record<string, boolean> = {};
      fetched.files.forEach((f) => {
        initialSelection[f.path] = true;
      });
      setSelectedPaths(initialSelection);
    } catch (err) {
      setPreview(null);
      setFetchError(err instanceof Error ? err.message : 'Failed to fetch repository.');
    } finally {
      setIsFetchingRepo(false);
    }
  };

  const toggleFilePath = (path: string) => {
    setSelectedPaths((prev) => ({
      ...prev,
      [path]: !prev[path],
    }));
  };

  const readFilesList = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onClearError();
    const added: UploadedFileItem[] = [];
    for (const file of Array.from(files).slice(0, 20)) {
      if (file.size > 200_000) continue;
      const content = await file.text();
      added.push({
        name: file.name,
        content,
        size: file.size,
      });
    }
    if (added.length > 0) {
      setUploadedFiles((prev) => {
        const byName = new Map(prev.map((f) => [f.name, f]));
        added.forEach((f) => byName.set(f.name, f));
        return Array.from(byName.values()).slice(0, 25);
      });
    }
  };

  const removeUploadedFile = (name: string) => {
    setUploadedFiles((prev) => prev.filter((f) => f.name !== name));
  };

  const handleLoadSample = (sample: AuditSample) => {
    onClearError();
    setFetchError(null);
    setMode(sample.mode);
    setCustomTitle(sample.customTitle);
    if (sample.mode === 'code') {
      setRepoContext(sample.repoContext || '');
      setUploadedFiles([]);
    } else if (sample.mode === 'logs') {
      setScanLogs(sample.scanLogs || '');
      setRepoContext(sample.repoContext || '');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onClearError();
    setFetchError(null);

    if (mode === 'github') {
      if (!repoUrl.trim() && !preview) {
        setFetchError('Enter a public GitHub URL or owner/repo.');
        return;
      }
      if (preview) {
        const activeFiles = preview.files
          .filter((f) => selectedPaths[f.path] !== false)
          .map((f) => ({ path: f.path, content: f.content }));
        await onRunAudit(
          {
            mode: 'github',
            repoUrl: preview.url,
            branch: preview.branch,
            focusAreas,
            prefetchedRepo: {
              fullName: preview.fullName,
              url: preview.url,
              branch: preview.branch,
              description: preview.description,
              treeText: preview.treeText,
              files: activeFiles,
            },
          },
          preview.fullName
        );
      } else {
        await onRunAudit(
          {
            mode: 'github',
            repoUrl: repoUrl.trim(),
            branch: branch.trim() || undefined,
            focusAreas,
          },
          repoUrl.trim()
        );
      }
    } else if (mode === 'logs') {
      if (!scanLogs.trim()) {
        setFetchError('Paste static analysis logs (Ruff, Semgrep, ESLint, or Bandit) before running the audit.');
        return;
      }
      await onRunAudit(
        {
          mode: 'logs',
          scanLogs: scanLogs.trim(),
          repoContext: repoContext.trim() || undefined,
          customTitle: customTitle.trim() || undefined,
          focusAreas,
        },
        customTitle.trim() || 'Static Analysis Log'
      );
    } else {
      if (!repoContext.trim() && uploadedFiles.length === 0) {
        setFetchError('Paste source code / directory tree or upload at least one file.');
        return;
      }
      await onRunAudit(
        {
          mode: 'code',
          repoContext: repoContext.trim() || undefined,
          uploadedFiles,
          customTitle: customTitle.trim() || undefined,
          focusAreas,
        },
        customTitle.trim() ||
          (uploadedFiles.length > 0 ? `${uploadedFiles.length} uploaded files` : 'Pasted Code & Tree')
      );
    }
  };

  const selectedCount = preview
    ? preview.files.filter((f) => selectedPaths[f.path] !== false).length
    : 0;

  return (
    <div className="mx-auto max-w-4xl space-y-10 py-2">
      <div className="space-y-3">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900 text-balance sm:text-4xl dark:text-slate-100">
          Repository &amp; security code review
        </h1>
        <p className="max-w-2xl text-[15px] leading-relaxed text-slate-600 dark:text-slate-400">
          Submit a public GitHub repository URL, source files, or linter logs to produce a four-section engineering report with severity-ranked findings, minimal code patches, and verification steps.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div
            role="tablist"
            aria-label="Analysis input source"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800/80"
          >
            {(
              [
                { id: 'github', label: 'GitHub URL', icon: GitBranch },
                { id: 'code', label: 'Code & Tree', icon: FileCode2 },
                { id: 'logs', label: 'Scan Logs', icon: FileText },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = mode === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setMode(id);
                    setFetchError(null);
                    onClearError();
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <span className="text-xs text-slate-500 dark:text-slate-400">
            Grounded strictly in provided files
          </span>
        </div>

        {(error || fetchError) && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <span>{fetchError || error}</span>
          </div>
        )}

        {mode === 'github' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-8">
                <label
                  htmlFor="repo-url"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Public GitHub repository URL or owner/repo
                </label>
                <input
                  id="repo-url"
                  type="text"
                  value={repoUrl}
                  onChange={(e) => {
                    setRepoUrl(e.target.value);
                    if (preview) setPreview(null);
                    setFetchError(null);
                  }}
                  placeholder="https://github.com/expressjs/express"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500"
                />
              </div>

              <div className="sm:col-span-4">
                <label
                  htmlFor="repo-branch"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Branch (optional)
                </label>
                <input
                  id="repo-branch"
                  type="text"
                  value={branch}
                  onChange={(e) => {
                    setBranch(e.target.value);
                    if (preview) setPreview(null);
                  }}
                  placeholder="main"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleFetchPreview}
                disabled={isFetchingRepo || isSubmitting}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {isFetchingRepo ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Fetching files...</span>
                  </>
                ) : (
                  <span>Preview Repository Files</span>
                )}
              </button>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Optional: inspect and choose fetched files before auditing, or click Run Audit directly.
              </span>
            </div>

            {preview && (
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {preview.fullName}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {preview.branch}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {preview.language ? `${preview.language} · ` : ''}
                      <span className="tabular-nums">{preview.stars.toLocaleString()} stars</span>
                      {' · '}
                      <span className="tabular-nums">{selectedCount}</span> of{' '}
                      <span className="tabular-nums">{preview.files.length}</span> fetched files selected
                      {preview.totalFilesInRepo > preview.files.length
                        ? ` (${preview.totalFilesInRepo} total in repo)`
                        : ''}
                    </p>
                  </div>
                </div>

                {preview.description && (
                  <p className="border-b border-slate-100 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800/70 dark:text-slate-400">
                    {preview.description}
                  </p>
                )}

                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
                  {preview.files.map((file) => {
                    const checked = selectedPaths[file.path] !== false;
                    return (
                      <label
                        key={file.path}
                        className="flex cursor-pointer items-center justify-between gap-4 px-4 py-2.5 text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleFilePath(file.path)}
                            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span className="truncate font-mono text-slate-800 dark:text-slate-200">
                            {file.path}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 text-slate-500 dark:text-slate-400">
                          <span className="capitalize">{file.priority}</span>
                          <span className="w-16 text-right font-mono tabular-nums">
                            {formatBytes(file.size)}
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {mode === 'code' && (
          <div className="space-y-5">
            <div>
              <label
                htmlFor="code-title"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Report title (optional)
              </label>
              <input
                id="code-title"
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="e.g. Payment Service PR Review"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 sm:max-w-md dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>

            <div>
              <label
                htmlFor="repo-context"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Directory tree, README, or source code
              </label>
              <textarea
                id="repo-context"
                rows={10}
                value={repoContext}
                onChange={(e) => setRepoContext(e.target.value)}
                placeholder={`Paste a directory tree, README.md, package.json, or source files here...\n\nExample:\n--- FILE: src/auth.ts ---\nexport function verifySession(token: string) { ... }`}
                className="w-full rounded-lg border border-slate-300 bg-white p-3.5 font-mono text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                void readFilesList(e.dataTransfer.files);
              }}
              className={`rounded-lg border border-dashed p-5 transition-colors ${
                isDragging
                  ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                  : 'border-slate-300 bg-slate-100/50 dark:border-slate-700 dark:bg-slate-900/50'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Upload className="h-4 w-4 text-slate-500 shrink-0 dark:text-slate-400" />
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    Drag and drop local source files (up to 200 KB each) to include in this review.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Choose Files
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={ACCEPTED_EXTENSIONS}
                  onChange={(e) => {
                    void readFilesList(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </div>

              {uploadedFiles.length > 0 && (
                <div className="mt-4 divide-y divide-slate-200 border-t border-slate-200 pt-2 dark:divide-slate-800 dark:border-slate-800">
                  {uploadedFiles.map((file) => (
                    <div
                      key={file.name}
                      className="flex items-center justify-between gap-3 py-2 text-xs"
                    >
                      <span className="truncate font-mono text-slate-800 dark:text-slate-200">
                        {file.name}
                      </span>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                          {formatBytes(file.size)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeUploadedFile(file.name)}
                          aria-label={`Remove ${file.name}`}
                          className="text-slate-400 hover:text-red-600 cursor-pointer dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {mode === 'logs' && (
          <div className="space-y-5">
            <div>
              <label
                htmlFor="logs-title"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Report title (optional)
              </label>
              <input
                id="logs-title"
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="e.g. CI Security Scan — Worker Service"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 sm:max-w-md dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>

            <div>
              <label
                htmlFor="scan-logs"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Static analysis or linter output (Ruff, Semgrep, ESLint, Bandit, CodeQL)
              </label>
              <textarea
                id="scan-logs"
                rows={7}
                value={scanLogs}
                onChange={(e) => setScanLogs(e.target.value)}
                placeholder={`Paste raw analyzer output...\n\nExample:\nsrc/worker.py:18:12: S602 subprocess call with shell=True identified`}
                className="w-full rounded-lg border border-slate-300 bg-white p-3.5 font-mono text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>

            <div>
              <label
                htmlFor="logs-source"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Related source code (optional — enables exact before/after diffs)
              </label>
              <textarea
                id="logs-source"
                rows={5}
                value={repoContext}
                onChange={(e) => setRepoContext(e.target.value)}
                placeholder="Paste the relevant source files so patches match your exact code style and line numbers..."
                className="w-full rounded-lg border border-slate-300 bg-white p-3.5 font-mono text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>
          </div>
        )}

        <div className="flex flex-col gap-5 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              Focus:
            </span>
            {FOCUS_AREA_OPTIONS.map((area) => {
              const active = focusAreas.includes(area);
              return (
                <button
                  key={area}
                  type="button"
                  onClick={() => toggleFocusArea(area)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {active && <Check className="h-3 w-3 shrink-0" />}
                  <span>{area}</span>
                </button>
              );
            })}
          </div>

          <button
            type="submit"
            disabled={isSubmitting || isFetchingRepo}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <span>{isSubmitting ? 'Analyzing...' : 'Run Audit'}</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </button>
        </div>
      </form>

      <div className="space-y-4 border-t border-slate-200 pt-8 dark:border-slate-800">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Load a sample input
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Runs live analysis via the server auditor
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {AUDIT_SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => handleLoadSample(sample)}
              className="group flex flex-col items-start rounded-lg border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-400 cursor-pointer dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-600"
            >
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {sample.mode === 'logs' ? 'Scan logs' : 'Source code'}
              </div>
              <div className="mt-1.5 font-display text-sm font-semibold text-slate-900 group-hover:text-blue-600 dark:text-slate-100 dark:group-hover:text-blue-400">
                {sample.label}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {sample.summary}
              </p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
