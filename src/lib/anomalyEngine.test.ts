import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeProjects,
  categorizeRisk,
  computeIsolationForestScores,
  computeTitleSimilarity,
  scanTransactionAnomalies,
  type ProjectFeatureInput,
} from './anomalyEngine';

test('categorizeRisk maps scores to accurate risk bands', () => {
  assert.equal(categorizeRisk(10), 'Low');
  assert.equal(categorizeRisk(29), 'Low');
  assert.equal(categorizeRisk(30), 'Medium');
  assert.equal(categorizeRisk(54), 'Medium');
  assert.equal(categorizeRisk(55), 'High');
  assert.equal(categorizeRisk(74), 'High');
  assert.equal(categorizeRisk(75), 'Critical');
  assert.equal(categorizeRisk(99), 'Critical');
});

test('computeIsolationForestScores assigns higher score to extreme outlier', () => {
  const cluster: number[][] = [
    [0, 0, 0, 1.0, 0.8, 3.2],
    [0.1, 0.05, 0, 1.02, 0.82, 3.3],
    [-0.1, -0.02, 0, 0.98, 0.79, 3.1],
    [0.05, 0.01, 0, 1.01, 0.81, 3.25],
    [0.02, -0.03, 0, 0.99, 0.78, 3.15],
    [0.08, 0.02, 0, 1.03, 0.83, 3.28],
    [-0.04, -0.01, 0, 0.97, 0.77, 3.18],
    [6.5, 5.2, 4.8, 4.5, 3.9, 6.2], // clear outlier
  ];
  const scores = computeIsolationForestScores(cluster, 64, 42);
  assert.equal(scores.length, cluster.length);
  const outlierScore = scores[scores.length - 1];
  const normalAvg =
    scores.slice(0, -1).reduce((a, b) => a + b, 0) / (scores.length - 1);
  assert.ok(
    outlierScore > normalAvg + 0.12,
    `expected outlier (${outlierScore}) to exceed normal avg (${normalAvg})`,
  );
});

test('computeTitleSimilarity catches near-duplicate works', () => {
  const sim = computeTitleSimilarity(
    'Construction of Community Health Centre Block A Rampur',
    'Construction of Community Health Centre Block A at Rampur',
  );
  assert.ok(sim >= 0.75, `expected high similarity, got ${sim}`);

  const diff = computeTitleSimilarity(
    'Solar Street Lighting Installation Market Road',
    'Primary School Drinking Water Borewell Facility',
  );
  assert.ok(diff < 0.2, `expected low similarity, got ${diff}`);
});

test('analyzeProjects flags cost overrun, unbacked spend, and duplicates', () => {
  const dataset: ProjectFeatureInput[] = [
    {
      id: 1,
      projectCode: 'MP-001',
      title: 'Rural Concrete Road Paving Sector 4',
      category: 'Roads',
      districtId: 1,
      districtName: 'Varanasi',
      estimatedCost: 40,
      sanctionedAmount: 40,
      releasedAmount: 35,
      actualExpenditure: 34,
      plannedDurationDays: 180,
      actualDurationDays: 175,
      status: 'Completed',
    },
    {
      id: 2,
      projectCode: 'MP-002',
      title: 'Link Road Strengthening Gram Panchayat B',
      category: 'Roads',
      districtId: 1,
      districtName: 'Varanasi',
      estimatedCost: 38,
      sanctionedAmount: 38,
      releasedAmount: 36,
      actualExpenditure: 36,
      plannedDurationDays: 150,
      actualDurationDays: 155,
      status: 'Completed',
    },
    {
      id: 3,
      projectCode: 'MP-003',
      title: 'Community Hall Construction Ward 12 North',
      category: 'Community Infrastructure',
      districtId: 1,
      districtName: 'Varanasi',
      estimatedCost: 30,
      sanctionedAmount: 32,
      releasedAmount: 20,
      actualExpenditure: 58,
      plannedDurationDays: 120,
      actualDurationDays: 290,
      status: 'Flagged',
    },
    {
      id: 4,
      projectCode: 'MP-004',
      title: 'Community Hall Construction Ward 12 North Wing',
      category: 'Community Infrastructure',
      districtId: 1,
      districtName: 'Varanasi',
      estimatedCost: 31,
      sanctionedAmount: 32,
      releasedAmount: 25,
      actualExpenditure: 24,
      plannedDurationDays: 140,
      actualDurationDays: 140,
      status: 'Ongoing',
    },
  ];

  const { predictions, duplicates } = analyzeProjects(dataset, { suspiciousThreshold: 50 });
  assert.equal(predictions.length, 4);
  assert.ok(duplicates.length >= 1, 'should detect duplicate community hall');

  const flaggedPred = predictions.find((p) => p.projectId === 3)!;
  const normalPred = predictions.find((p) => p.projectId === 1)!;
  assert.equal(flaggedPred.classification, 'Suspicious');
  assert.ok(flaggedPred.riskScore >= 60, `expected high score, got ${flaggedPred.riskScore}`);
  assert.ok(flaggedPred.riskScore > normalPred.riskScore);
  assert.ok(flaggedPred.reasons.length >= 2);
});

test('scanTransactionAnomalies flags duplicate invoices and split-billing', () => {
  const flags = scanTransactionAnomalies([
    {
      id: 1,
      txnRef: 'TXN-1',
      projectId: 10,
      vendorName: 'Apex Builders',
      invoiceNumber: 'INV-889',
      amount: 18.5,
      txnDate: '2026-04-02',
      status: 'Cleared',
    },
    {
      id: 2,
      txnRef: 'TXN-2',
      projectId: 10,
      vendorName: 'Apex Builders',
      invoiceNumber: 'INV-889',
      amount: 19.2,
      txnDate: '2026-04-05',
      status: 'Cleared',
    },
    {
      id: 3,
      txnRef: 'TXN-3',
      projectId: 11,
      vendorName: 'Civic Works',
      invoiceNumber: 'INV-100',
      amount: 4.5,
      txnDate: '2026-03-10',
      status: 'Cleared',
    },
  ]);

  assert.ok(flags.get(1)?.some((f) => f.includes('Duplicate invoice')));
  assert.ok(flags.get(1)?.some((f) => f.includes('split-billing')));
  assert.equal(flags.get(3), undefined);
});
