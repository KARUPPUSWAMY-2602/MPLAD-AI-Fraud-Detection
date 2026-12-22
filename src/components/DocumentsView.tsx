import { useRef, useState } from 'react';
import { Download, FileText, Upload } from 'lucide-react';
import type { DocumentDTO, ProjectDTO, UserProfileDTO } from '../shared/types.ts';
import { formatBytes, formatShortDate } from '../lib/formatters.ts';
import { authFetch } from '../lib/firebase.ts';

interface DocumentsViewProps {
  documents: DocumentDTO[];
  projects: ProjectDTO[];
  profile: UserProfileDTO | null;
  onRefresh: () => Promise<void>;
  onRequireSignIn: () => void;
}

export function DocumentsView({
  documents,
  projects,
  profile,
  onRefresh,
  onRequireSignIn,
}: DocumentsViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [projectId, setProjectId] = useState(String(projects[0]?.id ?? ''));
  const [docType, setDocType] = useState('Utilization Certificate');
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const canUpload =
    profile &&
    ['SYSTEM_ADMIN', 'MP_REPRESENTATIVE', 'DISTRICT_AUTHORITY', 'MONITORING_OFFICER'].includes(
      profile.roleCode,
    );

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onRequireSignIn();
      return;
    }
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setMessage({ kind: 'err', text: 'Select a PDF, Excel, CSV, PNG, or JPG file first.' });
      return;
    }
    setUploading(true);
    setMessage(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('projectId', projectId || String(projects[0]?.id ?? ''));
      fd.append('docType', docType);
      const res = await authFetch('/api/documents', { method: 'POST', body: fd });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMessage({ kind: 'err', text: json.error ?? 'Upload failed.' });
      } else {
        setMessage({ kind: 'ok', text: `Uploaded "${file.name}" with SHA-256 integrity hash.` });
        if (fileRef.current) fileRef.current.value = '';
        await onRefresh();
      }
    } catch (err) {
      setMessage({ kind: 'err', text: err instanceof Error ? err.message : 'Upload error.' });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Document Evidence Vault
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Attach and verify sanction orders, vendor invoice ledgers, measurement books, and field inspection evidence with SHA-256 integrity hashes.
        </p>
      </div>

      {/* Upload Form */}
      <form
        onSubmit={(e) => void handleUpload(e)}
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
      >
        <div className="text-sm font-semibold text-slate-900">Upload Verification Document</div>
        {message && (
          <div
            className={`p-3 rounded-md text-sm border ${
              message.kind === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {message.text}
          </div>
        )}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Project</label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              {projects.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.projectCode} — {p.districtName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Document Type</label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option>Utilization Certificate</option>
              <option>Sanction Order</option>
              <option>Vendor Invoice Ledger</option>
              <option>Measurement Book</option>
              <option>Field Inspection Report</option>
              <option>Site Photograph</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              File (PDF, Excel, CSV, PNG, JPG · max 5 MB)
            </label>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg"
              className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-slate-100 file:text-slate-800 file:font-medium hover:file:bg-slate-200"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={uploading}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>{uploading ? 'Uploading...' : canUpload ? 'Upload Evidence' : 'Sign In to Upload'}</span>
          </button>
        </div>
      </form>

      {/* Documents Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">File</th>
                <th className="py-3 px-4">Project</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 text-right">Size</th>
                <th className="py-3 px-4">SHA-256 Digest</th>
                <th className="py-3 px-4">Uploaded</th>
                <th className="py-3 px-4 text-right">Download</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {documents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    No documents uploaded yet.
                  </td>
                </tr>
              ) : (
                documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                        <span className="font-medium text-slate-900 truncate max-w-[230px]">
                          {doc.fileName}
                        </span>
                      </div>
                      {doc.isDemo && (
                        <div className="text-[11px] text-slate-500 ml-6">Demo metadata entry</div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {doc.projectCode}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {doc.docType}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {formatBytes(doc.fileSizeBytes)}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {doc.sha256Hash.slice(0, 14)}…
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {formatShortDate(doc.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <a
                        href={`/api/documents/${doc.id}/download`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Download</span>
                      </a>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
