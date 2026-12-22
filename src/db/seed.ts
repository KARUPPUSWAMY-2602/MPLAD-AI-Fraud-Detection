import { count, eq } from 'drizzle-orm';
import crypto from 'node:crypto';
import { db } from './index.ts';
import {
  aiPredictions,
  auditLogs,
  constituencies,
  districts,
  fraudAlerts,
  fundAllocations,
  notifications,
  permissions,
  projectDocuments,
  projects,
  rolePermissions,
  roles,
  transactions,
  users,
} from './schema.ts';
import { analyzeProjects, type ProjectFeatureInput } from '../lib/anomalyEngine.ts';

const ROLE_DEFS = [
  {
    code: 'SYSTEM_ADMIN',
    name: 'System Administrator',
    description: 'Full administrative control over users, districts, projects, AI scans, and audit logs.',
  },
  {
    code: 'MP_REPRESENTATIVE',
    name: 'MP / Authorized Representative',
    description: 'Recommend and monitor MPLAD constituency works, releases, and progress reports.',
  },
  {
    code: 'DISTRICT_AUTHORITY',
    name: 'District Authority',
    description: 'Sanction works, release tranches, verify completion documents, and monitor vendors.',
  },
  {
    code: 'MONITORING_OFFICER',
    name: 'Project Monitoring Officer',
    description: 'Inspect ongoing works, review AI anomaly flags, and manage field verification evidence.',
  },
  {
    code: 'AUDITOR',
    name: 'Auditor',
    description: 'Independent financial oversight, fraud alert escalation, audit exports, and trail review.',
  },
] as const;

const PERMISSION_DEFS = [
  { code: 'dashboard:read', name: 'View Dashboard', description: 'Access executive overview and analytics' },
  { code: 'projects:read', name: 'View Projects', description: 'Read MPLAD project records' },
  { code: 'projects:write', name: 'Manage Projects', description: 'Create and update MPLAD projects' },
  { code: 'finance:write', name: 'Manage Finances', description: 'Record allocations and transactions' },
  { code: 'documents:upload', name: 'Upload Documents', description: 'Attach verification evidence' },
  { code: 'ai:scan', name: 'Run AI Scans', description: 'Trigger anomaly detection engine' },
  { code: 'alerts:triage', name: 'Triage Alerts', description: 'Review, escalate, or resolve fraud alerts' },
  { code: 'audit:read', name: 'View Audit Trail', description: 'Read immutable system activity logs' },
  { code: 'users:manage', name: 'Manage Users & Roles', description: 'Assign roles and access permissions' },
] as const;

const ROLE_PERM_MAP: Record<string, string[]> = {
  SYSTEM_ADMIN: PERMISSION_DEFS.map((p) => p.code),
  MP_REPRESENTATIVE: ['dashboard:read', 'projects:read', 'projects:write', 'documents:upload'],
  DISTRICT_AUTHORITY: [
    'dashboard:read',
    'projects:read',
    'projects:write',
    'finance:write',
    'documents:upload',
    'ai:scan',
    'alerts:triage',
  ],
  MONITORING_OFFICER: [
    'dashboard:read',
    'projects:read',
    'documents:upload',
    'ai:scan',
    'alerts:triage',
  ],
  AUDITOR: ['dashboard:read', 'projects:read', 'ai:scan', 'alerts:triage', 'audit:read'],
};

const SEED_DISTRICTS = [
  { code: 'TN-CHN', name: 'Chennai', state: 'Tamil Nadu', allocatedBudgetLakhs: 500 },
  { code: 'TN-CBE', name: 'Coimbatore', state: 'Tamil Nadu', allocatedBudgetLakhs: 500 },
  { code: 'TN-MDU', name: 'Madurai', state: 'Tamil Nadu', allocatedBudgetLakhs: 500 },
  { code: 'MH-PUN', name: 'Pune', state: 'Maharashtra', allocatedBudgetLakhs: 500 },
  { code: 'KA-BLR', name: 'Bengaluru Urban', state: 'Karnataka', allocatedBudgetLakhs: 500 },
  { code: 'UP-VNS', name: 'Varanasi', state: 'Uttar Pradesh', allocatedBudgetLakhs: 500 },
  { code: 'RJ-JAI', name: 'Jaipur', state: 'Rajasthan', allocatedBudgetLakhs: 500 },
  { code: 'KL-EKM', name: 'Ernakulam', state: 'Kerala', allocatedBudgetLakhs: 500 },
];

