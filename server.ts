import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  aiPredictions,
  auditLogs,
  constituencies,
  districts,
  fraudAlerts,
  fundAllocations,
  notifications,
  projectDocuments,
  projects,
  roles,
  transactions,
  users,
} from './src/db/schema.ts';
import { ensureSeedData, getDefaultRoleId } from './src/db/seed.ts';
import {
  fetchAuditLogsList,
  fetchDashboardPayload,
  fetchUsersAdminList,
  logAuditEvent,
  runBatchAnomalyScan,
} from './src/db/queries.ts';
import { loadAppUserByUid, requireAuth, requireRoles, type AuthRequest } from './src/middleware/auth.ts';
import { getGeminiClient } from './src/lib/gemini.ts';

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'image/png',
  'image/jpeg',
]);

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.xlsx', '.xls', '.csv', '.png', '.jpg', '.jpeg']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(file.mimetype) || !ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error('Only PDF, Excel (.xlsx/.xls), CSV, PNG, and JPG files up to 5 MB are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Baseline security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Lazy seed guard runs once on first API call (no eager pool probe on startup)
app.use('/api', async (_req, res, next) => {
  try {
    await ensureSeedData();
    next();
  } catch (err) {
    console.error('Database initialization error:', err);
    res.status(503).json({ error: 'Database service temporarily unavailable. Please try again.' });
  }
});

const projectCreateSchema = z.object({
  title: z.string().trim().min(5).max(200),
  category: z.enum([
    'Drinking Water',
    'Education',
    'Roads & Bridges',
    'Healthcare',
    'Energy & Lighting',
    'Sanitation',
    'Community Infrastructure',
  ]),
  description: z.string().trim().min(5).max(1000),
  districtId: z.coerce.number().int().positive(),
  constituencyId: z.coerce.number().int().positive().optional(),
  location: z.string().trim().min(2).max(200),
  estimatedCost: z.coerce.number().positive().max(10000),
  sanctionedAmount: z.coerce.number().positive().max(10000),
  releasedAmount: z.coerce.number().min(0).max(10000).default(0),
  actualExpenditure: z.coerce.number().min(0).max(10000).default(0),
  plannedDurationDays: z.coerce.number().int().min(15).max(1825),
  actualDurationDays: z.coerce.number().int().min(0).max(3650).default(0),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  targetEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['Sanctioned', 'Ongoing', 'Completed', 'Delayed', 'Flagged']).default('Sanctioned'),
  implementingAgency: z.string().trim().min(2).max(200),
});

const projectPatchSchema = projectCreateSchema.partial();

const allocationSchema = z.object({
  projectId: z.coerce.number().int().positive(),
  fiscalYear: z.string().trim().regex(/^\d{4}-\d{2}$/),
  trancheNumber: z.coerce.number().int().min(1).max(10),
  sanctionedAmount: z.coerce.number().positive().max(10000),
  releasedAmount: z.coerce.number().positive().max(10000),
  releaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  remarks: z.string().trim().max(400).default(''),
});

const transactionSchema = z.object({
  projectId: z.coerce.number().int().positive(),
  vendorName: z.string().trim().min(2).max(160),
  invoiceNumber: z.string().trim().min(2).max(80),
  amount: z.coerce.number().positive().max(10000),
  txnDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  paymentMode: z.enum(['PFMS / DBT', 'RTGS', 'NEFT', 'Cheque']).default('PFMS / DBT'),
  category: z.string().trim().min(2).max(100),
});

const alertPatchSchema = z.object({
  status: z.enum(['Open', 'Under Review', 'Escalated', 'Resolved', 'Dismissed']),
  resolutionNotes: z.string().trim().max(800).default(''),
});

// ---- Public Read-Only & Reference Routes ----

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/roles', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: roles.id,
        code: roles.code,
        name: roles.name,
        description: roles.description,
      })
      .from(roles);
    res.json({ roles: rows });
  } catch (err) {
    console.error('Failed to fetch roles:', err);
    res.status(500).json({ error: 'Unable to load roles.' });
  }
});

app.get('/api/dashboard', async (req, res) => {
  try {
    const rawThreshold = Number(req.query.threshold);
    const threshold = Number.isFinite(rawThreshold)
      ? Math.min(90, Math.max(20, Math.round(rawThreshold)))
      : 50;
    const isDemoMode = !req.headers.authorization;
    const payload = await fetchDashboardPayload(isDemoMode, threshold);
    res.json(payload);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to load dashboard data.';
    res.status(500).json({ error: msg });
  }
});

