import React, { useEffect, useState } from 'react';
import { Plus, Shield, Target } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { addDaysIso, todayIsoDate } from '../lib/dateUtils';
import { formatINR, formatKwh } from '../lib/energyCalculations';
import type { UserRole } from '../lib/types';

export const UserManagementView: React.FC = () => {
  const { users, departments, auditLogs, isDemoMode, createUserByAdmin, updateUserByAdmin } =
    useWorkspace();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('staff');
  const [departmentId, setDepartmentId] = useState<number | ''>(departments[0]?.id ?? '');
  const [creating, setCreating] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    const ok = await createUserByAdmin({
      fullName: fullName.trim(),
      email: email.trim(),
      password,
      role,
      departmentId: departmentId === '' ? null : Number(departmentId),
    });
    setCreating(false);
    if (ok) {
      setFullName('');
      setEmail('');
      setPassword('');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-950">
          User &amp; Role Management
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Manage organization accounts, assign department scopes, and review security audit logs
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Invite/Create User */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-950 mb-4">
            Provision Organization User
          </h3>
          <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
            <div>
              <label htmlFor="um-name" className="block font-medium text-slate-700 mb-1">
                Full Name
              </label>
              <input
                id="um-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label htmlFor="um-email" className="block font-medium text-slate-700 mb-1">
                Email Address
              </label>
              <input
                id="um-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label htmlFor="um-pw" className="block font-medium text-slate-700 mb-1">
                Initial Password (8+ chars, mixed case, number, symbol)
              </label>
              <input
                id="um-pw"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label htmlFor="um-role" className="block font-medium text-slate-700 mb-1">
                Assigned Role
              </label>
              <select
                id="um-role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              >
                <option value="staff">Staff</option>
                <option value="department_head">Department Head</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div>
              <label htmlFor="um-dept" className="block font-medium text-slate-700 mb-1">
                Assigned Department
              </label>
              <select
                id="um-dept"
                value={departmentId}
                onChange={(e) =>
                  setDepartmentId(e.target.value === '' ? '' : Number(e.target.value))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              >
                <option value="">Organization-wide (Admin)</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={creating || isDemoMode}
              className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {isDemoMode
                ? 'Disabled in Demo Mode'
                : creating
                ? 'Provisioning...'
                : 'Create User Account'}
            </button>
          </form>
        </div>

        {/* Users Directory */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 overflow-x-auto">
          <h3 className="font-display text-base font-semibold text-slate-950 mb-4">
            Organization Directory ({users.length})
          </h3>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-4 font-medium">User</th>
                <th className="py-2.5 pr-4 font-medium">Role</th>
                <th className="py-2.5 pr-4 font-medium">Department</th>
                <th className="py-2.5 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 pr-4">
                    <div className="font-semibold text-slate-900">{u.fullName}</div>
                    <div className="text-slate-500">{u.email}</div>
                  </td>
                  <td className="py-3 pr-4">
                    <select
                      aria-label={`Role for ${u.fullName}`}
                      disabled={isDemoMode}
                      value={u.role}
                      onChange={(e) =>
                        void updateUserByAdmin(u.id, { role: e.target.value as UserRole })
                      }
                      className="px-2 py-1 border border-slate-300 rounded bg-white disabled:bg-slate-100"
                    >
                      <option value="admin">Admin</option>
                      <option value="department_head">Department Head</option>
                      <option value="staff">Staff</option>
                    </select>
                  </td>
                  <td className="py-3 pr-4">
                    <select
                      aria-label={`Department for ${u.fullName}`}
                      disabled={isDemoMode}
                      value={u.departmentId ?? ''}
                      onChange={(e) =>
                        void updateUserByAdmin(u.id, {
                          departmentId: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className="px-2 py-1 border border-slate-300 rounded bg-white disabled:bg-slate-100"
                    >
                      <option value="">All / Unassigned</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      disabled={isDemoMode}
                      onClick={() => void updateUserByAdmin(u.id, { isActive: !u.isActive })}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer disabled:opacity-60 ${
                        u.isActive
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-red-50 text-red-700 border border-red-200'
                      }`}
                    >
                      {u.isActive ? 'Active' : 'Disabled'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Logs */}
      {!isDemoMode && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <Shield className="w-4 h-4 text-emerald-800" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-slate-950">
              Security &amp; Activity Audit Trail
            </h3>
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500">No audit events logged yet.</p>
          ) : (
            <div className="overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-4 font-medium">Timestamp</th>
                    <th className="py-2 pr-4 font-medium">Actor</th>
                    <th className="py-2 pr-4 font-medium">Action</th>
                    <th className="py-2 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 pr-4 font-mono text-slate-500 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2 pr-4 text-slate-800">{log.actorEmail}</td>
                      <td className="py-2 pr-4 font-mono text-emerald-900">{log.action}</td>
                      <td className="py-2 text-slate-600">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const SettingsView: React.FC = () => {
  const {
    organization,
    rates,
    goals,
    departments,
    updateOrganizationSettings,
    addElectricityRate,
    createEnergyGoal,
  } = useWorkspace();

  const [orgName, setOrgName] = useState(organization?.name ?? '');
  const [orgType, setOrgType] = useState(organization?.orgType ?? '');
  const [spikePct, setSpikePct] = useState(String(organization?.alertSpikeThresholdPct ?? 25));

  const [rateName, setRateName] = useState('Commercial HT Tariff');
  const [rateValue, setRateValue] = useState(String(organization?.defaultRatePerKwh ?? 8.5));
  const [fixedCharge, setFixedCharge] = useState(
    String(organization?.fixedMonthlyChargeInr ?? 0)
  );
  const [effectiveFrom, setEffectiveFrom] = useState(() => todayIsoDate());

  const [goalTitle, setGoalTitle] = useState('');
  const [goalPct, setGoalPct] = useState('15');
  const [goalBaseline, setGoalBaseline] = useState('10000');
  const [goalDept, setGoalDept] = useState<number | ''>('');

  useEffect(() => {
    if (!organization) return;
    setOrgName(organization.name);
    setOrgType(organization.orgType);
    setSpikePct(String(organization.alertSpikeThresholdPct));
    setRateValue(String(organization.defaultRatePerKwh));
    setFixedCharge(String(organization.fixedMonthlyChargeInr));
  }, [organization]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-950">
          Organization Settings &amp; Tariffs
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Configure electricity rates, alert spike thresholds, and organizational saving goals
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* General Settings */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-950 mb-4">
            Organization &amp; Alert Thresholds
          </h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void updateOrganizationSettings({
                name: orgName.trim(),
                orgType: orgType.trim(),
                alertSpikeThresholdPct: Number(spikePct),
              });
            }}
            className="space-y-4 text-xs"
          >
            <div>
              <label className="block font-medium text-slate-700 mb-1">Organization Name</label>
              <input
                type="text"
                required
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Facility Type</label>
              <input
                type="text"
                required
                value={orgType}
                onChange={(e) => setOrgType(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Sudden Consumption Spike Alert Threshold (%)
              </label>
              <input
                type="number"
                min="5"
                max="200"
                required
                value={spikePct}
                onChange={(e) => setSpikePct(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg cursor-pointer"
            >
              Save Settings
            </button>
          </form>
        </div>

        {/* Tariff Configuration */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-950 mb-4">
            Configure Electricity Tariff (₹/kWh)
          </h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void addElectricityRate({
                name: rateName.trim(),
                ratePerKwh: Number(rateValue),
                fixedChargeInr: Number(fixedCharge),
                effectiveFrom,
              });
            }}
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs"
          >
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Tariff Plan Name</label>
              <input
                type="text"
                required
                value={rateName}
                onChange={(e) => setRateName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Unit Rate (₹/kWh)</label>
              <input
                type="number"
                step="0.05"
                min="0.5"
                required
                value={rateValue}
                onChange={(e) => setRateValue(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Monthly Fixed Charge (₹)
              </label>
              <input
                type="number"
                min="0"
                required
                value={fixedCharge}
                onChange={(e) => setFixedCharge(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Effective From</label>
              <input
                type="date"
                required
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg cursor-pointer"
              >
                Activate Tariff Rate
              </button>
            </div>
          </form>

          {rates.length > 0 && (
            <div className="mt-5 pt-4 border-t border-slate-100 text-xs space-y-1.5">
              {rates.slice(0, 3).map((r) => (
                <div key={r.id} className="flex items-center justify-between text-slate-600">
                  <span>
                    {r.name} · {r.effectiveFrom}
                  </span>
                  <span className="font-mono font-semibold text-slate-900">
                    ₹{r.ratePerKwh}/kWh ({r.isActive ? 'Active' : 'Archived'})
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Energy Goals */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center gap-2 mb-4">
          <Target className="w-4 h-4 text-emerald-800" aria-hidden="true" />
          <h3 className="font-display text-base font-semibold text-slate-950">
            Energy Reduction Goals
          </h3>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const today = todayIsoDate();
            const future = addDaysIso(today, 60);
            const ok = await createEnergyGoal({
              title: goalTitle.trim(),
              departmentId: goalDept === '' ? null : Number(goalDept),
              targetReductionPct: Number(goalPct),
              baselineKwh: Number(goalBaseline),
              startDate: today,
              endDate: future,
            });
            if (ok) setGoalTitle('');
          }}
          className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs mb-5"
        >
          <input
            type="text"
            required
            placeholder="Goal title (e.g., Summer AC Trim)"
            value={goalTitle}
            onChange={(e) => setGoalTitle(e.target.value)}
            className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
          <select
            aria-label="Goal department"
            value={goalDept}
            onChange={(e) => setGoalDept(e.target.value === '' ? '' : Number(e.target.value))}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          >
            <option value="">Organization-wide</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="1"
            max="75"
            required
            aria-label="Target reduction percentage"
            value={goalPct}
            onChange={(e) => setGoalPct(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 px-4 py-2 text-xs font-semibold text-white bg-emerald-900 rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Add Goal
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((g) => (
            <div key={g.id} className="p-4 border border-slate-200 rounded-lg bg-slate-50 text-xs">
              <div className="font-semibold text-slate-900">{g.title}</div>
              <div className="text-slate-600 mt-1 font-mono tabular-nums">
                Target: -{g.targetReductionPct}% · Baseline: {formatKwh(g.baselineKwh)} · Est.
                Value: {formatINR((g.baselineKwh * (g.targetReductionPct / 100)) * (organization?.defaultRatePerKwh ?? 8.5))}
              </div>
              <div className="text-slate-500 mt-1">
                {g.startDate} to {g.endDate} · Status: {g.status}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
