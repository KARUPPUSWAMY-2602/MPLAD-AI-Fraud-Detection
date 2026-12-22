import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const permissions = pgTable('permissions', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
});

export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: serial('id').primaryKey(),
    roleId: integer('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: integer('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
  },
  (table) => [uniqueIndex('role_permissions_pair_idx').on(table.roleId, table.permissionId)],
);

export const districts = pgTable('districts', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  state: text('state').notNull(),
  allocatedBudgetLakhs: doublePrecision('allocated_budget_lakhs').notNull().default(500),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const constituencies = pgTable(
  'constituencies',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    districtId: integer('district_id')
      .notNull()
      .references(() => districts.id),
    mpName: text('mp_name').notNull(),
    house: text('house').notNull().default('Lok Sabha'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('constituencies_district_idx').on(table.districtId)],
);

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    fullName: text('full_name').notNull(),
    roleId: integer('role_id')
      .notNull()
      .references(() => roles.id),
    districtId: integer('district_id').references(() => districts.id),
    designation: text('designation').notNull().default('Monitoring Officer'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('users_role_idx').on(table.roleId)],
);

export const projects = pgTable(
  'projects',
  {
    id: serial('id').primaryKey(),
    projectCode: text('project_code').notNull().unique(),
    title: text('title').notNull(),
    category: text('category').notNull(),
    description: text('description').notNull(),
    constituencyId: integer('constituency_id')
      .notNull()
      .references(() => constituencies.id),
    districtId: integer('district_id')
      .notNull()
      .references(() => districts.id),
    location: text('location').notNull(),
    estimatedCost: doublePrecision('estimated_cost').notNull(),
    sanctionedAmount: doublePrecision('sanctioned_amount').notNull(),
    releasedAmount: doublePrecision('released_amount').notNull().default(0),
    actualExpenditure: doublePrecision('actual_expenditure').notNull().default(0),
    plannedDurationDays: integer('planned_duration_days').notNull(),
    actualDurationDays: integer('actual_duration_days').notNull().default(0),
    startDate: text('start_date').notNull(),
    targetEndDate: text('target_end_date').notNull(),
    status: text('status').notNull().default('Ongoing'),
    implementingAgency: text('implementing_agency').notNull().default('District Rural Development Agency'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('projects_district_idx').on(table.districtId),
    index('projects_status_idx').on(table.status),
    index('projects_category_idx').on(table.category),
  ],
);

export const fundAllocations = pgTable(
  'fund_allocations',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    fiscalYear: text('fiscal_year').notNull(),
    trancheNumber: integer('tranche_number').notNull(),
    sanctionedAmount: doublePrecision('sanctioned_amount').notNull(),
    releasedAmount: doublePrecision('released_amount').notNull(),
    releaseDate: text('release_date').notNull(),
    status: text('status').notNull().default('Released'),
    remarks: text('remarks').notNull().default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('fund_allocations_project_idx').on(table.projectId)],
);

export const transactions = pgTable(
  'transactions',
  {
    id: serial('id').primaryKey(),
    txnRef: text('txn_ref').notNull().unique(),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    vendorName: text('vendor_name').notNull(),
    invoiceNumber: text('invoice_number').notNull(),
    amount: doublePrecision('amount').notNull(),
    txnDate: text('txn_date').notNull(),
    paymentMode: text('payment_mode').notNull().default('PFMS / DBT'),
    category: text('category').notNull(),
    status: text('status').notNull().default('Cleared'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('transactions_project_idx').on(table.projectId),
    index('transactions_date_idx').on(table.txnDate),
  ],
);

export const projectDocuments = pgTable(
  'project_documents',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull(),
    docType: text('doc_type').notNull(),
    storagePath: text('storage_path').notNull(),
    sha256Hash: text('sha256_hash').notNull(),
    uploadedByUserId: integer('uploaded_by_user_id').references(() => users.id),
    uploadedByEmail: text('uploaded_by_email').notNull().default('system@mplad-demo'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('project_documents_project_idx').on(table.projectId)],
);

export const aiPredictions = pgTable(
  'ai_predictions',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    transactionId: integer('transaction_id').references(() => transactions.id, {
      onDelete: 'set null',
    }),
    modelVersion: text('model_version').notNull().default('IF-Ensemble-1.0'),
    isolationForestScore: doublePrecision('isolation_forest_score').notNull(),
    zScoreMax: doublePrecision('z_score_max').notNull(),
    duplicateSimilarity: doublePrecision('duplicate_similarity').notNull().default(0),
    costVariancePct: doublePrecision('cost_variance_pct').notNull(),
    delayRatio: doublePrecision('delay_ratio').notNull(),
    riskScore: integer('risk_score').notNull(),
    riskCategory: text('risk_category').notNull(),
    classification: text('classification').notNull(),
    reasonsJson: text('reasons_json').notNull(),
    featureContributionsJson: text('feature_contributions_json').notNull(),
    aiNarrative: text('ai_narrative'),
    isDemo: boolean('is_demo').notNull().default(false),
    evaluatedAt: timestamp('evaluated_at').defaultNow().notNull(),
  },
  (table) => [
    index('ai_predictions_project_idx').on(table.projectId),
    index('ai_predictions_risk_idx').on(table.riskCategory),
  ],
);

export const fraudAlerts = pgTable(
  'fraud_alerts',
  {
    id: serial('id').primaryKey(),
    alertCode: text('alert_code').notNull().unique(),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    predictionId: integer('prediction_id').references(() => aiPredictions.id, {
      onDelete: 'set null',
    }),
    alertType: text('alert_type').notNull(),
    severity: text('severity').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    status: text('status').notNull().default('Open'),
    assignedToUserId: integer('assigned_to_user_id').references(() => users.id),
    resolutionNotes: text('resolution_notes').notNull().default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('fraud_alerts_status_idx').on(table.status),
    index('fraud_alerts_severity_idx').on(table.severity),
  ],
);

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  message: text('message').notNull(),
  category: text('category').notNull(),
  severity: text('severity').notNull().default('Info'),
  isRead: boolean('is_read').notNull().default(false),
  linkSection: text('link_section').notNull().default('alerts'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    detailsJson: text('details_json').notNull(),
    ipAddress: text('ip_address').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_created_idx').on(table.createdAt)],
);
