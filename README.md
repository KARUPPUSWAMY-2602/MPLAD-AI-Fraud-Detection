# MPLAD-AI-Fraud-Detection

AI-powered enterprise web application for monitoring Member of Parliament Local Area Development (MPLAD) Scheme implementation and detecting financial anomalies, cost overruns, duplicate works, schedule delays, and suspicious transactions.

## Architecture Summary

> **Runtime Note**: This deployed AI Studio applet runs natively on **React 19 + Vite + TypeScript + Express (`server.ts`)** backed by **Cloud SQL for PostgreSQL** (Drizzle ORM) and **Firebase Authentication** (Google Sign-In). The Isolation Forest, Z-score, Jaccard/bigram duplicate matcher, and transaction anomaly scanner are implemented directly in deterministic, unit-tested TypeScript (`src/lib/anomalyEngine.ts`) and paired with server-side Gemini (`@google/genai`) explainable audit briefings.

- **Frontend (`src/`)**: React 19, Tailwind CSS v4, Recharts, Lucide Icons, `Plus Jakarta Sans` + `IBM Plex Mono` (`tabular-nums`).
- **Backend (`server.ts`)**: Express REST API with Zod validation, Firebase Admin token verification, role-based access control (5 roles), Multer MIME/size-validated document vault with SHA-256 integrity hashes, and security headers.
- **Database (`src/db/schema.ts`)**: Normalized 14-table PostgreSQL schema (`roles`, `permissions`, `role_permissions`, `users`, `districts`, `constituencies`, `projects`, `fund_allocations`, `transactions`, `project_documents`, `ai_predictions`, `fraud_alerts`, `notifications`, `audit_logs`).
- **AI Anomaly Detection (`src/lib/anomalyEngine.ts`)**:
  - Seeded **Isolation Forest** (`64` iTrees by default, harmonic-number path normalization)
  - Peer-category **Z-Score** cost outlier analysis
  - Cost variance & unbacked expenditure-without-release detection
  - Schedule delay ratio scoring
  - **Duplicate project record** detection via normalized token Jaccard + character bigram Dice similarity
  - **Transaction anomaly scanner** for duplicate invoice numbers, split-billing within 7 days, round high-value payments, and amount outliers

## Demo Dataset Notice

On first API request, `src/db/seed.ts` idempotently seeds **18 fictional demo MPLAD projects** across 8 districts (with intentionally embedded cost overruns, near-duplicate works, split-billing invoices, and duplicate invoice numbers) and runs the real Isolation Forest engine against them. Every seeded record is flagged `isDemo = true` and clearly labeled as demo data in the UI. Records added by signed-in users are flagged `isDemo = false`.

## Role-Based Access Control

1. **System Administrator** (`SYSTEM_ADMIN`): Full control including user role assignments and deletions.
2. **MP / Authorized Representative** (`MP_REPRESENTATIVE`): Register/update works and upload documents.
3. **District Authority** (`DISTRICT_AUTHORITY`): Manage projects, fund releases, vendor transactions, documents, scans, and alert triage.
4. **Project Monitoring Officer** (`MONITORING_OFFICER`): Upload documents, run AI scans, and triage alerts.
5. **Auditor** (`AUDITOR`): Run AI scans, escalate/resolve fraud alerts, and inspect immutable audit logs.

## Running Tests

```bash
npx --yes tsx --test src/lib/anomalyEngine.test.ts src/lib/formatters.test.ts
```

## Scripts

- `npm run dev` — Start Express + Vite dev server on port 3000
- `npm run build` — Build production client bundle to `dist/`
- `npm run start` — Run server (`tsx server.ts`)
- `npm run lint` — TypeScript check (`tsc --noEmit`)