// ---- Authentication & User Profile Sync ----

app.post('/api/auth/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName =
      typeof req.user!.name === 'string' && req.user!.name.trim().length > 0
        ? req.user!.name.trim()
        : email.split('@')[0] || 'Portal User';

    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (!existing[0]) {
      const roleId = await getDefaultRoleId(email);
      await db
        .insert(users)
        .values({
          uid,
          email,
          fullName: displayName,
          roleId,
          designation: roleId ? 'Authorized Portal Member' : 'Monitoring Officer',
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email, updatedAt: new Date() },
        });
      await logAuditEvent({
        actorEmail: email,
        action: 'USER_REGISTERED',
        entityType: 'users',
        entityId: uid,
        details: { email },
      });
    } else {
      await db
        .update(users)
        .set({ email, updatedAt: new Date() })
        .where(eq(users.uid, uid));
      await logAuditEvent({
        actorUserId: existing[0].id,
        actorEmail: email,
        action: 'USER_LOGIN',
        entityType: 'users',
        entityId: String(existing[0].id),
        details: { method: 'firebase_google_oauth' },
      });
    }

    const profile = await loadAppUserByUid(uid);
    if (!profile) {
      res.status(500).json({ error: 'Unable to load synchronized profile.' });
      return;
    }
    const fullRow = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    const distRows = profile.districtId
      ? await db.select().from(districts).where(eq(districts.id, profile.districtId)).limit(1)
      : [];

    res.json({
      profile: {
        ...profile,
        designation: fullRow[0]?.designation ?? profile.roleName,
        districtName: distRows[0]?.name ?? null,
        isActive: fullRow[0]?.isActive ?? true,
        createdAt: fullRow[0]?.createdAt.toISOString() ?? new Date().toISOString(),
      },
    });
  } catch (err) {
    console.error('Auth sync error:', err);
    res.status(500).json({ error: 'Unable to synchronize user session.' });
  }
});

app.patch('/api/auth/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.appUser) {
      res.status(403).json({ error: 'Profile not initialized.' });
      return;
    }
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120),
      designation: z.string().trim().min(2).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide valid name and designation values.' });
      return;
    }
    await db
      .update(users)
      .set({
        fullName: parsed.data.fullName,
        designation: parsed.data.designation,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.appUser.id));

    await logAuditEvent({
      actorUserId: req.appUser.id,
      actorEmail: req.appUser.email,
      action: 'PROFILE_UPDATED',
      entityType: 'users',
      entityId: String(req.appUser.id),
      details: parsed.data,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Profile update failed:', err);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

// ---- Project CRUD (Protected + RBAC) ----

app.post(
  '/api/projects',
  requireAuth,
  requireRoles('SYSTEM_ADMIN', 'MP_REPRESENTATIVE', 'DISTRICT_AUTHORITY'),
  async (req: AuthRequest, res) => {
    try {
      const parsed = projectCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Validation failed. Please check all required project fields.',
          issues: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const data = parsed.data;
      const distRows = await db
        .select()
        .from(districts)
        .where(eq(districts.id, data.districtId))
        .limit(1);
      if (!distRows[0]) {
        res.status(400).json({ error: 'Selected district does not exist.' });
        return;
      }

      let constituencyId = data.constituencyId;
      if (!constituencyId) {
        const consRows = await db
          .select()
          .from(constituencies)
          .where(eq(constituencies.districtId, data.districtId))
          .limit(1);
        constituencyId = consRows[0]?.id;
      }
      if (!constituencyId) {
        res.status(400).json({ error: 'No constituency found for the selected district.' });
        return;
      }

      const code = `MPL-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}${Date.now().toString().slice(-2)}`;
      const [created] = await db
        .insert(projects)
        .values({
          projectCode: code,
          title: data.title,
          category: data.category,
          description: data.description,
          constituencyId,
          districtId: data.districtId,
          location: data.location,
          estimatedCost: data.estimatedCost,
          sanctionedAmount: data.sanctionedAmount,
          releasedAmount: data.releasedAmount,
          actualExpenditure: data.actualExpenditure,
          plannedDurationDays: data.plannedDurationDays,
          actualDurationDays: data.actualDurationDays,
          startDate: data.startDate,
          targetEndDate: data.targetEndDate,
          status: data.status,
          implementingAgency: data.implementingAgency,
          isDemo: false,
          createdByUserId: req.appUser!.id,
        })
        .returning();

      await runBatchAnomalyScan({
        suspiciousThreshold: 50,
        actorUserId: req.appUser!.id,
        actorEmail: req.appUser!.email,
      });

      await db.insert(notifications).values({
        title: `New Project Registered: ${code}`,
        message: `${data.title} was registered in ${distRows[0].name} and evaluated by the AI engine.`,
        category: 'Projects',
        severity: 'Info',
        isRead: false,
        linkSection: 'projects',
      });

      await logAuditEvent({
        actorUserId: req.appUser!.id,
        actorEmail: req.appUser!.email,
        action: 'PROJECT_CREATED',
        entityType: 'projects',
        entityId: code,
        details: { title: data.title, sanctionedAmount: data.sanctionedAmount, district: distRows[0].name },
      });

      res.status(201).json({ project: created });
    } catch (err) {
      console.error('Create project error:', err);
      res.status(500).json({ error: 'Failed to register project.' });
    }
  },
);

app.patch(
  '/api/projects/:id',
  requireAuth,
  requireRoles('SYSTEM_ADMIN', 'MP_REPRESENTATIVE', 'DISTRICT_AUTHORITY'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }
      const parsed = projectPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid project update fields.' });
        return;
      }

      const [updated] = await db
        .update(projects)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(projects.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      await runBatchAnomalyScan({
        suspiciousThreshold: 50,
        actorUserId: req.appUser!.id,
        actorEmail: req.appUser!.email,
      });

      await logAuditEvent({
        actorUserId: req.appUser!.id,
        actorEmail: req.appUser!.email,
        action: 'PROJECT_UPDATED',
        entityType: 'projects',
        entityId: updated.projectCode,
        details: parsed.data as Record<string, unknown>,
      });

      res.json({ project: updated });
    } catch (err) {
      console.error('Update project error:', err);
      res.status(500).json({ error: 'Failed to update project.' });
    }
  },
);

