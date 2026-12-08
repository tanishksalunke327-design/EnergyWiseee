import React, { useMemo, useState } from 'react';
import { Download, Edit2, FileSpreadsheet, FileText, Plus, Search, Trash2, Upload } from 'lucide-react';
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
import { useDebounce } from '../hooks/useDebounce';
import { generateSafeCsv } from '../lib/csvUtils';
import { addDaysIso, todayIsoDate } from '../lib/dateUtils';
import {
  calculateDepartmentPerformance,
  formatINR,
  formatKwh,
} from '../lib/energyCalculations';
import { exportReportCsv, exportReportPdf, type ReportKind } from '../lib/reportGenerator';
import type { CsvImportSummary, EnergyReading, ReadingType } from '../lib/types';
import { ConfirmDialog, DepartmentSelect } from './ui/SharedWidgets';

export const DataManagementView: React.FC = () => {
  const {
    user,
    organization,
    departments,
    readings,
    addReading,
    updateReading,
    deleteReading,
    importReadingsCsv,
    notify,
  } = useWorkspace();

  const canBulkImportOrEdit = user?.role === 'admin' || user?.role === 'department_head';

  // Manual Reading State
  const [deptId, setDeptId] = useState<number>(() => user?.departmentId ?? departments[0]?.id ?? 0);
  const [meterId, setMeterId] = useState('MTR-01');
  const [readingDate, setReadingDate] = useState(() => todayIsoDate());
  const [readingType, setReadingType] = useState<ReadingType>('interval');
  const [consumptionKwh, setConsumptionKwh] = useState('');
  const [currentMeter, setCurrentMeter] = useState('');
  const [previousMeter, setPreviousMeter] = useState('');
  const [ratePerKwh, setRatePerKwh] = useState(String(organization?.defaultRatePerKwh ?? 8.5));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // CSV Import State
  const [csvSummary, setCsvSummary] = useState<CsvImportSummary | null>(null);
  const [uploadingCsv, setUploadingCsv] = useState(false);

  // Filter & Pagination
  const [filterDept, setFilterDept] = useState<number | 'all'>('all');
  const [filterStart, setFilterStart] = useState('');
  const [filterEnd, setFilterEnd] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery.trim().toLowerCase(), 200);
  const [pageIdx, setPageIdx] = useState(0);
  const pageSize = 15;

  // Edit / Delete Modals
  const [editingReading, setEditingReading] = useState<EnergyReading | null>(null);
  const [editKwh, setEditKwh] = useState('');
  const [editRate, setEditRate] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const filteredReadings = useMemo(() => {
    return readings.filter((r) => {
      if (filterDept !== 'all' && r.departmentId !== filterDept) return false;
      if (filterStart && r.readingDate < filterStart) return false;
      if (filterEnd && r.readingDate > filterEnd) return false;
      if (debouncedSearch) {
        const haystack = `${r.meterId} ${r.departmentName ?? ''} ${r.readingDate} ${r.notes ?? ''}`.toLowerCase();
        if (!haystack.includes(debouncedSearch)) return false;
      }
      return true;
    });
  }, [readings, filterDept, filterStart, filterEnd, debouncedSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredReadings.length / pageSize));
  const pagedReadings = filteredReadings.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetDept = user?.role === 'admin' ? deptId || departments[0]?.id : user?.departmentId ?? departments[0]?.id;
    if (!targetDept) {
      notify('error', 'Select or assign a department first.');
      return;
    }
    setSaving(true);
    const ok = await addReading({
      departmentId: targetDept,
      meterId: meterId.trim(),
      readingDate,
      readingType,
      consumptionKwh: readingType === 'interval' ? Number(consumptionKwh) : null,
      meterReadingValue: readingType === 'cumulative' ? Number(currentMeter) : null,
      previousMeterReading: readingType === 'cumulative' ? Number(previousMeter) : null,
      ratePerKwh: Number(ratePerKwh) || undefined,
      notes: notes.trim() || undefined,
    });
    setSaving(false);
    if (ok) {
      setConsumptionKwh('');
      setCurrentMeter('');
      setPreviousMeter('');
      setNotes('');
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      notify('error', 'Please upload a valid .csv file.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      notify('error', 'CSV file exceeds maximum 2 MB limit.');
      return;
    }
    setUploadingCsv(true);
    const text = await file.text();
    const summary = await importReadingsCsv(text);
    setUploadingCsv(false);
    if (summary) setCsvSummary(summary);
    e.target.value = '';
  };

  const downloadSampleTemplate = () => {
    const deptName = departments[0]?.name || 'Computer Science';
    const csv = generateSafeCsv(
      ['Department Name', 'Meter ID', 'Reading Date', 'Consumption in kWh', 'Electricity Rate'],
      [
        [deptName, 'MTR-01', todayIsoDate(), '145.5', String(organization?.defaultRatePerKwh ?? 8.5)],
      ]
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'energywise-sample-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-950">
          Meter Data Management &amp; CSV Ingestion
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Submit interval or cumulative readings, validate CSV uploads, and audit historical records
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Manual Entry Form */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-950 mb-4">
            Add Meter Reading
          </h3>
          <form onSubmit={handleManualSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label htmlFor="dm-dept" className="block font-medium text-slate-700 mb-1">
                Department
              </label>
              <DepartmentSelect
                id="dm-dept"
                ariaLabel="Department"
                departments={departments}
                includeAll={false}
                disabled={user?.role !== 'admin'}
                value={user?.role === 'admin' ? deptId || departments[0]?.id || '' : user?.departmentId ?? ''}
                onChange={(v) => setDeptId(Number(v))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="dm-meter" className="block font-medium text-slate-700 mb-1">
                Meter ID
              </label>
              <input
                id="dm-meter"
                type="text"
                required
                value={meterId}
                onChange={(e) => setMeterId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label htmlFor="dm-date" className="block font-medium text-slate-700 mb-1">
                Reading Date
              </label>
              <input
                id="dm-date"
                type="date"
                required
                value={readingDate}
                onChange={(e) => setReadingDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label htmlFor="dm-type" className="block font-medium text-slate-700 mb-1">
                Meter Type
              </label>
              <select
                id="dm-type"
                value={readingType}
                onChange={(e) => setReadingType(e.target.value as ReadingType)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              >
                <option value="interval">Interval Consumption (kWh)</option>
                <option value="cumulative">Cumulative Register (Current - Previous)</option>
              </select>
            </div>

            {readingType === 'interval' ? (
              <div>
                <label htmlFor="dm-kwh" className="block font-medium text-slate-700 mb-1">
                  Consumption (kWh)
                </label>
                <input
                  id="dm-kwh"
                  type="number"
                  step="0.1"
                  min="0"
                  required
                  value={consumptionKwh}
                  onChange={(e) => setConsumptionKwh(e.target.value)}
                  placeholder="e.g. 165.4"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="dm-prev" className="block font-medium text-slate-700 mb-1">
                    Previous Meter Reading
                  </label>
                  <input
                    id="dm-prev"
                    type="number"
                    step="0.1"
                    min="0"
                    required
                    value={previousMeter}
                    onChange={(e) => setPreviousMeter(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="dm-curr" className="block font-medium text-slate-700 mb-1">
                    Current Meter Reading
                  </label>
                  <input
                    id="dm-curr"
                    type="number"
                    step="0.1"
                    min="0"
                    required
                    value={currentMeter}
                    onChange={(e) => setCurrentMeter(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="dm-rate" className="block font-medium text-slate-700 mb-1">
                Electricity Rate (₹/kWh)
              </label>
              <input
                id="dm-rate"
                type="number"
                step="0.05"
                min="0.1"
                required
                value={ratePerKwh}
                onChange={(e) => setRatePerKwh(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="dm-notes" className="block font-medium text-slate-700 mb-1">
                Notes (optional)
              </label>
              <input
                id="dm-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Shift or equipment note"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>

            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {saving ? 'Saving...' : 'Save Meter Reading'}
              </button>
            </div>
          </form>
        </div>

        {/* CSV Import Card */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-display text-base font-semibold text-slate-950">
                Bulk CSV Upload &amp; Validation
              </h3>
              <button
                type="button"
                onClick={downloadSampleTemplate}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download Sample CSV
              </button>
            </div>
            <p className="text-xs text-slate-600 mb-4">
              Required columns: <code>Department Name</code>, <code>Meter ID</code>,{' '}
              <code>Reading Date (YYYY-MM-DD)</code>, <code>Consumption in kWh</code>,{' '}
              <code>Electricity Rate</code>. Negative consumption and duplicates are rejected
              automatically.
            </p>

            {canBulkImportOrEdit ? (
              <label
                htmlFor="csv-upload"
                className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 hover:bg-slate-100 cursor-pointer text-center"
              >
                <Upload className="w-6 h-6 text-emerald-800 mb-2" aria-hidden="true" />
                <span className="text-sm font-medium text-slate-900">
                  {uploadingCsv ? 'Validating and importing CSV...' : 'Choose CSV file to upload'}
                </span>
                <span className="text-xs text-slate-500 mt-1">Max 5,000 rows · 2 MB limit</span>
                <input
                  id="csv-upload"
                  type="file"
                  accept=".csv,text/csv"
                  disabled={uploadingCsv}
                  onChange={handleCsvUpload}
                  className="sr-only"
                />
              </label>
            ) : (
              <div className="p-4 rounded-lg bg-slate-100 text-xs text-slate-600">
                Bulk CSV ingestion is restricted to Administrators and Department Heads.
              </div>
            )}
          </div>

          {csvSummary && (
            <div className="mt-4 p-4 rounded-lg border border-slate-200 bg-slate-50 text-xs space-y-2">
              <div className="grid grid-cols-4 gap-2 font-mono tabular-nums">
                <div>
                  <span className="text-slate-500 block">Total</span>
                  <strong>{csvSummary.totalRows}</strong>
                </div>
                <div>
                  <span className="text-emerald-700 block">Imported</span>
                  <strong className="text-emerald-800">{csvSummary.importedCount}</strong>
                </div>
                <div>
                  <span className="text-amber-700 block">Duplicates</span>
                  <strong className="text-amber-800">{csvSummary.duplicateCount}</strong>
                </div>
                <div>
                  <span className="text-red-700 block">Failed</span>
                  <strong className="text-red-800">{csvSummary.failedCount}</strong>
                </div>
              </div>
              {csvSummary.errors.length > 0 && (
                <div className="max-h-28 overflow-y-auto pt-2 border-t border-slate-200 text-red-700 space-y-1">
                  {csvSummary.errors.slice(0, 10).map((err, i) => (
                    <div key={i}>
                      Row {err.rowNumber}: {err.reason}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Readings Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="font-display text-base font-semibold text-slate-950">
            Historical Readings ({filteredReadings.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="search"
                aria-label="Search readings by meter or department"
                placeholder="Search meter or note..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPageIdx(0);
                }}
                className="pl-8 pr-2.5 py-1.5 border border-slate-300 rounded-lg bg-white w-44 sm:w-52"
              />
            </div>
            {departments.length > 1 && (
              <DepartmentSelect
                ariaLabel="Filter readings by department"
                departments={departments}
                value={filterDept}
                onChange={(v) => {
                  setFilterDept(v === 'all' ? 'all' : Number(v));
                  setPageIdx(0);
                }}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              />
            )}
            <input
              type="date"
              aria-label="Filter readings from date"
              value={filterStart}
              onChange={(e) => {
                setFilterStart(e.target.value);
                setPageIdx(0);
              }}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
            />
            <input
              type="date"
              aria-label="Filter readings to date"
              value={filterEnd}
              onChange={(e) => {
                setFilterEnd(e.target.value);
                setPageIdx(0);
              }}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-4 font-medium">Date</th>
                <th className="py-2.5 pr-4 font-medium">Department</th>
                <th className="py-2.5 pr-4 font-medium">Meter</th>
                <th className="py-2.5 pr-4 font-medium">Type</th>
                <th className="py-2.5 pr-4 font-medium text-right">Consumption</th>
                <th className="py-2.5 pr-4 font-medium text-right">Rate</th>
                <th className="py-2.5 pr-4 font-medium text-right">Est. Cost</th>
                {canBulkImportOrEdit && <th className="py-2.5 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedReadings.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-800">
                    {r.readingDate}
                  </td>
                  <td className="py-2.5 pr-4 text-slate-800">{r.departmentName}</td>
                  <td className="py-2.5 pr-4 font-mono text-slate-600">{r.meterId}</td>
                  <td className="py-2.5 pr-4 capitalize text-slate-600">{r.readingType}</td>
                  <td className="py-2.5 pr-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {formatKwh(r.consumptionKwh)}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-slate-600">
                    ₹{r.ratePerKwh.toFixed(2)}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-slate-800">
                    {formatINR(r.estimatedCostInr)}
                  </td>
                  {canBulkImportOrEdit && (
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        aria-label={`Edit reading ${r.meterId} ${r.readingDate}`}
                        onClick={() => {
                          setEditingReading(r);
                          setEditKwh(String(r.consumptionKwh));
                          setEditRate(String(r.ratePerKwh));
                        }}
                        className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete reading ${r.meterId} ${r.readingDate}`}
                        onClick={() => setConfirmDeleteId(r.id)}
                        className="p-1.5 text-slate-500 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              Page {pageIdx + 1} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={pageIdx === 0}
                onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                className="px-3 py-1 border border-slate-300 rounded disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={pageIdx >= totalPages - 1}
                onClick={() => setPageIdx((p) => Math.min(totalPages - 1, p + 1))}
                className="px-3 py-1 border border-slate-300 rounded disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Edit Modal */}
      {editingReading && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-6">
            <h3 className="font-display text-base font-bold text-slate-950 mb-4">
              Edit Meter Reading ({editingReading.readingDate})
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await updateReading(editingReading.id, {
                  consumptionKwh: Number(editKwh),
                  ratePerKwh: Number(editRate),
                });
                if (ok) setEditingReading(null);
              }}
              className="space-y-4 text-xs"
            >
              <div>
                <label className="block font-medium text-slate-700 mb-1">Consumption (kWh)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  required
                  value={editKwh}
                  onChange={(e) => setEditKwh(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Rate (₹/kWh)</label>
                <input
                  type="number"
                  step="0.05"
                  min="0.1"
                  required
                  value={editRate}
                  onChange={(e) => setEditRate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingReading(null)}
                  className="px-3.5 py-1.5 bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-emerald-900 text-white font-semibold rounded-lg cursor-pointer"
                >
                  Update
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Reading Confirm */}
      <ConfirmDialog
        open={confirmDeleteId !== null}
        title="Delete reading?"
        description="This meter record will be permanently removed from analytics and billing calculations."
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={async () => {
          if (confirmDeleteId === null) return;
          await deleteReading(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
      />
    </div>
  );
};

export const ReportsView: React.FC = () => {
  const {
    organization,
    departments,
    readings,
    alerts,
    recommendations,
    isDemoMode,
    notify,
  } = useWorkspace();

  const [kind, setKind] = useState<ReportKind>('monthly');
  const [selectedDept, setSelectedDept] = useState<number | 'all'>('all');
  const [exportingPdf, setExportingPdf] = useState(false);

  const reportWindow = useMemo(() => {
    const sorted = Array.from(new Set(readings.map((r) => r.readingDate))).sort();
    const endDate = sorted[sorted.length - 1] ?? todayIsoDate();
    let days = 30;
    if (kind === 'daily') days = 1;
    if (kind === 'weekly') days = 7;

    const startDate =
      kind === 'daily' || kind === 'weekly' || kind === 'monthly'
        ? addDaysIso(endDate, -(days - 1))
        : sorted[0] ?? endDate;

    const filteredReadings = readings.filter((r) => {
      if (selectedDept !== 'all' && r.departmentId !== selectedDept) return false;
      return r.readingDate >= startDate && r.readingDate <= endDate;
    });

    const scopedDepts =
      selectedDept === 'all'
        ? departments
        : departments.filter((d) => d.id === selectedDept);

    const performances = scopedDepts.map((d) =>
      calculateDepartmentPerformance(d, filteredReadings)
    );

    const scopedAlerts = alerts.filter(
      (a) => selectedDept === 'all' || a.departmentId === selectedDept
    );

    const scopedRecs = recommendations.filter(
      (r) =>
        selectedDept === 'all' ||
        r.departmentId === null ||
        r.departmentId === selectedDept
    );

    return {
      startDate,
      endDate,
      filteredReadings,
      performances,
      scopedAlerts,
      scopedRecs,
    };
  }, [readings, departments, alerts, recommendations, kind, selectedDept]);

  const totalKwh = reportWindow.filteredReadings.reduce((s, r) => s + r.consumptionKwh, 0);
  const totalCost = reportWindow.filteredReadings.reduce((s, r) => s + r.estimatedCostInr, 0);
  const totalSaved = reportWindow.performances.reduce((s, p) => s + p.energySavedKwh, 0);

  const handleExportPdf = async () => {
    if (!organization || exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportReportPdf({
        kind,
        organization,
        periodLabel: `${reportWindow.startDate} to ${reportWindow.endDate}`,
        startDate: reportWindow.startDate,
        endDate: reportWindow.endDate,
        readings: reportWindow.filteredReadings,
        performances: reportWindow.performances,
        recommendations: reportWindow.scopedRecs,
        alerts: reportWindow.scopedAlerts,
        isDemoMode,
      });
      notify('success', 'PDF report exported.');
    } catch (err) {
      notify('error', (err as Error).message || 'Failed to generate PDF report.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportCsv = () => {
    if (!organization) return;
    exportReportCsv({
      kind,
      organization,
      periodLabel: `${reportWindow.startDate} to ${reportWindow.endDate}`,
      startDate: reportWindow.startDate,
      endDate: reportWindow.endDate,
      readings: reportWindow.filteredReadings,
      performances: reportWindow.performances,
      recommendations: reportWindow.scopedRecs,
      alerts: reportWindow.scopedAlerts,
      isDemoMode,
    });
    notify('success', 'CSV report exported.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-950">
            Reports &amp; Executive Exports
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Generate daily, weekly, monthly, department-wise, energy-saving, and expense reports in
            PDF or CSV
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-800" aria-hidden="true" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={exportingPdf}
            onClick={() => void handleExportPdf()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-900 hover:bg-emerald-800 disabled:opacity-60 text-white rounded-lg cursor-pointer"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            {exportingPdf ? 'Generating PDF...' : 'Export PDF Report'}
          </button>
        </div>
      </div>

      {/* Report Type Selector */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'daily', label: 'Daily' },
            { id: 'weekly', label: 'Weekly' },
            { id: 'monthly', label: 'Monthly' },
            { id: 'department', label: 'Department-wise' },
            { id: 'savings', label: 'Energy-Saving' },
            { id: 'expense', label: 'Electricity Expense' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setKind(tab.id as ReportKind)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                kind === tab.id
                  ? 'bg-emerald-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {departments.length > 1 && (
          <DepartmentSelect
            ariaLabel="Scope report to department"
            departments={departments}
            value={selectedDept}
            onChange={(v) => setSelectedDept(v === 'all' ? 'all' : Number(v))}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          />
        )}
      </div>

      {/* Preview Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">
            Consumption ({reportWindow.startDate} to {reportWindow.endDate})
          </p>
          <p className="font-mono text-2xl font-bold text-slate-950 mt-1.5 tabular-nums">
            {formatKwh(totalKwh)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Estimated Expense</p>
          <p className="font-mono text-2xl font-bold text-slate-950 mt-1.5 tabular-nums">
            {formatINR(totalCost)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Baseline Energy Saved</p>
          <p className="font-mono text-2xl font-bold text-emerald-800 mt-1.5 tabular-nums">
            {formatKwh(totalSaved)}
          </p>
        </div>
      </div>

      {/* Department Cost & Consumption Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="font-display text-base font-semibold text-slate-950 mb-4">
          Departmental Cost &amp; Load Summary
        </h3>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={reportWindow.performances}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="departmentName" tick={{ fontSize: 11, fill: '#475569' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
              <Tooltip contentStyle={{ fontSize: '12px', borderRadius: '8px' }} />
              <Bar dataKey="totalKwh" name="Usage (kWh)" fill="#064E3B" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
