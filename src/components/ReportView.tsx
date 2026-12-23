import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Search,
  Send,
  Terminal,
} from 'lucide-react';
import type { AuditReport, FollowUpMessage, Severity } from '../types/audit';
import { countBySeverity, formatShortDate } from '../utils/storage';
import { CodeDiffViewer } from './CodeDiffViewer';

interface ReportViewProps {
  report: AuditReport;
  onStartNew: () => void;
}

const SEVERITY_TEXT_STYLES: Record<Severity, string> = {
  Critical: 'text-red-700 dark:text-red-400',
  High: 'text-orange-700 dark:text-orange-400',
  Medium: 'text-amber-700 dark:text-amber-400',
  Low: 'text-blue-700 dark:text-blue-400',
};

const SEVERITY_COUNT_STYLES: Record<Severity, string> = {
  Critical: 'text-red-600 dark:text-red-400',
  High: 'text-orange-600 dark:text-orange-400',
  Medium: 'text-amber-600 dark:text-amber-400',
  Low: 'text-blue-600 dark:text-blue-400',
};

function safeExternalUrl(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function ReportView({ report }: ReportViewProps) {
  const [activeTab, setActiveTab] = useState<'report' | 'markdown'>('report');
  const [severityFilter, setSeverityFilter] = useState<Severity | 'All'>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [followUpInput, setFollowUpInput] = useState('');
  const [followUps, setFollowUps] = useState<FollowUpMessage[]>([]);
  const [isAsking, setIsAsking] = useState(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);

  const counts = useMemo(() => countBySeverity(report), [report]);
  const categories = useMemo(
    () => Array.from(new Set(report.section2Bugs.map((b) => b.category))),
    [report.section2Bugs]
  );

  const fixMap = useMemo(
    () => new Map(report.section3Fixes.map((fix) => [fix.bugId, fix])),
    [report.section3Fixes]
  );

  const filteredBugs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return report.section2Bugs.filter((bug) => {
      if (severityFilter !== 'All' && bug.severity !== severityFilter) return false;
      if (categoryFilter !== 'All' && bug.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        bug.id.toLowerCase().includes(q) ||
        bug.title.toLowerCase().includes(q) ||
        bug.location.toLowerCase().includes(q) ||
        bug.category.toLowerCase().includes(q) ||
        bug.whyItHappensAndImpact.toLowerCase().includes(q)
      );
    });
  }, [report.section2Bugs, severityFilter, categoryFilter, searchQuery]);

  const handleCopyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([report.rawMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeSlug = report.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);
    link.href = url;
    link.download = `${safeSlug || 'audit-report'}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const jumpToSection = (sectionId: string) => {
    setActiveTab('report');
    requestAnimationFrame(() => {
      const el = document.getElementById(sectionId);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleAskFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = followUpInput.trim();
    if (!q || isAsking) return;

    setFollowUpError(null);
    const userMsg: FollowUpMessage = {
      id: `${Date.now()}-u`,
      role: 'user',
      content: q,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...followUps, userMsg];
    setFollowUps(nextHistory);
    setFollowUpInput('');
    setIsAsking(true);

    try {
      const res = await fetch('/api/audit/followup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          reportMarkdown: report.rawMarkdown,
          history: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not answer follow-up question.');

      setFollowUps((prev) => [
        ...prev,
        {
          id: `${Date.now()}-a`,
          role: 'assistant',
          content: data.answer,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setFollowUpError(err instanceof Error ? err.message : 'Follow-up request failed.');
    } finally {
      setIsAsking(false);
    }
  };

  const externalRepoUrl = safeExternalUrl(report.sourceUrl);
  const sourceTypeLabel =
    report.sourceType === 'github'
      ? 'GitHub repository'
      : report.sourceType === 'logs'
        ? 'Static analysis logs'
        : 'Source code review';

  return (
    <div className="mx-auto max-w-5xl space-y-10 pb-16">
      <div className="space-y-6 border-b border-slate-200 pb-6 dark:border-slate-800">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2 min-w-0">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 text-balance sm:text-3xl dark:text-slate-100">
              {report.title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>{sourceTypeLabel}</span>
              <span aria-hidden="true">·</span>
              {report.branch && (
                <>
                  <span className="font-mono">{report.branch}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="tabular-nums">
                {report.filesAnalyzed.length}{' '}
                {report.filesAnalyzed.length === 1 ? 'source' : 'sources'} reviewed
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatShortDate(report.createdAt)}</span>
              {externalRepoUrl && (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={externalRepoUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 text-blue-600 hover:underline dark:text-blue-400"
                  >
                    <span>Open on GitHub</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyText(report.rawMarkdown, 'full-md')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedKey === 'full-md' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Markdown</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export .md</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(['Critical', 'High', 'Medium', 'Low'] as const).map((sev) => {
            const active = severityFilter === sev;
            return (
              <button
                key={sev}
                type="button"
                onClick={() => {
                  setActiveTab('report');
                  setSeverityFilter((prev) => (prev === sev ? 'All' : sev));
                }}
                className={`rounded-lg border p-4 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-slate-900 bg-slate-900/5 dark:border-slate-300 dark:bg-slate-800'
                    : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                }`}
              >
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{sev}</div>
                <div className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${SEVERITY_COUNT_STYLES[sev]}`}>
                  {counts[sev]}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <nav className="flex flex-wrap items-center gap-1" aria-label="Report sections">
            {[
              { id: 'section-1', label: '01. Overview' },
              { id: 'section-2', label: `02. Bugs (${counts.total})` },
              { id: 'section-3', label: '03. Fixes' },
              { id: 'section-4', label: '04. Next Steps' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => jumpToSection(item.id)}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setActiveTab('report')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'report'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Structured View
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('markdown')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'markdown'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Raw Markdown
            </button>
          </div>
        </div>
      </div>

      {activeTab === 'markdown' ? (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Canonical 4-Section Engineering Report (Markdown)
            </span>
            <button
              type="button"
              onClick={() => void handleCopyText(report.rawMarkdown, 'raw-tab')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline cursor-pointer dark:text-blue-400"
            >
              {copiedKey === 'raw-tab' ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
          <pre className="overflow-x-auto p-5 font-mono text-xs leading-relaxed text-slate-800 whitespace-pre-wrap dark:text-slate-200">
            {report.rawMarkdown}
          </pre>
        </div>
      ) : (
        <div className="space-y-12">
          {/* Section 1: Repository Overview */}
          <section id="section-1" className="scroll-mt-20 space-y-6">
            <h2 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              1. Repository Overview
            </h2>

            <div className="grid grid-cols-1 gap-6 border-b border-slate-200 pb-8 md:grid-cols-12 dark:border-slate-800">
              <div className="space-y-5 md:col-span-7">
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Purpose
                  </h3>
                  <p className="max-w-[68ch] text-[15px] leading-relaxed text-slate-800 dark:text-slate-200">
                    {report.section1Overview.purpose}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Architecture &amp; Data Flow
                  </h3>
                  <p className="max-w-[68ch] text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    {report.section1Overview.architecture}
                  </p>
                  {report.section1Overview.dataFlow && (
                    <p className="max-w-[68ch] text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {report.section1Overview.dataFlow}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-5 md:col-span-5">
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Tech Stack &amp; Frameworks
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                    {report.section1Overview.techStack.length > 0
                      ? report.section1Overview.techStack.join(' · ')
                      : 'Not explicitly determinable from the provided context.'}
                  </p>
                </div>

                {report.section1Overview.entryPoints.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Entry Points
                    </h3>
                    <div className="divide-y divide-slate-200 border-t border-b border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                      {report.section1Overview.entryPoints.map((ep, idx) => (
                        <div key={`${ep.path}-${idx}`} className="py-2.5 text-xs">
                          <div className="font-mono font-medium text-slate-900 dark:text-slate-100">
                            {ep.path}
                          </div>
                          <div className="mt-0.5 text-slate-600 dark:text-slate-400">{ep.role}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Section 2: Identified Bugs & Vulnerabilities */}
          <section id="section-2" className="scroll-mt-20 space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  2. Identified Bugs &amp; Vulnerabilities
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ordered by severity · Showing{' '}
                  <span className="tabular-nums">{filteredBugs.length}</span> of{' '}
                  <span className="tabular-nums">{counts.total}</span> findings
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter findings..."
                    aria-label="Filter findings"
                    className="w-44 rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                {categories.length > 1 && (
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    aria-label="Filter by category"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <option value="All">All categories</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                )}

                {(severityFilter !== 'All' || categoryFilter !== 'All' || searchQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSeverityFilter('All');
                      setCategoryFilter('All');
                      setSearchQuery('');
                    }}
                    className="px-2 py-1.5 text-xs font-medium text-blue-600 hover:underline whitespace-nowrap shrink-0 cursor-pointer dark:text-blue-400"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {filteredBugs.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                {counts.total === 0
                  ? 'No confirmed bugs or vulnerabilities were detected in the submitted context.'
                  : 'No findings match the current filter criteria.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border-t border-b border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {filteredBugs.map((bug) => (
                  <article key={bug.id} className="space-y-2.5 py-6">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                          <span className={`font-semibold ${SEVERITY_TEXT_STYLES[bug.severity]}`}>
                            {bug.severity}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                          <span className="font-mono text-slate-500 dark:text-slate-400">
                            {bug.id}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                          <span className="text-slate-600 dark:text-slate-400">{bug.category}</span>
                        </div>
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                          {bug.title}
                        </h3>
                        <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {bug.location}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => jumpToSection(`fix-${bug.id}`)}
                        className="inline-flex items-center gap-1 self-start rounded-md px-2.5 py-1.5 text-xs font-medium text-blue-600 transition-colors hover:bg-blue-50 whitespace-nowrap shrink-0 cursor-pointer dark:text-blue-400 dark:hover:bg-blue-950/50"
                      >
                        <span>View Fix</span>
                        <ArrowDownRight className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <p className="max-w-[74ch] text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {bug.whyItHappensAndImpact}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Section 3: How to Fix & Tackle Each Bug */}
          <section id="section-3" className="scroll-mt-20 space-y-6">
            <h2 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              3. How to Fix &amp; Tackle Each Bug
            </h2>

            {filteredBugs.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-400">
                No patches to display for the current filter.
              </p>
            ) : (
              <div className="space-y-10">
                {filteredBugs.map((bug) => {
                  const fix = fixMap.get(bug.id);
                  if (!fix) return null;
                  return (
                    <div
                      key={bug.id}
                      id={`fix-${bug.id}`}
                      className="scroll-mt-20 space-y-4 rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3.5 dark:border-slate-800">
                        <div className="space-y-0.5">
                          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                            <span className="mr-2 font-mono text-sm text-slate-500 dark:text-slate-400">
                              [{bug.id}]
                            </span>
                            {bug.title}
                          </h3>
                          <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                            {bug.location}
                          </div>
                        </div>
                        <span className={`text-xs font-semibold ${SEVERITY_TEXT_STYLES[bug.severity]}`}>
                          {bug.severity}
                        </span>
                      </div>

                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Step-by-step fix
                        </h4>
                        <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                          {fix.stepByStepFix.map((step, idx) => (
                            <li key={`${bug.id}-step-${idx}`}>{step}</li>
                          ))}
                        </ol>
                      </div>

                      <CodeDiffViewer
                        unifiedDiff={fix.unifiedDiff}
                        beforeCode={fix.beforeCode}
                        afterCode={fix.afterCode}
                        language={fix.language}
                      />

                      <div className="flex flex-col gap-2 rounded-lg bg-slate-50 p-3.5 sm:flex-row sm:items-start sm:justify-between dark:bg-slate-800/60">
                        <div className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                          <Terminal className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                          <div>
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              Verification:{' '}
                            </span>
                            <span>{fix.verificationStep}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyText(fix.verificationStep, `ver-${bug.id}`)}
                          className="inline-flex items-center gap-1 self-start text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer dark:text-slate-400 dark:hover:text-slate-100"
                        >
                          {copiedKey === `ver-${bug.id}` ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Section 4: Next-Level Recommendations */}
          <section id="section-4" className="scroll-mt-20 space-y-5">
            <h2 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              4. Next-Level Recommendations
            </h2>

            <div className="divide-y divide-slate-200 border-t border-b border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {report.section4Recommendations.map((rec, idx) => (
                <div key={`${rec.title}-${idx}`} className="grid grid-cols-1 gap-3 py-5 sm:grid-cols-12">
                  <div className="sm:col-span-4">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      0{idx + 1}. {rec.priority} priority
                    </div>
                    <h3 className="mt-1 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {rec.title}
                    </h3>
                  </div>
                  <div className="space-y-1.5 text-sm leading-relaxed sm:col-span-8">
                    <p className="text-slate-800 dark:text-slate-200">{rec.description}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{rec.rationale}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Missing Context Notice (Anti-Hallucination Transparency) */}
          {report.missingContext.length > 0 && (
            <section className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/70 p-5 dark:border-amber-900/50 dark:bg-amber-950/25">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Additional files needed to complete this audit</span>
              </div>
              <p className="text-xs text-amber-800 dark:text-amber-300/90">
                To avoid guessing, this report only references files and lines present in your submission. Inspect or upload these next:
              </p>
              <ul className="list-disc space-y-1 pl-5 text-xs text-amber-900 dark:text-amber-200">
                {report.missingContext.map((item, idx) => (
                  <li key={`${item}-${idx}`}>{item}</li>
                ))}
              </ul>
            </section>
          )}

          {/* Follow-up Review Panel */}
          <section className="space-y-4 border-t border-slate-200 pt-8 dark:border-slate-800">
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Follow-up engineering review
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ask for a deeper explanation of a finding, an alternative patch, or unit test cases grounded in this report.
              </p>
            </div>

            {followUps.length > 0 && (
              <div className="space-y-4">
                {followUps.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-lg border p-4 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'border-slate-200 bg-slate-100/70 text-slate-900 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-100'
                        : 'border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    <div className="mb-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {msg.role === 'user' ? 'You' : 'Auditor'}
                    </div>
                    <div>{msg.content}</div>
                  </div>
                ))}
              </div>
            )}

            {followUpError && (
              <p className="text-xs text-red-600 dark:text-red-400">{followUpError}</p>
            )}

            <form onSubmit={handleAskFollowUp} className="flex items-center gap-3">
              <input
                type="text"
                value={followUpInput}
                onChange={(e) => setFollowUpInput(e.target.value)}
                placeholder="Ask about BUG-01, request a regression test, or clarify impact..."
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={isAsking || !followUpInput.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {isAsking ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span>Ask</span>
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
