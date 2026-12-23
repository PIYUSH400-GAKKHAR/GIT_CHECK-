import { useEffect, useState } from 'react';
import {
  FileClock,
  Menu,
  Moon,
  Plus,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { AnalysisComposer } from './components/AnalysisComposer';
import { AuditSkeleton } from './components/AuditSkeleton';
import { ReportView } from './components/ReportView';
import { SavedReportsView } from './components/SavedReportsView';
import type { AuditReport, AuditRequestPayload } from './types/audit';
import {
  countBySeverity,
  deleteReport,
  loadSavedReports,
  loadThemePreference,
  saveReport,
  saveThemePreference,
} from './utils/storage';

type WorkspaceView = 'compose' | 'report' | 'history';

export default function App() {
  const [view, setView] = useState<WorkspaceView>('compose');
  const [reports, setReports] = useState<AuditReport[]>(() => loadSavedReports());
  const [activeReport, setActiveReport] = useState<AuditReport | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditStage, setAuditStage] = useState('Preparing analysis...');
  const [auditTarget, setAuditTarget] = useState('');
  const [auditError, setAuditError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadThemePreference());

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveThemePreference(theme);
  }, [theme]);

  const handleRunAudit = async (payload: AuditRequestPayload, label: string) => {
    setAuditError(null);
    setAuditTarget(label);
    setIsAuditing(true);
    setAuditStage(
      payload.mode === 'github' && !payload.prefetchedRepo
        ? 'Fetching repository tree & source files...'
        : 'Auditing code & building four-section report...'
    );
    setView('report');
    setActiveReport(null);

    let stageTimer: number | undefined;
    if (payload.mode === 'github' && !payload.prefetchedRepo) {
      stageTimer = window.setTimeout(() => {
        setAuditStage('Auditing code & building four-section report...');
      }, 2200);
    }

    try {
      const res = await fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Audit failed. Please try again.');
      }
      const report = data as AuditReport;
      setActiveReport(report);
      setReports(saveReport(report));
      setView('report');
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Unexpected audit error.');
      setView('compose');
    } finally {
      if (stageTimer) window.clearTimeout(stageTimer);
      setIsAuditing(false);
    }
  };

  const handleOpenReport = (report: AuditReport) => {
    setActiveReport(report);
    setAuditError(null);
    setView('report');
    setSidebarOpen(false);
  };

  const handleDeleteReport = (id: string) => {
    const next = deleteReport(id);
    setReports(next);
    if (activeReport?.id === id) {
      setActiveReport(null);
      setView('history');
    }
  };

  const handleNewAudit = () => {
    setAuditError(null);
    setView('compose');
    setSidebarOpen(false);
  };

  const breadcrumb =
    view === 'compose'
      ? 'New Analysis'
      : view === 'history'
        ? 'Saved Reports'
        : isAuditing
          ? `Analyzing ${auditTarget}`
          : activeReport?.title || 'Report';

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-slate-900">
      <div className="flex h-14 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
        <button
          type="button"
          onClick={handleNewAudit}
          className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer dark:text-slate-100"
        >
          RepoAudit
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-4">
        <button
          type="button"
          onClick={handleNewAudit}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer dark:bg-blue-600 dark:hover:bg-blue-500"
        >
          <Plus className="h-3.5 w-3.5 shrink-0" />
          <span>New Audit</span>
        </button>
      </div>

      <nav className="space-y-1 px-3" aria-label="Workspace navigation">
        <button
          type="button"
          onClick={() => {
            setView('history');
            setSidebarOpen(false);
          }}
          className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
            view === 'history'
              ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
          }`}
        >
          <span className="flex items-center gap-2">
            <FileClock className="h-3.5 w-3.5 shrink-0" />
            <span>Saved Reports</span>
          </span>
          <span className="font-mono text-slate-400 tabular-nums">{reports.length}</span>
        </button>
      </nav>

      <div className="mt-6 flex-1 overflow-y-auto px-3">
        <div className="mb-2 px-3 text-xs font-medium text-slate-500 dark:text-slate-400">
          Recent audits
        </div>
        {reports.length === 0 ? (
          <p className="px-3 text-xs text-slate-400 dark:text-slate-500">
            Completed audits appear here automatically.
          </p>
        ) : (
          <div className="space-y-0.5">
            {reports.slice(0, 15).map((item) => {
              const counts = countBySeverity(item);
              const isSelected = view === 'report' && activeReport?.id === item.id;
              return (
                <div
                  key={item.id}
                  className={`group flex items-center justify-between gap-2 rounded-md px-3 py-2 text-xs transition-colors ${
                    isSelected
                      ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleOpenReport(item)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="truncate font-medium">{item.title}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      {counts.total} {counts.total === 1 ? 'finding' : 'findings'}
                      {counts.Critical > 0 ? ` · ${counts.Critical} critical` : ''}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteReport(item.id)}
                    aria-label={`Delete ${item.title}`}
                    className="opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 text-slate-400 hover:text-red-600 cursor-pointer dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="border-t border-slate-200 p-4 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
          className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <span>{theme === 'light' ? 'Dark appearance' : 'Light appearance'}</span>
          {theme === 'light' ? (
            <Moon className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Sun className="h-3.5 w-3.5 shrink-0" />
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 lg:fixed lg:inset-y-0 lg:flex lg:flex-col dark:border-slate-800">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-slate-200 shadow-xl dark:border-slate-800">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main workspace column */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-slate-50/90 px-4 backdrop-blur-sm sm:px-8 dark:border-slate-800 dark:bg-slate-950/90">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-200/70 lg:hidden cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="hidden sm:inline whitespace-nowrap">Workspace</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                {breadcrumb}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {view === 'report' && !isAuditing && (
              <button
                type="button"
                onClick={handleNewAudit}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                New Audit
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 py-8 sm:px-8 lg:px-12">
          {view === 'compose' && (
            <AnalysisComposer
              onRunAudit={handleRunAudit}
              isSubmitting={isAuditing}
              error={auditError}
              onClearError={() => setAuditError(null)}
            />
          )}

          {view === 'report' && isAuditing && (
            <AuditSkeleton stage={auditStage} targetLabel={auditTarget} />
          )}

          {view === 'report' && !isAuditing && activeReport && (
            <ReportView report={activeReport} onStartNew={handleNewAudit} />
          )}

          {view === 'history' && (
            <SavedReportsView
              reports={reports}
              onOpenReport={handleOpenReport}
              onDeleteReport={handleDeleteReport}
              onNewAudit={handleNewAudit}
            />
          )}
        </main>
      </div>
    </div>
  );
}
