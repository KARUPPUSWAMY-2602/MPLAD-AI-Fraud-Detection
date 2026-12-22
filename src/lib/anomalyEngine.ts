import type {
  Classification,
  DuplicateMatch,
  FeatureContribution,
  RiskCategory,
} from '../shared/types.ts';

export interface ProjectFeatureInput {
  id: number;
  projectCode: string;
  title: string;
  category: string;
  districtId: number;
  districtName: string;
  estimatedCost: number; // in INR Lakhs
  sanctionedAmount: number; // in INR Lakhs
  releasedAmount: number; // in INR Lakhs
  actualExpenditure: number; // in INR Lakhs
  plannedDurationDays: number;
  actualDurationDays: number;
  status: string;
}

export interface TransactionInput {
  id: number;
  txnRef: string;
  projectId: number;
  vendorName: string;
  invoiceNumber: string;
  amount: number; // in INR Lakhs
  txnDate: string; // YYYY-MM-DD
  status: string;
}

export interface ProjectAnomalyResult {
  projectId: number;
  modelVersion: string;
  isolationForestScore: number; // 0..1
  zScoreMax: number;
  duplicateSimilarity: number; // 0..1
  costVariancePct: number;
  delayRatio: number;
  riskScore: number; // 0..100 integer
  riskCategory: RiskCategory;
  classification: Classification;
  reasons: string[];
  featureContributions: FeatureContribution[];
}

