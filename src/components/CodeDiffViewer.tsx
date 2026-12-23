import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CodeDiffViewerProps {
  unifiedDiff: string;
  beforeCode: string;
  afterCode: string;
  language: string;
}

export function CodeDiffViewer({
  unifiedDiff,
  beforeCode,
  afterCode,
  language,
}: CodeDiffViewerProps) {
  const hasDiff = Boolean(unifiedDiff && unifiedDiff.trim());
  const hasBeforeAfter = Boolean((beforeCode && beforeCode.trim()) || (afterCode && afterCode.trim()));
  const [view, setView] = useState<'diff' | 'split'>(hasDiff ? 'diff' : 'split');
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const content = view === 'diff' && hasDiff ? unifiedDiff : afterCode || beforeCode || unifiedDiff;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (!hasDiff && !hasBeforeAfter) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
        No source snippet was provided for this finding; apply the numbered steps above once you inspect the referenced file.
      </div>
    );
  }

  const diffLines = hasDiff ? unifiedDiff.replace(/\n$/, '').split('\n') : [];

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-950 text-slate-100 dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-3.5 py-2">
        <div className="flex items-center gap-3">
          {hasDiff && hasBeforeAfter ? (
            <div className="inline-flex items-center gap-1 rounded-md bg-slate-800 p-0.5">
              <button
                type="button"
                onClick={() => setView('diff')}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  view === 'diff'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Unified Diff
              </button>
              <button
                type="button"
                onClick={() => setView('split')}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  view === 'split'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Before / After
              </button>
            </div>
          ) : (
            <span className="text-xs font-medium text-slate-300">
              {hasDiff ? 'Unified Diff' : 'Before / After'}
            </span>
          )}
          <span className="font-mono text-xs text-slate-400">{language || 'text'}</span>
        </div>

        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>{view === 'diff' ? 'Copy Diff' : 'Copy Fix'}</span>
            </>
          )}
        </button>
      </div>

      {view === 'diff' && hasDiff ? (
        <div className="overflow-x-auto py-2 font-mono text-xs leading-6">
          {diffLines.map((line, index) => {
            const isAdded = line.startsWith('+') && !line.startsWith('+++');
            const isRemoved = line.startsWith('-') && !line.startsWith('---');
            const isHeader =
              line.startsWith('@@') || line.startsWith('---') || line.startsWith('+++');
            let rowClass = 'text-slate-300';
            if (isAdded) rowClass = 'bg-emerald-950/55 text-emerald-200';
            else if (isRemoved) rowClass = 'bg-red-950/55 text-red-200';
            else if (isHeader) rowClass = 'bg-slate-900/90 text-sky-300';

            return (
              <div key={`${index}-${line.slice(0, 12)}`} className={`flex px-3.5 ${rowClass}`}>
                <span className="mr-4 w-8 select-none text-right text-slate-600 tabular-nums shrink-0">
                  {index + 1}
                </span>
                <pre className="whitespace-pre font-mono">{line || ' '}</pre>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 divide-y divide-slate-800 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          <div className="min-w-0">
            <div className="border-b border-slate-800 bg-red-950/30 px-3.5 py-1.5 text-xs font-medium text-red-300">
              Before
            </div>
            <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-6 text-slate-200">
              {beforeCode || '// Not provided'}
            </pre>
          </div>
          <div className="min-w-0">
            <div className="border-b border-slate-800 bg-emerald-950/30 px-3.5 py-1.5 text-xs font-medium text-emerald-300">
              After
            </div>
            <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-6 text-emerald-100">
              {afterCode || '// Not provided'}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
