import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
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
} from './schema.ts';
import {
  analyzeProjects,
  scanTransactionAnomalies,
  type ProjectFeatureInput,
} from '../lib/anomalyEngine.ts';
import type {
  AiPredictionDTO,
  AlertStatus,
  AuditLogDTO,
  ConstituencyDTO,
  DashboardPayload,
  DistrictDTO,
  DocumentDTO,
  FraudAlertDTO,
  FundAllocationDTO,
  NotificationDTO,
  OverviewStatsDTO,
  ProjectDTO,
  RiskCategory,
  RoleCode,
  TransactionDTO,
} from '../shared/types.ts';

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function logAuditEvent(params: {
  actorUserId?: number | null;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
  ipAddress?: string;
}) {
  try {
    await db.insert(auditLogs).values({
      actorUserId: params.actorUserId ?? null,
      actorEmail: params.actorEmail,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      detailsJson: JSON.stringify(params.details),
      ipAddress: params.ipAddress ?? '',
    });
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}

export async function fetchDashboardPayload(
  isDemoMode: boolean,
  suspiciousThreshold = 50,
): Promise<DashboardPayload> {
  try {
    const [
      dbDistricts,
      dbConstituencies,
      dbProjects,
      dbAllocations,
      dbTransactions,
      dbDocuments,
      dbPredictions,
      dbAlerts,
      dbNotifications,
    ] = await Promise.all([
      db.select().from(districts).orderBy(districts.name),
      db.select().from(constituencies).orderBy(constituencies.name),
      db.select().from(projects).orderBy(desc(projects.createdAt)),
      db.select().from(fundAllocations).orderBy(desc(fundAllocations.releaseDate)),
      db.select().from(transactions).orderBy(desc(transactions.txnDate)),
      db.select().from(projectDocuments).orderBy(desc(projectDocuments.createdAt)),
      db.select().from(aiPredictions).orderBy(desc(aiPredictions.evaluatedAt)),
      db.select().from(fraudAlerts).orderBy(desc(fraudAlerts.createdAt)),
      db.select().from(notifications).orderBy(desc(notifications.createdAt)),
    ]);

    const districtMap = new Map(dbDistricts.map((d) => [d.id, d]));
    const constituencyMap = new Map(dbConstituencies.map((c) => [c.id, c]));
    const projectMap = new Map(dbProjects.map((p) => [p.id, p]));

    // Latest prediction per project
    const latestPredByProject = new Map<number, (typeof dbPredictions)[number]>();
    for (const pred of dbPredictions) {
      if (!latestPredByProject.has(pred.projectId)) {
        latestPredByProject.set(pred.projectId, pred);
      }
    }

    // Live duplicate detection from actual project titles
    const featureInputs: ProjectFeatureInput[] = dbProjects.map((p) => ({
      id: p.id,
      projectCode: p.projectCode,
      title: p.title,
      category: p.category,
      districtId: p.districtId,
      districtName: districtMap.get(p.districtId)?.name ?? 'Unknown',
      estimatedCost: p.estimatedCost,
      sanctionedAmount: p.sanctionedAmount,
      releasedAmount: p.releasedAmount,
      actualExpenditure: p.actualExpenditure,
      plannedDurationDays: p.plannedDurationDays,
      actualDurationDays: p.actualDurationDays,
      status: p.status,
    }));
    const { duplicates } = analyzeProjects(featureInputs, { suspiciousThreshold });

    const projectDTOs: ProjectDTO[] = dbProjects.map((p) => {
      const dist = districtMap.get(p.districtId);
      const cons = constituencyMap.get(p.constituencyId);
      const rawPred = latestPredByProject.get(p.id);
      const latestPrediction: AiPredictionDTO | null = rawPred
        ? {
            id: rawPred.id,
            projectId: rawPred.projectId,
            modelVersion: rawPred.modelVersion,
            isolationForestScore: rawPred.isolationForestScore,
            zScoreMax: rawPred.zScoreMax,
            duplicateSimilarity: rawPred.duplicateSimilarity,
            costVariancePct: rawPred.costVariancePct,
            delayRatio: rawPred.delayRatio,
            riskScore: rawPred.riskScore,
            riskCategory: rawPred.riskCategory as RiskCategory,
            classification: rawPred.classification as 'Normal' | 'Suspicious',
            reasons: safeJsonParse<string[]>(rawPred.reasonsJson, []),
            featureContributions: safeJsonParse(rawPred.featureContributionsJson, []),
            aiNarrative: rawPred.aiNarrative ?? null,
            isDemo: rawPred.isDemo,
            evaluatedAt: rawPred.evaluatedAt.toISOString(),
          }
        : null;

      return {
        id: p.id,
        projectCode: p.projectCode,
        title: p.title,
        category: p.category,
        description: p.description,
        constituencyId: p.constituencyId,
        constituencyName: cons?.name ?? 'Unknown',
        mpName: cons?.mpName ?? 'Unassigned',
        districtId: p.districtId,
        districtName: dist?.name ?? 'Unknown',
        state: dist?.state ?? '',
        location: p.location,
        estimatedCost: p.estimatedCost,
        sanctionedAmount: p.sanctionedAmount,
        releasedAmount: p.releasedAmount,
        actualExpenditure: p.actualExpenditure,
        plannedDurationDays: p.plannedDurationDays,
        actualDurationDays: p.actualDurationDays,
        startDate: p.startDate,
        targetEndDate: p.targetEndDate,
        status: p.status,
        implementingAgency: p.implementingAgency,
        isDemo: p.isDemo,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
        latestPrediction,
      };
    });

    // District rollups
    const districtDTOs: DistrictDTO[] = dbDistricts.map((d) => {
      const distProjects = projectDTOs.filter((p) => p.districtId === d.id);
      const sanctionedTotal = distProjects.reduce((acc, p) => acc + p.sanctionedAmount, 0);
      const releasedTotal = distProjects.reduce((acc, p) => acc + p.releasedAmount, 0);
      const expenditureTotal = distProjects.reduce((acc, p) => acc + p.actualExpenditure, 0);
      const scores = distProjects
        .map((p) => p.latestPrediction?.riskScore)
        .filter((s): s is number => typeof s === 'number');
      const avgRiskScore =
        scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;

      return {
        id: d.id,
        code: d.code,
        name: d.name,
        state: d.state,
        allocatedBudgetLakhs: d.allocatedBudgetLakhs,
        projectCount: distProjects.length,
        completedCount: distProjects.filter((p) => p.status === 'Completed').length,
        ongoingCount: distProjects.filter((p) => p.status === 'Ongoing').length,
        delayedCount: distProjects.filter((p) => p.status === 'Delayed').length,
        flaggedCount: distProjects.filter(
          (p) =>
            p.status === 'Flagged' ||
            p.latestPrediction?.riskCategory === 'Critical' ||
            p.latestPrediction?.riskCategory === 'High',
        ).length,
        sanctionedTotal: Number(sanctionedTotal.toFixed(2)),
        releasedTotal: Number(releasedTotal.toFixed(2)),
        expenditureTotal: Number(expenditureTotal.toFixed(2)),
        avgRiskScore,
      };
    });

    const constituencyDTOs: ConstituencyDTO[] = dbConstituencies.map((c) => {
      const d = districtMap.get(c.districtId);
      return {
        id: c.id,
        code: c.code,
        name: c.name,
        districtId: c.districtId,
        districtName: d?.name ?? 'Unknown',
        state: d?.state ?? '',
        mpName: c.mpName,
        house: c.house,
      };
    });

    const allocationDTOs: FundAllocationDTO[] = dbAllocations.map((a) => {
      const p = projectMap.get(a.projectId);
      const d = p ? districtMap.get(p.districtId) : undefined;
      return {
        id: a.id,
        projectId: a.projectId,
        projectCode: p?.projectCode ?? '',
        projectTitle: p?.title ?? '',
        districtName: d?.name ?? '',
        fiscalYear: a.fiscalYear,
        trancheNumber: a.trancheNumber,
        sanctionedAmount: a.sanctionedAmount,
        releasedAmount: a.releasedAmount,
        releaseDate: a.releaseDate,
        status: a.status,
        remarks: a.remarks,
        isDemo: a.isDemo,
      };
    });

    // Live transaction anomaly scan
    const txnFlags = scanTransactionAnomalies(
      dbTransactions.map((t) => ({
        id: t.id,
        txnRef: t.txnRef,
        projectId: t.projectId,
        vendorName: t.vendorName,
        invoiceNumber: t.invoiceNumber,
        amount: t.amount,
        txnDate: t.txnDate,
        status: t.status,
      })),
    );

    const transactionDTOs: TransactionDTO[] = dbTransactions.map((t) => {
      const p = projectMap.get(t.projectId);
      const d = p ? districtMap.get(p.districtId) : undefined;
      return {
        id: t.id,
        txnRef: t.txnRef,
        projectId: t.projectId,
        projectCode: p?.projectCode ?? '',
        projectTitle: p?.title ?? '',
        districtName: d?.name ?? '',
        vendorName: t.vendorName,
        invoiceNumber: t.invoiceNumber,
        amount: t.amount,
        txnDate: t.txnDate,
        paymentMode: t.paymentMode,
        category: t.category,
        status: t.status,
        isDemo: t.isDemo,
        anomalyFlags: txnFlags.get(t.id) ?? [],
      };
    });

    const documentDTOs: DocumentDTO[] = dbDocuments.map((doc) => {
      const p = projectMap.get(doc.projectId);
      return {
        id: doc.id,
        projectId: doc.projectId,
        projectCode: p?.projectCode ?? '',
        projectTitle: p?.title ?? '',
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        fileSizeBytes: doc.fileSizeBytes,
        docType: doc.docType,
        sha256Hash: doc.sha256Hash,
        uploadedByEmail: doc.uploadedByEmail,
        isDemo: doc.isDemo,
        createdAt: doc.createdAt.toISOString(),
      };
    });

    const alertDTOs: FraudAlertDTO[] = dbAlerts.map((al) => {
      const p = projectMap.get(al.projectId);
      const d = p ? districtMap.get(p.districtId) : undefined;
      const pred = latestPredByProject.get(al.projectId);
      return {
        id: al.id,
        alertCode: al.alertCode,
        projectId: al.projectId,
        projectCode: p?.projectCode ?? '',
        projectTitle: p?.title ?? '',
        districtName: d?.name ?? '',
        predictionId: al.predictionId,
        alertType: al.alertType,
        severity: al.severity as RiskCategory,
        title: al.title,
        description: al.description,
        status: al.status as AlertStatus,
        resolutionNotes: al.resolutionNotes,
        riskScore: pred?.riskScore ?? null,
        isDemo: al.isDemo,
        createdAt: al.createdAt.toISOString(),
        updatedAt: al.updatedAt.toISOString(),
      };
    });

    const notificationDTOs: NotificationDTO[] = dbNotifications.map((n) => ({
      id: n.id,
      title: n.title,
      message: n.message,
      category: n.category,
      severity: n.severity,
      isRead: n.isRead,
      linkSection: n.linkSection,
      createdAt: n.createdAt.toISOString(),
    }));

    // Build real monthly trends from allocations & transactions
    const monthBuckets = new Map<string, { released: number; expenditure: number; anomalies: number }>();
    const toMonthKey = (dateStr: string) => {
      const d = new Date(dateStr);
      if (Number.isNaN(d.getTime())) return '2025-04';
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    };
    for (const a of dbAllocations) {
      const key = toMonthKey(a.releaseDate);
      const bucket = monthBuckets.get(key) ?? { released: 0, expenditure: 0, anomalies: 0 };
      bucket.released += a.releasedAmount;
      monthBuckets.set(key, bucket);
    }
    for (const t of transactionDTOs) {
      const key = toMonthKey(t.txnDate);
      const bucket = monthBuckets.get(key) ?? { released: 0, expenditure: 0, anomalies: 0 };
      bucket.expenditure += t.amount;
      if (t.anomalyFlags.length > 0 || t.status === 'Flagged') {
        bucket.anomalies += 1;
      }
      monthBuckets.set(key, bucket);
    }
    const monthlyTrends = [...monthBuckets.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-9)
      .map(([month, v]) => {
        const dt = new Date(`${month}-01`);
        const label = Number.isNaN(dt.getTime())
          ? month
          : dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
        return {
          month: label,
          released: Number(v.released.toFixed(1)),
          expenditure: Number(v.expenditure.toFixed(1)),
          anomalies: v.anomalies,
        };
      });

    // Category breakdown
    const catMap = new Map<string, { count: number; expenditure: number; riskSum: number }>();
    for (const p of projectDTOs) {
      const entry = catMap.get(p.category) ?? { count: 0, expenditure: 0, riskSum: 0 };
      entry.count += 1;
      entry.expenditure += p.actualExpenditure;
      entry.riskSum += p.latestPrediction?.riskScore ?? 0;
      catMap.set(p.category, entry);
    }
    const categoryBreakdown = [...catMap.entries()]
      .map(([category, v]) => ({
        category,
        count: v.count,
        expenditure: Number(v.expenditure.toFixed(1)),
        avgRisk: v.count > 0 ? Math.round(v.riskSum / v.count) : 0,
      }))
      .sort((a, b) => b.expenditure - a.expenditure);

    const riskCounts: Record<RiskCategory, number> = { Low: 0, Medium: 0, High: 0, Critical: 0 };
    let scoreSum = 0;
    let scoreCount = 0;
    for (const p of projectDTOs) {
      if (p.latestPrediction) {
        riskCounts[p.latestPrediction.riskCategory] =
          (riskCounts[p.latestPrediction.riskCategory] ?? 0) + 1;
        scoreSum += p.latestPrediction.riskScore;
        scoreCount += 1;
      }
    }

    const overview: OverviewStatsDTO = {
      totalProjects: projectDTOs.length,
      completedProjects: projectDTOs.filter((p) => p.status === 'Completed').length,
      ongoingProjects: projectDTOs.filter((p) => p.status === 'Ongoing').length,
      delayedProjects: projectDTOs.filter((p) => p.status === 'Delayed').length,
      flaggedProjects: projectDTOs.filter(
        (p) =>
          p.status === 'Flagged' ||
          p.latestPrediction?.classification === 'Suspicious',
      ).length,
      totalAllocatedLakhs: Number(
        projectDTOs.reduce((acc, p) => acc + p.sanctionedAmount, 0).toFixed(2),
      ),
      totalReleasedLakhs: Number(
        projectDTOs.reduce((acc, p) => acc + p.releasedAmount, 0).toFixed(2),
      ),
      totalExpenditureLakhs: Number(
        projectDTOs.reduce((acc, p) => acc + p.actualExpenditure, 0).toFixed(2),
      ),
      openAlertsCount: alertDTOs.filter(
        (a) => a.status === 'Open' || a.status === 'Under Review' || a.status === 'Escalated',
      ).length,
      criticalAlertsCount: alertDTOs.filter((a) => a.severity === 'Critical' && a.status !== 'Resolved').length,
      avgRiskScore: scoreCount > 0 ? Math.round(scoreSum / scoreCount) : 0,
      demoRecordCount: projectDTOs.filter((p) => p.isDemo).length,
      verifiedRecordCount: projectDTOs.filter((p) => !p.isDemo).length,
      riskDistribution: [
        { category: 'Low', count: riskCounts.Low },
        { category: 'Medium', count: riskCounts.Medium },
        { category: 'High', count: riskCounts.High },
        { category: 'Critical', count: riskCounts.Critical },
      ],
      monthlyTrends,
      categoryBreakdown,
    };

    return {
      overview,
      districts: districtDTOs,
      constituencies: constituencyDTOs,
      projects: projectDTOs,
      allocations: allocationDTOs,
      transactions: transactionDTOs,
      documents: documentDTOs,
      alerts: alertDTOs,
      notifications: notificationDTOs,
      duplicates,
      isDemoMode,
    };
  } catch (error) {
    console.error('Database dashboard aggregation failed:', error);
    throw new Error('Failed to load scheme monitoring data. Please try again later.', {
      cause: error,
    });
  }
}

export async function runBatchAnomalyScan(options: {
  suspiciousThreshold: number;
  numTrees?: number;
  actorUserId?: number | null;
  actorEmail: string;
}) {
  const [dbProjects, dbDistricts] = await Promise.all([
    db.select().from(projects),
    db.select().from(districts),
  ]);
  const distMap = new Map(dbDistricts.map((d) => [d.id, d.name]));

  const featureInputs: ProjectFeatureInput[] = dbProjects.map((p) => ({
    id: p.id,
    projectCode: p.projectCode,
    title: p.title,
    category: p.category,
    districtId: p.districtId,
    districtName: distMap.get(p.districtId) ?? 'Unknown',
    estimatedCost: p.estimatedCost,
    sanctionedAmount: p.sanctionedAmount,
    releasedAmount: p.releasedAmount,
    actualExpenditure: p.actualExpenditure,
    plannedDurationDays: p.plannedDurationDays,
    actualDurationDays: p.actualDurationDays,
    status: p.status,
  }));

  const { predictions, duplicates } = analyzeProjects(featureInputs, {
    suspiciousThreshold: options.suspiciousThreshold,
    numTrees: options.numTrees ?? 64,
  });

  let newAlertsCount = 0;
  for (const pred of predictions) {
    const [saved] = await db
      .insert(aiPredictions)
      .values({
        projectId: pred.projectId,
        modelVersion: pred.modelVersion,
        isolationForestScore: pred.isolationForestScore,
        zScoreMax: pred.zScoreMax,
        duplicateSimilarity: pred.duplicateSimilarity,
        costVariancePct: pred.costVariancePct,
        delayRatio: pred.delayRatio,
        riskScore: pred.riskScore,
        riskCategory: pred.riskCategory,
        classification: pred.classification,
        reasonsJson: JSON.stringify(pred.reasons),
        featureContributionsJson: JSON.stringify(pred.featureContributions),
        isDemo: false,
      })
      .returning();

    if (pred.classification === 'Suspicious') {
      const proj = dbProjects.find((p) => p.id === pred.projectId);
      if (proj) {
        const existing = await db
          .select()
          .from(fraudAlerts)
          .where(eq(fraudAlerts.projectId, proj.id));
        const hasOpen = existing.some(
          (a) => a.status === 'Open' || a.status === 'Under Review' || a.status === 'Escalated',
        );
        if (!hasOpen) {
          const alertType =
            pred.duplicateSimilarity >= 0.58
              ? 'Duplicate Work Record'
              : pred.costVariancePct > 25
                ? 'Cost Overrun Anomaly'
                : 'AI Ensemble Outlier';
          await db.insert(fraudAlerts).values({
            alertCode: `ALT-${Date.now().toString().slice(-6)}-${proj.id}`,
            projectId: proj.id,
            predictionId: saved.id,
            alertType,
            severity: pred.riskCategory,
            title: `${alertType}: ${proj.projectCode}`,
            description: pred.reasons[0] ?? 'Flagged during manual batch scan.',
            status: 'Open',
            isDemo: proj.isDemo,
          });
          newAlertsCount += 1;
        }
      }
    }
  }

  await logAuditEvent({
    actorUserId: options.actorUserId,
    actorEmail: options.actorEmail,
    action: 'BATCH_AI_SCAN_TRIGGERED',
    entityType: 'ai_predictions',
    entityId: 'IF-Ensemble-1.0',
    details: {
      threshold: options.suspiciousThreshold,
      scanned: predictions.length,
      suspicious: predictions.filter((p) => p.classification === 'Suspicious').length,
      duplicates: duplicates.length,
      newAlerts: newAlertsCount,
    },
  });

  return {
    scannedCount: predictions.length,
    suspiciousCount: predictions.filter((p) => p.classification === 'Suspicious').length,
    duplicatePairs: duplicates.length,
    newAlertsCount,
  };
}

export async function fetchAuditLogsList(): Promise<AuditLogDTO[]> {
  try {
    const rows = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(120);
    return rows.map((r) => ({
      id: r.id,
      actorEmail: r.actorEmail,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      details: safeJsonParse<Record<string, unknown>>(r.detailsJson, {}),
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Failed to read audit logs:', error);
    throw new Error('Failed to load audit logs.', { cause: error });
  }
}

export async function fetchUsersAdminList() {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        fullName: users.fullName,
        designation: users.designation,
        roleCode: roles.code,
        roleName: roles.name,
        districtId: users.districtId,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .orderBy(desc(users.createdAt));

    return rows.map((r) => ({
      ...r,
      roleCode: r.roleCode as RoleCode,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Failed to list users:', error);
    throw new Error('Failed to load user directory.', { cause: error });
  }
}
