export type InputMode = 'github' | 'code' | 'logs';

export type Severity = 'Critical' | 'High' | 'Medium' | 'Low';

export type BugCategory =
  | 'Syntax'
  | 'Logic'
  | 'Runtime'
  | 'Security'
  | 'Performance'
  | 'Dependency';

export interface UploadedFileItem {
  name: string;
  content: string;
  size: number;
}

export interface RepoFileEntry {
  path: string;
  size: number;
  selected: boolean;
  priority: 'manifest' | 'readme' | 'source' | 'config' | 'workflow';
}

export interface RepoFetchPreview {
  owner: string;
  repo: string;
  fullName: string;
  url: string;
  branch: string;
  description: string | null;
  language: string | null;
  stars: number;
  forks: number;
  defaultBranch: string;
  treeTruncated: boolean;
  totalFilesInRepo: number;
  treeText: string;
  files: Array<{
    path: string;
    size: number;
    content: string;
    priority: 'manifest' | 'readme' | 'source' | 'config' | 'workflow';
  }>;
  skippedNote?: string;
}

export interface EntryPointItem {
  path: string;
  role: string;
}

export interface RepositoryOverview {
  purpose: string;
  techStack: string[];
  architecture: string;
  entryPoints: EntryPointItem[];
  dataFlow: string;
}

export interface BugFinding {
  id: string;
  title: string;
  severity: Severity;
  location: string;
  category: BugCategory;
  whyItHappensAndImpact: string;
}

export interface BugFix {
  bugId: string;
  stepByStepFix: string[];
  beforeCode: string;
  afterCode: string;
  unifiedDiff: string;
  language: string;
  verificationStep: string;
}

export interface Recommendation {
  title: string;
  priority: 'High' | 'Medium' | 'Low';
  description: string;
  rationale: string;
}

export interface AuditReport {
  id: string;
  title: string;
  createdAt: string;
  sourceType: InputMode;
  sourceLabel: string;
  sourceUrl?: string;
  branch?: string;
  filesAnalyzed: string[];
  missingContext: string[];
  section1Overview: RepositoryOverview;
  section2Bugs: BugFinding[];
  section3Fixes: BugFix[];
  section4Recommendations: Recommendation[];
  rawMarkdown: string;
}

export interface AuditRequestPayload {
  mode: InputMode;
  repoUrl?: string;
  branch?: string;
  repoContext?: string;
  scanLogs?: string;
  uploadedFiles?: UploadedFileItem[];
  prefetchedRepo?: {
    fullName: string;
    url: string;
    branch: string;
    description: string | null;
    treeText: string;
    files: Array<{ path: string; content: string }>;
  };
  focusAreas?: string[];
  customTitle?: string;
}

export interface FollowUpMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}
