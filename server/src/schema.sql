-- KHG Deal Desk – PostgreSQL schema
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('admin', 'manager', 'sc')),
  branch        TEXT,
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- rates, scheme_cfg, ew_prices, ew_plans  (JSON documents edited from Admin)
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_by INTEGER REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS variants (
  id         SERIAL PRIMARY KEY,
  model      TEXT NOT NULL,
  fuel       CHAR(1) NOT NULL CHECK (fuel IN ('P', 'D', 'C', 'E')),
  cc         INTEGER,
  trans      TEXT,
  variant    TEXT NOT NULL,
  code       TEXT,                     -- Hyundai spec code, used to match price-list uploads
  dpc        NUMERIC(14, 2) NOT NULL DEFAULT 0,
  dm         NUMERIC(14, 2) NOT NULL DEFAULT 0,
  ex         NUMERIC(14, 2) NOT NULL DEFAULT 0,
  sot        NUMERIC(12, 2) NOT NULL DEFAULT 0,
  rmk        NUMERIC(12, 2) NOT NULL DEFAULT 0,
  kit        NUMERIC(12, 2) NOT NULL DEFAULT 0,
  usage      TEXT NOT NULL DEFAULT 'Private' CHECK (usage IN ('Private', 'Taxi')),
  seats      INTEGER NOT NULL DEFAULT 5,
  ew_group   TEXT,
  ew_ft      TEXT,
  scheme_key TEXT,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  sort       INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS variants_code ON variants (replace(code, ' ', ''));

CREATE TABLE IF NOT EXISTS schemes (
  key   TEXT PRIMARY KEY,
  model TEXT NOT NULL,
  trim  TEXT,
  gst   NUMERIC(5, 4) NOT NULL,
  cash  NUMERIC(12, 2) NOT NULL DEFAULT 0,
  diw   NUMERIC(12, 2) NOT NULL DEFAULT 0,
  exch  NUMERIC(12, 2) NOT NULL DEFAULT 0,
  scrap NUMERIC(12, 2) NOT NULL DEFAULT 0,
  upg   NUMERIC(12, 2) NOT NULL DEFAULT 0,
  govt  NUMERIC(12, 2) NOT NULL DEFAULT 0,
  corp  NUMERIC(12, 2) NOT NULL DEFAULT 0,
  rur   NUMERIC(12, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS accessories (
  id         SERIAL PRIMARY KEY,
  model      TEXT NOT NULL,
  category   TEXT,
  part_no    TEXT NOT NULL,
  name       TEXT NOT NULL,
  applicable TEXT,
  ndp        NUMERIC(12, 2) NOT NULL DEFAULT 0,
  mrp        NUMERIC(12, 2) NOT NULL DEFAULT 0,
  khg        NUMERIC(12, 2) NOT NULL DEFAULT 0,
  price      NUMERIC(12, 2) NOT NULL DEFAULT 0,  -- price charged to customer (incl GST)
  margin     NUMERIC(12, 2) NOT NULL DEFAULT 0   -- price / 1.18 - NDP
);
CREATE INDEX IF NOT EXISTS accessories_model ON accessories (model);

CREATE TABLE IF NOT EXISTS deals (
  id          SERIAL PRIMARY KEY,
  deal_no     TEXT UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by  INTEGER NOT NULL REFERENCES users(id),
  branch      TEXT,
  customer    TEXT,
  mobile      TEXT,
  variant_id  INTEGER REFERENCES variants(id),
  vehicle     TEXT,
  inputs      JSONB NOT NULL,
  snapshot    JSONB NOT NULL,   -- priced variant at the time of the deal
  result      JSONB NOT NULL,   -- full deal calculation
  total       NUMERIC(14, 2),
  discount    NUMERIC(14, 2),
  net_price   NUMERIC(14, 2),
  margin      NUMERIC(14, 2),
  payout      NUMERIC(14, 2),
  decision    TEXT,
  status      TEXT NOT NULL DEFAULT 'Pending'
              CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Booked', 'Delivered', 'Lost')),
  approved_by INTEGER REFERENCES users(id),
  approved_at TIMESTAMPTZ,
  remarks     TEXT
);
CREATE INDEX IF NOT EXISTS deals_status ON deals (status);
CREATE INDEX IF NOT EXISTS deals_created ON deals (created_at DESC);

CREATE TABLE IF NOT EXISTS audit_log (
  id        SERIAL PRIMARY KEY,
  at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id   INTEGER REFERENCES users(id),
  action    TEXT NOT NULL,
  entity    TEXT,
  entity_id TEXT,
  detail    JSONB
);

-- sales consultant / team leader names on each deal (added Nov-26)
ALTER TABLE deals ADD COLUMN IF NOT EXISTS sc_name TEXT;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS tl_name TEXT;

-- billing: one record per booked deal, with vehicle / customer / insurance / finance details and payments (added Nov-26)
CREATE TABLE IF NOT EXISTS billings (
  id           SERIAL PRIMARY KEY,
  deal_id      INTEGER NOT NULL UNIQUE REFERENCES deals(id),
  invoice_no   TEXT,
  invoice_date DATE,                 -- billing month for reports comes from this
  delivery_date DATE,
  chassis_no   TEXT, engine_no TEXT, reg_no TEXT, color TEXT,
  cust_name    TEXT, cust_address TEXT, cust_city TEXT, cust_pincode TEXT,
  cust_pan     TEXT, cust_gstin TEXT, cust_email TEXT,
  insurer      TEXT, policy_no TEXT,
  financier    TEXT, loan_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  other_income  NUMERIC(14, 2) NOT NULL DEFAULT 0,   -- actuals on top of the deal margin
  other_expense NUMERIC(14, 2) NOT NULL DEFAULT 0,
  adjustment_note TEXT,
  remarks      TEXT,
  created_by   INTEGER REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by   INTEGER REFERENCES users(id),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS billings_invoice_date ON billings (invoice_date);

CREATE TABLE IF NOT EXISTS billing_payments (
  id         SERIAL PRIMARY KEY,
  billing_id INTEGER NOT NULL REFERENCES billings(id) ON DELETE CASCADE,
  paid_on    DATE NOT NULL,
  amount     NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  mode       TEXT NOT NULL,
  reference  TEXT,
  remarks    TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS billing_payments_billing ON billing_payments (billing_id);

-- month-wise max kitty report: the price list / schemes change every month, so each month's figures are kept (added Nov-26)
CREATE TABLE IF NOT EXISTS kitty_snapshots (
  month      TEXT PRIMARY KEY,          -- YYYY-MM
  rows       JSONB NOT NULL,            -- { base: [...], festival: [...] }
  saved_by   INTEGER REFERENCES users(id),
  saved_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- offers sheet: each row also carries the rule that maps it onto price-list variants, so a new month's sheet needs no code or Variants-tab edits
ALTER TABLE schemes ADD COLUMN IF NOT EXISTS sort     INTEGER NOT NULL DEFAULT 0;
ALTER TABLE schemes ADD COLUMN IF NOT EXISTS models   TEXT;   -- price-list model names, comma separated (blank = no rule)
ALTER TABLE schemes ADD COLUMN IF NOT EXISTS fuels    TEXT;   -- P, D, C, E comma separated (blank = any)
ALTER TABLE schemes ADD COLUMN IF NOT EXISTS has_any  TEXT;   -- variant name contains any of these (blank = any)
ALTER TABLE schemes ADD COLUMN IF NOT EXISTS has_not  TEXT;   -- variant name contains none of these
