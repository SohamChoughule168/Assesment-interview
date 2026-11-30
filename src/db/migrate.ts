export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS operational_pods (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS employees (
  id SERIAL PRIMARY KEY,
  employee_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'CX Specialist',
  pod_id INTEGER NOT NULL REFERENCES operational_pods(id) ON DELETE RESTRICT,
  weekly_off_count INTEGER NOT NULL DEFAULT 1,
  max_consecutive_days INTEGER NOT NULL DEFAULT 6,
  preferred_weekly_off_days JSONB NOT NULL DEFAULT '[0]'::jsonb,
  shift_preference TEXT NOT NULL DEFAULT 'GENERAL',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  joined_date TEXT NOT NULL DEFAULT '2025-01-15',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_employees_pod ON employees(pod_id);

CREATE TABLE IF NOT EXISTS pod_leads (
  id SERIAL PRIMARY KEY,
  pod_id INTEGER NOT NULL REFERENCES operational_pods(id) ON DELETE CASCADE,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  assigned_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pod_leads_pod_emp ON pod_leads(pod_id, employee_id);

CREATE TABLE IF NOT EXISTS brands (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'D2C Lifestyle',
  tier TEXT NOT NULL DEFAULT 'GROWTH',
  operating_calendar_type TEXT NOT NULL DEFAULT 'SUNDAYS_AND_HOLIDAYS_OFF',
  custom_operating_days JSONB NOT NULL DEFAULT '[1,2,3,4,5,6]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS processes (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  default_calendar_type TEXT NOT NULL DEFAULT 'SUNDAYS_AND_HOLIDAYS_OFF',
  default_min_staff INTEGER NOT NULL DEFAULT 1,
  priority INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS brand_process_rules (
  id SERIAL PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  process_id INTEGER NOT NULL REFERENCES processes(id) ON DELETE CASCADE,
  operating_calendar_type TEXT NOT NULL DEFAULT 'SUNDAYS_AND_HOLIDAYS_OFF',
  custom_operating_days JSONB NOT NULL DEFAULT '[1,2,3,4,5,6]'::jsonb,
  min_staff_required INTEGER NOT NULL DEFAULT 1,
  day_specific_min_staff JSONB NOT NULL DEFAULT '{}'::jsonb,
  shift_window TEXT NOT NULL DEFAULT 'GENERAL',
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_brand_process_rule ON brand_process_rules(brand_id, process_id);
CREATE INDEX IF NOT EXISTS idx_bpr_brand ON brand_process_rules(brand_id);

CREATE TABLE IF NOT EXISTS coverage_requirements (
  id SERIAL PRIMARY KEY,
  brand_process_rule_id INTEGER NOT NULL REFERENCES brand_process_rules(id) ON DELETE CASCADE,
  day_of_week INTEGER,
  specific_date TEXT,
  min_staff INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_cov_req_rule ON coverage_requirements(brand_process_rule_id);

CREATE TABLE IF NOT EXISTS employee_assignments (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  process_id INTEGER NOT NULL REFERENCES processes(id) ON DELETE CASCADE,
  assignment_role TEXT NOT NULL DEFAULT 'PRIMARY',
  allocation_weight INTEGER NOT NULL DEFAULT 100,
  is_primary_brand_owner BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_emp_brand_process ON employee_assignments(employee_id, brand_id, process_id);
CREATE INDEX IF NOT EXISTS idx_emp_assign_emp ON employee_assignments(employee_id);
CREATE INDEX IF NOT EXISTS idx_emp_assign_brand ON employee_assignments(brand_id);

CREATE TABLE IF NOT EXISTS employee_availability (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'UNAVAILABLE',
  reason TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT 'Operations Manager',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_emp_avail_date ON employee_availability(employee_id, date);
CREATE INDEX IF NOT EXISTS idx_emp_avail_date ON employee_availability(date);

CREATE TABLE IF NOT EXISTS weekly_offs (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL,
  is_preferred BOOLEAN NOT NULL DEFAULT TRUE,
  is_fixed BOOLEAN NOT NULL DEFAULT FALSE,
  effective_from TEXT NOT NULL DEFAULT '2025-01-01'
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_weekly_off_emp_day ON weekly_offs(employee_id, day_of_week);

CREATE TABLE IF NOT EXISTS public_holidays (
  id SERIAL PRIMARY KEY,
  date TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  region TEXT NOT NULL DEFAULT 'National',
  is_optional BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS planned_leaves (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  leave_type TEXT NOT NULL DEFAULT 'CASUAL',
  status TEXT NOT NULL DEFAULT 'PENDING',
  reason TEXT NOT NULL DEFAULT '',
  approved_by TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_leaves_emp ON planned_leaves(employee_id);

CREATE TABLE IF NOT EXISTS comp_offs (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  earned_date TEXT NOT NULL,
  comp_off_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'APPROVED',
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_compoff_emp ON comp_offs(employee_id);

CREATE TABLE IF NOT EXISTS rosters (
  id SERIAL PRIMARY KEY,
  month INTEGER NOT NULL,
  year INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  coverage_percent REAL NOT NULL DEFAULT 0,
  total_conflicts INTEGER NOT NULL DEFAULT 0,
  critical_conflicts INTEGER NOT NULL DEFAULT 0,
  soft_score REAL NOT NULL DEFAULT 0,
  generated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  published_at TIMESTAMP,
  created_by TEXT NOT NULL DEFAULT 'Operations Manager',
  notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_rosters_month_year ON rosters(year, month);

CREATE TABLE IF NOT EXISTS roster_entries (
  id SERIAL PRIMARY KEY,
  roster_id INTEGER NOT NULL REFERENCES rosters(id) ON DELETE CASCADE,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'WORKING',
  brand_id INTEGER REFERENCES brands(id) ON DELETE SET NULL,
  process_id INTEGER REFERENCES processes(id) ON DELETE SET NULL,
  assigned_allocations JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_manual_override BOOLEAN NOT NULL DEFAULT FALSE,
  override_reason TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_roster_emp_date ON roster_entries(roster_id, employee_id, date);
CREATE INDEX IF NOT EXISTS idx_roster_entries_roster ON roster_entries(roster_id);
CREATE INDEX IF NOT EXISTS idx_roster_entries_date ON roster_entries(date);

CREATE TABLE IF NOT EXISTS scheduling_conflicts (
  id SERIAL PRIMARY KEY,
  roster_id INTEGER NOT NULL REFERENCES rosters(id) ON DELETE CASCADE,
  severity TEXT NOT NULL,
  category TEXT NOT NULL,
  date TEXT NOT NULL,
  employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  brand_id INTEGER REFERENCES brands(id) ON DELETE SET NULL,
  process_id INTEGER REFERENCES processes(id) ON DELETE SET NULL,
  explanation TEXT NOT NULL,
  suggested_resolution TEXT NOT NULL,
  recommended_backups JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_conflicts_roster ON scheduling_conflicts(roster_id);
CREATE INDEX IF NOT EXISTS idx_conflicts_date ON scheduling_conflicts(date);

CREATE TABLE IF NOT EXISTS roster_audit_logs (
  id SERIAL PRIMARY KEY,
  roster_id INTEGER REFERENCES rosters(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT 'Operations Manager',
  summary TEXT NOT NULL,
  before_state JSONB,
  after_state JSONB,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_roster ON roster_audit_logs(roster_id);
`;
