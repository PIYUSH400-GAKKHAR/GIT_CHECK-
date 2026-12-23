import dotenv from 'dotenv';
dotenv.config();

import crypto from 'crypto';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { getGeminiClient } from './server/gemini.ts';
import { fetchGitHubRepository, parseGitHubRepoUrl } from './server/github.ts';
import { buildReportMarkdown, normalizeReportIds } from './server/reportFormatter.ts';
import type {
  AuditReport,
  AuditRequestPayload,
  BugCategory,
  BugFinding,
  BugFix,
  Recommendation,
  RepositoryOverview,
  Severity,
} from './src/types/audit.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_PAYLOAD_CHARS = 220_000;

const AUDITOR_SYSTEM_INSTRUCTION = `You are a Senior Software Engineer, Security Auditor, and Automated Code Review Assistant.
Your job is to analyze the provided repository details (URL metadata, directory tree, README, source code files, or static analysis logs like Ruff/Semgrep/ESLint/Bandit) and produce a clear, actionable engineering report strictly organized into the four required sections:
1. Repository Overview (Purpose, Tech Stack & Frameworks, Architecture & Entry Points, Data Flow)
2. Identified Bugs & Vulnerabilities (ordered by severity: Critical, High, Medium, Low; each with exact Bug ID, Title, Severity, Location, Category, Why It Happens & Impact)
3. How to Fix & Tackle Each Bug (matched by bugId; step-by-step fix, exact minimal beforeCode, afterCode, unifiedDiff, language, verificationStep)
4. Next-Level Recommendations (2 to 3 concrete, high-impact improvements for code quality, missing error handling, or security hardening)

STRICT RULES & CONSTRAINTS:
- No Guessing / Hallucinating: ONLY reference files, functions, imports, and line numbers that are ACTUALLY present in the provided input. Never invent lines or unseen files. If a referenced file or config is missing from the input, list it explicitly in missingContext so the engineer knows what to inspect next.
- Preserve Existing Logic: Keep patches minimal, clean, and compatible with the repository's existing language, style, and conventions. Do not unnecessarily rewrite working code.
- Be Direct: Skip filler introductions and generic security slogans. Every finding must tie directly to concrete evidence from the input.
- Line numbers: Include exact line numbers in location ONLY when line numbers are visible or determinable in the provided text; otherwise use the exact file path and function/symbol name (e.g. "src/auth.ts (verifyToken)").
- Unified diffs: Format unifiedDiff with standard "--- a/...", "+++ b/...", "@@ ... @@", "-", "+", and context lines matching beforeCode and afterCode accurately.
- Return valid JSON matching the exact schema requested.`;