export interface EngineConfig {
  suspiciousThreshold?: number; // default 50
  numTrees?: number; // default 64
  seed?: number; // default 20260401
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function harmonicNumber(n: number): number {
  if (n <= 1) return 0;
  if (n <= 100) {
    let sum = 0;
    for (let i = 1; i <= n; i++) sum += 1 / i;
    return sum;
  }
  const eulerGamma = 0.5772156649;
  return Math.log(n) + eulerGamma;
}

function expectedPathLength(n: number): number {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  return 2 * harmonicNumber(n - 1) - (2 * (n - 1)) / n;
}

interface ITreeNode {
  isLeaf: boolean;
  size: number;
  splitFeature: number;
  splitValue: number;
  left: ITreeNode | null;
  right: ITreeNode | null;
}

function buildITree(
  samples: number[][],
  depth: number,
  maxDepth: number,
  rng: () => number,
): ITreeNode {
  const numFeatures = samples[0]?.length ?? 0;
  if (depth >= maxDepth || samples.length <= 1 || numFeatures === 0) {
    return { isLeaf: true, size: samples.length, splitFeature: -1, splitValue: 0, left: null, right: null };
  }

  // Pick a random feature that actually varies across samples
  const varyingFeatures: number[] = [];
  for (let f = 0; f < numFeatures; f++) {
    let minVal = samples[0][f];
    let maxVal = samples[0][f];
    for (let i = 1; i < samples.length; i++) {
      const v = samples[i][f];
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
    if (maxVal - minVal > 1e-9) varyingFeatures.push(f);
  }

  if (varyingFeatures.length === 0) {
    return { isLeaf: true, size: samples.length, splitFeature: -1, splitValue: 0, left: null, right: null };
  }

  const featureIdx = varyingFeatures[Math.floor(rng() * varyingFeatures.length)];
  let minVal = samples[0][featureIdx];
  let maxVal = samples[0][featureIdx];
  for (let i = 1; i < samples.length; i++) {
    const v = samples[i][featureIdx];
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
  }

  const splitValue = minVal + rng() * (maxVal - minVal);
  const leftSamples: number[][] = [];
  const rightSamples: number[][] = [];
  for (const row of samples) {
    if (row[featureIdx] < splitValue) {
      leftSamples.push(row);
    } else {
      rightSamples.push(row);
    }
  }

  if (leftSamples.length === 0 || rightSamples.length === 0) {
    return { isLeaf: true, size: samples.length, splitFeature: -1, splitValue: 0, left: null, right: null };
  }

  return {
    isLeaf: false,
    size: samples.length,
    splitFeature: featureIdx,
    splitValue,
    left: buildITree(leftSamples, depth + 1, maxDepth, rng),
    right: buildITree(rightSamples, depth + 1, maxDepth, rng),
  };
}

function pathLength(row: number[], node: ITreeNode, depth: number): number {
  if (node.isLeaf || !node.left || !node.right) {
    return depth + expectedPathLength(node.size);
  }
  if (row[node.splitFeature] < node.splitValue) {
    return pathLength(row, node.left, depth + 1);
  }
  return pathLength(row, node.right, depth + 1);
}

export function computeIsolationForestScores(
  matrix: number[][],
  numTrees = 64,
  seed = 20260401,
): number[] {
  const n = matrix.length;
  if (n === 0) return [];
  if (n === 1) return [0.5];

  const rng = mulberry32(seed);
  const subSampleSize = Math.min(256, n);
  const maxDepth = Math.ceil(Math.log2(Math.max(subSampleSize, 2)));
  const trees: ITreeNode[] = [];

  for (let t = 0; t < numTrees; t++) {
    const sampleIndices: number[] = [];
    if (subSampleSize === n) {
      for (let i = 0; i < n; i++) sampleIndices.push(i);
    } else {
      const pool = Array.from({ length: n }, (_, i) => i);
      for (let i = 0; i < subSampleSize; i++) {
        const pick = i + Math.floor(rng() * (n - i));
        [pool[i], pool[pick]] = [pool[pick], pool[i]];
        sampleIndices.push(pool[i]);
      }
    }
    const subset = sampleIndices.map((idx) => matrix[idx]);
    trees.push(buildITree(subset, 0, maxDepth, rng));
  }

  const cN = expectedPathLength(subSampleSize);
  if (cN <= 0) return matrix.map(() => 0.5);

  return matrix.map((row) => {
    let totalPath = 0;
    for (const tree of trees) {
      totalPath += pathLength(row, tree, 0);
    }
    const avgPath = totalPath / trees.length;
    return Number(Math.min(1, Math.max(0, Math.pow(2, -avgPath / cN))).toFixed(4));
  });
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function stdDev(values: number[], avg: number): number {
  if (values.length < 2) return 0;
  const variance = values.reduce((acc, v) => acc + (v - avg) * (v - avg), 0) / values.length;
  return Math.sqrt(variance);
}

const STOP_WORDS = new Set([
  'of',
  'and',
  'the',
  'for',
  'in',
  'at',
  'to',
  'near',
  'with',
  'under',
  'mplad',
  'scheme',
  'phase',
  'ward',
  'no',
]);

export function tokenizeTitle(title: string): Set<string> {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token));
  return new Set(cleaned);
}

export function computeTitleSimilarity(a: string, b: string): number {
  const setA = tokenizeTitle(a);
  const setB = tokenizeTitle(b);
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  const jaccard = union > 0 ? intersection / union : 0;

  // Bigram overlap for phrase-level similarity
  const normA = a.toLowerCase().replace(/[^a-z0-9]/g, '');
  const normB = b.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (normA.length < 2 || normB.length < 2) return Number(jaccard.toFixed(3));

  const bigramsA = new Set<string>();
  const bigramsB = new Set<string>();
  for (let i = 0; i < normA.length - 1; i++) bigramsA.add(normA.slice(i, i + 2));
  for (let i = 0; i < normB.length - 1; i++) bigramsB.add(normB.slice(i, i + 2));
  let bgInter = 0;
  for (const bg of bigramsA) {
    if (bigramsB.has(bg)) bgInter++;
  }
  const dice = (2 * bgInter) / (bigramsA.size + bigramsB.size);

  return Number((0.65 * jaccard + 0.35 * dice).toFixed(3));
}

export function detectDuplicateProjects(
  projects: ProjectFeatureInput[],
  minSimilarity = 0.58,
): DuplicateMatch[] {
  const matches: DuplicateMatch[] = [];
  for (let i = 0; i < projects.length; i++) {
    for (let j = i + 1; j < projects.length; j++) {
      const a = projects[i];
      const b = projects[j];
      if (a.districtId !== b.districtId) continue;

      const sim = computeTitleSimilarity(a.title, b.title);
      if (sim >= minSimilarity) {
        const sameCategory = a.category === b.category;
        const costDiffPct =
          Math.abs(a.sanctionedAmount - b.sanctionedAmount) /
          Math.max(Math.min(a.sanctionedAmount, b.sanctionedAmount), 1);

        const reasonParts = [`${Math.round(sim * 100)}% title overlap in ${a.districtName}`];
        if (sameCategory) reasonParts.push('same work category');
        if (costDiffPct <= 0.15) reasonParts.push('near-identical sanctioned cost');

        matches.push({
          projectAId: a.id,
          projectACode: a.projectCode,
          projectATitle: a.title,
          projectBId: b.id,
          projectBCode: b.projectCode,
          projectBTitle: b.title,
          districtName: a.districtName,
          similarity: sim,
          reason: reasonParts.join(', '),
        });
      }
    }
  }
  return matches.sort((x, y) => y.similarity - x.similarity);
}

export function categorizeRisk(score: number): RiskCategory {
  if (score >= 75) return 'Critical';
  if (score >= 55) return 'High';
  if (score >= 30) return 'Medium';
  return 'Low';
}

export function analyzeProjects(
  projects: ProjectFeatureInput[],
  config: EngineConfig = {},
): { predictions: ProjectAnomalyResult[]; duplicates: DuplicateMatch[] } {
  const suspiciousThreshold = config.suspiciousThreshold ?? 50;
  const numTrees = config.numTrees ?? 64;
  const seed = config.seed ?? 20260401;

  if (projects.length === 0) {
    return { predictions: [], duplicates: [] };
  }

  const duplicates = detectDuplicateProjects(projects);
  const maxDupByProject = new Map<number, { sim: number; partnerCode: string }>();
  for (const d of duplicates) {
    const prevA = maxDupByProject.get(d.projectAId);
    if (!prevA || d.similarity > prevA.sim) {
      maxDupByProject.set(d.projectAId, { sim: d.similarity, partnerCode: d.projectBCode });
    }
    const prevB = maxDupByProject.get(d.projectBId);
    if (!prevB || d.similarity > prevB.sim) {
      maxDupByProject.set(d.projectBId, { sim: d.similarity, partnerCode: d.projectACode });
    }
  }

  // Group sanctioned amounts by category for peer Z-score analysis
  const categoryCosts = new Map<string, number[]>();
  const rawFeatures = projects.map((p) => {
    const est = Math.max(p.estimatedCost, 0.1);
    const sanc = Math.max(p.sanctionedAmount, 0.1);
    const rel = Math.max(p.releasedAmount, 0);
    const exp = Math.max(p.actualExpenditure, 0);
    const planDays = Math.max(p.plannedDurationDays, 1);

    const costVariancePct = ((exp - est) / est) * 100;
    const sanctionOverrunPct = ((exp - sanc) / sanc) * 100;
    const spendWithoutReleasePct = rel > 0 ? Math.max(0, ((exp - rel) / rel) * 100) : exp > 0 ? 100 : 0;
    const delayRatio = p.actualDurationDays / planDays;
    const utilizationRatio = exp / sanc;
    const logSanction = Math.log1p(sanc);

    const list = categoryCosts.get(p.category) ?? [];
    list.push(sanc);
    categoryCosts.set(p.category, list);

    return {
      costVariancePct,
      sanctionOverrunPct,
      spendWithoutReleasePct,
      delayRatio,
      utilizationRatio,
      logSanction,
    };
  });

  // Compute standardized matrix for Isolation Forest
  const featureMatrix = rawFeatures.map((f) => [
    f.costVariancePct,
    f.sanctionOverrunPct,
    f.spendWithoutReleasePct,
    f.delayRatio,
    f.utilizationRatio,
    f.logSanction,
  ]);

  const numDims = 6;
  const colMeans = Array.from({ length: numDims }, (_, d) =>
    mean(featureMatrix.map((r) => r[d])),
  );
  const colStds = Array.from({ length: numDims }, (_, d) =>
    stdDev(
      featureMatrix.map((r) => r[d]),
      colMeans[d],
    ),
  );
  const standardized = featureMatrix.map((row) =>
    row.map((val, d) => (colStds[d] > 1e-9 ? (val - colMeans[d]) / colStds[d] : 0)),
  );

  const ifScores = computeIsolationForestScores(standardized, numTrees, seed);

  const predictions: ProjectAnomalyResult[] = projects.map((p, idx) => {
    const f = rawFeatures[idx];
    const ifScore = ifScores[idx];
    const dupInfo = maxDupByProject.get(p.id);
    const dupSim = dupInfo?.sim ?? 0;

    // Peer category Z-score for sanctioned amount
    const peerList = categoryCosts.get(p.category) ?? [p.sanctionedAmount];
    const peerAvg = mean(peerList);
    const peerStd = stdDev(peerList, peerAvg);
    const costZScore = peerStd > 1e-6 ? Math.abs(p.sanctionedAmount - peerAvg) / peerStd : 0;

    // Max absolute Z-score across anomaly features
    const zScores = standardized[idx].map((z) => Math.abs(z));
    const maxZ = Number(Math.max(...zScores, costZScore).toFixed(2));

    // Weighted explainable risk scoring (0..100)
    const ifImpact = Math.min(28, Math.max(0, (ifScore - 0.38) * 70));
    const costVarianceImpact = Math.min(24, Math.max(0, (f.costVariancePct - 10) * 0.42));
    const releaseGapImpact = Math.min(20, Math.max(0, f.spendWithoutReleasePct * 0.38));
    const delayImpact = Math.min(14, Math.max(0, (f.delayRatio - 1.15) * 16));
    const zImpact = Math.min(10, Math.max(0, (costZScore - 1.2) * 5.2));
    const dupImpact = dupSim >= 0.58 ? Math.min(18, dupSim * 22) : 0;

    const rawScore =
      ifImpact + costVarianceImpact + releaseGapImpact + delayImpact + zImpact + dupImpact;
    const riskScore = Math.min(100, Math.max(2, Math.round(rawScore)));
    const riskCategory = categorizeRisk(riskScore);
    const classification: Classification =
      riskScore >= suspiciousThreshold ? 'Suspicious' : 'Normal';

    const reasons: string[] = [];
    if (f.costVariancePct > 20) {
      reasons.push(
        `Actual expenditure exceeds estimated cost by ${f.costVariancePct.toFixed(1)}% (threshold: 20%).`,
      );
    }
    if (f.spendWithoutReleasePct > 8) {
      reasons.push(
        `Recorded expenditure exceeds released funds by ₹${(p.actualExpenditure - p.releasedAmount).toFixed(1)}L (${f.spendWithoutReleasePct.toFixed(1)}% unbacked outlay).`,
      );
    }
    if (f.delayRatio > 1.35) {
      reasons.push(
        `Project duration is ${f.delayRatio.toFixed(2)}× planned schedule (${p.actualDurationDays} vs ${p.plannedDurationDays} days).`,
      );
    }
    if (dupSim >= 0.58 && dupInfo) {
      reasons.push(
        `High similarity (${Math.round(dupSim * 100)}%) detected against ${dupInfo.partnerCode} in ${p.districtName} — review for duplicate sanction.`,
      );
    }
    if (costZScore >= 1.8) {
      reasons.push(
        `Sanctioned amount (₹${p.sanctionedAmount.toFixed(1)}L) is ${costZScore.toFixed(2)} standard deviations from ${p.category} peer average (₹${peerAvg.toFixed(1)}L).`,
      );
    }
    if (ifScore >= 0.58) {
      reasons.push(
        `Isolation Forest flagged multivariate outlier profile (anomaly index ${ifScore.toFixed(2)}).`,
      );
    }
    if (reasons.length === 0) {
      reasons.push('Project expenditure, release tranches, and timeline align with peer baselines.');
    }

    const featureContributions: FeatureContribution[] = [
      {
        feature: 'isolation_forest',
        label: 'Isolation Forest Score',
        rawValue: ifScore.toFixed(2),
        impactScore: Number(ifImpact.toFixed(1)),
      },
      {
        feature: 'cost_variance',
        label: 'Cost Variance vs Estimate',
        rawValue: `${f.costVariancePct >= 0 ? '+' : ''}${f.costVariancePct.toFixed(1)}%`,
        impactScore: Number(costVarianceImpact.toFixed(1)),
      },
      {
        feature: 'release_gap',
        label: 'Unbacked Expenditure Gap',
        rawValue: `${f.spendWithoutReleasePct.toFixed(1)}%`,
        impactScore: Number(releaseGapImpact.toFixed(1)),
      },
      {
        feature: 'schedule_delay',
        label: 'Schedule Delay Ratio',
        rawValue: `${f.delayRatio.toFixed(2)}×`,
        impactScore: Number(delayImpact.toFixed(1)),
      },
      {
        feature: 'peer_zscore',
        label: 'Category Cost Z-Score',
        rawValue: `${costZScore.toFixed(2)}σ`,
        impactScore: Number(zImpact.toFixed(1)),
      },
      {
        feature: 'duplicate_match',
        label: 'Duplicate Similarity',
        rawValue: `${Math.round(dupSim * 100)}%`,
        impactScore: Number(dupImpact.toFixed(1)),
      },
    ];

    return {
      projectId: p.id,
      modelVersion: 'IF-Ensemble-1.0',
      isolationForestScore: ifScore,
      zScoreMax: maxZ,
      duplicateSimilarity: dupSim,
      costVariancePct: Number(f.costVariancePct.toFixed(1)),
      delayRatio: Number(f.delayRatio.toFixed(2)),
      riskScore,
      riskCategory,
      classification,
      reasons,
      featureContributions,
    };
  });

  return { predictions, duplicates };
}

export function scanTransactionAnomalies(
  txns: TransactionInput[],
): Map<number, string[]> {
  const flagsById = new Map<number, string[]>();
  const addFlag = (id: number, flag: string) => {
    const arr = flagsById.get(id) ?? [];
    if (!arr.includes(flag)) arr.push(flag);
    flagsById.set(id, arr);
  };

  if (txns.length === 0) return flagsById;

  // 1. Statistical amount outlier (Z-score > 2.2)
  const amounts = txns.map((t) => t.amount);
  const avgAmt = mean(amounts);
  const stdAmt = stdDev(amounts, avgAmt);
  if (stdAmt > 1e-6) {
    for (const t of txns) {
      const z = (t.amount - avgAmt) / stdAmt;
      if (z > 2.2) {
        addFlag(t.id, `Amount outlier (+${z.toFixed(1)}σ above mean)`);
      }
    }
  }

  // 2. Duplicate invoice numbers across records
  const invMap = new Map<string, TransactionInput[]>();
  for (const t of txns) {
    const key = t.invoiceNumber.trim().toLowerCase();
    const arr = invMap.get(key) ?? [];
    arr.push(t);
    invMap.set(key, arr);
  }
  for (const [, group] of invMap) {
    if (group.length > 1) {
      for (const t of group) {
        addFlag(t.id, `Duplicate invoice (${t.invoiceNumber})`);
      }
    }
  }

  // 3. Split-billing pattern: same vendor + project within 7 days, amounts just under ₹25L
  const byProjectVendor = new Map<string, TransactionInput[]>();
  for (const t of txns) {
    const key = `${t.projectId}::${t.vendorName.trim().toLowerCase()}`;
    const arr = byProjectVendor.get(key) ?? [];
    arr.push(t);
    byProjectVendor.set(key, arr);
  }
  for (const [, group] of byProjectVendor) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => a.txnDate.localeCompare(b.txnDate));
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const d1 = Date.parse(sorted[i].txnDate);
        const d2 = Date.parse(sorted[j].txnDate);
        const diffDays = Number.isFinite(d1) && Number.isFinite(d2) ? Math.abs(d2 - d1) / 86400000 : 999;
        if (diffDays <= 7 && sorted[i].amount >= 12 && sorted[j].amount >= 12) {
          addFlag(sorted[i].id, 'Possible split-billing within 7 days');
          addFlag(sorted[j].id, 'Possible split-billing within 7 days');
        }
      }
    }
  }

  // 4. Suspicious exact round high-value payments (>= 20L and exact multiple of 5)
  for (const t of txns) {
    if (t.amount >= 20 && Math.abs(t.amount % 5) < 1e-6) {
      addFlag(t.id, 'Round high-value disbursement');
    }
  }

  return flagsById;
}
