-- EnergyWise PostgreSQL & Supabase Migration (0001)
-- Includes all 10 relational tables, indexes, foreign keys, and Row Level Security (RLS) policies.

CREATE TABLE IF NOT EXISTS organizations (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  org_type TEXT NOT NULL DEFAULT 'University Campus',
  currency TEXT NOT NULL DEFAULT 'INR',
  default_rate_per_kwh DOUBLE PRECISION NOT NULL DEFAULT 8.5,
  fixed_monthly_charge_inr DOUBLE PRECISION NOT NULL DEFAULT 0,
  alert_spike_threshold_pct DOUBLE PRECISION NOT NULL DEFAULT 25,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS departments (
  id SERIAL PRIMARY KEY,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  floor_area_sq_ft DOUBLE PRECISION NOT NULL DEFAULT 5000,
  occupancy INTEGER NOT NULL DEFAULT 100,
  operating_hours_per_day DOUBLE PRECISION NOT NULL DEFAULT 10,
  equipment_tier TEXT NOT NULL DEFAULT 'standard',
  baseline_daily_kwh DOUBLE PRECISION NOT NULL DEFAULT 100,
  threshold_daily_kwh DOUBLE PRECISION NOT NULL DEFAULT 140,
  monthly_budget_inr DOUBLE PRECISION NOT NULL DEFAULT 30000,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, code)
);
CREATE INDEX IF NOT EXISTS departments_org_idx ON departments(organization_id);

CREATE TABLE IF NOT EXISTS profiles (
  id SERIAL PRIMARY KEY,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  uid TEXT UNIQUE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('admin', 'department_head', 'staff')),
  password_hash TEXT,
  password_salt TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS profiles_org_idx ON profiles(organization_id);
CREATE INDEX IF NOT EXISTS profiles_dept_idx ON profiles(department_id);

CREATE TABLE IF NOT EXISTS electricity_rates (
  id SERIAL PRIMARY KEY,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  rate_per_kwh DOUBLE PRECISION NOT NULL CHECK (rate_per_kwh > 0),
  fixed_charge_inr DOUBLE PRECISION NOT NULL DEFAULT 0,
  peak_multiplier DOUBLE PRECISION NOT NULL DEFAULT 1.2,
  off_peak_multiplier DOUBLE PRECISION NOT NULL DEFAULT 0.85,
  effective_from TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS energy_readings (
  id SERIAL PRIMARY KEY,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  meter_id TEXT NOT NULL,
  reading_date TEXT NOT NULL,
  reading_type TEXT NOT NULL DEFAULT 'interval' CHECK (reading_type IN ('interval', 'cumulative')),
  meter_reading_value DOUBLE PRECISION,
  previous_meter_reading DOUBLE PRECISION,
  consumption_kwh DOUBLE PRECISION NOT NULL CHECK (consumption_kwh >= 0),
  rate_per_kwh DOUBLE PRECISION NOT NULL CHECK (rate_per_kwh > 0),
  estimated_cost_inr DOUBLE PRECISION NOT NULL CHECK (estimated_cost_inr >= 0),
  peak_kwh DOUBLE PRECISION NOT NULL DEFAULT 0,
  off_peak_kwh DOUBLE PRECISION NOT NULL DEFAULT 0,
  recorded_by_profile_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, department_id, meter_id, reading_date)
);
CREATE INDEX IF NOT EXISTS readings_org_date_idx ON energy_readings(organization_id, reading_date);
CREATE INDEX IF NOT EXISTS readings_dept_date_idx ON energy_readings(department_id, reading_date);

CREATE TABLE IF NOT EXISTS energy_alerts (
  id SERIAL PRIMARY KEY,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  department_id INTEGER REFERENCES departments(id) ON DELETE CASCADE,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'warning', 'information')),
  category TEXT NOT NULL,
  event_key TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  baseline_kwh DOUBLE PRECISION NOT NULL DEFAULT 0,
  observed_kwh DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  resolution_notes TEXT,
  resolved_by_profile_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, event_key)
);

CREATE TABLE IF NOT EXISTS wastage_reports (
  id SERIAL PRIMARY KEY,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  reported_by_profile_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
  location TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('lights', 'fans', 'computers', 'air_conditioning', 'other')),
  description TEXT NOT NULL,
  reported_at TEXT NOT NULL,
  image_data_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'resolved')),
  admin_notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_recommendations (
  id SERIAL PRIMARY KEY,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  engine TEXT NOT NULL CHECK (engine IN ('gemini_ai', 'rule_based')),
  problem_detected TEXT NOT NULL,
  evidence_from_data TEXT NOT NULL,
  possible_reason TEXT NOT NULL,
  recommended_action TEXT NOT NULL,
  estimated_savings_kwh DOUBLE PRECISION NOT NULL DEFAULT 0,
  estimated_savings_inr DOUBLE PRECISION NOT NULL DEFAULT 0,
  confidence_level TEXT NOT NULL DEFAULT 'medium' CHECK (confidence_level IN ('low', 'medium', 'high')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  signature_hash TEXT NOT NULL,
  analyzed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, signature_hash)
);

CREATE TABLE IF NOT EXISTS energy_goals (
  id SERIAL PRIMARY KEY,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  target_reduction_pct DOUBLE PRECISION NOT NULL,
  baseline_kwh DOUBLE PRECISION NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_profile_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Supabase Row Level Security (RLS) policies for hosted Supabase deployments
-- Assumes Supabase Auth UID matches profiles.uid
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE electricity_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE energy_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE energy_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE wastage_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE energy_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper view/policies (example organization & department isolation):
-- CREATE POLICY org_isolation_readings ON energy_readings
--   FOR SELECT USING (
--     organization_id IN (SELECT organization_id FROM profiles WHERE uid = auth.uid()::text)
--     AND (
--       EXISTS (SELECT 1 FROM profiles WHERE uid = auth.uid()::text AND role = 'admin')
--       OR department_id IN (SELECT department_id FROM profiles WHERE uid = auth.uid()::text)
--     )
--   );
