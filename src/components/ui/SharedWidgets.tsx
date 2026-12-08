import React, { memo } from 'react';
import type { Department } from '../../lib/types';

interface KpiCardProps {
  label: string;
  value: string;
  subtitle?: string;
  valueClassName?: string;
  icon?: React.ReactNode;
  className?: string;
}

export const KpiCard = memo<KpiCardProps>(function KpiCard({
  label,
  value,
  subtitle,
  valueClassName = 'text-slate-950',
  icon,
  className = '',
}) {
  return (
    <div className={`bg-white border border-slate-200 rounded-xl p-5 ${className}`}>
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <div className="flex items-baseline gap-2 mt-2">
        <p className={`font-mono text-2xl font-bold tabular-nums ${valueClassName}`}>
          {value}
        </p>
        {icon}
      </div>
      {subtitle && <p className="text-xs text-slate-500 mt-1.5">{subtitle}</p>}
    </div>
  );
});

interface DepartmentSelectProps {
  id?: string;
  ariaLabel: string;
  departments: Department[];
  value: number | 'all' | '';
  onChange: (value: string) => void;
  includeAll?: boolean;
  allLabel?: string;
  disabled?: boolean;
  className?: string;
}

export const DepartmentSelect = memo<DepartmentSelectProps>(function DepartmentSelect({
  id,
  ariaLabel,
  departments,
  value,
  onChange,
  includeAll = true,
  allLabel = 'All Departments',
  disabled = false,
  className = 'px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-700',
}) {
  return (
    <select
      id={id}
      aria-label={ariaLabel}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={className}
    >
      {includeAll && <option value="all">{allLabel}</option>}
      {departments.map((d) => (
        <option key={d.id} value={d.id}>
          {d.name}
        </option>
      ))}
    </select>
  );
});

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

export const ConfirmDialog = memo<ConfirmDialogProps>(function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Delete',
  onCancel,
  onConfirm,
}) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-6">
        <h3 className="font-display text-base font-bold text-slate-950">{title}</h3>
        <p className="text-xs text-slate-600 mt-2">{description}</p>
        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void onConfirm()}
            className="px-3.5 py-1.5 text-xs font-semibold bg-red-700 text-white rounded-lg cursor-pointer"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
});