const SEED_CONSTITUENCIES = [
  { code: 'LS-CHN-S', districtCode: 'TN-CHN', name: 'Chennai South', mpName: 'Dr. Kavitha Raman (Demo)', house: 'Lok Sabha' },
  { code: 'LS-CBE-01', districtCode: 'TN-CBE', name: 'Coimbatore', mpName: 'Shri Aravind Natarajan (Demo)', house: 'Lok Sabha' },
  { code: 'LS-MDU-01', districtCode: 'TN-MDU', name: 'Madurai', mpName: 'Smt. Meenakshi Sundaram (Demo)', house: 'Lok Sabha' },
  { code: 'LS-PUN-01', districtCode: 'MH-PUN', name: 'Pune', mpName: 'Shri Vikram Deshmukh (Demo)', house: 'Lok Sabha' },
  { code: 'LS-BLR-C', districtCode: 'KA-BLR', name: 'Bengaluru Central', mpName: 'Smt. Nandini Rao (Demo)', house: 'Lok Sabha' },
  { code: 'LS-VNS-01', districtCode: 'UP-VNS', name: 'Varanasi', mpName: 'Shri Rajeshwar Tiwari (Demo)', house: 'Lok Sabha' },
  { code: 'LS-JAI-01', districtCode: 'RJ-JAI', name: 'Jaipur', mpName: 'Smt. Sunita Rathore (Demo)', house: 'Lok Sabha' },
  { code: 'LS-EKM-01', districtCode: 'KL-EKM', name: 'Ernakulam', mpName: 'Shri Thomas Kurian (Demo)', house: 'Lok Sabha' },
];

