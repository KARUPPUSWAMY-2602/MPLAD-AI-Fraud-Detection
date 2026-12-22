export type RoleCode =
  | 'SYSTEM_ADMIN'
  | 'MP_REPRESENTATIVE'
  | 'DISTRICT_AUTHORITY'
  | 'MONITORING_OFFICER'
  | 'AUDITOR';

export type RiskCategory = 'Low' | 'Medium' | 'High' | 'Critical';
export type Classification = 'Normal' | 'Suspicious';
export type ProjectStatus = 'Sanctioned' | 'Ongoing' | 'Completed' | 'Delayed' | 'Flagged';
export type AlertStatus = 'Open' | 'Under Review' | 'Escalated' | 'Resolved' | 'Dismissed';

export interface RoleDTO {
  id: number;
  code: RoleCode;
  name: string;
  description: string;
}

export interface UserProfileDTO {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  designation: string;
  roleCode: RoleCode;
  roleName: string;
  districtId: number | null;
  districtName: string | null;
  permissions: string[];
  isActive: boolean;
  createdAt: string;
}

export interface DistrictDTO {
  id: number;
  code: string;
  name: string;
  state: string;
  allocatedBudgetLakhs: number;
  projectCount: number;
  completedCount: number;
  ongoingCount: number;
  delayedCount: number;
  flaggedCount: number;
  sanctionedTotal: number;
  releasedTotal: number;
  expenditureTotal: number;
  avgRiskScore: number;
}

export interface ConstituencyDTO {
  id: number;
  code: string;
  name: string;
  districtId: number;
  districtName: string;
  state: string;
  mpName: string;
  house: string;
}

export interface FeatureContribution {
  feature: string;
  label: string;
  rawValue: string;
  impactScore: number;
}

export interface AiPredictionDTO {
  id: number;
  projectId: number;
  modelVersion: string;
  isolationForestScore: number;
  zScoreMax: number;
  duplicateSimilarity: number;
  costVariancePct: number;
  delayRatio: number;
  riskScore: number;
  riskCategory: RiskCategory;
  classification: Classification;
  reasons: string[];
  featureContributions: FeatureContribution[];
  aiNarrative: string | null;
  isDemo: boolean;
  evaluatedAt: string;
}

export interface ProjectDTO {
  id: number;
  projectCode: string;
  title: string;
  category: string;
  description: string;
  constituencyId: number;
  constituencyName: string;
  mpName: string;
  districtId: number;
  districtName: string;
  state: string;
  location: string;
  estimatedCost: number;
  sanctionedAmount: number;
  releasedAmount: number;
  actualExpenditure: number;
  plannedDurationDays: number;
  actualDurationDays: number;
  startDate: string;
  targetEndDate: string;
  status: string;
  implementingAgency: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  latestPrediction: AiPredictionDTO | null;
}

export interface FundAllocationDTO {
  id: number;
  projectId: number;
  projectCode: string;
  projectTitle: string;
  districtName: string;
  fiscalYear: string;
  trancheNumber: number;
  sanctionedAmount: number;
  releasedAmount: number;
  releaseDate: string;
  status: string;
  remarks: string;
  isDemo: boolean;
}

export interface TransactionDTO {
  id: number;
  txnRef: string;
  projectId: number;
  projectCode: string;
  projectTitle: string;
  districtName: string;
  vendorName: string;
  invoiceNumber: string;
  amount: number;
  txnDate: string;
  paymentMode: string;
  category: string;
  status: string;
  isDemo: boolean;
  anomalyFlags: string[];
}

export interface DocumentDTO {
  id: number;
  projectId: number;
  projectCode: string;
  projectTitle: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  docType: string;
  sha256Hash: string;
  uploadedByEmail: string;
  isDemo: boolean;
  createdAt: string;
}

export interface FraudAlertDTO {
  id: number;
  alertCode: string;
  projectId: number;
  projectCode: string;
  projectTitle: string;
  districtName: string;
  predictionId: number | null;
  alertType: string;
  severity: RiskCategory;
  title: string;
  description: string;
  status: AlertStatus;
  resolutionNotes: string;
  riskScore: number | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationDTO {
  id: number;
  title: string;
  message: string;
  category: string;
  severity: string;
  isRead: boolean;
  linkSection: string;
  createdAt: string;
}

export interface AuditLogDTO {
  id: number;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface OverviewStatsDTO {
  totalProjects: number;
  completedProjects: number;
  ongoingProjects: number;
  delayedProjects: number;
  flaggedProjects: number;
  totalAllocatedLakhs: number;
  totalReleasedLakhs: number;
  totalExpenditureLakhs: number;
  openAlertsCount: number;
  criticalAlertsCount: number;
  avgRiskScore: number;
  demoRecordCount: number;
  verifiedRecordCount: number;
  riskDistribution: Array<{ category: RiskCategory; count: number }>;
  monthlyTrends: Array<{
    month: string;
    released: number;
    expenditure: number;
    anomalies: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    count: number;
    expenditure: number;
    avgRisk: number;
  }>;
}

export interface DuplicateMatch {
  projectAId: number;
  projectACode: string;
  projectATitle: string;
  projectBId: number;
  projectBCode: string;
  projectBTitle: string;
  districtName: string;
  similarity: number;
  reason: string;
}

export interface DashboardPayload {
  overview: OverviewStatsDTO;
  districts: DistrictDTO[];
  constituencies: ConstituencyDTO[];
  projects: ProjectDTO[];
  allocations: FundAllocationDTO[];
  transactions: TransactionDTO[];
  documents: DocumentDTO[];
  alerts: FraudAlertDTO[];
  notifications: NotificationDTO[];
  duplicates: DuplicateMatch[];
  isDemoMode: boolean;
}