app.delete(
  '/api/projects/:id',
  requireAuth,
  requireRoles('SYSTEM_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }
      const [deleted] = await db.delete(projects).where(eq(projects.id, id)).returning();
      if (!deleted) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      await logAuditEvent({
        actorUserId: req.appUser!.id,
        actorEmail: req.appUser!.email,
        action: 'PROJECT_DELETED',
        entityType: 'projects',
        entityId: deleted.projectCode,
        details: { title: deleted.title },
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete project error:', err);
      res.status(500).json({ error: 'Failed to delete project.' });
    }
  },
);

// ---- Financial Allocations & Transactions ----

app.post(
  '/api/allocations',
  requireAuth,
  requireRoles('SYSTEM_ADMIN', 'DISTRICT_AUTHORITY'),
  async (req: AuthRequest, res) => {
    try {
      const parsed = allocationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid fund allocation payload.' });
        return;
      }
      const d = parsed.data;
      const [proj] = await db.select().from(projects).where(eq(projects.id, d.projectId)).limit(1);
      if (!proj) {
        res.status(404).json({ error: 'Referenced project not found.' });
        return;
      }

      const [created] = await db
        .insert(fundAllocations)
        .values({
          projectId: d.projectId,
          fiscalYear: d.fiscalYear,
          trancheNumber: d.trancheNumber,
          sanctionedAmount: d.sanctionedAmount,
          releasedAmount: d.releasedAmount,
          releaseDate: d.releaseDate,
          status: 'Released',
          remarks: d.remarks,
          isDemo: false,
        })
        .returning();

      await db
        .update(projects)
        .set({
          releasedAmount: sql`${projects.releasedAmount} + ${d.releasedAmount}`,
          updatedAt: new Date(),
        })
        .where(eq(projects.id, d.projectId));

      await logAuditEvent({
        actorUserId: req.appUser!.id,
        actorEmail: req.appUser!.email,
        action: 'FUND_RELEASE_RECORDED',
        entityType: 'fund_allocations',
        entityId: String(created.id),
        details: { projectCode: proj.projectCode, releasedAmount: d.releasedAmount, tranche: d.trancheNumber },
      });

      res.status(201).json({ allocation: created });
    } catch (err) {
      console.error('Create allocation error:', err);
      res.status(500).json({ error: 'Failed to record fund tranche.' });
    }
  },
);

