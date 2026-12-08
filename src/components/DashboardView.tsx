import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Plus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  calculateDepartmentPerformance,
  formatINR,
  formatKwh,
} from '../lib/energyCalculations';
import type { AlertSeverity } from '../lib/types';

const CHART_COLORS = ['#064E3B', '#059669', '#2563EB', '#D97706', '#475569'];

export const DashboardView: React.FC = () => {
  const {
    user,
    organization,
    departments,
    readings,
    alerts,
    recommendations,
    resolveAlert,
    addReading,
    setPage,
    isDemoMode,
  } = useWorkspace();

  const [dateWindow, setDateWindow] = useState<'7' | '30' | '90' | 'all'>('30');
  const [selectedDeptId, setSelectedDeptId] = useState<number | 'all'>('all');
  const [resolvingAlertId, setResolvingAlertId] = useState<number | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');

  // Quick staff reading form state
  const [quickMeterId, setQuickMeterId] = useState('MTR-01');
  const [quickDate, setQuickDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [quickKwh, setQuickKwh] = useState('');
  const [submittingQuick, setSubmittingQuick] = useState(false);

  const isAdmin = user?.role === 'admin';
  const isStaff = user?.role === 'staff';

  const filteredReadings = useMemo(() => {
    let list = readings;
    if (selectedDeptId !== 'all') {
      list = list.filter((r) => r.departmentId === selectedDeptId);
    }
    if (dateWindow !== 'all' && list.length > 0) {
      const sortedDates = Array.from(new Set(list.map((r) => r.readingDate))).sort();
      const latest = sortedDates[sortedDates.length - 1];
      if (latest) {
        const dt = new Date(`${latest}T00:00:00Z`);
        dt.setUTCDate(dt.getUTCDate() - Number(dateWindow) + 1);
        const cutoff = dt.toISOString().slice(0, 10);
        list = list.filter((r) => r.readingDate >= cutoff);
      }
    }
    return list;
  }, [readings, selectedDeptId, dateWindow]);

  const filteredPerformances = useMemo(() => {
    const targetDepts =
      selectedDeptId === 'all'
        ? departments
        : departments.filter((d) => d.id === selectedDeptId);
    return targetDepts.map((d) => calculateDepartmentPerformance(d, filteredReadings));
  }, [departments, filteredReadings, selectedDeptId]);

  const totals = useMemo(() => {
    const totalKwh = filteredReadings.reduce((s, r) => s + r.consumptionKwh, 0);
    const totalCostInr = filteredReadings.reduce((s, r) => s + r.estimatedCostInr, 0);
    const totalSavedKwh = filteredPerformances.reduce((s, p) => s + p.energySavedKwh, 0);
    const avgEfficiency =
      filteredPerformances.length > 0
        ? filteredPerformances.reduce((s, p) => s + p.efficiencyScore, 0) /
          filteredPerformances.length
        : 0;
    const hasBaseline = filteredPerformances.some((p) => p.hasSufficientBaseline);
    return {
      totalKwh,
      totalCostInr,
      totalSavedKwh,
      avgEfficiency,
      hasBaseline,
    };
  }, [filteredReadings, filteredPerformances]);

  const dailySeries = useMemo(() => {
    const byDate = new Map<string, { date: string; kwh: number; cost: number }>();
    for (const r of filteredReadings) {
      const prev = byDate.get(r.readingDate) ?? { date: r.readingDate, kwh: 0, cost: 0 };
      byDate.set(r.readingDate, {
        date: r.readingDate,
        kwh: Number((prev.kwh + r.consumptionKwh).toFixed(1)),
        cost: Number((prev.cost + r.estimatedCostInr).toFixed(0)),
      });
    }
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredReadings]);

  const monthlySeries = useMemo(() => {
    const byMonth = new Map<string, { month: string; kwh: number; cost: number }>();
    for (const r of filteredReadings) {
      const month = r.readingDate.slice(0, 7);
      const prev = byMonth.get(month) ?? { month, kwh: 0, cost: 0 };
      byMonth.set(month, {
        month,
        kwh: Number((prev.kwh + r.consumptionKwh).toFixed(1)),
        cost: Number((prev.cost + r.estimatedCostInr).toFixed(0)),
      });
    }
    return Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month));
  }, [filteredReadings]);

  const deptShareData = useMemo(
    () =>
      filteredPerformances
        .filter((p) => p.totalKwh > 0)
        .map((p) => ({
          name: p.departmentName,
          kwh: p.totalKwh,
          efficiency: p.efficiencyScore,
        })),
    [filteredPerformances]
  );

  const openAlerts = useMemo(
    () =>
      alerts.filter(
        (a) =>
          a.status === 'open' &&
          (selectedDeptId === 'all' || a.departmentId === selectedDeptId)
      ),
    [alerts, selectedDeptId]
  );

  const severityBadge = (sev: AlertSeverity) => {
    if (sev === 'critical') {
      return {
        label: 'Critical',
        cls: 'text-red-700',
        Icon: AlertCircle,
      };
    }
    if (sev === 'warning') {
      return {
        label: 'Warning',
        cls: 'text-amber-700',
        Icon: AlertTriangle,
      };
    }
    return {
      label: 'Information',
      cls: 'text-blue-700',
      Icon: Info,
    };
  };

  const handleQuickReading = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetDeptId = user?.departmentId ?? departments[0]?.id;
    if (!targetDeptId) return;
    setSubmittingQuick(true);
    const ok = await addReading({
      departmentId: targetDeptId,
      meterId: quickMeterId.trim(),
      readingDate: quickDate,
      readingType: 'interval',
      consumptionKwh: Number(quickKwh),
    });
    setSubmittingQuick(false);
    if (ok) {
      setQuickKwh('');
    }
  };

  const handleResolveConfirm = async (alertId: number) => {
    const ok = await resolveAlert(
      alertId,
      resolutionNotes.trim() || 'Reviewed and resolved by administrator.'
    );
    if (ok) {
      setResolvingAlertId(null);
      setResolutionNotes('');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-950">
            {isAdmin
              ? 'Organization Energy Overview'
              : isStaff
              ? `${user?.departmentName || 'Department'} Staff Workspace`
              : `${user?.departmentName || 'Department'} Performance Overview`}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {organization?.name} · Rate ₹{organization?.defaultRatePerKwh ?? 8.5}/kWh
            {isDemoMode && ' · DEMO DATA'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && departments.length > 1 && (
            <select
              aria-label="Filter dashboard by department"
              value={selectedDeptId}
              onChange={(e) =>
                setSelectedDeptId(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              <option value="all">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}

          <div
            role="group"
            aria-label="Date range filter"
            className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg"
          >
            {[
              { id: '7', label: '7D' },
              { id: '30', label: '30D' },
              { id: '90', label: '90D' },
              { id: 'all', label: 'All' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDateWindow(opt.id as typeof dateWindow)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  dateWindow === opt.id
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 4 Primary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Electricity Consumption</p>
          <p className="font-mono text-2xl font-bold text-slate-950 mt-2 tabular-nums">
            {formatKwh(totals.totalKwh)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            Across {filteredReadings.length} meter reading{filteredReadings.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Estimated Electricity Bill</p>
          <p className="font-mono text-2xl font-bold text-slate-950 mt-2 tabular-nums">
            {formatINR(totals.totalCostInr)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            Tariff estimate (excludes utility surcharges)
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Energy Saved vs Baseline</p>
          <div className="flex items-baseline gap-2 mt-2">
            <p
              className={`font-mono text-2xl font-bold tabular-nums ${
                totals.totalSavedKwh >= 0 ? 'text-emerald-800' : 'text-red-700'
              }`}
            >
              {totals.hasBaseline ? formatKwh(totals.totalSavedKwh) : 'N/A'}
            </p>
            {totals.hasBaseline &&
              (totals.totalSavedKwh >= 0 ? (
                <TrendingDown className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              ) : (
                <TrendingUp className="w-4 h-4 text-red-700" aria-hidden="true" />
              ))}
          </div>
          <p className="text-xs text-slate-500 mt-1.5">
            {totals.hasBaseline
              ? totals.totalSavedKwh >= 0
                ? 'Below configured daily baseline'
                : 'Above configured daily baseline'
              : 'Requires 3+ days for baseline'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Energy Efficiency Score</p>
          <p className="font-mono text-2xl font-bold text-blue-700 mt-2 tabular-nums">
            {filteredReadings.length > 0 ? `${totals.avgEfficiency.toFixed(1)} / 100` : 'N/A'}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            Normalized by area, occupancy &amp; hours
          </p>
        </div>
      </div>

      {/* Staff Quick Actions */}
      {isStaff && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="font-display text-base font-semibold text-slate-950 mb-1">
              Submit Department Meter Reading
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Record interval kWh usage for {user?.departmentName || 'your department'}.
            </p>
            <form onSubmit={handleQuickReading} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="quick-meter" className="block text-xs font-medium text-slate-700 mb-1">
                  Meter ID
                </label>
                <input
                  id="quick-meter"
                  type="text"
                  required
                  value={quickMeterId}
                  onChange={(e) => setQuickMeterId(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="quick-date" className="block text-xs font-medium text-slate-700 mb-1">
                  Reading Date
                </label>
                <input
                  id="quick-date"
                  type="date"
                  required
                  value={quickDate}
                  onChange={(e) => setQuickDate(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="quick-kwh" className="block text-xs font-medium text-slate-700 mb-1">
                  Consumption (kWh)
                </label>
                <input
                  id="quick-kwh"
                  type="number"
                  step="0.1"
                  min="0"
                  required
                  value={quickKwh}
                  onChange={(e) => setQuickKwh(e.target.value)}
                  placeholder="e.g. 142.5"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-3 flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setPage('wastage')}
                  className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  Report equipment or lighting wastage
                </button>
                <button
                  type="submit"
                  disabled={submittingQuick}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  {submittingQuick ? 'Saving...' : 'Log Reading'}
                </button>
              </div>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="font-display text-base font-semibold text-slate-950 mb-1">
              Energy-Saving Suggestions
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Actionable practices tailored to your department telemetry.
            </p>
            {recommendations.length === 0 ? (
              <p className="text-sm text-slate-500">
                No department recommendations generated yet.
              </p>
            ) : (
              <div className="space-y-3">
                {recommendations.slice(0, 2).map((rec) => (
                  <div key={rec.id} className="pb-3 border-b border-slate-100 last:border-0 last:pb-0">
                    <p className="text-sm font-medium text-slate-900">{rec.problemDetected}</p>
                    <p className="text-xs text-slate-600 mt-1">{rec.recommendedAction}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Charts Grid */}
      {filteredReadings.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <h3 className="font-display text-lg font-semibold text-slate-900">
            No energy readings recorded for this filter
          </h3>
          <p className="text-sm text-slate-600 mt-1 mb-5">
            Add manual meter readings or import a CSV dataset in Data Management to populate charts.
          </p>
          <button
            type="button"
            onClick={() => setPage('data')}
            className="px-4 py-2 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg cursor-pointer"
          >
            Go to Data Management
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Daily Electricity Consumption Line Chart */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-950">
                  Daily Electricity Consumption (kWh)
                </h3>
                <p className="text-xs text-slate-500">
                  Aggregated sub-meter consumption across selected period
                </p>
              </div>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    formatter={(val) => [`${val ?? 0} kWh`, 'Consumption']}
                    contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#E2E8F0' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="kwh"
                    stroke="#064E3B"
                    strokeWidth={2.2}
                    dot={dailySeries.length <= 20}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Department Share Pie Chart */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="font-display text-base font-semibold text-slate-950">
              Department-wise Usage Share
            </h3>
            <p className="text-xs text-slate-500 mb-4">kWh distribution across departments</p>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={deptShareData}
                    dataKey="kwh"
                    nameKey="name"
                    cx="50%"
                    cy="48%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={2}
                  >
                    {deptShareData.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => [`${Number(val ?? 0).toFixed(1)} kWh`, 'Usage']}
                    contentStyle={{ fontSize: '12px', borderRadius: '8px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Monthly Consumption Bar Chart */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="font-display text-base font-semibold text-slate-950">
              Monthly Energy &amp; Estimated Expense
            </h3>
            <p className="text-xs text-slate-500 mb-4">Monthly kWh totals and ₹ cost estimates</p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    formatter={(val, name) => [
                      name === 'kwh' ? `${val ?? 0} kWh` : formatINR(Number(val ?? 0)),
                      name === 'kwh' ? 'Consumption' : 'Est. Bill',
                    ]}
                    contentStyle={{ fontSize: '12px', borderRadius: '8px' }}
                  />
                  <Bar dataKey="kwh" fill="#059669" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Smart Energy Alerts */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-950">
                  Energy Wastage &amp; Spike Alerts
                </h3>
                <p className="text-xs text-slate-500">
                  {openAlerts.length} open alert{openAlerts.length === 1 ? '' : 's'}
                </p>
              </div>
            </div>

            {openAlerts.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-700 mb-2" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-800">All threshold checks nominal</p>
                <p className="text-xs text-slate-500 mt-1">
                  No unresolved consumption spikes or threshold breaches.
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                {openAlerts.slice(0, 6).map((alert) => {
                  const badge = severityBadge(alert.severity);
                  const SevIcon = badge.Icon;
                  return (
                    <div
                      key={alert.id}
                      className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs font-semibold">
                            <SevIcon className={`w-3.5 h-3.5 shrink-0 ${badge.cls}`} aria-hidden="true" />
                            <span className={badge.cls}>{badge.label}</span>
                            <span className="text-slate-400" aria-hidden="true">·</span>
                            <span className="text-slate-600 truncate">
                              {alert.departmentName || 'Organization'}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-slate-900 mt-1">{alert.title}</p>
                          <p className="text-xs text-slate-600 mt-0.5">{alert.description}</p>
                        </div>
                        {isAdmin && resolvingAlertId !== alert.id && (
                          <button
                            type="button"
                            onClick={() => setResolvingAlertId(alert.id)}
                            className="px-2.5 py-1 text-xs font-medium text-emerald-900 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Resolve
                          </button>
                        )}
                      </div>

                      {isAdmin && resolvingAlertId === alert.id && (
                        <div className="mt-3 pt-3 border-t border-slate-200 flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            aria-label="Resolution notes"
                            value={resolutionNotes}
                            onChange={(e) => setResolutionNotes(e.target.value)}
                            placeholder="Resolution notes (e.g., HVAC timer adjusted)"
                            className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleResolveConfirm(alert.id)}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-900 rounded-md cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setResolvingAlertId(null)}
                              className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
