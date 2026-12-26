import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Download, Plus, XCircle } from 'lucide-react';
import {
  EvidenceRecord,
  SpacecraftSpec,
  SubsystemCategory,
  VerificationItem,
  VerificationStatus,
} from '../types/spacecraft';

interface VerificationViewProps {
  fleet: SpacecraftSpec[];
  activeVessel: SpacecraftSpec;
  matrix: VerificationItem[];
  evidence: EvidenceRecord[];
  onAddEvidence: (record: Omit<EvidenceRecord, 'id' | 'timestamp'>) => void;
  onUpdateItemStatus: (id: string, status: VerificationStatus) => void;
  onJumpToView: (view: 'viewport' | 'blueprints' | 'import') => void;
}

export const VerificationView: React.FC<VerificationViewProps> = ({
  fleet,
  activeVessel,
  matrix,
  evidence,
  onAddEvidence,
  onUpdateItemStatus,
  onJumpToView,
}) => {
  const [filterVessel, setFilterVessel] = useState<string>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [title, setTitle] = useState('');
  const [subsystem, setSubsystem] = useState<SubsystemCategory | 'CAD Pipeline' | 'Blueprint' | 'Deployment'>('Propulsion');
  const [status, setStatus] = useState<VerificationStatus>('verified');
  const [measuredValue, setMeasuredValue] = useState('');
  const [requiredValue, setRequiredValue] = useState('');
  const [artifactRef, setArtifactRef] = useState('');
  const [notes, setNotes] = useState('');

  const filteredEvidence =
    filterVessel === 'all' ? evidence : evidence.filter((e) => e.vesselId === filterVessel);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddEvidence({
      vesselId: activeVessel.id,
      title: title.trim(),
      subsystem,
      status,
      measuredValue: measuredValue.trim() || 'Measured',
      requiredValue: requiredValue.trim() || 'Nominal',
      author: 'Lead Engineer',
      artifactRef: artifactRef.trim() || `EV-${Date.now().toString().slice(-4)}`,
      notes: notes.trim(),
    });
    setTitle('');
    setMeasuredValue('');
    setRequiredValue('');
    setArtifactRef('');
    setNotes('');
    setShowAddForm(false);
  };

  const exportReport = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      activeVessel: activeVessel.designation,
      matrix,
      evidence,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aegis-yard-verification-report.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusMeta = (st: VerificationStatus) => {
    switch (st) {
      case 'verified':
        return { label: 'Verified', icon: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />, cls: 'text-emerald-400' };
      case 'prepared':
        return { label: 'Prepared', icon: <Clock className="h-3.5 w-3.5 text-sky-400" />, cls: 'text-sky-400' };
      case 'outstanding':
        return { label: 'Outstanding', icon: <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />, cls: 'text-amber-400' };
      case 'blocked':
      case 'failed':
        return { label: st === 'blocked' ? 'Blocked' : 'Failed', icon: <XCircle className="h-3.5 w-3.5 text-rose-400" />, cls: 'text-rose-400' };
    }
  };

  const verifiedCount = matrix.filter((m) => m.status === 'verified').length;

  return (
    <div className="h-full overflow-y-auto bg-[#080C12] px-6 py-6">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <p className="font-mono text-xs text-sky-400">
              Engineering Evidence Ledger · {verifiedCount} of {matrix.length} Platform Gates Verified
            </p>
            <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-100">
              Verification & Readiness Status
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowAddForm((v) => !v)}
              className="flex items-center gap-1.5 bg-sky-500 px-3.5 py-1.5 text-xs font-medium text-slate-950 hover:bg-sky-400 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Log Evidence
            </button>
            <button
              onClick={exportReport}
              className="flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
          </div>
        </div>

        {/* Platform Gate Status Matrix */}
        <section className="overflow-x-auto border border-slate-800 bg-[#0D1420]">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900/60 font-mono text-[10px] text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Engineering Area</th>
                <th className="px-3 py-3 font-medium">Status</th>
                <th className="px-3 py-3 font-medium">Measured</th>
                <th className="px-3 py-3 font-medium">Target</th>
                <th className="px-3 py-3 font-medium">Evidence Ref</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {matrix.map((item) => {
                const sm = statusMeta(item.status);
                return (
                  <tr key={item.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-100">{item.area}</div>
                      <div className="mt-0.5 text-[11px] text-slate-400">{item.summary}</div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {sm.icon}
                        <select
                          aria-label={`Status for ${item.area}`}
                          value={item.status}
                          onChange={(e) =>
                            onUpdateItemStatus(item.id, e.target.value as VerificationStatus)
                          }
                          className={`border border-slate-800 bg-slate-950/80 px-1.5 py-0.5 text-[11px] font-medium focus:border-sky-500 focus:outline-none ${sm.cls}`}
                        >
                          <option value="verified">Verified</option>
                          <option value="prepared">Prepared</option>
                          <option value="outstanding">Outstanding</option>
                          <option value="blocked">Blocked</option>
                          <option value="failed">Failed</option>
                        </select>
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono text-slate-200 tabular-nums whitespace-nowrap">
                      {item.measured ?? '—'}
                    </td>
                    <td className="px-3 py-3 font-mono text-slate-400 tabular-nums whitespace-nowrap">
                      {item.target ?? '—'}
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                      {item.evidenceRef}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {item.id === 'chk-drawing' && (
                        <button
                          onClick={() => onJumpToView('blueprints')}
                          className="border border-sky-500/50 bg-sky-500/10 px-2.5 py-1 text-[11px] text-sky-300 hover:bg-sky-500/20"
                        >
                          Open Blueprints
                        </button>
                      )}
                      {item.id === 'chk-real-import' && (
                        <button
                          onClick={() => onJumpToView('import')}
                          className="border border-sky-500/50 bg-sky-500/10 px-2.5 py-1 text-[11px] text-sky-300 hover:bg-sky-500/20"
                        >
                          Open Importer
                        </button>
                      )}
                      {item.id === 'chk-three' && (
                        <button
                          onClick={() => onJumpToView('viewport')}
                          className="border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                        >
                          Inspect
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* Add Evidence Form */}
        {showAddForm && (
          <form onSubmit={handleSubmit} className="border border-sky-500/40 bg-[#0D1420] p-5 text-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Log Evidence Record for {activeVessel.designation} {activeVessel.name}
              </h2>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Test or verification title"
                required
                className="sm:col-span-2 border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as VerificationStatus)}
                className="border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                <option value="verified">Verified</option>
                <option value="prepared">Prepared</option>
                <option value="outstanding">Outstanding</option>
                <option value="blocked">Blocked</option>
                <option value="failed">Failed</option>
              </select>
              <select
                value={subsystem}
                onChange={(e) => setSubsystem(e.target.value as EvidenceRecord['subsystem'])}
                className="border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                <option value="Propulsion">Propulsion</option>
                <option value="Structure">Structure</option>
                <option value="Thermal">Thermal</option>
                <option value="Power">Power</option>
                <option value="Docking">Docking</option>
                <option value="Cargo">Cargo</option>
                <option value="CAD Pipeline">CAD Pipeline</option>
                <option value="Blueprint">Blueprint</option>
                <option value="Deployment">Deployment</option>
              </select>
              <input
                value={measuredValue}
                onChange={(e) => setMeasuredValue(e.target.value)}
                placeholder="Measured value (e.g. 1800.2 mm)"
                className="border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              <input
                value={requiredValue}
                onChange={(e) => setRequiredValue(e.target.value)}
                placeholder="Required spec (e.g. 1800 ± 0.5 mm)"
                className="border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              <input
                value={artifactRef}
                onChange={(e) => setArtifactRef(e.target.value)}
                placeholder="Artifact / doc ref"
                className="border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Engineering notes or next action"
                className="sm:col-span-2 border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="bg-sky-500 px-4 py-2 font-medium text-slate-950 hover:bg-sky-400"
              >
                Save Evidence
              </button>
            </div>
          </form>
        )}

        {/* Per-Vessel Evidence Log */}
        <section className="border border-slate-800 bg-[#0D1420] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <h2 className="text-sm font-semibold text-slate-100">
              Vessel Engineering Evidence Log ({filteredEvidence.length})
            </h2>
            <select
              value={filterVessel}
              onChange={(e) => setFilterVessel(e.target.value)}
              className="border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="all">All Vessels</option>
              {fleet.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.designation} {v.name}
                </option>
              ))}
            </select>
          </div>
          <div className="divide-y divide-slate-800/80 text-xs">
            {filteredEvidence.length === 0 ? (
              <div className="py-10 text-center text-slate-500">
                No evidence records logged for this vessel yet.{' '}
                <button
                  onClick={() => setFilterVessel('all')}
                  className="text-sky-400 underline hover:text-sky-300"
                >
                  Show all vessels
                </button>
              </div>
            ) : (
            filteredEvidence.map((rec) => {
              const vessel = fleet.find((v) => v.id === rec.vesselId);
              const sm = statusMeta(rec.status);
              return (
                <div key={rec.id} className="grid grid-cols-1 gap-2 py-3.5 sm:grid-cols-12 sm:items-start">
                  <div className="sm:col-span-5">
                    <div className="font-mono text-[10px] text-sky-400">
                      {vessel ? `${vessel.designation} ${vessel.name}` : rec.vesselId} · {rec.subsystem} · {rec.artifactRef}
                    </div>
                    <div className="mt-0.5 font-medium text-slate-100">{rec.title}</div>
                    {rec.notes && <p className="mt-0.5 text-slate-400">{rec.notes}</p>}
                  </div>
                  <div className="sm:col-span-2 font-mono text-slate-200 tabular-nums">
                    <div className="text-[10px] text-slate-500">Measured</div>
                    {rec.measuredValue}
                  </div>
                  <div className="sm:col-span-2 font-mono text-slate-400 tabular-nums">
                    <div className="text-[10px] text-slate-500">Spec</div>
                    {rec.requiredValue}
                  </div>
                  <div className="sm:col-span-3 flex items-center justify-end gap-2">
                    <span className={`inline-flex items-center gap-1 font-medium ${sm.cls}`}>
                      {sm.icon}
                      {sm.label}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">{rec.timestamp}</span>
                  </div>
                </div>
              );
            })
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