// Deterministic realistic fictional demo dataset with genuine anomalies embedded
// so the Isolation Forest, Z-score, duplicate detector, and transaction scanner
// produce mathematically grounded results.
const SEED_PROJECTS = [
  {
    code: 'MPL-2025-101',
    districtCode: 'TN-CHN',
    title: 'Smart Drinking Water ATM Kiosks across Adyar Zone',
    category: 'Drinking Water',
    description: 'Installation of 12 RO-enabled solar drinking water dispensing units at public transit hubs.',
    location: 'Adyar, Ward 172',
    estimatedCost: 42.0,
    sanctionedAmount: 42.0,
    releasedAmount: 40.0,
    actualExpenditure: 39.2,
    plannedDurationDays: 180,
    actualDurationDays: 172,
    startDate: '2025-04-10',
    targetEndDate: '2025-10-07',
    status: 'Completed',
    agency: 'Chennai Metro Water Board',
  },
  {
    code: 'MPL-2025-102',
    districtCode: 'TN-CHN',
    title: 'Government High School Digital Classroom Wing',
    category: 'Education',
    description: 'Construction and smart-board fitout for 6 secondary classrooms.',
    location: 'Velachery, Ward 178',
    estimatedCost: 58.0,
    sanctionedAmount: 60.0,
    releasedAmount: 55.0,
    actualExpenditure: 54.4,
    plannedDurationDays: 210,
    actualDurationDays: 205,
    startDate: '2025-03-18',
    targetEndDate: '2025-10-14',
    status: 'Completed',
    agency: 'Tamil Nadu PWD Building Div.',
  },
  {
    code: 'MPL-2025-103',
    districtCode: 'TN-CBE',
    title: 'Rural Approach Road Concrete Paving Pollachi North',
    category: 'Roads & Bridges',
    description: '2.4 km M30 grade concrete pavement connecting 3 agricultural hamlets.',
    location: 'Pollachi Block, Sector B',
    estimatedCost: 46.0,
    sanctionedAmount: 48.0,
    releasedAmount: 36.0,
    actualExpenditure: 34.8,
    plannedDurationDays: 180,
    actualDurationDays: 160,
    startDate: '2025-06-01',
    targetEndDate: '2025-11-28',
    status: 'Ongoing',
    agency: 'District Rural Development Agency',
  },
  {
    code: 'MPL-2025-104',
    districtCode: 'TN-CBE',
    title: 'Community Health Sub-Centre Extension Block A',
    category: 'Healthcare',
    description: 'Diagnostic laboratory wing, cold-chain pharmacy storage, and waiting hall.',
    location: 'Sulur Town Panchayat',
    estimatedCost: 45.0,
    sanctionedAmount: 48.0,
    releasedAmount: 28.0,
    actualExpenditure: 74.5, // Severe cost overrun & unbacked spend gap
    plannedDurationDays: 180,
    actualDurationDays: 340, // Major schedule overrun
    startDate: '2024-11-12',
    targetEndDate: '2025-05-11',
    status: 'Flagged',
    agency: 'State Health Works Cell',
  },
  {
    code: 'MPL-2025-105',
    districtCode: 'TN-CBE',
    title: 'Community Health Sub-Centre Extension Block A Wing', // Near-duplicate in same district!
    category: 'Healthcare',
    description: 'Expansion of primary health diagnostic wing and cold storage facility at Sulur.',
    location: 'Sulur Block, Ward 4',
    estimatedCost: 44.0,
    sanctionedAmount: 46.0,
    releasedAmount: 23.0,
    actualExpenditure: 22.1,
    plannedDurationDays: 160,
    actualDurationDays: 155,
    startDate: '2025-02-04',
    targetEndDate: '2025-07-14',
    status: 'Flagged',
    agency: 'District Rural Development Agency',
  },
  {
    code: 'MPL-2025-106',
    districtCode: 'TN-MDU',
    title: 'Solar High-Mast Street Lighting Market Corridor',
    category: 'Energy & Lighting',
    description: 'Installation of 28 lithium-ferrophosphate solar high-mast towers.',
    location: 'Mattuthavani Ring Road',
    estimatedCost: 34.0,
    sanctionedAmount: 35.0,
    releasedAmount: 35.0,
    actualExpenditure: 34.1,
    plannedDurationDays: 120,
    actualDurationDays: 118,
    startDate: '2025-05-02',
    targetEndDate: '2025-08-30',
    status: 'Completed',
    agency: 'Madurai Corporation Electrical',
  },
  {
    code: 'MPL-2025-107',
    districtCode: 'TN-MDU',
    title: 'Stormwater Drainage Desilting & RCC Cover Ward 41',
    category: 'Sanitation',
    description: 'Replacement of damaged stormwater channels with precast RCC slabs.',
    location: 'Anna Nagar East, Madurai',
    estimatedCost: 38.0,
    sanctionedAmount: 39.0,
    releasedAmount: 26.0,
    actualExpenditure: 51.8, // Moderate/High overrun & unbacked spend
    plannedDurationDays: 150,
    actualDurationDays: 238,
    startDate: '2025-01-20',
    targetEndDate: '2025-06-19',
    status: 'Delayed',
    agency: 'Municipal Engineering Wing',
  },
  {
    code: 'MPL-2025-108',
    districtCode: 'MH-PUN',
    title: 'Public Library & Competitive Exam Study Centre',
    category: 'Education',
    description: '180-seat reading room with solar backup and digital cataloging terminals.',
    location: 'Kothrud, Sector 3',
    estimatedCost: 52.0,
    sanctionedAmount: 54.0,
    releasedAmount: 48.0,
    actualExpenditure: 46.9,
    plannedDurationDays: 200,
    actualDurationDays: 192,
    startDate: '2025-04-01',
    targetEndDate: '2025-10-18',
    status: 'Completed',
    agency: 'Pune Municipal Works Dept.',
  },
  {
    code: 'MPL-2025-109',
    districtCode: 'MH-PUN',
    title: 'Cold Storage Warehouse for Vegetable Cooperative',
    category: 'Community Infrastructure',
    description: '100 MT modular solar-assisted cold chamber for local farmers.',
    location: 'Shirur Taluka, Cluster 2',
    estimatedCost: 85.0,
    sanctionedAmount: 145.0, // Statistical category outlier
    releasedAmount: 72.0,
    actualExpenditure: 132.0, // Large unbacked gap & cost overrun
    plannedDurationDays: 240,
    actualDurationDays: 390,
    startDate: '2024-09-15',
    targetEndDate: '2025-05-13',
    status: 'Flagged',
    agency: 'District Agro-Infra Trust',
  },
  {
    code: 'MPL-2025-110',
    districtCode: 'KA-BLR',
    title: 'Primary Healthcare Urban Wellness Clinic Upgrade',
    category: 'Healthcare',
    description: 'Renovation of outpatient rooms, maternal ward, and oxygen manifold line.',
    location: 'Indiranagar, Ward 80',
    estimatedCost: 48.0,
    sanctionedAmount: 49.0,
    releasedAmount: 44.0,
    actualExpenditure: 43.2,
    plannedDurationDays: 160,
    actualDurationDays: 166,
    startDate: '2025-03-05',
    targetEndDate: '2025-08-12',
    status: 'Completed',
    agency: 'BBMP Health Engineering',
  },
  {
    code: 'MPL-2025-111',
    districtCode: 'KA-BLR',
    title: 'Check Dam Desilting & Rainwater Recharge Wells',
    category: 'Drinking Water',
    description: 'Construction of 18 recharge shafts across peripheral lake catchment.',
    location: 'Bellandur East Buffer',
    estimatedCost: 36.0,
    sanctionedAmount: 36.0,
    releasedAmount: 30.0,
    actualExpenditure: 29.4,
    plannedDurationDays: 140,
    actualDurationDays: 128,
    startDate: '2025-07-01',
    targetEndDate: '2025-11-18',
    status: 'Ongoing',
    agency: 'Minor Irrigation Board',
  },
  {
    code: 'MPL-2025-112',
    districtCode: 'UP-VNS',
    title: 'Riverfront Pedestrian Pathway & LED Bollards',
    category: 'Roads & Bridges',
    description: 'Interlocking paver walkway with disabled-accessible ramps.',
    location: 'Assi Sector East',
    estimatedCost: 44.0,
    sanctionedAmount: 45.0,
    releasedAmount: 30.0,
    actualExpenditure: 61.5, // High variance & unbacked spend
    plannedDurationDays: 180,
    actualDurationDays: 315,
    startDate: '2024-12-01',
    targetEndDate: '2025-05-30',
    status: 'Flagged',
    agency: 'Varanasi Development Authority',
  },
  {
    code: 'MPL-2025-113',
    districtCode: 'UP-VNS',
    title: 'Rural Solar Water Pump Station Village Cluster C',
    category: 'Drinking Water',
    description: '4 community borewells powered by 10 HP solar photovoltaic arrays.',
    location: 'Pindra Block',
    estimatedCost: 30.0,
    sanctionedAmount: 31.0,
    releasedAmount: 29.0,
    actualExpenditure: 28.1,
    plannedDurationDays: 130,
    actualDurationDays: 126,
    startDate: '2025-05-12',
    targetEndDate: '2025-09-19',
    status: 'Completed',
    agency: 'Jal Nigam Rural Division',
  },
  {
    code: 'MPL-2025-114',
    districtCode: 'RJ-JAI',
    title: 'Community Vocational Skill Training Centre',
    category: 'Community Infrastructure',
    description: 'Workshops for electrical maintenance, solar assembly, and digital literacy.',
    location: 'Sanganer Block',
    estimatedCost: 48.0,
    sanctionedAmount: 50.0,
    releasedAmount: 46.0,
    actualExpenditure: 45.6,
    plannedDurationDays: 190,
    actualDurationDays: 188,
    startDate: '2025-04-14',
    targetEndDate: '2025-10-21',
    status: 'Completed',
    agency: 'Rajasthan PWD Circle II',
  },
  {
    code: 'MPL-2025-115',
    districtCode: 'RJ-JAI',
    title: 'Village Link Culvert & Retaining Wall Construction',
    category: 'Roads & Bridges',
    description: 'Reinforced concrete box culvert across seasonal drain.',
    location: 'Amer Foothills',
    estimatedCost: 39.0,
    sanctionedAmount: 40.0,
    releasedAmount: 28.0,
    actualExpenditure: 31.4,
    plannedDurationDays: 150,
    actualDurationDays: 220, // Delayed
    startDate: '2025-02-18',
    targetEndDate: '2025-07-18',
    status: 'Delayed',
    agency: 'Panchayati Raj Engineering',
  },
  {
    code: 'MPL-2025-116',
    districtCode: 'KL-EKM',
    title: 'Anganwadi Child Nutrition Centres Modernization',
    category: 'Education',
    description: 'Upgrading 8 Anganwadi buildings with kitchens, safe flooring, and toilets.',
    location: 'Aluva Taluka',
    estimatedCost: 36.0,
    sanctionedAmount: 38.0,
    releasedAmount: 36.0,
    actualExpenditure: 35.1,
    plannedDurationDays: 150,
    actualDurationDays: 145,
    startDate: '2025-03-22',
    targetEndDate: '2025-08-19',
    status: 'Completed',
    agency: 'Ernakulam District Panchayat',
  },
  {
    code: 'MPL-2025-117',
    districtCode: 'KL-EKM',
    title: 'Flood-Resilient Solar Microgrid Shelter Unit',
    category: 'Energy & Lighting',
    description: 'Elevated solar battery bank and backup lighting for cyclone shelter.',
    location: 'Kochi West Coast',
    estimatedCost: 42.0,
    sanctionedAmount: 44.0,
    releasedAmount: 38.0,
    actualExpenditure: 36.9,
    plannedDurationDays: 165,
    actualDurationDays: 140,
    startDate: '2025-06-15',
    targetEndDate: '2025-11-27',
    status: 'Ongoing',
    agency: 'Kerala State Energy Agency',
  },
  {
    code: 'MPL-2025-118',
    districtCode: 'TN-CHN',
    title: 'Community Sanitary Complex & Bio-Digester Unit',
    category: 'Sanitation',
    description: 'Automated public washroom complex with zero-discharge bio-digester.',
    location: 'Guindy Industrial Belt',
    estimatedCost: 28.0,
    sanctionedAmount: 29.0,
    releasedAmount: 22.0,
    actualExpenditure: 20.5,
    plannedDurationDays: 120,
    actualDurationDays: 105,
    startDate: '2025-07-10',
    targetEndDate: '2025-11-07',
    status: 'Ongoing',
    agency: 'Greater Chennai Corporation',
  },
];

