import { Loader2 } from 'lucide-react';

interface AuditSkeletonProps {
  stage: string;
  targetLabel: string;
}

export function AuditSkeleton({ stage, targetLabel }: AuditSkeletonProps) {
  return (
    <div className="mx-auto max-w-5xl space-y-8 py-2">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-6 dark:border-slate-800">
        <div className="flex items-center gap-2.5 text-sm font-medium text-blue-600 dark:text-blue-400">
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
          <span>{stage}</span>
        </div>
        <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Analyzing {targetLabel}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Building repository overview, ordering findings by severity, and generating minimal patches.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {['Critical', 'High', 'Medium', 'Low'].map((label) => (
          <div
            key={label}
            className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
            <div className="mt-2 h-7 w-10 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
          </div>
        ))}
      </div>

      <div className="space-y-6">
        <div className="space-y-3 border-b border-slate-200 pb-6 dark:border-slate-800">
          <div className="h-5 w-48 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-4 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
        </div>

        <div className="space-y-4">
          <div className="h-5 w-64 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
          {[1, 2, 3].map((row) => (
            <div
              key={row}
              className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between gap-4">
                <div className="h-4 w-64 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-4 w-16 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
              </div>
              <div className="mt-3 h-3.5 w-48 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
              <div className="mt-4 h-3.5 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/60" />
              <div className="mt-2 h-3.5 w-4/5 animate-pulse rounded bg-slate-100 dark:bg-slate-800/60" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
