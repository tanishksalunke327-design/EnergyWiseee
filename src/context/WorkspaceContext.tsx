import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { detectEnergyAlerts } from '../lib/alertsEngine';
import { runRuleBasedAnalysis } from '../lib/aiAnalyzer';
import { parseAndValidateReadingsCsv } from '../lib/csvUtils';
import { formatUtcTimestamp } from '../lib/dateUtils';
import { buildDemoDataset } from '../lib/demoData';
import {
  calculateDepartmentPerformance,
  calculateElectricityCost,
  calculateReadingConsumption,
} from '../lib/energyCalculations';
import { auth, googleAuthProvider } from '../lib/firebase';
import type {
  AIRecommendation,
  AuditLog,
  CsvImportSummary,
  Department,
  DepartmentPerformance,
  ElectricityRate,
  EnergyAlert,
  EnergyGoal,
  EnergyReading,
  Organization,
  UserProfile,
  UserRole,
  WastageCategory,
  WastageReport,
  WastageStatus,
} from '../lib/types';

export type AppPage =
  | 'landing'
  | 'login'
  | 'register'
  | 'dashboard'
  | 'analytics'
  | 'ai-analyzer'
  | 'prediction'
  | 'simulator'
  | 'departments'
  | 'wastage'
  | 'data'
  | 'reports'
  | 'users'
  | 'settings';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface WorkspaceSnapshot {
  organization: Organization | null;
  departments?: Department[];
  readings?: EnergyReading[];
  rates?: ElectricityRate[];
  alerts?: EnergyAlert[];
  wastageReports?: WastageReport[];
  recommendations?: AIRecommendation[];
  goals?: EnergyGoal[];
  users?: UserProfile[];
  auditLogs?: AuditLog[];
}

