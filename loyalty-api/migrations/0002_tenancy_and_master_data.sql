-- 0002_tenancy_and_master_data.sql
--
-- Tenant settings, staff roles, shop memberships and their history,
-- consent, the distributor accounts and the tenant's view of them, the
-- platform SKU catalogue with per-tenant ownership, territories, routes,
-- maker-checker approvals and the tenant audit log. Column definitions
-- follow schema.md column for column. approval and audit_record live here,
-- not in 0004 and 0008, so build step 1 has maker-checker and audit.
--
-- RLS: the twelve tenant tables at the end of this file each get
-- apply_tenant_rls (recipe from 0001). Platform tables
-- (distributor_account, distributor_account_user, sku) carry no tenant_id
-- and no row level security.

-- Migration hygiene: bound the time any statement can hold a lock or run
-- (same as 0001; squawk requirement).
SET lock_timeout = '1s';
SET statement_timeout = '5s';

CREATE TABLE IF NOT EXISTS tenant_settings (
  tenant_id                 uuid PRIMARY KEY REFERENCES tenant,
  channels                  text[] NOT NULL,           -- e.g. {HEC,CG}
  outlet_types              text[] NOT NULL,
  point_value_vnd           numeric(18,2) NOT NULL,
  expiry_months             smallint NOT NULL DEFAULT 12,
  tiers                     jsonb NOT NULL,            -- [{code,name,min_points,multiplier}] (section 6 defaults)
  accent_hex                text NOT NULL CHECK (accent_hex ~ '^#[0-9a-f]{6}$'),
  logo_object_key           text,
  app_display_name          text NOT NULL,
  enabled_providers         text[] NOT NULL DEFAULT '{}',
  feature_switches          jsonb NOT NULL DEFAULT '{}',   -- redemption_enabled, gifts, sfa, benefits...
  price_tolerance_vnd       numeric(18,2) NOT NULL DEFAULT 1000,
  unmapped_retention_days   smallint NOT NULL DEFAULT 30,
  return_age_limit_days     smallint NOT NULL DEFAULT 180,
  negative_balance_case_days smallint NOT NULL DEFAULT 30,
  daily_redemption_limit    smallint NOT NULL DEFAULT 3,
  earn_queue_concurrency    smallint NOT NULL DEFAULT 2,
  settings_version          int NOT NULL DEFAULT 1,    -- raised by every approved change
  -- audit columns (mutable table, schema.md conventions)
  created_at                timestamptz NOT NULL DEFAULT now(),
  created_by                uuid,
  updated_at                timestamptz NOT NULL DEFAULT now()
);
-- Settings values marked as defaults here are the proposals in open
-- question 11.

CREATE TABLE IF NOT EXISTS staff_role (
  tenant_id      uuid NOT NULL REFERENCES tenant,
  staff_user_id  uuid NOT NULL REFERENCES staff_user,
  role           text NOT NULL CHECK (role IN ('SUPER_ADMIN','TM_MAKER','TM_CHECKER','FINANCE','SUPPORT',
                                               'SALES_REP','DISTRIBUTOR_ADMIN','AUDITOR')),
  PRIMARY KEY (tenant_id, staff_user_id, role)
);

CREATE TABLE IF NOT EXISTS shop_membership (
  tenant_id         uuid NOT NULL REFERENCES tenant,
  membership_id     uuid NOT NULL,
  shop_identity_id  uuid NOT NULL REFERENCES shop_identity,
  shop_name         text NOT NULL,
  channel           text NOT NULL,
  outlet_type       text NOT NULL,
  territory_id      uuid,
  current_tier      text NOT NULL,
  status            text NOT NULL CHECK (status IN ('PENDING_LINK','ACTIVE','BLOCKED','CLOSED')),
  linked_via        text NOT NULL CHECK (linked_via IN ('BRAND_IMPORT','REP_ACTIVATION','SELF_REGISTER','MIGRATION')),
  PRIMARY KEY (tenant_id, membership_id),
  UNIQUE (tenant_id, shop_identity_id),
  -- audit columns (mutable table, schema.md conventions)
  created_at        timestamptz NOT NULL DEFAULT now(),
  created_by        uuid,
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS membership_tier_history (
  tenant_id      uuid NOT NULL,
  membership_id  uuid NOT NULL,
  tier           text NOT NULL,
  valid_from     date NOT NULL,
  valid_to       date,                                  -- NULL for the current tier
  reason         text NOT NULL CHECK (reason IN ('QUARTERLY','MIGRATION','ADJUSTMENT','INITIAL')),
  PRIMARY KEY (tenant_id, membership_id, valid_from),
  FOREIGN KEY (tenant_id, membership_id) REFERENCES shop_membership
);
-- The rule engine reads the row whose [valid_from, valid_to) covers the
-- invoice date.

CREATE TABLE IF NOT EXISTS consent_record (
  tenant_id         uuid NOT NULL,
  consent_id        uuid NOT NULL,
  membership_id     uuid NOT NULL,
  purpose           text NOT NULL,                      -- LINK, MARKETING
  terms_version     text NOT NULL,
  granted           boolean NOT NULL,
  otp_id            uuid,
  recorded_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, consent_id),
  FOREIGN KEY (tenant_id, membership_id) REFERENCES shop_membership
);