const AUDIT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Short concise title identifying the audited repo or snippet (e.g. owner/repo or Express Auth API).' },
    missingContext: {
      type: 'array',
      items: { type: 'string' },
      description: 'Specific files, configs, or logs referenced or needed next to complete the audit without guessing. Empty array if context is complete.',
    },
    section1Overview: {
      type: 'object',
      properties: {
        purpose: { type: 'string', description: 'Crisp 2-3 sentence summary of what the repository/code does and the problem it solves.' },
        techStack: {
          type: 'array',
          items: { type: 'string' },
          description: 'Primary languages, frameworks, libraries, and tools detected from the input.',
        },
        architecture: { type: 'string', description: 'Brief outline of core folders and structural layout.' },
        entryPoints: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              path: { type: 'string' },
              role: { type: 'string' },
            },
            required: ['path', 'role'],
          },
          description: 'Main entry-point files found in the input.',
        },
        dataFlow: { type: 'string', description: 'How data flows through the project based on the visible code.' },
      },
      required: ['purpose', 'techStack', 'architecture', 'entryPoints', 'dataFlow'],
    },
    section2Bugs: {
      type: 'array',
      description: 'Every confirmed or strongly suspected bug/vulnerability found in the input, ordered Critical -> High -> Medium -> Low.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'e.g. BUG-01, BUG-02' },
          title: { type: 'string', description: 'Concise issue title without repeating the ID prefix.' },
          severity: { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'] },
          location: { type: 'string', description: 'Exact file path and line number if available.' },
          category: {
            type: 'string',
            enum: ['Syntax', 'Logic', 'Runtime', 'Security', 'Performance', 'Dependency'],
          },
          whyItHappensAndImpact: {
            type: 'string',
            description: 'Concise technical explanation of the root cause and what breaks or gets exposed if left unfixed.',
          },
        },
        required: ['id', 'title', 'severity', 'location', 'category', 'whyItHappensAndImpact'],
      },
    },
    section3Fixes: {
      type: 'array',
      description: 'One entry matching every bug in section2Bugs via bugId.',
      items: {
        type: 'object',
        properties: {
          bugId: { type: 'string' },
          stepByStepFix: {
            type: 'array',
            items: { type: 'string' },
            description: 'Clear numbered steps to resolve the bug.',
          },
          beforeCode: { type: 'string', description: 'Exact vulnerable or buggy code snippet before the fix.' },
          afterCode: { type: 'string', description: 'Corrected drop-in replacement code snippet.' },
          unifiedDiff: { type: 'string', description: 'Unified diff formatted with --- a/, +++ b/, @@, -, + lines.' },
          language: { type: 'string', description: 'Code language identifier (e.g. typescript, javascript, python, go, sql, yaml).' },
          verificationStep: { type: 'string', description: 'Specific edge case, unit test, or CLI command to verify the fix.' },
        },
        required: ['bugId', 'stepByStepFix', 'beforeCode', 'afterCode', 'unifiedDiff', 'language', 'verificationStep'],
      },
    },
    section4Recommendations: {
      type: 'array',
      description: 'Exactly 2 to 3 quick, actionable improvements for code quality, missing error handling, or security hardening.',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          priority: { type: 'string', enum: ['High', 'Medium', 'Low'] },
          description: { type: 'string' },
          rationale: { type: 'string' },
        },
        required: ['title', 'priority', 'description', 'rationale'],
      },
    },
  },
  required: [
    'title',
    'missingContext',
    'section1Overview',
    'section2Bugs',
    'section3Fixes',
    'section4Recommendations',
  ],
};

function addLineNumbers(content: string): string {
  const lines = content.split('\n');
  return lines.map((line, idx) => `${idx + 1}: ${line}`).join('\n');
}