interface WorkspaceContextValue {
  page: AppPage;
  setPage: (p: AppPage) => void;
  isDemoMode: boolean;
  loading: boolean;
  user: UserProfile | null;
  organization: Organization | null;
  departments: Department[];
  readings: EnergyReading[];
  rates: ElectricityRate[];
  alerts: EnergyAlert[];
  wastageReports: WastageReport[];
  recommendations: AIRecommendation[];
  goals: EnergyGoal[];
  users: UserProfile[];
  auditLogs: AuditLog[];
  performances: DepartmentPerformance[];
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  notify: (type: ToastMessage['type'], text: string) => void;
  enterDemoMode: (role?: UserRole) => void;
  switchDemoRole: (role: UserRole) => void;
  exitDemoMode: () => void;
  loginWithEmail: (email: string, password: string) => Promise<boolean>;
  registerWithEmail: (payload: {
    fullName: string;
    email: string;
    password: string;
    organizationName?: string;
  }) => Promise<boolean>;
  loginWithGoogle: () => Promise<boolean>;
  logout: () => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  addReading: (input: {
    departmentId: number;
    meterId: string;
    readingDate: string;
    readingType: 'interval' | 'cumulative';
    consumptionKwh?: number | null;
    meterReadingValue?: number | null;
    previousMeterReading?: number | null;
    ratePerKwh?: number;
    notes?: string;
  }) => Promise<boolean>;
  updateReading: (
    id: number,
    input: { consumptionKwh: number; ratePerKwh: number; notes?: string | null }
  ) => Promise<boolean>;
  deleteReading: (id: number) => Promise<boolean>;
  importReadingsCsv: (csvText: string) => Promise<CsvImportSummary | null>;
  saveDepartment: (
    dept: Omit<Department, 'id' | 'organizationId'>,
    existingId?: number
  ) => Promise<boolean>;
  deleteDepartment: (id: number) => Promise<boolean>;
  submitWastageReport: (input: {
    departmentId: number;
    location: string;
    category: WastageCategory;
    description: string;
    imageDataUrl?: string | null;
  }) => Promise<boolean>;
  updateWastageStatus: (
    id: number,
    status: WastageStatus,
    adminNotes?: string
  ) => Promise<boolean>;
  resolveAlert: (id: number, resolutionNotes: string) => Promise<boolean>;
  runAiAnalysis: () => Promise<{ engine: string; analyzedAt: string; fallbackReason?: string | null } | null>;
  updateOrganizationSettings: (patch: Partial<Organization>) => Promise<boolean>;
  addElectricityRate: (input: {
    name: string;
    ratePerKwh: number;
    fixedChargeInr: number;
    effectiveFrom: string;
  }) => Promise<boolean>;
  createEnergyGoal: (input: {
    title: string;
    departmentId: number | null;
    targetReductionPct: number;
    baselineKwh: number;
    startDate: string;
    endDate: string;
  }) => Promise<boolean>;
  createUserByAdmin: (input: {
    fullName: string;
    email: string;
    password: string;
    role: UserRole;
    departmentId: number | null;
  }) => Promise<boolean>;
  updateUserByAdmin: (
    id: number,
    patch: { role?: UserRole; departmentId?: number | null; isActive?: boolean }
  ) => Promise<boolean>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [page, setPage] = useState<AppPage>('landing');
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [loading, setLoading] = useState(true);
  // Session token kept strictly in React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [readings, setReadings] = useState<EnergyReading[]>([]);
  const [rates, setRates] = useState<ElectricityRate[]>([]);
  const [alerts, setAlerts] = useState<EnergyAlert[]>([]);
  const [wastageReports, setWastageReports] = useState<WastageReport[]>([]);
  const [recommendations, setRecommendations] = useState<AIRecommendation[]>([]);
  const [goals, setGoals] = useState<EnergyGoal[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Store full demo dataset separately so role-switching in Demo Mode filters cleanly
  const [demoStore, setDemoStore] = useState(() => buildDemoDataset());

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timerId) => clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    const timerId = toastTimersRef.current.get(id);
    if (timerId) {
      clearTimeout(timerId);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    const timerId = setTimeout(() => {
      toastTimersRef.current.delete(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
    toastTimersRef.current.set(id, timerId);
  }, []);

  const applyWorkspaceSnapshot = useCallback((ws: WorkspaceSnapshot) => {
    setOrganization(ws.organization);
    setDepartments(ws.departments ?? []);
    setReadings(ws.readings ?? []);
    setRates(ws.rates ?? []);
    setAlerts(ws.alerts ?? []);
    setWastageReports(ws.wastageReports ?? []);
    setRecommendations(ws.recommendations ?? []);
    setGoals(ws.goals ?? []);
    setUsers(ws.users ?? []);
    setAuditLogs(ws.auditLogs ?? []);
  }, []);

  const clearWorkspaceState = useCallback(() => {
    setUser(null);
    setOrganization(null);
    setDepartments([]);
    setReadings([]);
    setRates([]);
    setAlerts([]);
    setWastageReports([]);
    setRecommendations([]);
    setGoals([]);
    setUsers([]);
    setAuditLogs([]);
  }, []);

  const apiFetch = useCallback(
    async <T = Record<string, unknown>>(
      url: string,
      options: RequestInit & { tokenOverride?: string } = {}
    ): Promise<T> => {
      const { tokenOverride, ...fetchOptions } = options;
      const headers = new Headers(fetchOptions.headers);
      if (!headers.has('Content-Type') && fetchOptions.body) {
        headers.set('Content-Type', 'application/json');
      }
      headers.set('X-Requested-With', 'EnergyWiseSPA');
      const effectiveToken = tokenOverride ?? authToken;
      if (effectiveToken) {
        headers.set('Authorization', `Bearer ${effectiveToken}`);
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch(url, {
          ...fetchOptions,
          headers,
          credentials: 'include',
          signal: fetchOptions.signal ?? controller.signal,
        });
        const data = (await res.json().catch(() => ({}))) as T & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || `Request failed (${res.status})`);
        }
        return data;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw new Error('Request timed out. Please check your connection and try again.');
        }
        throw err;
      } finally {
        clearTimeout(timeoutId);
      }
    },
    [authToken]
  );

  const applyDemoRoleView = useCallback(
    (dataset: ReturnType<typeof buildDemoDataset>, role: UserRole) => {
      const targetUser =
        dataset.users.find((u) => u.role === role) ?? dataset.users[0];
      const isAdmin = targetUser.role === 'admin';
      const deptId = targetUser.departmentId;

      setUser(targetUser);
      applyWorkspaceSnapshot({
        organization: dataset.organization,
        departments: isAdmin
          ? dataset.departments
          : dataset.departments.filter((d) => d.id === deptId),
        readings: isAdmin
          ? dataset.readings
          : dataset.readings.filter((r) => r.departmentId === deptId),
        rates: dataset.rates,
        alerts: isAdmin
          ? dataset.alerts
          : dataset.alerts.filter((a) => a.departmentId === deptId),
        wastageReports: isAdmin
          ? dataset.wastageReports
          : dataset.wastageReports.filter((w) => w.departmentId === deptId),
        recommendations: isAdmin
          ? dataset.recommendations
          : dataset.recommendations.filter(
              (r) => r.departmentId === null || r.departmentId === deptId
            ),
        goals: isAdmin
          ? dataset.goals
          : dataset.goals.filter((g) => g.departmentId === null || g.departmentId === deptId),
        users: isAdmin ? dataset.users : [],
        auditLogs: [],
      });
    },
    [applyWorkspaceSnapshot]
  );

  const enterDemoMode = useCallback(
    (role: UserRole = 'admin') => {
      const fresh = buildDemoDataset();
      setDemoStore(fresh);
      setIsDemoMode(true);
      setAuthToken(null);
      applyDemoRoleView(fresh, role);
      setPage('dashboard');
      notify('info', 'Entered Demo Mode using 90-day simulated campus telemetry.');
    },
    [applyDemoRoleView, notify]
  );

  const switchDemoRole = useCallback(
    (role: UserRole) => {
      if (!isDemoMode) return;
      applyDemoRoleView(demoStore, role);
      setPage('dashboard');
      notify('info', `Switched Demo View to ${role.replace('_', ' ')} role.`);
    },
    [applyDemoRoleView, demoStore, isDemoMode, notify]
  );

  const exitDemoMode = useCallback(() => {
    setIsDemoMode(false);
    clearWorkspaceState();
    setPage('landing');
  }, [clearWorkspaceState]);

  const refreshWorkspace = useCallback(async () => {
    if (isDemoMode) return;
    const data = await apiFetch<WorkspaceSnapshot>('/api/workspace');
    applyWorkspaceSnapshot(data);
  }, [apiFetch, applyWorkspaceSnapshot, isDemoMode]);

  // Restore cookie session on mount or ?autostart=1 for automated test journeys
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' || params.get('demo') === '1') {
      enterDemoMode('admin');
      setLoading(false);
      return;
    }

    (async () => {
      try {
        const res = await fetch('/api/auth/session', { credentials: 'include' });
        if (res.ok && active) {
          const session = (await res.json()) as {
            authenticated: boolean;
            user: UserProfile | null;
            organization: Organization | null;
          };
          if (!session.authenticated || !session.user) {
            return;
          }
          setUser(session.user);
          setOrganization(session.organization);
          const wsRes = await fetch('/api/workspace', { credentials: 'include' });
          const ws = wsRes.ok ? ((await wsRes.json()) as WorkspaceSnapshot) : null;
          if (ws && active) {
            applyWorkspaceSnapshot(ws);
            setPage('dashboard');
          }
        }
      } catch {
        // Not signed in; stay on landing page
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [applyWorkspaceSnapshot, enterDemoMode]);

  const hydrateAfterAuth = useCallback(
    async (token: string, authUser: UserProfile) => {
      setIsDemoMode(false);
      setAuthToken(token);
      setUser(authUser);
      const ws = await apiFetch<WorkspaceSnapshot>('/api/workspace', { tokenOverride: token }).catch(
        () => null
      );
      if (ws) {
        applyWorkspaceSnapshot(ws);
      }
      setPage('dashboard');
    },
    [apiFetch, applyWorkspaceSnapshot]
  );

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      try {
        const data = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        await hydrateAfterAuth(data.token, data.user);
        notify('success', `Welcome back, ${data.user.fullName}.`);
        return true;
      } catch (err) {
        notify('error', (err as Error).message);
        return false;
      }
    },
    [apiFetch, hydrateAfterAuth, notify]
  );

  const registerWithEmail = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      password: string;
      organizationName?: string;
    }) => {
      try {
        const data = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        await hydrateAfterAuth(data.token, data.user);
        notify('success', 'Account created and workspace initialized.');
        return true;
      } catch (err) {
        notify('error', (err as Error).message);
        return false;
      }
    },
    [apiFetch, hydrateAfterAuth, notify]
  );

  const loginWithGoogle = useCallback(async () => {
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const data = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      await hydrateAfterAuth(data.token, data.user);
      notify('success', `Signed in with Google as ${data.user.fullName}.`);
      return true;
    } catch (err) {
      notify('error', (err as Error).message || 'Google Sign-In failed.');
      return false;
    }
  }, [apiFetch, hydrateAfterAuth, notify]);

  const logout = useCallback(async () => {
    if (isDemoMode) {
      exitDemoMode();
      notify('info', 'Exited Demo Mode.');
      return;
    }
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
      await signOut(auth).catch(() => undefined);
    } catch {
      // Ignore logout network error
    }
    setAuthToken(null);
    clearWorkspaceState();
    setPage('landing');
    notify('info', 'Signed out securely.');
  }, [apiFetch, clearWorkspaceState, exitDemoMode, isDemoMode, notify]);

  // =====================================
  // CRUD ACTIONS (LIVE DB vs ISOLATED DEMO)
  // =====================================
  const addReading: WorkspaceContextValue['addReading'] = useCallback(
    async (input) => {
      if (isDemoMode) {
        const calc = calculateReadingConsumption({
          readingType: input.readingType,
          consumptionKwh: input.consumptionKwh,
          currentMeterReading: input.meterReadingValue,
          previousMeterReading: input.previousMeterReading,
        });
        if (!calc.valid) {
          notify('error', calc.error || 'Invalid reading.');
          return false;
        }
        const dup = demoStore.readings.some(
          (r) =>
            r.departmentId === input.departmentId &&
            r.meterId.toUpperCase() === input.meterId.toUpperCase() &&
            r.readingDate === input.readingDate
        );
        if (dup) {
          notify('error', 'Duplicate reading for this department, meter ID, and date.');
          return false;
        }
        const rate = input.ratePerKwh ?? demoStore.organization.defaultRatePerKwh;
        const { estimatedCostInr } = calculateElectricityCost(calc.consumptionKwh, rate);
        const dept = demoStore.departments.find((d) => d.id === input.departmentId);
        const newReading: EnergyReading = {
          id: Date.now(),
          organizationId: demoStore.organization.id,
          departmentId: input.departmentId,
          departmentName: dept?.name,
          meterId: input.meterId.toUpperCase(),
          readingDate: input.readingDate,
          readingType: input.readingType,
          meterReadingValue: input.meterReadingValue ?? null,
          previousMeterReading: input.previousMeterReading ?? null,
          consumptionKwh: calc.consumptionKwh,
          ratePerKwh: rate,
          estimatedCostInr,
          peakKwh: Number((calc.consumptionKwh * 0.62).toFixed(1)),
          offPeakKwh: Number((calc.consumptionKwh * 0.38).toFixed(1)),
          notes: input.notes ?? null,
        };
        const updatedReadings = [newReading, ...demoStore.readings];
        const detected = detectEnergyAlerts(
          demoStore.departments,
          updatedReadings,
          demoStore.wastageReports,
          demoStore.organization.alertSpikeThresholdPct
        );
        const existingKeys = new Set(demoStore.alerts.map((a) => a.eventKey));
        const deptNameMap = new Map(demoStore.departments.map((d) => [d.id, d.name]));
        const newAlerts: EnergyAlert[] = detected
          .filter((c) => !existingKeys.has(c.eventKey))
          .map((c, i) => ({
            id: Date.now() + i,
            organizationId: demoStore.organization.id,
            departmentId: c.departmentId,
            departmentName: c.departmentId ? deptNameMap.get(c.departmentId) ?? 'Organization' : 'Organization',
            severity: c.severity,
            category: c.category,
            eventKey: c.eventKey,
            title: c.title,
            description: c.description,
            baselineKwh: c.baselineKwh,
            observedKwh: c.observedKwh,
            status: 'open',
            createdAt: new Date().toISOString(),
          }));

        const nextStore = {
          ...demoStore,
          readings: updatedReadings,
          alerts: [...newAlerts, ...demoStore.alerts],
        };
        setDemoStore(nextStore);
        applyDemoRoleView(nextStore, user?.role ?? 'admin');
        notify('success', 'Demo reading recorded locally (does not modify live database).');
        return true;
      }

      try {
        await apiFetch('/api/readings', { method: 'POST', body: JSON.stringify(input) });
        await refreshWorkspace();
        notify('success', 'Meter reading saved to database.');
        return true;
      } catch (err) {
        notify('error', (err as Error).message);
        return false;
      }
    },
    [apiFetch, applyDemoRoleView, demoStore, isDemoMode, notify, refreshWorkspace, user?.role]
  );

  const updateReading: WorkspaceContextValue['updateReading'] = useCallback(
    async (id, input) => {
      if (isDemoMode) {
        if (input.consumptionKwh < 0 || input.ratePerKwh <= 0) {
          notify('error', 'Consumption cannot be negative and rate must be positive.');
          return false;
        }
        const { estimatedCostInr } = calculateElectricityCost(input.consumptionKwh, input.ratePerKwh);
        const nextStore = {
          ...demoStore,
          readings: demoStore.readings.map((r) =>
            r.id === id
              ? {
                  ...r,
                  consumptionKwh: input.consumptionKwh,
                  ratePerKwh: input.ratePerKwh,
                  estimatedCostInr,
                  notes: input.notes ?? r.notes,
                }
              : r
          ),
        };
        setDemoStore(nextStore);
        applyDemoRoleView(nextStore, user?.role ?? 'admin');
        notify('success', 'Demo reading updated.');
        return true;
      }
      try {
        await apiFetch(`/api/readings/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
        await refreshWorkspace();
        notify('success', 'Meter reading updated.');
        return true;
      } catch (err) {
        notify('error', (err as Error).message);
        return false;
      }
    },
    [apiFetch, applyDemoRoleView, demoStore, isDemoMode, notify, refreshWorkspace, user?.role]
  );

  const deleteReading: WorkspaceContextValue['deleteReading'] = useCallback(
    async (id) => {
      if (isDemoMode) {
        const nextStore = {
          ...demoStore,
          readings: demoStore.readings.filter((r) => r.id !== id),
        };
        setDemoStore(nextStore);
        applyDemoRoleView(nextStore, user?.role ?? 'admin');
        notify('success', 'Demo reading deleted.');
        return true;
      }
      try {
        await apiFetch(`/api/readings/${id}`, { method: 'DELETE' });
        await refreshWorkspace();
        notify('success', 'Meter reading deleted.');
        return true;
      } catch (err) {
        notify('error', (err as Error).message);
        return false;
      }
    },
    [apiFetch, applyDemoRoleView, demoStore, isDemoMode, notify, refreshWorkspace, user?.role]
  );

  const importReadingsCsv: WorkspaceContextValue['importReadingsCsv'] = useCallback(
    async (csvText) => {
      if (isDemoMode) {
        const existingKeys = new Set(
          demoStore.readings.map(
            (r) => `${r.departmentId}::${r.meterId.toUpperCase()}::${r.readingDate}`
          )
        );
        const summary = parseAndValidateReadingsCsv(
          csvText,
          demoStore.departments,
          existingKeys,
          demoStore.organization.defaultRatePerKwh
        );
        if (summary.parsedRecords.length > 0) {
          const added: EnergyReading[] = summary.parsedRecords.map((rec, i) => ({
            id: Date.now() + i,
            organizationId: demoStore.organization.id,
            departmentId: rec.departmentId,
            departmentName: rec.departmentName,
            meterId: rec.meterId,
            readingDate: rec.readingDate,
            readingType: rec.readingType,
            meterReadingValue: rec.meterReadingValue,
            previousMeterReading: rec.previousMeterReading,
            consumptionKwh: rec.consumptionKwh,
            ratePerKwh: rec.ratePerKwh,
            estimatedCostInr: rec.estimatedCostInr,
            peakKwh: rec.peakKwh,
            offPeakKwh: rec.offPeakKwh,
          }));
          const nextStore = {
            ...demoStore,
            readings: [...added, ...demoStore.readings],
          };
          setDemoStore(nextStore);
          applyDemoRoleView(nextStore, user?.role ?? 'admin');
        }
        notify(
          summary.importedCount > 0 ? 'success' : 'error',
          `CSV processed: ${summary.importedCount} imported, ${summary.failedCount} failed, ${summary.duplicateCount} duplicates.`
        );
        return summary;
      }

      try {
        const summary = await apiFetch<CsvImportSummary>('/api/readings/import-csv', {
          method: 'POST',
          body: JSON.stringify({ csvText }),
        });
        await refreshWorkspace();
        notify(
          summary.importedCount > 0 ? 'success' : 'error',
          `CSV imported: ${summary.importedCount} saved, ${summary.failedCount} failed, ${summary.duplicateCount} duplicates.`
        );
        return summary;
      } catch (err) {
        notify('error', (err as Error).message);
        return null;
      }
    },
    [apiFetch, applyDemoRoleView, demoStore, isDemoMode, notify, refreshWorkspace, user?.role]
  );

  const saveDepartment: WorkspaceContextValue['saveDepartment'] = useCallback(
    async (dept, existingId) => {
      if (isDemoMode) {
        if (existingId) {
          const nextStore = {
            ...demoStore,
            departments: demoStore.departments.map((d) =>
              d.id === existingId ? { ...d, ...dept } : d
            ),
          };
          setDemoStore(nextStore);
          applyDemoRoleView(nextStore, user?.role ?? 'admin');
          notify('success', 'Demo department updated.');
        } else {
          const created: Department = {
            id: Date.now(),
            organizationId: demoStore.organization.id,
            ...dept,
          };
          const nextStore = {
            ...demoStore,
            departments: [...demoStore.departments, created],
          };
          setDemoStore(nextStore);
          applyDemoRoleView(nextStore, user?.role ?? 'admin');
          notify('success', 'Demo department added.');
        }
        return true;
      }

      try {
        if (existingId) {
          await apiFetch(`/api/departments/${existingId}`, {
            method: 'PATCH',
            body: JSON.stringify(dept),
          });
          notify('success', 'Department updated.');
        } else {
          await apiFetch('/api/departments', {
            method: 'POST',
            body: JSON.stringify(dept),
          });
          notify('success', 'Department created.');
        }
        await refreshWorkspace();
        return true;
      } catch (err) {
        notify('error', (err as Error).message);
        return false;
      }
    },
    [apiFetch, applyDemoRoleView, demoStore, isDemoMode, notify, refreshWorkspace, user?.role]
  );

  const deleteDepartment: WorkspaceContextValue['deleteDepartment'] = useCallback(
    async (id) => {
      if (isDemoMode) {
        const nextStore = {
          ...demoStore,
          departments: demoStore.departments.filter((d) => d.id !== id),
          readings: demoStore.readings.filter((r) => r.departmentId !== id),
        };
        setDemoStore(nextStore);
        applyDemoRoleView(nextStore, user?.role ?? 'admin');
        notify('success', 'Demo department deleted.');
        return true;
      }
      try {
        await apiFetch(`/api/departments/${id}`, { method: 'DELETE' });
        await refreshWorkspace();
        notify('success', 'Department deleted.');
        return true;
      } catch (err) {
        notify('error', (err as Error).message);
        return false;
      }
    },
    [apiFetch, applyDemoRoleView, demoStore, isDemoMode, notify, refreshWorkspace, user?.role]
  );

  const submitWastageReport: WorkspaceContextValue['submitWastageReport'] = useCallback(
    async (input) => {
      if (isDemoMode) {
        const dept = demoStore.departments.find((d) => d.id === input.departmentId);
        const created: WastageReport = {
          id: Date.now(),
          organizationId: demoStore.organization.id,
          departmentId: input.departmentId,
          departmentName: dept?.name,
          reportedByProfileId: user?.id ?? null,
          reporterName: user?.fullName ?? 'Demo User',
          location: input.location,
          category: input.category,
          description: input.description,
          reportedAt: formatUtcTimestamp(),
          imageDataUrl: input.imageDataUrl ?? null,
          status: 'pending',
        };
        const nextStore = {
          ...demoStore,
          wastageReports: [created, ...demoStore.wastageReports],
        };
        setDemoStore(nextStore);
        applyDemoRoleView(nextStore, user?.role ?? 'admin');
        notify('success', 'Wastage report submitted in Demo Mode.');
        return true;
      }
      try {
        await apiFetch('/api/wastage-reports', { method: 'POST', body: JSON.stringify(input) });
        await refreshWorkspace();
        notify('success', 'Wastage report submitted.');
        return true;
      } catch (err) {
        notify('error', (err as Error).message);
        return false;
      }
    },
    [apiFetch, applyDemoRoleView, demoStore, isDemoMode, notify, refreshWorkspace, user?.fullName, user?.id, user?.role]
  );

  const updateWastageStatus: WorkspaceContextValue['updateWastageStatus'] = useCallback(
    async (id, status, adminNotes) => {
      if (isDemoMode) {
        const nextStore = {
          ...demoStore,
          wastageReports: demoStore.wastageReports.map((w) =>
            w.id === id ? { ...w, status, adminNotes: adminNotes ?? w.adminNotes } : w
          ),
        };
        setDemoStore(nextStore);
        applyDemoRoleView(nextStore, user?.role ?? 'admin');
        notify('success', `Report marked ${status.replace('_', ' ')}.`);
        return true;
      }
      try {
        await apiFetch(`/api/wastage-reports/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status, adminNotes }),
        });
        await refreshWorkspace();
        notify('success', 'Wastage report status updated.');
        return true;
      } catch (err) {
        notify('error', (err as Error).message);
        return false;
      }
    },
    [apiFetch, applyDemoRoleView, demoStore, isDemoMode, notify, refreshWorkspace, user?.role]
  );

  const resolveAlert: WorkspaceContextValue['resolveAlert'] = useCallback(
    async (id, resolutionNotes) => {
      if (isDemoMode) {
        const nextStore = {
          ...demoStore,
          alerts: demoStore.alerts.map((a) =>
            a.id === id
              ? {
                  ...a,
                  status: 'resolved' as const,
                  resolutionNotes,
                  resolvedAt: new Date().toISOString(),
                }
              : a
          ),
        };
        setDemoStore(nextStore);
        applyDemoRoleView(nextStore, user?.role ?? 'admin');
        notify('success', 'Alert marked as resolved.');
        return true;
      }
      try {
        await apiFetch(`/api/alerts/${id}/resolve`, {
          method: 'PATCH',
          body: JSON.stringify({ resolutionNotes }),
        });
        await refreshWorkspace();
        notify('success', 'Alert marked as resolved.');
        return true;
      } catch (err) {
        notify('error', (err as Error).message);
        return false;
      }
    },
    [apiFetch, applyDemoRoleView, demoStore, isDemoMode, notify, refreshWorkspace, user?.role]
  );

  const runAiAnalysis: WorkspaceContextValue['runAiAnalysis'] = useCallback(async () => {
    if (isDemoMode) {
      try {
        const res = await apiFetch<{
          engine: string;
          analyzedAt: string;
          fallbackReason?: string | null;
          recommendations?: AIRecommendation[];
        }>('/api/demo/analyze', {
          method: 'POST',
          body: JSON.stringify({
            organization: demoStore.organization,
            departments: demoStore.departments,
            readings: demoStore.readings.slice(0, 450),
            alerts: demoStore.alerts,
            wastageReports: demoStore.wastageReports,
          }),
        });
        const mapped: AIRecommendation[] = (res.recommendations ?? []).map((r, idx) => ({
          ...r,
          id: idx + 1,
          organizationId: demoStore.organization.id,
          analyzedAt: res.analyzedAt,
        }));
        const nextStore = { ...demoStore, recommendations: mapped };
        setDemoStore(nextStore);
        applyDemoRoleView(nextStore, user?.role ?? 'admin');
        notify(
          'success',
          `Analysis completed via ${res.engine === 'gemini_ai' ? 'Gemini AI' : 'Rule-Based Energy Engine'}.`
        );
        return {
          engine: res.engine,
          analyzedAt: res.analyzedAt,
          fallbackReason: res.fallbackReason,
        };
      } catch {
        const fallback = runRuleBasedAnalysis(
          demoStore.organization,
          demoStore.departments,
          demoStore.readings,
          demoStore.alerts,
          demoStore.wastageReports
        );
        const now = new Date().toISOString();
        const mapped: AIRecommendation[] = fallback.map((r, idx) => ({
          ...r,
          id: idx + 1,
          organizationId: demoStore.organization.id,
          analyzedAt: now,
        }));
        const nextStore = { ...demoStore, recommendations: mapped };
        setDemoStore(nextStore);
        applyDemoRoleView(nextStore, user?.role ?? 'admin');
        return {
          engine: 'rule_based',
          analyzedAt: now,
          fallbackReason: 'Offline rule-based analysis executed.',
        };
      }
    }

    try {
      const res = await apiFetch<{
        engine: string;
        analyzedAt: string;
        fallbackReason?: string | null;
      }>('/api/ai/analyze', { method: 'POST' });
      await refreshWorkspace();
      notify(
        'success',
        `Analysis completed via ${res.engine === 'gemini_ai' ? 'Gemini AI' : 'Rule-Based Energy Engine'}.`
      );
      return {
        engine: res.engine,
        analyzedAt: res.analyzedAt,
        fallbackReason: res.fallbackReason,
      };
    } catch (err) {
      notify('error', (err as Error).message);
      return null;
    }
  }, [apiFetch, applyDemoRoleView, demoStore, isDemoMode, notify, refreshWorkspace, user?.role]);

  const updateOrganizationSettings: WorkspaceContextValue['updateOrganizationSettings'] = useCallback(
    async (patch) => {
      if (isDemoMode) {
        const nextStore = {
          ...demoStore,
          organization: { ...demoStore.organization, ...patch },
        };
        setDemoStore(nextStore);
        applyDemoRoleView(nextStore, user?.role ?? 'admin');
        notify('success', 'Demo organization settings updated.');
        return true;
      }
      try {
        await apiFetch('/api/organization', { method: 'PATCH', body: JSON.stringify(patch) });
        await refreshWorkspace();
        notify('success', 'Organization settings saved.');
        return true;
      } catch (err) {
        notify('error', (err as Error).message);
        return false;
      }
    },
    [apiFetch, applyDemoRoleView, demoStore, isDemoMode, notify, refreshWorkspace, user?.role]
  );

  const addElectricityRate: WorkspaceContextValue['addElectricityRate'] = useCallback(
    async (input) => {
      if (isDemoMode) {
        const nextRate: ElectricityRate = {
          id: Date.now(),
          organizationId: demoStore.organization.id,
          name: input.name,
          ratePerKwh: input.ratePerKwh,
          fixedChargeInr: input.fixedChargeInr,
          peakMultiplier: 1.2,
          offPeakMultiplier: 0.85,
          effectiveFrom: input.effectiveFrom,
          isActive: true,
        };
        const nextStore = {
          ...demoStore,
          organization: {
            ...demoStore.organization,
            defaultRatePerKwh: input.ratePerKwh,
            fixedMonthlyChargeInr: input.fixedChargeInr,
          },
          rates: [nextRate, ...demoStore.rates.map((r) => ({ ...r, isActive: false }))],
        };
        setDemoStore(nextStore);
        applyDemoRoleView(nextStore, user?.role ?? 'admin');
        notify('success', 'Tariff updated in Demo Mode.');
        return true;
      }
      try {
        await apiFetch('/api/rates', { method: 'POST', body: JSON.stringify(input) });
        await refreshWorkspace();
        notify('success', 'Electricity rate configured.');
        return true;
      } catch (err) {
        notify('error', (err as Error).message);
        return false;
      }
    },
    [apiFetch, applyDemoRoleView, demoStore, isDemoMode, notify, refreshWorkspace, user?.role]
  );

  const createEnergyGoal: WorkspaceContextValue['createEnergyGoal'] = useCallback(
    async (input) => {
      if (isDemoMode) {
        const created: EnergyGoal = {
          id: Date.now(),
          organizationId: demoStore.organization.id,
          ...input,
          status: 'active',
        };
        const nextStore = { ...demoStore, goals: [created, ...demoStore.goals] };
        setDemoStore(nextStore);
        applyDemoRoleView(nextStore, user?.role ?? 'admin');
        notify('success', 'Energy reduction goal added.');
        return true;
      }
      try {
        await apiFetch('/api/goals', { method: 'POST', body: JSON.stringify(input) });
        await refreshWorkspace();
        notify('success', 'Energy goal saved.');
        return true;
      } catch (err) {
        notify('error', (err as Error).message);
        return false;
      }
    },
    [apiFetch, applyDemoRoleView, demoStore, isDemoMode, notify, refreshWorkspace, user?.role]
  );

  const createUserByAdmin: WorkspaceContextValue['createUserByAdmin'] = useCallback(
    async (input) => {
      if (isDemoMode) {
        notify('info', 'User creation is simulated in Demo Mode; sign in with an organization account to persist users.');
        return false;
      }
      try {
        await apiFetch('/api/users', { method: 'POST', body: JSON.stringify(input) });
        await refreshWorkspace();
        notify('success', `User ${input.email} created.`);
        return true;
      } catch (err) {
        notify('error', (err as Error).message);
        return false;
      }
    },
    [apiFetch, isDemoMode, notify, refreshWorkspace]
  );

  const updateUserByAdmin: WorkspaceContextValue['updateUserByAdmin'] = useCallback(
    async (id, patch) => {
      if (isDemoMode) {
        notify('info', 'Switch Demo Roles from the header switcher to preview role permissions.');
        return false;
      }
      try {
        await apiFetch(`/api/users/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
        await refreshWorkspace();
        notify('success', 'User permissions updated.');
        return true;
      } catch (err) {
        notify('error', (err as Error).message);
        return false;
      }
    },
    [apiFetch, isDemoMode, notify, refreshWorkspace]
  );

  const performances = useMemo(
    () => departments.map((d) => calculateDepartmentPerformance(d, readings)),
    [departments, readings]
  );

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      page,
      setPage,
      isDemoMode,
      loading,
      user,
      organization,
      departments,
      readings,
      rates,
      alerts,
      wastageReports,
      recommendations,
      goals,
      users,
      auditLogs,
      performances,
      toasts,
      dismissToast,
      notify,
      enterDemoMode,
      switchDemoRole,
      exitDemoMode,
      loginWithEmail,
      registerWithEmail,
      loginWithGoogle,
      logout,
      refreshWorkspace,
      addReading,
      updateReading,
      deleteReading,
      importReadingsCsv,
      saveDepartment,
      deleteDepartment,
      submitWastageReport,
      updateWastageStatus,
      resolveAlert,
      runAiAnalysis,
      updateOrganizationSettings,
      addElectricityRate,
      createEnergyGoal,
      createUserByAdmin,
      updateUserByAdmin,
    }),
    [
      page,
      isDemoMode,
      loading,
      user,
      organization,
      departments,
      readings,
      rates,
      alerts,
      wastageReports,
      recommendations,
      goals,
      users,
      auditLogs,
      performances,
      toasts,
      dismissToast,
      notify,
      enterDemoMode,
      switchDemoRole,
      exitDemoMode,
      loginWithEmail,
      registerWithEmail,
      loginWithGoogle,
      logout,
      refreshWorkspace,
      addReading,
      updateReading,
      deleteReading,
      importReadingsCsv,
      saveDepartment,
      deleteDepartment,
      submitWastageReport,
      updateWastageStatus,
      resolveAlert,
      runAiAnalysis,
      updateOrganizationSettings,
      addElectricityRate,
      createEnergyGoal,
      createUserByAdmin,
      updateUserByAdmin,
    ]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
};