app.post(
  '/api/transactions',
  requireAuth,
  requireRoles('SYSTEM_ADMIN', 'DISTRICT_AUTHORITY'),
  async (req: AuthRequest, res) => {
    try {
      const parsed = transactionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid transaction fields.' });
        return;
      }
      const d = parsed.data;
      const [proj] = await db.select().from(projects).where(eq(projects.id, d.projectId)).limit(1);
      if (!proj) {
        res.status(404).json({ error: 'Referenced project not found.' });
        return;
      }
      const txnRef = `TXN-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;
      const [created] = await db
        .insert(transactions)
        .values({
          txnRef,
          projectId: d.projectId,
          vendorName: d.vendorName,
          invoiceNumber: d.invoiceNumber,
          amount: d.amount,
          txnDate: d.txnDate,
          paymentMode: d.paymentMode,
          category: d.category,
          status: 'Cleared',
          isDemo: false,
          createdByUserId: req.appUser!.id,
        })
        .returning();

      await db
        .update(projects)
        .set({
          actualExpenditure: sql`${projects.actualExpenditure} + ${d.amount}`,
          updatedAt: new Date(),
        })
        .where(eq(projects.id, d.projectId));

      await runBatchAnomalyScan({
        suspiciousThreshold: 50,
        actorUserId: req.appUser!.id,
        actorEmail: req.appUser!.email,
      });

      await logAuditEvent({
        actorUserId: req.appUser!.id,
        actorEmail: req.appUser!.email,
        action: 'TRANSACTION_RECORDED',
        entityType: 'transactions',
        entityId: txnRef,
        details: { projectCode: proj.projectCode, vendor: d.vendorName, invoice: d.invoiceNumber, amount: d.amount },
      });

      res.status(201).json({ transaction: created });
    } catch (err) {
      console.error('Create transaction error:', err);
      res.status(500).json({ error: 'Failed to record transaction.' });
    }
  },
);

// ---- AI Fraud Detection Engine & Gemini Explainability ----

app.post(
  '/api/ai/scan',
  requireAuth,
  requireRoles('SYSTEM_ADMIN', 'DISTRICT_AUTHORITY', 'MONITORING_OFFICER', 'AUDITOR'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        suspiciousThreshold: z.coerce.number().int().min(20).max(90).default(50),
        numTrees: z.coerce.number().int().min(16).max(128).default(64),
      });
      const parsed = schema.safeParse(req.body);
      const opts = parsed.success ? parsed.data : { suspiciousThreshold: 50, numTrees: 64 };
      const summary = await runBatchAnomalyScan({
        ...opts,
        actorUserId: req.appUser!.id,
        actorEmail: req.appUser!.email,
      });
      res.json({ summary });
    } catch (err) {
      console.error('AI batch scan error:', err);
      res.status(500).json({ error: 'AI anomaly scan failed.' });
    }
  },
);

app.post('/api/ai/explain', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({ projectId: z.coerce.number().int().positive() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid projectId is required.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Server AI briefing key is not configured yet. Set GEMINI_API_KEY in Settings -> Secrets.',
      });
      return;
    }

    const payload = await fetchDashboardPayload(false);
    const project = payload.projects.find((p) => p.id === parsed.data.projectId);
    if (!project || !project.latestPrediction) {
      res.status(404).json({ error: 'Project or anomaly prediction not found.' });
      return;
    }

    const promptData = {
      projectCode: project.projectCode,
      title: project.title,
      district: project.districtName,
      category: project.category,
      estimatedCostLakhs: project.estimatedCost,
      sanctionedAmountLakhs: project.sanctionedAmount,
      releasedAmountLakhs: project.releasedAmount,
      actualExpenditureLakhs: project.actualExpenditure,
      plannedDurationDays: project.plannedDurationDays,
      actualDurationDays: project.actualDurationDays,
      status: project.status,
      isDemoRecord: project.isDemo,
      riskScore: project.latestPrediction.riskScore,
      riskCategory: project.latestPrediction.riskCategory,
      isolationForestScore: project.latestPrediction.isolationForestScore,
      costVariancePct: project.latestPrediction.costVariancePct,
      delayRatio: project.latestPrediction.delayRatio,
      duplicateSimilarity: project.latestPrediction.duplicateSimilarity,
      detectedReasons: project.latestPrediction.reasons,
    };

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a senior Indian government financial auditor assisting MPLAD scheme oversight. Write a crisp, factual 3-to-4 sentence audit briefing explaining the anomalies found in the provided project metrics and listing 2 concrete field verification steps. Never invent facts not present in the input JSON. Keep tone formal, neutral, and plain-text (no markdown headers or bullet asterisks).',
      input: JSON.stringify(promptData),
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const narrative = interaction.output_text?.trim();
    if (!narrative) {
      res.status(502).json({ error: 'AI service returned an empty briefing.' });
      return;
    }

    await db
      .update(aiPredictions)
      .set({ aiNarrative: narrative })
      .where(eq(aiPredictions.id, project.latestPrediction.id));

    await logAuditEvent({
      actorUserId: req.appUser?.id,
      actorEmail: req.appUser?.email ?? req.user!.email ?? 'unknown',
      action: 'AI_BRIEFING_GENERATED',
      entityType: 'ai_predictions',
      entityId: String(project.latestPrediction.id),
      details: { projectCode: project.projectCode },
    });

    res.json({ narrative });
  } catch (err) {
    console.error('Gemini explain error:', err);
    res.status(502).json({ error: 'Unable to generate AI audit briefing right now.' });
  }
});

// ---- Fraud Alerts Triage ----

app.patch(
  '/api/alerts/:id',
  requireAuth,
  requireRoles('SYSTEM_ADMIN', 'DISTRICT_AUTHORITY', 'MONITORING_OFFICER', 'AUDITOR'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid alert ID.' });
        return;
      }
      const parsed = alertPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid alert update payload.' });
        return;
      }

      const [updated] = await db
        .update(fraudAlerts)
        .set({
          status: parsed.data.status,
          resolutionNotes: parsed.data.resolutionNotes,
          assignedToUserId: req.appUser!.id,
          updatedAt: new Date(),
        })
        .where(eq(fraudAlerts.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Fraud alert not found.' });
        return;
      }

      await logAuditEvent({
        actorUserId: req.appUser!.id,
        actorEmail: req.appUser!.email,
        action: 'ALERT_STATUS_CHANGED',
        entityType: 'fraud_alerts',
        entityId: updated.alertCode,
        details: { status: parsed.data.status, notes: parsed.data.resolutionNotes },
      });

      res.json({ alert: updated });
    } catch (err) {
      console.error('Alert patch error:', err);
      res.status(500).json({ error: 'Failed to update alert status.' });
    }
  },
);

// ---- Secure Document Vault ----

app.post(
  '/api/documents',
  requireAuth,
  requireRoles('SYSTEM_ADMIN', 'MP_REPRESENTATIVE', 'DISTRICT_AUTHORITY', 'MONITORING_OFFICER'),
  (req: AuthRequest, res, next) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        const msg = err instanceof Error ? err.message : 'File upload rejected.';
        res.status(400).json({ error: msg });
        return;
      }
      next();
    });
  },
  async (req: AuthRequest, res) => {
    try {
      const file = req.file;
      const projectId = Number(req.body.projectId);
      const docType = typeof req.body.docType === 'string' ? req.body.docType.trim() : '';

      if (!file) {
        res.status(400).json({ error: 'Please attach a document file.' });
        return;
      }
      if (!Number.isInteger(projectId) || projectId <= 0 || docType.length < 2) {
        res.status(400).json({ error: 'Select a valid project and document category.' });
        return;
      }

      const [proj] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
      if (!proj) {
        res.status(404).json({ error: 'Referenced project does not exist.' });
        return;
      }

      const safeExt = path.extname(file.originalname).toLowerCase();
      const storedName = `${crypto.randomUUID()}${safeExt}`;
      const resolvedPath = path.resolve(UPLOAD_DIR, storedName);
      if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload destination.' });
        return;
      }

      await fs.promises.writeFile(resolvedPath, file.buffer);
      const sha256Hash = crypto.createHash('sha256').update(file.buffer).digest('hex');
      const displayName = path.basename(file.originalname).replace(/[^\w.\- ()]/g, '_');

      const [created] = await db
        .insert(projectDocuments)
        .values({
          projectId,
          fileName: displayName,
          mimeType: file.mimetype,
          fileSizeBytes: file.size,
          docType: docType.slice(0, 80),
          storagePath: storedName,
          sha256Hash,
          uploadedByUserId: req.appUser!.id,
          uploadedByEmail: req.appUser!.email,
          isDemo: false,
        })
        .returning();

      await logAuditEvent({
        actorUserId: req.appUser!.id,
        actorEmail: req.appUser!.email,
        action: 'DOCUMENT_UPLOADED',
        entityType: 'project_documents',
        entityId: String(created.id),
        details: { projectCode: proj.projectCode, fileName: displayName, docType, sha256: sha256Hash.slice(0, 16) },
      });

      res.status(201).json({ document: created });
    } catch (err) {
      console.error('Document upload error:', err);
      res.status(500).json({ error: 'Failed to store uploaded document.' });
    }
  },
);

app.get('/api/documents/:id/download', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const [doc] = await db
      .select()
      .from(projectDocuments)
      .where(eq(projectDocuments.id, id))
      .limit(1);

    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    // Demo placeholder metadata records return a verifiable receipt text file
    if (doc.isDemo || doc.storagePath.startsWith('demo/')) {
      const receipt = [
        'MPLAD-AI-Fraud-Detection — Demo Document Metadata Receipt',
        `File Name: ${doc.fileName}`,
        `Category: ${doc.docType}`,
        `MIME Type: ${doc.mimeType}`,
        `SHA-256 Digest: ${doc.sha256Hash}`,
        `Note: This entry belongs to the fictional demo dataset. Real files uploaded by authorized users are stored in the encrypted server vault.`,
      ].join('\n');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${doc.fileName.replace(/[^\w.\-]/g, '_')}_receipt.txt"`);
      res.send(receipt);
      return;
    }

    const resolvedPath = path.resolve(UPLOAD_DIR, doc.storagePath);
    if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: 'Stored file not found.' });
      return;
    }

    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${doc.fileName.replace(/[^\w.\-]/g, '_')}"`);
    res.sendFile(resolvedPath);
  } catch (err) {
    console.error('Document download error:', err);
    res.status(500).json({ error: 'Unable to download document.' });
  }
});