-- Intake identity (S9-05). One distributor company = one distributor_account
-- at platform level.
CREATE TABLE IF NOT EXISTS distributor_account (
  distributor_account_id  uuid PRIMARY KEY,
  code                    text NOT NULL UNIQUE,         -- used in idempotency keys ({distributor})
  legal_name              text NOT NULL,
  erp_format              text NOT NULL CHECK (erp_format IN ('CANONICAL_CSV','SAP','LAC_VIET','FAST')),
  sftp_folder             text UNIQUE,
  oauth_client_id         text UNIQUE,
  hmac_secret_ciphertext  bytea,
  ip_allow_list           cidr[] NOT NULL DEFAULT '{}',
  status                  text NOT NULL CHECK (status IN ('ACTIVE','SUSPENDED'))
);

CREATE TABLE IF NOT EXISTS distributor_account_user (
  distributor_account_id  uuid NOT NULL REFERENCES distributor_account,
  staff_user_id           uuid NOT NULL REFERENCES staff_user,
  PRIMARY KEY (distributor_account_id, staff_user_id)
);

-- A brand's view of a distributor it works with.
CREATE TABLE IF NOT EXISTS distributor (
  tenant_id               uuid NOT NULL,
  distributor_id          uuid NOT NULL,
  distributor_account_id  uuid NOT NULL REFERENCES distributor_account,
  territory_ids           uuid[] NOT NULL DEFAULT '{}',
  outbound_mode           text NOT NULL CHECK (outbound_mode IN ('REST','PORTAL_QUEUE')),
  status                  text NOT NULL CHECK (status IN ('ACTIVE','SUSPENDED')),
  PRIMARY KEY (tenant_id, distributor_id),
  UNIQUE (tenant_id, distributor_account_id)
);

CREATE TABLE IF NOT EXISTS distributor_customer_map (
  tenant_id        uuid NOT NULL,
  distributor_id   uuid NOT NULL,
  customer_code    text NOT NULL,
  membership_id    uuid NOT NULL,
  PRIMARY KEY (tenant_id, distributor_id, customer_code),
  FOREIGN KEY (tenant_id, distributor_id) REFERENCES distributor,
  FOREIGN KEY (tenant_id, membership_id) REFERENCES shop_membership,
  -- audit columns (mutable table, schema.md conventions)
  created_at       timestamptz NOT NULL DEFAULT now(),
  created_by       uuid,
  updated_at       timestamptz NOT NULL DEFAULT now()
);

-- One platform catalogue, so a multi-brand file can be split before any
-- tenant is known.
CREATE TABLE IF NOT EXISTS sku (
  sku_code     text PRIMARY KEY,
  name         text NOT NULL,
  barcode      text
);

CREATE TABLE IF NOT EXISTS sku_tenant_owner (
  tenant_id    uuid NOT NULL,
  sku_code     text NOT NULL REFERENCES sku,
  valid_from   date NOT NULL,
  valid_to     date,
  PRIMARY KEY (tenant_id, sku_code, valid_from)
);
CREATE UNIQUE INDEX IF NOT EXISTS sku_one_owner ON sku_tenant_owner (sku_code) WHERE valid_to IS NULL;

CREATE TABLE IF NOT EXISTS territory (
  tenant_id     uuid NOT NULL,
  territory_id  uuid NOT NULL,
  name          text NOT NULL,
  parent_id     uuid,
  PRIMARY KEY (tenant_id, territory_id)
);