function formatErrorMessage(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : 'Unexpected server error.';
  if (/API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
    return {
      status: 403,
      message: 'Your Gemini API key appears invalid or lacks permission. Please verify it in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(msg) && /gemini|quota/i.test(msg)) {
    return {
      status: 429,
      message: 'Gemini API quota reached. Please wait briefly or check your key billing settings in Settings > Secrets.',
    };
  }
  if (/GEMINI_API_KEY is not configured/i.test(msg)) {
    return { status: 500, message: msg };
  }
  if (/Invalid URL|Invalid GitHub|Only public github\.com|Only https:\/\/github\.com|URL must include|Invalid branch|not found or is private|Branch .* not found/i.test(msg)) {
    return { status: 400, message: msg };
  }
  if (/GitHub API rate limit/i.test(msg)) {
    return { status: 429, message: msg };
  }
  return { status: 500, message: msg };
}

function safeSeverity(val: unknown): Severity {
  if (val === 'Critical' || val === 'High' || val === 'Medium' || val === 'Low') return val;
  return 'Medium';
}

function safeCategory(val: unknown): BugCategory {
  if (
    val === 'Syntax' ||
    val === 'Logic' ||
    val === 'Runtime' ||
    val === 'Security' ||
    val === 'Performance' ||
    val === 'Dependency'
  ) {
    return val;
  }
  return 'Logic';
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  return JSON.parse(cleaned) as Record<string, unknown>;
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post('/api/github/fetch', async (req, res) => {
    try {
      const repoUrl = typeof req.body?.repoUrl === 'string' ? req.body.repoUrl : '';
      const branch = typeof req.body?.branch === 'string' ? req.body.branch : undefined;
      if (!repoUrl.trim()) {
        res.status(400).json({ error: 'Please provide a GitHub repository URL.' });
        return;
      }
      const preview = await fetchGitHubRepository(repoUrl, branch);
      res.json(preview);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not fetch GitHub repository.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/audit', async (req, res) => {
    try {
      const body = (req.body ?? {}) as AuditRequestPayload;
      const mode = body.mode === 'github' || body.mode === 'logs' ? body.mode : 'code';
      const focusAreas = Array.isArray(body.focusAreas)
        ? body.focusAreas.filter((f): f is string => typeof f === 'string').slice(0, 8)
        : [];

      const contextParts: string[] = [];
      let sourceLabel = '';
      let sourceUrl: string | undefined;
      let branch: string | undefined;
      let defaultTitle = body.customTitle?.trim() || 'Code Audit Report';
      const filesAnalyzed: string[] = [];

      if (mode === 'github') {
        if (body.prefetchedRepo && Array.isArray(body.prefetchedRepo.files)) {
          const parsedPrefetch = parseGitHubRepoUrl(body.prefetchedRepo.url || '');
          const canonicalFullName = `${parsedPrefetch.owner}/${parsedPrefetch.repo}`;
          const canonicalUrl = `https://github.com/${parsedPrefetch.owner}/${parsedPrefetch.repo}`;
          sourceLabel = canonicalFullName;
          sourceUrl = canonicalUrl;
          branch = typeof body.prefetchedRepo.branch === 'string'
            ? body.prefetchedRepo.branch.replace(/[\r\n]/g, '').slice(0, 120)
            : 'main';
          defaultTitle = canonicalFullName;
          contextParts.push(`Repository: ${canonicalFullName}`);
          contextParts.push(`URL: ${canonicalUrl}`);
          contextParts.push(`Branch: ${branch}`);
          if (typeof body.prefetchedRepo.description === 'string' && body.prefetchedRepo.description) {
            contextParts.push(`Description: ${body.prefetchedRepo.description.slice(0, 500)}`);
          }
          contextParts.push(`\n--- DIRECTORY TREE ---\n${String(body.prefetchedRepo.treeText || '').slice(0, 25_000)}`);
          for (const f of body.prefetchedRepo.files.slice(0, 25)) {
            if (typeof f?.path !== 'string' || typeof f?.content !== 'string') continue;
            const safePath = f.path.replace(/[\r\n]/g, '').slice(0, 240);
            filesAnalyzed.push(safePath);
            contextParts.push(`\n--- FILE: ${safePath} (numbered lines) ---\n${addLineNumbers(f.content)}`);
          }
        } else {
          if (!body.repoUrl || typeof body.repoUrl !== 'string') {
            res.status(400).json({ error: 'Please provide a GitHub repository URL.' });
            return;
          }
          const fetched = await fetchGitHubRepository(body.repoUrl, body.branch);
          sourceLabel = fetched.fullName;
          sourceUrl = fetched.url;
          branch = fetched.branch;
          defaultTitle = fetched.fullName;
          contextParts.push(`Repository: ${fetched.fullName}`);
          contextParts.push(`URL: ${fetched.url}`);
          contextParts.push(`Branch: ${fetched.branch}`);
          if (fetched.description) {
            contextParts.push(`Description: ${fetched.description}`);
          }
          if (fetched.language) {
            contextParts.push(`Primary GitHub Language: ${fetched.language}`);
          }
          contextParts.push(`\n--- DIRECTORY TREE ---\n${fetched.treeText}`);
          if (fetched.skippedNote) {
            contextParts.push(`\nNote: ${fetched.skippedNote}`);
          }
          for (const f of fetched.files) {
            filesAnalyzed.push(f.path);
            contextParts.push(`\n--- FILE: ${f.path} (numbered lines) ---\n${addLineNumbers(f.content)}`);
          }
        }
      } else if (mode === 'logs') {
        const scanLogs = typeof body.scanLogs === 'string' ? body.scanLogs.trim() : '';
        const extraContext = typeof body.repoContext === 'string' ? body.repoContext.trim() : '';
        if (!scanLogs) {
          res.status(400).json({ error: 'Please paste static analysis or linter logs to analyze.' });
          return;
        }
        sourceLabel = body.customTitle?.trim() || 'Static Analysis Log';
        defaultTitle = sourceLabel;
        contextParts.push(`--- STATIC ANALYSIS LOGS ---\n${scanLogs}`);
        if (extraContext) {
          contextParts.push(`\n--- ACCOMPANYING SOURCE CODE / CONTEXT ---\n${addLineNumbers(extraContext)}`);
          filesAnalyzed.push('pasted-source-context');
        }
        filesAnalyzed.push('scan-logs');
      } else {
        const pasted = typeof body.repoContext === 'string' ? body.repoContext.trim() : '';
        const uploads = Array.isArray(body.uploadedFiles) ? body.uploadedFiles : [];
        if (!pasted && uploads.length === 0) {
          res.status(400).json({ error: 'Please paste code / directory tree or upload at least one source file.' });
          return;
        }
        sourceLabel =
          body.customTitle?.trim() ||
          (uploads.length > 0
            ? `${uploads.length} uploaded file${uploads.length === 1 ? '' : 's'}`
            : 'Pasted Code & Tree');
        defaultTitle = sourceLabel;
        if (pasted) {
          contextParts.push(`--- PASTED CODE / DIRECTORY TREE / README ---\n${addLineNumbers(pasted)}`);
          filesAnalyzed.push('pasted-input');
        }
        for (const u of uploads.slice(0, 25)) {
          if (typeof u?.name !== 'string' || typeof u?.content !== 'string') continue;
          const safeName = u.name.replace(/[\r\n]/g, '').slice(0, 180);
          filesAnalyzed.push(safeName);
          contextParts.push(`\n--- FILE: ${safeName} (numbered lines) ---\n${addLineNumbers(u.content)}`);
        }
      }

      if (focusAreas.length > 0) {
        contextParts.push(`\n--- REQUESTED REVIEW FOCUS ---\nPay special attention to: ${focusAreas.join(', ')}. (Still report any critical or high-severity issues found outside these focus areas.)`);
      }

      let combinedPrompt = contextParts.join('\n');
      if (combinedPrompt.length > MAX_PAYLOAD_CHARS) {
        combinedPrompt = `${combinedPrompt.slice(0, MAX_PAYLOAD_CHARS)}\n\n... [input truncated at ${MAX_PAYLOAD_CHARS} characters for analysis]`;
      }

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: AUDITOR_SYSTEM_INSTRUCTION,
        input: `Analyze the following repository/code/log input and return the strict 4-section engineering audit report in JSON.\n\n${combinedPrompt}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: AUDIT_RESPONSE_SCHEMA,
        },
        generation_config: {
          thinking_level: 'high',
        },
      });

      const rawText = interaction.output_text;
      if (!rawText) {
        throw new Error('The audit model returned an empty response. Please retry.');
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = extractJsonObject(rawText);
      } catch {
        throw new Error('Could not parse the structured audit report from the model response. Please try again.');
      }

      const rawOverview = (parsed.section1Overview ?? {}) as Record<string, unknown>;
      const section1Overview: RepositoryOverview = {
        purpose: typeof rawOverview.purpose === 'string' ? rawOverview.purpose : 'Not determinable from the provided input.',
        techStack: Array.isArray(rawOverview.techStack)
          ? rawOverview.techStack.filter((s): s is string => typeof s === 'string')
          : [],
        architecture: typeof rawOverview.architecture === 'string' ? rawOverview.architecture : 'Not determinable from the provided input.',
        entryPoints: Array.isArray(rawOverview.entryPoints)
          ? rawOverview.entryPoints
              .filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object')
              .map((e) => ({
                path: typeof e.path === 'string' ? e.path : '',
                role: typeof e.role === 'string' ? e.role : '',
              }))
              .filter((e) => e.path)
          : [],
        dataFlow: typeof rawOverview.dataFlow === 'string' ? rawOverview.dataFlow : '',
      };

      const rawBugs = Array.isArray(parsed.section2Bugs) ? parsed.section2Bugs : [];
      const bugs: BugFinding[] = rawBugs
        .filter((b): b is Record<string, unknown> => Boolean(b) && typeof b === 'object')
        .map((b, idx) => ({
          id: typeof b.id === 'string' && b.id.trim() ? b.id.trim() : `BUG-${String(idx + 1).padStart(2, '0')}`,
          title: typeof b.title === 'string' ? b.title : 'Untitled Finding',
          severity: safeSeverity(b.severity),
          location: typeof b.location === 'string' ? b.location : 'Unspecified location',
          category: safeCategory(b.category),
          whyItHappensAndImpact:
            typeof b.whyItHappensAndImpact === 'string' ? b.whyItHappensAndImpact : '',
        }));

      const rawFixes = Array.isArray(parsed.section3Fixes) ? parsed.section3Fixes : [];
      const fixes: BugFix[] = rawFixes
        .filter((f): f is Record<string, unknown> => Boolean(f) && typeof f === 'object')
        .map((f) => ({
          bugId: typeof f.bugId === 'string' ? f.bugId.trim() : '',
          stepByStepFix: Array.isArray(f.stepByStepFix)
            ? f.stepByStepFix.filter((s): s is string => typeof s === 'string')
            : [],
          beforeCode: typeof f.beforeCode === 'string' ? f.beforeCode : '',
          afterCode: typeof f.afterCode === 'string' ? f.afterCode : '',
          unifiedDiff: typeof f.unifiedDiff === 'string' ? f.unifiedDiff : '',
          language: typeof f.language === 'string' ? f.language : 'text',
          verificationStep: typeof f.verificationStep === 'string' ? f.verificationStep : '',
        }));

      const { bugs: normalizedBugs, fixes: normalizedFixes } = normalizeReportIds(bugs, fixes);

      const rawRecs = Array.isArray(parsed.section4Recommendations) ? parsed.section4Recommendations : [];
      const section4Recommendations: Recommendation[] = rawRecs
        .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
        .slice(0, 4)
        .map((r) => ({
          title: typeof r.title === 'string' ? r.title : 'Improvement',
          priority: r.priority === 'High' || r.priority === 'Medium' || r.priority === 'Low' ? r.priority : 'Medium',
          description: typeof r.description === 'string' ? r.description : '',
          rationale: typeof r.rationale === 'string' ? r.rationale : '',
        }));

      const missingContext = Array.isArray(parsed.missingContext)
        ? parsed.missingContext.filter((m): m is string => typeof m === 'string')
        : [];

      const reportWithoutMd: Omit<AuditReport, 'rawMarkdown'> = {
        id: crypto.randomUUID(),
        title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : defaultTitle,
        createdAt: new Date().toISOString(),
        sourceType: mode,
        sourceLabel,
        sourceUrl,
        branch,
        filesAnalyzed,
        missingContext,
        section1Overview,
        section2Bugs: normalizedBugs,
        section3Fixes: normalizedFixes,
        section4Recommendations,
      };

      const report: AuditReport = {
        ...reportWithoutMd,
        rawMarkdown: buildReportMarkdown(reportWithoutMd),
      };

      res.json(report);
    } catch (err) {
      const { status, message } = formatErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/audit/followup', async (req, res) => {
    try {
      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      const reportMarkdown =
        typeof req.body?.reportMarkdown === 'string' ? req.body.reportMarkdown.slice(0, 60_000) : '';
      const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];

      if (!question) {
        res.status(400).json({ error: 'Please enter a follow-up question.' });
        return;
      }

      const historyText = history
        .filter((m: unknown): m is { role: string; content: string } => Boolean(m) && typeof m === 'object' && typeof (m as { content?: unknown }).content === 'string')
        .map((m: { role: string; content: string }) => `${m.role === 'user' ? 'Engineer' : 'Auditor'}: ${m.content.slice(0, 4000)}`)
        .join('\n\n');

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: `You are the Senior Software Engineer and Security Auditor who produced the engineering report below. Answer follow-up questions directly, concisely, and strictly grounded in the report content. Do not invent unseen files, functions, or line numbers. If the question requires inspecting files not present in the report, explicitly state which files are needed.`,
        input: `--- CURRENT AUDIT REPORT ---\n${reportMarkdown}\n\n${historyText ? `--- CONVERSATION HISTORY ---\n${historyText}\n\n` : ''}Engineer's Follow-up Question:\n${question}`,
        store: false,
        generation_config: {
          thinking_level: 'medium',
        },
      });

      const answer = interaction.output_text?.trim();
      if (!answer) {
        throw new Error('Empty response received from the auditor.');
      }

      res.json({ answer });
    } catch (err) {
      const { status, message } = formatErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RepoAudit server running on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