// ---- Audit Logs, Notifications & Admin Role Management ----

app.get(
  '/api/audit-logs',
  requireAuth,
  requireRoles('SYSTEM_ADMIN', 'AUDITOR'),
  async (_req: AuthRequest, res) => {
    try {
      const logs = await fetchAuditLogsList();
      res.json({ logs });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load audit logs.';
      res.status(500).json({ error: msg });
    }
  },
);

app.get(
  '/api/admin/users',
  requireAuth,
  requireRoles('SYSTEM_ADMIN'),
  async (_req: AuthRequest, res) => {
    try {
      const userList = await fetchUsersAdminList();
      res.json({ users: userList });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load users.';
      res.status(500).json({ error: msg });
    }
  },
);

app.patch(
  '/api/admin/users/:id/role',
  requireAuth,
  requireRoles('SYSTEM_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const userId = Number(req.params.id);
      const schema = z.object({
        roleCode: z.enum([
          'SYSTEM_ADMIN',
          'MP_REPRESENTATIVE',
          'DISTRICT_AUTHORITY',
          'MONITORING_OFFICER',
          'AUDITOR',
        ]),
      });
      const parsed = schema.safeParse(req.body);
      if (!Number.isInteger(userId) || userId <= 0 || !parsed.success) {
        res.status(400).json({ error: 'Invalid user ID or role code.' });
        return;
      }

      const [role] = await db
        .select()
        .from(roles)
        .where(eq(roles.code, parsed.data.roleCode))
        .limit(1);
      if (!role) {
        res.status(404).json({ error: 'Role not found.' });
        return;
      }

      const [updated] = await db
        .update(users)
        .set({ roleId: role.id, updatedAt: new Date() })
        .where(eq(users.id, userId))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      await logAuditEvent({
        actorUserId: req.appUser!.id,
        actorEmail: req.appUser!.email,
        action: 'USER_ROLE_CHANGED',
        entityType: 'users',
        entityId: String(userId),
        details: { targetEmail: updated.email, newRole: parsed.data.roleCode },
      });

      res.json({ ok: true });
    } catch (err) {
      console.error('Role update error:', err);
      res.status(500).json({ error: 'Failed to update user role.' });
    }
  },
);

app.post('/api/notifications/mark-read', requireAuth, async (_req, res) => {
  try {
    await db.update(notifications).set({ isRead: true });
    res.json({ ok: true });
  } catch (err) {
    console.error('Mark read error:', err);
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

// ---- Vite Dev Middleware / Production Static Serve ----

async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MPLAD-AI-Fraud-Detection server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
