import type { AuditReport, BugFinding, BugFix, Severity } from '../src/types/audit.ts';

const SEVERITY_ORDER: Record<Severity, number> = {
  Critical: 0,
  High: 1,
  Medium: 2,
  Low: 3,
};

export function sortBugsBySeverity(bugs: BugFinding[]): BugFinding[] {
  return [...bugs].sort((a, b) => {
    const rankA = SEVERITY_ORDER[a.severity] ?? 4;
    const rankB = SEVERITY_ORDER[b.severity] ?? 4;
    if (rankA !== rankB) return rankA - rankB;
    return a.id.localeCompare(b.id);
  });
}

export function normalizeReportIds(
  bugs: BugFinding[],
  fixes: BugFix[]
): { bugs: BugFinding[]; fixes: BugFix[] } {
  const sorted = sortBugsBySeverity(bugs);
  const oldToNew = new Map<string, string>();
  const normalizedBugs = sorted.map((bug, idx) => {
    const newId = `BUG-${String(idx + 1).padStart(2, '0')}`;
    oldToNew.set(bug.id, newId);
    return {
      ...bug,
      id: newId,
    };
  });

  const fixByNewId = new Map<string, BugFix>();
  for (const fix of fixes) {
    const mappedId = oldToNew.get(fix.bugId) ?? fix.bugId;
    if (!fixByNewId.has(mappedId)) {
      fixByNewId.set(mappedId, {
        ...fix,
        bugId: mappedId,
      });
    }
  }

  const normalizedFixes: BugFix[] = normalizedBugs.map((bug) => {
    const existing = fixByNewId.get(bug.id);
    if (existing) return existing;
    return {
      bugId: bug.id,
      stepByStepFix: ['Review the flagged location and apply a minimal defensive fix preserving existing behavior.'],
      beforeCode: '',
      afterCode: '',
      unifiedDiff: '',
      language: 'text',
      verificationStep: `Re-run your test suite and linter against ${bug.location}.`,
    };
  });

  return { bugs: normalizedBugs, fixes: normalizedFixes };
}

export function buildReportMarkdown(report: Omit<AuditReport, 'rawMarkdown'>): string {
  const { section1Overview, section2Bugs, section3Fixes, section4Recommendations, missingContext } = report;
  const fixMap = new Map(section3Fixes.map((f) => [f.bugId, f]));

  const lines: string[] = [];
  lines.push(`### 1. Repository Overview`);
  lines.push(`- **Purpose:** ${section1Overview.purpose}`);
  lines.push(`- **Tech Stack & Frameworks:** ${section1Overview.techStack.length > 0 ? section1Overview.techStack.join(', ') : 'Not explicitly determinable from provided context'}`);
  lines.push(`- **Architecture & Entry Points:** ${section1Overview.architecture}`);
  if (section1Overview.entryPoints.length > 0) {
    for (const ep of section1Overview.entryPoints) {
      lines.push(`  - \`${ep.path}\` — ${ep.role}`);
    }
  }
  if (section1Overview.dataFlow) {
    lines.push(`- **Data Flow:** ${section1Overview.dataFlow}`);
  }

  lines.push('');
  lines.push(`### 2. Identified Bugs & Vulnerabilities`);
  if (section2Bugs.length === 0) {
    lines.push(`No confirmed bugs or vulnerabilities were identified in the provided context.`);
  } else {
    for (const bug of section2Bugs) {
      lines.push(`- **Bug ID & Title:** \`[${bug.id}] ${bug.title}\``);
      lines.push(`- **Severity:** ${bug.severity}`);
      lines.push(`- **Location:** \`${bug.location}\``);
      lines.push(`- **Category:** ${bug.category}`);
      lines.push(`- **Why It Happens & Impact:** ${bug.whyItHappensAndImpact}`);
      lines.push('');
    }
  }

  lines.push(`### 3. How to Fix & Tackle Each Bug`);
  if (section2Bugs.length === 0) {
    lines.push(`No patches required based on the submitted files.`);
  } else {
    for (const bug of section2Bugs) {
      const fix = fixMap.get(bug.id);
      if (!fix) continue;
      lines.push(`#### [${bug.id}] ${bug.title}`);
      lines.push(`**Step-by-Step Fix:**`);
      fix.stepByStepFix.forEach((step, idx) => {
        lines.push(`${idx + 1}. ${step}`);
      });
      lines.push('');
      lines.push(`**Corrected Code:**`);
      if (fix.unifiedDiff && fix.unifiedDiff.trim()) {
        lines.push('```diff');
        lines.push(fix.unifiedDiff.trim());
        lines.push('```');
      } else {
        if (fix.beforeCode.trim()) {
          lines.push(`*Before:*`);
          lines.push(`\`\`\`${fix.language || ''}`);
          lines.push(fix.beforeCode.trim());
          lines.push('```');
        }
        if (fix.afterCode.trim()) {
          lines.push(`*After:*`);
          lines.push(`\`\`\`${fix.language || ''}`);
          lines.push(fix.afterCode.trim());
          lines.push('```');
        }
      }
      lines.push('');
      lines.push(`**Verification Step:** ${fix.verificationStep}`);
      lines.push('');
    }
  }

  lines.push(`### 4. Next-Level Recommendations`);
  for (const rec of section4Recommendations) {
    lines.push(`- **${rec.title}** (${rec.priority} priority): ${rec.description} *Rationale:* ${rec.rationale}`);
  }

  if (missingContext.length > 0) {
    lines.push('');
    lines.push(`**Files / Context Needed Next to Complete Audit:**`);
    for (const item of missingContext) {
      lines.push(`- ${item}`);
    }
  }

  return lines.join('\n').trim();
}
