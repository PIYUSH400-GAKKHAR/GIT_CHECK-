import type { InputMode } from '../types/audit';

export interface AuditSample {
  id: string;
  label: string;
  mode: InputMode;
  summary: string;
  repoContext?: string;
  scanLogs?: string;
  customTitle: string;
}

export const AUDIT_SAMPLES: AuditSample[] = [
  {
    id: 'express-api',
    label: 'Express Billing API',
    mode: 'code',
    customTitle: 'Express Billing API Snippet',
    summary: 'Node/Express route handlers with SQL interpolation, missing auth guard, and unhandled async errors.',
    repoContext: `Directory tree:
billing-api/
  package.json
  src/
    server.js
    routes/invoices.js
    middleware/auth.js

--- FILE: package.json ---
{
  "name": "billing-api",
  "version": "1.2.0",
  "dependencies": {
    "express": "^4.18.2",
    "pg": "^8.11.0",
    "jsonwebtoken": "^9.0.0"
  }
}

--- FILE: src/routes/invoices.js ---
const express = require('express');
const fs = require('fs');
const path = require('path');
const { pool } = require('../db');
const router = express.Router();

router.get('/invoices', async (req, res) => {
  const status = req.query.status || 'open';
  const result = await pool.query(
    "SELECT * FROM invoices WHERE status = '" + status + "' ORDER BY created_at DESC"
  );
  res.json(result.rows);
});

router.get('/invoices/:id/download', (req, res) => {
  const fileName = req.query.file;
  const fullPath = path.join('/var/data/invoices', fileName);
  const content = fs.readFileSync(fullPath);
  res.send(content);
});

router.post('/invoices/discount', async (req, res) => {
  const { total, percent } = req.body;
  const finalAmount = total - (total * percent) / 100;
  res.json({ finalAmount, unitPrice: total / req.body.quantity });
});

module.exports = router;

--- FILE: src/middleware/auth.js ---
const jwt = require('jsonwebtoken');
const SECRET = process.env.JWT_SECRET || 'dev-secret-123';

function verifyToken(req, res, next) {
  const token = req.headers.authorization;
  if (!token) return next();
  try {
    req.user = jwt.verify(token.replace('Bearer ', ''), SECRET);
    next();
  } catch (err) {
    res.status(401).json({ error: 'Invalid token' });
  }
}

module.exports = { verifyToken };`,
  },
  {
    id: 'python-logs',
    label: 'Ruff & Semgrep Logs',
    mode: 'logs',
    customTitle: 'Python Worker Scan Logs',
    summary: 'Static analysis findings from Ruff and Semgrep on a FastAPI file-processing service.',
    scanLogs: `src/worker/tasks.py:18:12: S602 subprocess call with shell=True identified, security issue
src/worker/tasks.py:42:5: E722 Do not use bare \`except\`
src/worker/tasks.py:67:17: S301 Pickle and modules that wrap it can be unsafe when used to deserialize untrusted data
src/api/upload.py:29:9: S108 Probable insecure usage of temporary file or directory: '/tmp/'
src/api/upload.py:51:12: F821 Undefined name \`sanitized_name\`
src/core/config.py:11:16: S105 Possible hardcoded password assigned to: "API_TOKEN"`,
    repoContext: `--- FILE: src/worker/tasks.py ---
import pickle
import subprocess

def convert_report(user_filename: str) -> bytes:
    subprocess.run(f"libreoffice --headless --convert-to pdf {user_filename}", shell=True)
    with open(user_filename + ".pdf", "rb") as f:
        return f.read()

def load_cached_job(raw_bytes: bytes):
    try:
        return pickle.loads(raw_bytes)
    except:
        return None`,
  },
  {
    id: 'react-auth',
    label: 'React Profile & Notes',
    mode: 'code',
    customTitle: 'React Notes Client',
    summary: 'Frontend component rendering user HTML directly, unsafe URL link binding, and effect race condition.',
    repoContext: `--- FILE: src/components/NotePreview.tsx ---
import React, { useEffect, useState } from 'react';

interface Props {
  noteId: string;
  authorWebsite: string;
}

export function NotePreview({ noteId, authorWebsite }: Props) {
  const [note, setNote] = useState<{ title: string; bodyHtml: string } | null>(null);

  useEffect(() => {
    fetch(\`/api/notes/\${noteId}\`)
      .then((res) => res.json())
      .then((data) => setNote(data));
  }, [noteId]);

  if (!note) return <div>Loading...</div>;

  return (
    <article>
      <h2>{note.title}</h2>
      <a href={authorWebsite} target="_blank">Author site</a>
      <div dangerouslySetInnerHTML={{ __html: note.bodyHtml }} />
    </article>
  );
}`,
  },
];

export const FOCUS_AREA_OPTIONS = [
  'Security',
  'Logic & Edge Cases',
  'Error Handling',
  'Performance',
  'Dependencies',
];
