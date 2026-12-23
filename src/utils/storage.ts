import type { AuditReport } from '../types/audit';

const REPORTS_STORAGE_KEY = 'repoaudit_reports_v1';
const THEME_STORAGE_KEY = 'repoaudit_theme_v1';
const MAX_SAVED_REPORTS = 40;

export function loadSavedReports(): AuditReport[] {
  try {
    const raw = window.localStorage.getItem(REPORTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AuditReport[]) : [];
  } catch {
    return [];
  }
}

export function saveReport(report: AuditReport): AuditReport[] {
  const existing = loadSavedReports().filter((r) => r.id !== report.id);
  const next = [report, ...existing].slice(0, MAX_SAVED_REPORTS);
  try {
    window.localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota failures gracefully
  }
  return next;
}

export function deleteReport(id: string): AuditReport[] {
  const next = loadSavedReports().filter((r) => r.id !== id);
  try {
    window.localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota failures gracefully
  }
  return next;
}

export function loadThemePreference(): 'light' | 'dark' {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
    return 'light';
  } catch {
    return 'light';
  }
}

export function saveThemePreference(theme: 'light' | 'dark'): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function countBySeverity(report: AuditReport) {
  let Critical = 0;
  let High = 0;
  let Medium = 0;
  let Low = 0;
  for (const bug of report.section2Bugs) {
    if (bug.severity === 'Critical') Critical += 1;
    else if (bug.severity === 'High') High += 1;
    else if (bug.severity === 'Medium') Medium += 1;
    else Low += 1;
  }
  return { Critical, High, Medium, Low, total: report.section2Bugs.length };
}