let seedPromise: Promise<void> | null = null;

export async function ensureSeedData(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = runSeed().catch((err) => {
    seedPromise = null;
    throw err;
  });
  return seedPromise;
}

async function runSeed(): Promise<void> {
  // Always ensure roles & permissions exist
  for (const role of ROLE_DEFS) {
    await db
      .insert(roles)
      .values(role)
      .onConflictDoNothing({ target: roles.code });
  }
  for (const perm of PERMISSION_DEFS) {
    await db
      .insert(permissions)
      .values(perm)
      .onConflictDoNothing({ target: permissions.code });
  }

  const allRoles = await db.select().from(roles);
  const allPerms = await db.select().from(permissions);
  const permByCode = new Map(allPerms.map((p) => [p.code, p.id]));

  for (const r of allRoles) {
    const allowedCodes = ROLE_PERM_MAP[r.code] ?? [];
    for (const code of allowedCodes) {
      const pid = permByCode.get(code);
      if (pid) {
        await db
          .insert(rolePermissions)
          .values({ roleId: r.id, permissionId: pid })
          .onConflictDoNothing();
      }
    }
  }

  // Skip demo dataset insertion if projects already exist
  const [{ value: existingProjectCount }] = await db.select({ value: count() }).from(projects);
  if (existingProjectCount > 0) {
    return;
  }

  // Seed districts
  for (const d of SEED_DISTRICTS) {
    await db.insert(districts).values(d).onConflictDoNothing({ target: districts.code });
  }
  const dbDistricts = await db.select().from(districts);
  const districtByCode = new Map(dbDistricts.map((d) => [d.code, d]));

  // Seed constituencies
  for (const c of SEED_CONSTITUENCIES) {
    const dist = districtByCode.get(c.districtCode);
    if (!dist) continue;
    await db
      .insert(constituencies)
      .values({
        code: c.code,
        name: c.name,
        districtId: dist.id,
        mpName: c.mpName,
        house: c.house,
      })
      .onConflictDoNothing({ target: constituencies.code });
  }
  const dbConstituencies = await db.select().from(constituencies);
  const constituencyByDistrictId = new Map(dbConstituencies.map((c) => [c.districtId, c]));

  // Seed demo projects
  for (const p of SEED_PROJECTS) {
    const dist = districtByCode.get(p.districtCode);
    if (!dist) continue;
    const cons = constituencyByDistrictId.get(dist.id);
    if (!cons) continue;

    await db
      .insert(projects)
      .values({
        projectCode: p.code,
        title: p.title,
        category: p.category,
        description: p.description,
        constituencyId: cons.id,
        districtId: dist.id,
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
        implementingAgency: p.agency,
        isDemo: true,
      })
      .onConflictDoNothing({ target: projects.projectCode });
  }

  const dbProjects = await db.select().from(projects);
  const projectByCode = new Map(dbProjects.map((p) => [p.projectCode, p]));

  // Seed fund allocations (2 tranches per project)
  const allocationRows = [];
  for (const p of dbProjects) {
    const tranche1 = Number((p.releasedAmount * 0.6).toFixed(2));
    const tranche2 = Number((p.releasedAmount - tranche1).toFixed(2));
    allocationRows.push({
      projectId: p.id,
      fiscalYear: '2025-26',
      trancheNumber: 1,
      sanctionedAmount: p.sanctionedAmount,
      releasedAmount: tranche1,
      releaseDate: p.startDate,
      status: 'Released',
      remarks: 'First installment released after administrative sanction',
      isDemo: true,
    });
    if (tranche2 > 0) {
      const releaseMonth = p.status === 'Ongoing' ? '2025-09-18' : '2025-07-24';
      allocationRows.push({
        projectId: p.id,
        fiscalYear: '2025-26',
        trancheNumber: 2,
        sanctionedAmount: p.sanctionedAmount,
        releasedAmount: tranche2,
        releaseDate: releaseMonth,
        status: 'Released',
        remarks: 'Second installment against utilization certificate',
        isDemo: true,
      });
    }
  }
  await db.insert(fundAllocations).values(allocationRows);

  // Seed realistic vendor transactions including duplicate invoices & split billing
  const txnSeed = [
    { ref: 'TXN-2025-001', code: 'MPL-2025-101', vendor: 'AquaPure Systems Pvt Ltd', inv: 'INV-AP-201', amt: 22.4, date: '2025-06-15', mode: 'PFMS / DBT', cat: 'Equipment', status: 'Cleared' },
    { ref: 'TXN-2025-002', code: 'MPL-2025-101', vendor: 'AquaPure Systems Pvt Ltd', inv: 'INV-AP-248', amt: 16.8, date: '2025-09-02', mode: 'PFMS / DBT', cat: 'Installation', status: 'Cleared' },
    { ref: 'TXN-2025-003', code: 'MPL-2025-102', vendor: 'Apex SmartEdu Infra', inv: 'INV-AS-114', amt: 31.2, date: '2025-05-21', mode: 'PFMS / DBT', cat: 'Civil Works', status: 'Cleared' },
    { ref: 'TXN-2025-004', code: 'MPL-2025-102', vendor: 'Apex SmartEdu Infra', inv: 'INV-AS-188', amt: 23.2, date: '2025-08-29', mode: 'PFMS / DBT', cat: 'IT Hardware', status: 'Cleared' },
    { ref: 'TXN-2025-005', code: 'MPL-2025-103', vendor: 'Kovai Concrete Works', inv: 'INV-KC-305', amt: 19.6, date: '2025-07-11', mode: 'PFMS / DBT', cat: 'Materials', status: 'Cleared' },
    { ref: 'TXN-2025-006', code: 'MPL-2025-103', vendor: 'Kovai Concrete Works', inv: 'INV-KC-341', amt: 15.2, date: '2025-09-20', mode: 'PFMS / DBT', cat: 'Labor & Paving', status: 'Cleared' },
    // Split billing & round figure anomaly on MPL-2025-104
    { ref: 'TXN-2025-007', code: 'MPL-2025-104', vendor: 'Southern MedBuild Corp', inv: 'INV-SM-901', amt: 24.5, date: '2025-04-02', mode: 'RTGS', cat: 'Civil Works', status: 'Flagged' },
    { ref: 'TXN-2025-008', code: 'MPL-2025-104', vendor: 'Southern MedBuild Corp', inv: 'INV-SM-902', amt: 24.0, date: '2025-04-05', mode: 'RTGS', cat: 'Civil Works', status: 'Flagged' },
    { ref: 'TXN-2025-009', code: 'MPL-2025-104', vendor: 'Southern MedBuild Corp', inv: 'INV-SM-903', amt: 26.0, date: '2025-04-08', mode: 'Cheque', cat: 'Lab Equipment', status: 'Under Review' },
    // Duplicate invoice number across MPL-2025-105 & MPL-2025-104 style
    { ref: 'TXN-2025-010', code: 'MPL-2025-105', vendor: 'Kongu Medical Contractors', inv: 'INV-KC-880', amt: 14.1, date: '2025-05-14', mode: 'PFMS / DBT', cat: 'Civil Works', status: 'Under Review' },
    { ref: 'TXN-2025-011', code: 'MPL-2025-107', vendor: 'Pandya Civil Works', inv: 'INV-KC-880', amt: 25.0, date: '2025-06-03', mode: 'NEFT', cat: 'Drainage', status: 'Flagged' },
    { ref: 'TXN-2025-012', code: 'MPL-2025-107', vendor: 'Pandya Civil Works', inv: 'INV-PC-409', amt: 26.8, date: '2025-08-19', mode: 'NEFT', cat: 'RCC Slabs', status: 'Cleared' },
    // Outlier high-value transaction on MPL-2025-109
    { ref: 'TXN-2025-013', code: 'MPL-2025-109', vendor: 'Deccan ColdChain Ventures', inv: 'INV-DC-711', amt: 62.0, date: '2025-03-10', mode: 'RTGS', cat: 'Insulation & Cooling', status: 'Flagged' },
    { ref: 'TXN-2025-014', code: 'MPL-2025-109', vendor: 'Deccan ColdChain Ventures', inv: 'INV-DC-745', amt: 70.0, date: '2025-06-14', mode: 'RTGS', cat: 'Machinery', status: 'Flagged' },
    { ref: 'TXN-2025-015', code: 'MPL-2025-112', vendor: 'Kashi Stone & Paving', inv: 'INV-KS-512', amt: 30.0, date: '2025-04-28', mode: 'Cheque', cat: 'Stone Masonry', status: 'Flagged' },
    { ref: 'TXN-2025-016', code: 'MPL-2025-112', vendor: 'Kashi Stone & Paving', inv: 'INV-KS-518', amt: 31.5, date: '2025-05-02', mode: 'NEFT', cat: 'Electrical & Paving', status: 'Under Review' },
    { ref: 'TXN-2025-017', code: 'MPL-2025-106', vendor: 'SunGrid Renewables', inv: 'INV-SG-102', amt: 34.1, date: '2025-07-19', mode: 'PFMS / DBT', cat: 'Solar Towers', status: 'Cleared' },
    { ref: 'TXN-2025-018', code: 'MPL-2025-108', vendor: 'Sahyadri Builders', inv: 'INV-SB-204', amt: 27.5, date: '2025-06-22', mode: 'PFMS / DBT', cat: 'Civil Works', status: 'Cleared' },
    { ref: 'TXN-2025-019', code: 'MPL-2025-110', vendor: 'MetroMed Infra LLP', inv: 'INV-MM-115', amt: 23.4, date: '2025-05-30', mode: 'PFMS / DBT', cat: 'Medical Gas Line', status: 'Cleared' },
    { ref: 'TXN-2025-020', code: 'MPL-2025-114', vendor: 'Aravalli Infra Co', inv: 'INV-AI-601', amt: 24.8, date: '2025-08-05', mode: 'PFMS / DBT', cat: 'Civil Works', status: 'Cleared' },
    { ref: 'TXN-2025-021', code: 'MPL-2025-116', vendor: 'Malabar Civic Works', inv: 'INV-MC-091', amt: 21.6, date: '2025-06-11', mode: 'PFMS / DBT', cat: 'Renovation', status: 'Cleared' },
  ];

  for (const t of txnSeed) {
    const proj = projectByCode.get(t.code);
    if (!proj) continue;
    await db
      .insert(transactions)
      .values({
        txnRef: t.ref,
        projectId: proj.id,
        vendorName: t.vendor,
        invoiceNumber: t.inv,
        amount: t.amt,
        txnDate: t.date,
        paymentMode: t.mode,
        category: t.cat,
        status: t.status,
        isDemo: true,
      })
      .onConflictDoNothing({ target: transactions.txnRef });
  }

  // Seed metadata for sample verification documents
  const docSeed = [
    { code: 'MPL-2025-101', name: 'Adyar_Water_ATM_Completion_Cert.pdf', mime: 'application/pdf', size: 428120, type: 'Utilization Certificate' },
    { code: 'MPL-2025-104', name: 'Sulur_Health_Block_Invoice_Batch_Apr.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 194560, type: 'Vendor Invoice Ledger' },
    { code: 'MPL-2025-105', name: 'Sulur_Ward4_Sanction_Order.pdf', mime: 'application/pdf', size: 312890, type: 'Sanction Order' },
    { code: 'MPL-2025-109', name: 'Shirur_ColdStorage_Site_Audit.pdf', mime: 'application/pdf', size: 842100, type: 'Field Inspection Report' },
    { code: 'MPL-2025-112', name: 'Assi_Pathway_Measurement_Book.pdf', mime: 'application/pdf', size: 519230, type: 'Measurement Book' },
  ];
  for (const d of docSeed) {
    const proj = projectByCode.get(d.code);
    if (!proj) continue;
    const hash = crypto.createHash('sha256').update(`${d.code}:${d.name}`).digest('hex');
    await db.insert(projectDocuments).values({
      projectId: proj.id,
      fileName: d.name,
      mimeType: d.mime,
      fileSizeBytes: d.size,
      docType: d.type,
      storagePath: `demo/${d.name}`,
      sha256Hash: hash,
      uploadedByEmail: 'audit-seed@mplad-demo',
      isDemo: true,
    });
  }

  // Run the REAL Isolation Forest + Statistical Anomaly Detection Engine on the seeded dataset!
  const featureInputs: ProjectFeatureInput[] = dbProjects.map((p) => {
    const dist = dbDistricts.find((d) => d.id === p.districtId);
    return {
      id: p.id,
      projectCode: p.projectCode,
      title: p.title,
      category: p.category,
      districtId: p.districtId,
      districtName: dist?.name ?? 'Unknown',
      estimatedCost: p.estimatedCost,
      sanctionedAmount: p.sanctionedAmount,
      releasedAmount: p.releasedAmount,
      actualExpenditure: p.actualExpenditure,
      plannedDurationDays: p.plannedDurationDays,
      actualDurationDays: p.actualDurationDays,
      status: p.status,
    };
  });

  const { predictions } = analyzeProjects(featureInputs, { suspiciousThreshold: 50 });

  let alertIdx = 1;
  for (const pred of predictions) {
    const [savedPred] = await db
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
        isDemo: true,
      })
      .returning();

    if (pred.riskCategory === 'Critical' || pred.riskCategory === 'High' || pred.duplicateSimilarity >= 0.58) {
      const proj = dbProjects.find((p) => p.id === pred.projectId);
      if (!proj) continue;
      const alertType =
        pred.duplicateSimilarity >= 0.58
          ? 'Duplicate Work Record'
          : pred.costVariancePct > 25
            ? 'Cost Overrun Anomaly'
            : pred.delayRatio > 1.4
              ? 'Severe Schedule Delay'
              : 'Multivariate Outlier';

      await db
        .insert(fraudAlerts)
        .values({
          alertCode: `ALT-2025-${String(alertIdx++).padStart(3, '0')}`,
          projectId: proj.id,
          predictionId: savedPred.id,
          alertType,
          severity: pred.riskCategory,
          title: `${alertType}: ${proj.projectCode}`,
          description: pred.reasons[0] ?? 'Elevated anomaly score identified by ensemble engine.',
          status: pred.riskCategory === 'Critical' ? 'Escalated' : 'Open',
          isDemo: true,
        })
        .onConflictDoNothing({ target: fraudAlerts.alertCode });
    }
  }

  // Seed initial notifications and audit logs
  await db.insert(notifications).values([
    {
      title: 'Critical Anomaly Detected',
      message: 'MPL-2025-104 and MPL-2025-109 exceeded the 75-point risk threshold during the latest Isolation Forest batch scan.',
      category: 'Fraud Detection',
      severity: 'Critical',
      isRead: false,
      linkSection: 'ai-engine',
    },
    {
      title: 'Possible Duplicate Sanction Flagged',
      message: 'Two healthcare block works in Coimbatore share high title overlap and warrant district verification.',
      category: 'Duplicate Detection',
      severity: 'High',
      isRead: false,
      linkSection: 'alerts',
    },
    {
      title: 'Duplicate Vendor Invoice Detected',
      message: 'Invoice INV-KC-880 appears across two separate MPLAD projects (MPL-2025-105 and MPL-2025-107).',
      category: 'Financial Audit',
      severity: 'High',
      isRead: false,
      linkSection: 'financials',
    },
  ]);

  await db.insert(auditLogs).values([
    {
      actorEmail: 'system@mplad-ai',
      action: 'BATCH_AI_SCAN_COMPLETED',
      entityType: 'ai_predictions',
      entityId: 'IF-Ensemble-1.0',
      detailsJson: JSON.stringify({
        projectsScanned: predictions.length,
        suspiciousCount: predictions.filter((p) => p.classification === 'Suspicious').length,
        note: 'Initial deterministic demo dataset evaluation',
      }),
    },
    {
      actorEmail: 'system@mplad-ai',
      action: 'DEMO_DATASET_INITIALIZED',
      entityType: 'projects',
      entityId: 'seed-v1',
      detailsJson: JSON.stringify({
        districts: SEED_DISTRICTS.length,
        projects: SEED_PROJECTS.length,
        isDemo: true,
      }),
    },
  ]);
}

export async function getDefaultRoleId(email: string): Promise<number> {
  const allRoles = await db.select().from(roles);
  const adminRole = allRoles.find((r) => r.code === 'SYSTEM_ADMIN');
  const officerRole = allRoles.find((r) => r.code === 'MONITORING_OFFICER');
  const [{ value: userCount }] = await db.select({ value: count() }).from(users);

  // First designated owner or very first registered user becomes SYSTEM_ADMIN
  if (email.toLowerCase() === 'karuppuswamy2007@gmail.com' || userCount === 0) {
    return adminRole?.id ?? officerRole?.id ?? allRoles[0].id;
  }
  return officerRole?.id ?? allRoles[0].id;
}
