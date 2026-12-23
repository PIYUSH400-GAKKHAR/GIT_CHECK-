import { useMemo, useState } from 'react';
import { ArrowRight, Plus, Search, Trash2 } from 'lucide-react';
import type { AuditReport } from '../types/audit';
import { countBySeverity, formatShortDate } from '../utils/storage';

interface SavedReportsViewProps {
  reports: AuditReport[];
  onOpenReport: (report: AuditReport) => void;
  onDeleteReport: (id: string) => void;
  onNewAudit: () => void;
}

export function SavedReportsView({
  reports,
  onOpenReport,
  onDeleteReport,
  onNewAudit,
}: SavedReportsViewProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.sourceLabel.toLowerCase().includes(q) ||
        r.section1Overview.techStack.some((t) => t.toLowerCase().includes(q))
    );
  }, [reports, query]);

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-2">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Saved reports
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Stored locally in your browser ·{' '}
            <span className="tabular-nums">{reports.length}</span>{' '}
            {reports.length === 1 ? 'report' : 'reports'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {reports.length > 0 && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search reports..."
                aria-label="Search saved reports"
                className="w-52 rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          )}
          <button
            type="button"
            onClick={onNewAudit}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Audit</span>
          </button>
        </div>
      </div>

      {reports.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            No saved reports yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
            Completed audits appear here automatically so you can revisit findings, copy patches, or export Markdown anytime.
          </p>
          <button
            type="button"
            onClick={onNewAudit}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <span>Run First Audit</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          No reports match &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Repository / Source</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 text-right font-medium">Critical</th>
                <th className="px-4 py-3 text-right font-medium">High</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {filtered.map((report) => {
                const counts = countBySeverity(report);
                return (
                  <tr
                    key={report.id}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => onOpenReport(report)}
                        className="font-medium text-slate-900 hover:text-blue-600 hover:underline text-left cursor-pointer dark:text-slate-100 dark:hover:text-blue-400"
                      >
                        {report.title}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap dark:text-slate-400">
                      {report.sourceType === 'github'
                        ? 'GitHub'
                        : report.sourceType === 'logs'
                          ? 'Logs'
                          : 'Code'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                      {counts.Critical}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-orange-600 dark:text-orange-400">
                      {counts.High}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {counts.total}
                    </td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap tabular-nums dark:text-slate-400">
                      {formatShortDate(report.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onDeleteReport(report.id)}
                        aria-label={`Delete ${report.title}`}
                        className="inline-flex items-center rounded p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer dark:hover:bg-red-950/50 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
