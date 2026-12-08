import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useWorkspace } from '../context/WorkspaceContext';
import { formatINR, formatKwh } from '../lib/energyCalculations';
import { generateEnergyForecast } from '../lib/forecasting';

export const EnergyAnalyticsView: React.FC = () => {
  const { departments, readings, alerts, user, resolveAlert } = useWorkspace();
  const [selectedDept, setSelectedDept] = useState<number | 'all'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [alertFilter, setAlertFilter] = useState<'all' | 'open' | 'resolved'>('all');

  const isAdmin = user?.role === 'admin';

  const filteredReadings = useMemo(() => {
    return readings.filter((r) => {
      if (selectedDept !== 'all' && r.departmentId !== selectedDept) return false;
      if (startDate && r.readingDate < startDate) return false;
      if (endDate && r.readingDate > endDate) return false;
      return true;
    });
  }, [readings, selectedDept, startDate, endDate]);

  const peakVsOffPeakSeries = useMemo(() => {
    const map = new Map<string, { date: string; peak: number; offPeak: number }>();
    for (const r of filteredReadings) {
      const prev = map.get(r.readingDate) ?? { date: r.readingDate, peak: 0, offPeak: 0 };
      const peakVal = r.peakKwh || r.consumptionKwh * 0.62;
      const offPeakVal = r.offPeakKwh || r.consumptionKwh * 0.38;
      map.set(r.readingDate, {
        date: r.readingDate,
        peak: Number((prev.peak + peakVal).toFixed(1)),
        offPeak: Number((prev.offPeak + offPeakVal).toFixed(1)),
      });
    }
    return Array.from(map.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-30);
  }, [filteredReadings]);

  const summary = useMemo(() => {
    const totalKwh = filteredReadings.reduce((s, r) => s + r.consumptionKwh, 0);
    const peakKwh = filteredReadings.reduce((s, r) => s + (r.peakKwh || r.consumptionKwh * 0.62), 0);
    const offPeakKwh = filteredReadings.reduce(
      (s, r) => s + (r.offPeakKwh || r.consumptionKwh * 0.38),
      0
    );
    const totalCost = filteredReadings.reduce((s, r) => s + r.estimatedCostInr, 0);
    const uniqueDays = new Set(filteredReadings.map((r) => r.readingDate)).size;
    return {
      totalKwh,
      peakKwh,
      offPeakKwh,
      totalCost,
      avgDailyKwh: uniqueDays > 0 ? totalKwh / uniqueDays : 0,
      peakSharePct: totalKwh > 0 ? (peakKwh / totalKwh) * 100 : 0,
    };
  }, [filteredReadings]);

  const visibleAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (selectedDept !== 'all' && a.departmentId !== selectedDept) return false;
      if (alertFilter !== 'all' && a.status !== alertFilter) return false;
      return true;
    });
  }, [alerts, selectedDept, alertFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-950">Energy Analytics</h2>
          <p className="text-xs text-slate-500 mt-1">
            Peak vs off-peak load profiles, cost breakdown, and alert audit history
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {departments.length > 1 && (
            <select
              aria-label="Filter analytics by department"
              value={selectedDept}
              onChange={(e) =>
                setSelectedDept(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
          <input
            type="date"
            aria-label="Start date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
          />
          <input
            type="date"
            aria-label="End date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
          />
          {(startDate || endDate || selectedDept !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setStartDate('');
                setEndDate('');
                setSelectedDept('all');
              }}
              className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Filtered Total Load</p>
          <p className="font-mono text-xl font-bold text-slate-950 mt-1.5 tabular-nums">
            {formatKwh(summary.totalKwh)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Daily Average Load</p>
          <p className="font-mono text-xl font-bold text-slate-950 mt-1.5 tabular-nums">
            {formatKwh(summary.avgDailyKwh)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Peak Window Share</p>
          <p className="font-mono text-xl font-bold text-amber-700 mt-1.5 tabular-nums">
            {summary.peakSharePct.toFixed(1)}%
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Estimated Expense</p>
          <p className="font-mono text-xl font-bold text-emerald-900 mt-1.5 tabular-nums">
            {formatINR(summary.totalCost)}
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="font-display text-base font-semibold text-slate-950 mb-1">
          Peak vs Off-Peak Daily Consumption (Last 30 Recorded Days)
        </h3>
        <p className="text-xs text-slate-500 mb-4">
          Helps identify daytime load concentration eligible for schedule shifting
        </p>
        {peakVsOffPeakSeries.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            No consumption records match the selected filter.
          </p>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={peakVsOffPeakSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip contentStyle={{ fontSize: '12px', borderRadius: '8px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="peak" name="Peak Hours (kWh)" stackId="a" fill="#064E3B" />
                <Bar
                  dataKey="offPeak"
                  name="Off-Peak Hours (kWh)"
                  stackId="a"
                  fill="#60A5FA"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Alert History */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-950">
              Smart Alert Log &amp; Resolution History
            </h3>
            <p className="text-xs text-slate-500">
              Automatic spike, threshold, efficiency, and wastage alerts
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'open', 'resolved'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setAlertFilter(status)}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                  alertFilter === status
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {visibleAlerts.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No alerts in this view.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Severity</th>
                  <th className="py-2.5 pr-4 font-medium">Department</th>
                  <th className="py-2.5 pr-4 font-medium">Finding</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Baseline / Observed</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  {isAdmin && <th className="py-2.5 font-medium text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleAlerts.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4 font-semibold capitalize">
                      <span
                        className={
                          a.severity === 'critical'
                            ? 'text-red-700'
                            : a.severity === 'warning'
                            ? 'text-amber-700'
                            : 'text-blue-700'
                        }
                      >
                        {a.severity}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-slate-700">{a.departmentName || 'Organization'}</td>
                    <td className="py-3 pr-4">
                      <div className="font-medium text-slate-900">{a.title}</div>
                      <div className="text-slate-500">{a.description}</div>
                      {a.resolutionNotes && (
                        <div className="text-emerald-800 mt-0.5">
                          Resolution: {a.resolutionNotes}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums text-slate-700">
                      {a.baselineKwh.toFixed(1)} / {a.observedKwh.toFixed(1)} kWh
                    </td>
                    <td className="py-3 pr-4">
                      {a.status === 'resolved' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-800 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Resolved
                        </span>
                      ) : (
                        <span className="text-amber-800 font-medium">Open</span>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="py-3 text-right">
                        {a.status === 'open' && (
                          <button
                            type="button"
                            onClick={() =>
                              void resolveAlert(a.id, 'Acknowledged and inspected by administrator.')
                            }
                            className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
                          >
                            Mark Resolved
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export const EnergyPredictionView: React.FC = () => {
  const { departments, readings, organization } = useWorkspace();
  const [selectedDept, setSelectedDept] = useState<number | 'all'>('all');

  const scopedReadings = useMemo(
    () =>
      selectedDept === 'all'
        ? readings
        : readings.filter((r) => r.departmentId === selectedDept),
    [readings, selectedDept]
  );

  const forecast = useMemo(
    () => generateEnergyForecast(scopedReadings, organization?.defaultRatePerKwh ?? 8.5),
    [scopedReadings, organization?.defaultRatePerKwh]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-950">
            Energy Consumption Forecasting
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Statistical demand projection · Estimates are non-guaranteed statistical projections
          </p>
        </div>

        {departments.length > 1 && (
          <select
            aria-label="Filter forecast by department"
            value={selectedDept}
            onChange={(e) =>
              setSelectedDept(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="all">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {forecast.warningMessage && (
        <div
          role="status"
          className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-950"
        >
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">Limited Historical Data Warning</p>
            <p className="mt-0.5">{forecast.warningMessage}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Est. Next Week Consumption</p>
          <p className="font-mono text-2xl font-bold text-slate-950 mt-1.5 tabular-nums">
            {formatKwh(forecast.nextWeekKwh)}
          </p>
          <p className="text-xs text-slate-500 mt-1">7-day statistical estimate</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Est. Next Month Consumption</p>
          <p className="font-mono text-2xl font-bold text-blue-700 mt-1.5 tabular-nums">
            {formatKwh(forecast.nextMonthKwh)}
          </p>
          <p className="text-xs text-slate-500 mt-1">30-day statistical estimate</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Expected Monthly Bill (Est.)</p>
          <p className="font-mono text-2xl font-bold text-slate-950 mt-1.5 tabular-nums">
            {formatINR(forecast.estimatedMonthlyBillInr)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            At ₹{organization?.defaultRatePerKwh ?? 8.5}/kWh tariff
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Est. Optimization Potential</p>
          <p className="font-mono text-2xl font-bold text-emerald-800 mt-1.5 tabular-nums">
            {formatKwh(forecast.estimatedPotentialSavingsKwh)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Conservative 12% peak-trim scenario
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-950">
              Actual Historical Usage vs Predicted Trajectory
            </h3>
            <p className="text-xs text-slate-500">
              Solid green shows observed meter readings; dashed blue shows estimated forecast with
              uncertainty band
            </p>
          </div>
          <div className="text-xs text-slate-600">
            History: <strong className="font-mono">{forecast.historicalDaysCount}</strong> days ·
            Confidence: <strong className="capitalize">{forecast.confidenceLevel}</strong>
          </div>
        </div>

        {forecast.series.length === 0 ? (
          <p className="text-sm text-slate-500 py-10 text-center">
            Record consumption readings to render the forecasting chart.
          </p>
        ) : (
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={forecast.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip contentStyle={{ fontSize: '12px', borderRadius: '8px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="upperBoundKwh"
                  name="Upper Estimate Bound"
                  stroke="none"
                  fill="#DBEAFE"
                  fillOpacity={0.5}
                />
                <Line
                  type="monotone"
                  dataKey="actualKwh"
                  name="Actual Recorded (kWh)"
                  stroke="#064E3B"
                  strokeWidth={2.5}
                  dot={false}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="predictedKwh"
                  name="Predicted Estimate (kWh)"
                  stroke="#2563EB"
                  strokeWidth={2.2}
                  strokeDasharray="6 4"
                  dot={false}
                  connectNulls={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}

        <div className="mt-4 pt-4 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-600">
          <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <strong>Methodology:</strong> {forecast.methodology} Predicted values are statistical
            estimates based on past usage and are not guaranteed utility outcomes.
          </div>
        </div>
      </div>
    </div>
  );
};