CREATE TABLE IF NOT EXISTS route_plan (
  tenant_id       uuid NOT NULL,
  route_plan_id   uuid NOT NULL,
  rep_id          uuid NOT NULL REFERENCES staff_user,
  visit_date      date NOT NULL,
  membership_ids  uuid[] NOT NULL,                      -- in visit order
  PRIMARY KEY (tenant_id, route_plan_id),
  UNIQUE (tenant_id, rep_id, visit_date),
  -- audit columns (mutable table, schema.md conventions)
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- Maker-checker approvals. The database refuses a self-approval outright
-- (checker_id <> maker_id); the identity module enforces the same rule
-- before a row is ever written.
CREATE TABLE IF NOT EXISTS approval (
  tenant_id        uuid NOT NULL,
  approval_id      uuid NOT NULL,
  subject_type     text NOT NULL CHECK (subject_type IN ('CAMPAIGN_VERSION','BUDGET_CHANGE','ADJUSTMENT',
                                                         'TENANT_SETTINGS','REWARD_CATALOGUE','MIGRATION_BATCH','CUTOVER')),
  subject_id       uuid NOT NULL,
  subject_version  int NOT NULL,
  maker_id         uuid NOT NULL REFERENCES staff_user,
  checker_id       uuid REFERENCES staff_user,
  status           text NOT NULL CHECK (status IN ('PENDING','APPROVED','REJECTED','WITHDRAWN')),
  reason           text,                                -- required when REJECTED
  decided_at       timestamptz,
  PRIMARY KEY (tenant_id, approval_id),
  UNIQUE (tenant_id, subject_type, subject_id, subject_version),
  CHECK (checker_id IS NULL OR checker_id <> maker_id), -- no self-approval, also enforced in code
  CHECK (status <> 'REJECTED' OR reason IS NOT NULL),
  -- audit columns (mutable table, schema.md conventions)
  created_at       timestamptz NOT NULL DEFAULT now(),
  created_by       uuid,
  updated_at       timestamptz NOT NULL DEFAULT now()
);

-- The tenant audit log, append-only: the trigger refuses UPDATE and DELETE.
CREATE TABLE IF NOT EXISTS audit_record (
  tenant_id     uuid NOT NULL,
  audit_id      uuid NOT NULL,
  actor_id      uuid NOT NULL,
  action        text NOT NULL,                          -- CREATE, EDIT, APPROVE, EXPORT, LOGIN, ROLE_CHANGE...
  subject_type  text NOT NULL,
  subject_id    text,
  detail        jsonb NOT NULL,
  occurred_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, audit_id)
);
CREATE INDEX IF NOT EXISTS audit_by_time ON audit_record (tenant_id, occurred_at);

CREATE OR REPLACE FUNCTION refuse_audit_record_mutation() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_record is append-only: % is refused', TG_OP;
END $$;

CREATE TRIGGER audit_record_append_only
  BEFORE UPDATE OR DELETE ON audit_record
  FOR EACH ROW EXECUTE FUNCTION refuse_audit_record_mutation();

-- Row level security on every tenant table (recipe from 0001).
SELECT apply_tenant_rls('tenant_settings');
SELECT apply_tenant_rls('staff_role');
SELECT apply_tenant_rls('shop_membership');
SELECT apply_tenant_rls('membership_tier_history');
SELECT apply_tenant_rls('consent_record');
SELECT apply_tenant_rls('distributor');
SELECT apply_tenant_rls('distributor_customer_map');
SELECT apply_tenant_rls('sku_tenant_owner');
SELECT apply_tenant_rls('territory');
SELECT apply_tenant_rls('route_plan');
SELECT apply_tenant_rls('approval');
SELECT apply_tenant_rls('audit_record');

-- Grants. The app role gets full DML on tenant tables (row level security
-- scopes every row to the transaction's tenant) and reads the platform
-- catalogue and distributor accounts through the identity and intake
-- services. platform_ops reads tenant tables for named platform jobs
-- (bypassing RLS through its role, never through app) and writes the
-- platform tables through the console.
GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_settings, staff_role, shop_membership,
  membership_tier_history, consent_record, distributor, distributor_customer_map,
  sku_tenant_owner, territory, route_plan, approval, audit_record TO app;
GRANT SELECT ON distributor_account, distributor_account_user, sku TO app;
GRANT SELECT, INSERT, UPDATE, DELETE ON distributor_account, distributor_account_user, sku TO platform_ops;
GRANT SELECT ON tenant_settings, staff_role, shop_membership, membership_tier_history,
  consent_record, distributor, distributor_customer_map, sku_tenant_owner, territory,
  route_plan, approval, audit_record TO platform_ops;
