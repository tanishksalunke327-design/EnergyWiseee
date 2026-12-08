import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BrainCircuit,
  Building2,
  Calculator,
  Database,
  FileText,
  LayoutDashboard,
  LineChart,
  LogOut,
  Menu,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { useWorkspace, type AppPage } from '../context/WorkspaceContext';
import type { UserRole } from '../lib/types';

interface NavItem {
  id: AppPage;
  label: string;
  icon: React.FC<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    roles: ['admin', 'department_head', 'staff'],
  },
  {
    id: 'analytics',
    label: 'Energy Analytics',
    icon: BarChart3,
    roles: ['admin', 'department_head'],
  },
  {
    id: 'ai-analyzer',
    label: 'AI Energy Analyzer',
    icon: BrainCircuit,
    roles: ['admin', 'department_head', 'staff'],
  },
  {
    id: 'prediction',
    label: 'Energy Prediction',
    icon: LineChart,
    roles: ['admin', 'department_head'],
  },
  {
    id: 'simulator',
    label: 'What-If Simulator',
    icon: Calculator,
    roles: ['admin', 'department_head', 'staff'],
  },
  {
    id: 'departments',
    label: 'Department Comparison',
    icon: Building2,
    roles: ['admin', 'department_head'],
  },
  {
    id: 'wastage',
    label: 'Wastage Reporting',
    icon: AlertTriangle,
    roles: ['admin', 'department_head', 'staff'],
  },
  {
    id: 'data',
    label: 'Data Management',
    icon: Database,
    roles: ['admin', 'department_head', 'staff'],
  },
  {
    id: 'reports',
    label: 'Reports & Export',
    icon: FileText,
    roles: ['admin', 'department_head'],
  },
  {
    id: 'users',
    label: 'User Management',
    icon: Users,
    roles: ['admin'],
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
    roles: ['admin'],
  },
];

export const SidebarLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    page,
    setPage,
    user,
    organization,
    isDemoMode,
    switchDemoRole,
    logout,
    alerts,
  } = useWorkspace();
  const [mobileOpen, setMobileOpen] = useState(false);

  const role: UserRole = user?.role ?? 'staff';
  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(role));
  const activeItem = NAV_ITEMS.find((item) => item.id === page);
  const openAlertCount = alerts.filter((a) => a.status === 'open').length;

  const dashboardSubtitle =
    role === 'admin'
      ? 'Admin Console'
      : role === 'department_head'
      ? 'Department Head'
      : 'Staff Portal';

  const handleNav = (id: AppPage) => {
    setPage(id);
    setMobileOpen(false);
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="font-display text-lg font-bold tracking-tight text-emerald-950 whitespace-nowrap cursor-pointer"
        >
          EnergyWise
        </button>
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 py-3 border-b border-slate-100 text-xs text-slate-500">
        <div className="font-medium text-slate-900 truncate">
          {organization?.name || 'Organization Workspace'}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5">
          <span>{dashboardSubtitle}</span>
          {user?.departmentName && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate">{user.departmentName}</span>
            </>
          )}
        </div>
      </div>

      <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = page === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-emerald-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'dashboard' && openAlertCount > 0 && (
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? 'text-emerald-200' : 'text-red-700 font-semibold'
                  }`}
                >
                  {openAlertCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="text-xs">
          <p className="font-medium text-slate-900 truncate">{user?.fullName}</p>
          <p className="text-slate-500 truncate">{user?.email}</p>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isDemoMode ? 'Exit Demo Mode' : 'Sign Out'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        {isDemoMode && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
            <div className="flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
              <span>
                <strong>DEMO DATA MODE:</strong>{' '}
                <span className="hidden sm:inline">
                  Simulated 90-day campus telemetry. Changes stay local and never alter live records.
                </span>
                <span className="sm:hidden">Simulated 90-day telemetry</span>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-amber-800 mr-0.5 hidden sm:inline">Preview Role:</span>
              {(['admin', 'department_head', 'staff'] as UserRole[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => switchDemoRole(r)}
                  className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    role === r
                      ? 'bg-amber-900 text-white'
                      : 'bg-white border border-amber-300 text-amber-900 hover:bg-amber-100'
                  }`}
                >
                  {r === 'admin' ? 'Admin' : r === 'department_head' ? 'Dept Head' : 'Staff'}
                </button>
              ))}
            </div>
          </div>
        )}

        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-950 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline">EnergyWise</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-950 truncate">
                {activeItem?.label ?? 'Dashboard'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {role !== 'staff' && (
              <button
                type="button"
                onClick={() => setPage('ai-analyzer')}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Run AI Analyzer
              </button>
            )}
            {role === 'staff' && (
              <button
                type="button"
                onClick={() => setPage('wastage')}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Report Wastage
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
