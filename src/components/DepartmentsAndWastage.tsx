import React, { useMemo, useState } from 'react';
import { Award, Edit2, Info, Plus, Trash2, Upload } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useWorkspace } from '../context/WorkspaceContext';
import { formatINR, formatKwh } from '../lib/energyCalculations';
import type { Department, EquipmentTier, WastageCategory, WastageStatus } from '../lib/types';

export const DepartmentComparisonView: React.FC = () => {
  const { departments, performances, user, saveDepartment, deleteDepartment } = useWorkspace();
  const isAdmin = user?.role === 'admin';

  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [floorArea, setFloorArea] = useState('6000');
  const [occupancy, setOccupancy] = useState('120');
  const [hours, setHours] = useState('10');
  const [tier, setTier] = useState<EquipmentTier>('standard');
  const [baseline, setBaseline] = useState('120');
  const [threshold, setThreshold] = useState('155');
  const [budget, setBudget] = useState('35000');

  const leaderboard = useMemo(
    () => [...performances].sort((a, b) => b.efficiencyScore - a.efficiencyScore),
    [performances]
  );

  const openCreate = () => {
    setEditingDept(null);
    setName('');
    setCode('');
    setFloorArea('6000');
    setOccupancy('120');
    setHours('10');
    setTier('standard');
    setBaseline('120');
    setThreshold('155');
    setBudget('35000');
    setShowModal(true);
  };

  const openEdit = (d: Department) => {
    setEditingDept(d);
    setName(d.name);
    setCode(d.code);
    setFloorArea(String(d.floorAreaSqFt));
    setOccupancy(String(d.occupancy));
    setHours(String(d.operatingHoursPerDay));
    setTier(d.equipmentTier);
    setBaseline(String(d.baselineDailyKwh));
    setThreshold(String(d.thresholdDailyKwh));
    setBudget(String(d.monthlyBudgetInr));
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await saveDepartment(
      {
        name: name.trim(),
        code: code.trim().toUpperCase(),
        floorAreaSqFt: Number(floorArea),
        occupancy: Number(occupancy),
        operatingHoursPerDay: Number(hours),
        equipmentTier: tier,
        baselineDailyKwh: Number(baseline),
        thresholdDailyKwh: Number(threshold),
        monthlyBudgetInr: Number(budget),
      },
      editingDept?.id
    );
    if (ok) {
      setShowModal(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-950">
            Department Performance &amp; Fair Leaderboard
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Ranked by normalized efficiency score (area, occupancy, operating schedule &amp;
            equipment tier)—never raw kWh alone
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add Department
          </button>
        )}
      </div>

      {/* Methodology Note */}
      <div className="bg-slate-100 border border-slate-200 rounded-xl p-4 flex items-start gap-3 text-xs text-slate-700">
        <Info className="w-4 h-4 text-emerald-800 shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <strong>Fair Scoring Methodology:</strong> Each department&apos;s efficiency score
          (0–100) weights baseline adherence (60%), normalized energy intensity per 1,000 sq ft and
          occupant-hour adjusted for equipment tier (25%), and recent consumption improvement trend
          (15%).
        </div>
      </div>

      {/* Comparison Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="font-display text-base font-semibold text-slate-950 mb-4">
          Efficiency Score by Department
        </h3>
        {leaderboard.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">No departments configured yet.</p>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={leaderboard}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="departmentName" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip contentStyle={{ fontSize: '12px', borderRadius: '8px' }} />
                <Bar
                  dataKey="efficiencyScore"
                  name="Efficiency Score (/100)"
                  fill="#059669"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Leaderboard Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="py-2.5 pr-4 font-medium">Rank</th>
              <th className="py-2.5 pr-4 font-medium">Department</th>
              <th className="py-2.5 pr-4 font-medium text-right">Total Usage</th>
              <th className="py-2.5 pr-4 font-medium text-right">Est. Expense</th>
              <th className="py-2.5 pr-4 font-medium text-right">Energy Saved</th>
              <th className="py-2.5 pr-4 font-medium text-right">Trend</th>
              <th className="py-2.5 pr-4 font-medium text-right">Efficiency</th>
              {isAdmin && <th className="py-2.5 font-medium text-right">Manage</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {leaderboard.map((p, idx) => {
              const deptObj = departments.find((d) => d.id === p.departmentId);
              return (
                <tr key={p.departmentId} className="hover:bg-slate-50">
                  <td className="py-3 pr-4 font-mono font-semibold text-slate-800">
                    <span className="inline-flex items-center gap-1">
                      {idx === 0 && <Award className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />}
                      #{idx + 1}
                    </span>
                  </td>
                  <td className="py-3 pr-4">
                    <div className="font-semibold text-slate-900">{p.departmentName}</div>
                    <div className="text-[11px] text-slate-500">{p.efficiencyMethodology}</div>
                  </td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-slate-800">
                    {formatKwh(p.totalKwh)}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-slate-800">
                    {formatINR(p.estimatedExpenseInr)}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums">
                    {p.hasSufficientBaseline ? (
                      <span className={p.energySavedKwh >= 0 ? 'text-emerald-800' : 'text-red-700'}>
                        {p.energySavedKwh.toFixed(1)} kWh ({p.savingPct.toFixed(1)}%)
                      </span>
                    ) : (
                      <span className="text-slate-400">Insufficient baseline</span>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums">
                    <span className={p.trendPct <= 0 ? 'text-emerald-800' : 'text-amber-700'}>
                      {p.trendPct > 0 ? `+${p.trendPct}%` : `${p.trendPct}%`}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-right font-mono font-bold tabular-nums text-blue-700">
                    {p.efficiencyScore.toFixed(1)} / 100
                  </td>
                  {isAdmin && deptObj && (
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        aria-label={`Edit ${deptObj.name}`}
                        onClick={() => openEdit(deptObj)}
                        className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${deptObj.name}`}
                        onClick={() => setConfirmDeleteId(deptObj.id)}
                        className="p-1.5 text-slate-500 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Add/Edit Department Modal */}
      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dept-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
            <h3 id="dept-modal-title" className="font-display text-lg font-bold text-slate-950 mb-4">
              {editingDept ? 'Edit Department' : 'Add Department'}
            </h3>
            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Department Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Code</label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm uppercase"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Floor Area (sq ft)</label>
                <input
                  type="number"
                  min="100"
                  required
                  value={floorArea}
                  onChange={(e) => setFloorArea(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Occupancy (People)</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={occupancy}
                  onChange={(e) => setOccupancy(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Operating Hours/Day</label>
                <input
                  type="number"
                  min="1"
                  max="24"
                  required
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Equipment Tier</label>
                <select
                  value={tier}
                  onChange={(e) => setTier(e.target.value as EquipmentTier)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="standard">Standard Office/Classrooms</option>
                  <option value="hvac_heavy">HVAC Intensive</option>
                  <option value="compute_heavy">Compute / Server Labs</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Baseline Daily (kWh)</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={baseline}
                  onChange={(e) => setBaseline(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Alert Threshold (kWh/day)</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Monthly Budget (₹)</label>
                <input
                  type="number"
                  min="100"
                  required
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-900 rounded-lg cursor-pointer"
                >
                  Save Department
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {confirmDeleteId !== null && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-6">
            <h3 className="font-display text-base font-bold text-slate-950">
              Delete department?
            </h3>
            <p className="text-xs text-slate-600 mt-2">
              This will permanently remove the department and its associated readings. This action
              cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-3.5 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteDepartment(confirmDeleteId);
                  setConfirmDeleteId(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-red-700 text-white rounded-lg cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const WastageReportingView: React.FC = () => {
  const {
    user,
    departments,
    wastageReports,
    submitWastageReport,
    updateWastageStatus,
    notify,
  } = useWorkspace();

  const [deptId, setDeptId] = useState<number>(() => user?.departmentId ?? departments[0]?.id ?? 0);
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState<WastageCategory>('lights');
  const [description, setDescription] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | WastageStatus>('all');
  const [submitting, setSubmitting] = useState(false);

  const canManageStatus = user?.role === 'admin' || user?.role === 'department_head';

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      notify('error', 'Only PNG, JPEG, or WebP images are supported.');
      return;
    }
    if (file.size > 250 * 1024) {
      notify('error', 'Image size must be 250 KB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetDept = user?.role === 'admin' ? deptId || departments[0]?.id : user?.departmentId ?? departments[0]?.id;
    if (!targetDept) {
      notify('error', 'No department selected or assigned.');
      return;
    }
    setSubmitting(true);
    const ok = await submitWastageReport({
      departmentId: targetDept,
      location: location.trim(),
      category,
      description: description.trim(),
      imageDataUrl,
    });
    setSubmitting(false);
    if (ok) {
      setLocation('');
      setDescription('');
      setImageDataUrl(null);
    }
  };

  const filteredReports = wastageReports.filter(
    (w) => statusFilter === 'all' || w.status === statusFilter
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-950">
          Energy Wastage &amp; Equipment Reporting
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Log lights, fans, computers, or AC units running unnecessarily and track resolution
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-950 mb-4">
            Submit Wastage Incident
          </h3>
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div>
              <label htmlFor="waste-dept" className="block font-medium text-slate-700 mb-1">
                Department
              </label>
              <select
                id="waste-dept"
                disabled={user?.role !== 'admin'}
                value={user?.role === 'admin' ? deptId || departments[0]?.id || '' : user?.departmentId ?? ''}
                onChange={(e) => setDeptId(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white disabled:bg-slate-100"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="waste-cat" className="block font-medium text-slate-700 mb-1">
                Issue Category
              </label>
              <select
                id="waste-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as WastageCategory)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              >
                <option value="lights">Lights Left ON</option>
                <option value="fans">Fans Left ON</option>
                <option value="computers">Computers Running Unnecessarily</option>
                <option value="air_conditioning">Air Conditioners in Empty Rooms</option>
                <option value="other">Other Electricity Wastage</option>
              </select>
            </div>

            <div>
              <label htmlFor="waste-loc" className="block font-medium text-slate-700 mb-1">
                Room / Location
              </label>
              <input
                id="waste-loc"
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., Block B, Lab 204"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label htmlFor="waste-desc" className="block font-medium text-slate-700 mb-1">
                Description
              </label>
              <textarea
                id="waste-desc"
                rows={3}
                required
                minLength={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe equipment left running or malfunction observed..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label htmlFor="waste-img" className="block font-medium text-slate-700 mb-1">
                Optional Evidence Photo (PNG/JPEG, max 250 KB)
              </label>
              <label
                htmlFor="waste-img"
                className="inline-flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{imageDataUrl ? 'Image attached (replace)' : 'Attach Photo'}</span>
              </label>
              <input
                id="waste-img"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleImageSelect}
                className="sr-only"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg cursor-pointer"
            >
              {submitting ? 'Submitting...' : 'Submit Report'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="font-display text-base font-semibold text-slate-950">
              Reported Incidents ({filteredReports.length})
            </h3>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'pending', 'in_progress', 'resolved'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                    statusFilter === st ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {st.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          {filteredReports.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              No wastage reports in this status filter.
            </p>
          ) : (
            <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
              {filteredReports.map((w) => (
                <div key={w.id} className="p-4 border border-slate-200 rounded-lg bg-slate-50/70">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-slate-600">
                      <span className="font-semibold text-slate-900">
                        {w.departmentName || `Dept #${w.departmentId}`}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="capitalize">{w.category.replace('_', ' ')}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{w.reportedAt}</span>
                    </div>
                    <span
                      className={`font-semibold capitalize ${
                        w.status === 'resolved'
                          ? 'text-emerald-800'
                          : w.status === 'in_progress'
                          ? 'text-blue-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {w.status.replace('_', ' ')}
                    </span>
                  </div>

                  <p className="text-sm font-medium text-slate-900 mt-1.5">{w.location}</p>
                  <p className="text-xs text-slate-600 mt-1">{w.description}</p>
                  {w.imageDataUrl && (
                    <img
                      src={w.imageDataUrl}
                      alt={`Wastage incident at ${w.location}`}
                      className="mt-2 h-24 rounded-md border border-slate-200 object-cover"
                    />
                  )}
                  {w.adminNotes && (
                    <p className="text-xs text-emerald-800 mt-2">Note: {w.adminNotes}</p>
                  )}

                  {canManageStatus && (
                    <div className="mt-3 pt-2.5 border-t border-slate-200 flex flex-wrap items-center gap-2">
                      {(['pending', 'in_progress', 'resolved'] as WastageStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={w.status === st}
                          onClick={() => void updateWastageStatus(w.id, st)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded border capitalize cursor-pointer ${
                            w.status === st
                              ? 'bg-emerald-900 text-white border-emerald-900'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {st.replace('_', ' ')}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
