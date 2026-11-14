-- 0004_campaigns.sql
--
-- Campaigns and their budget machinery (schema.md section 0004, which
-- implements spec sections 6 and 7): the campaign aggregate with its
-- immutable versions and rules, the legal/campaign exclusion lists, the
-- budget change log, the earned-so-far cap counters and the over-budget
-- queue. Column definitions follow schema.md column for column; ids are
-- app-supplied UUIDv7, the database generates none.
--
-- Written assumption (plan 03-01 Facts): schema.md 0004 defines the RLS
-- recipe ("apply apply_tenant_rls to all seven tables") but no grant
-- table - app receives INSERT/SELECT/UPDATE on all seven (the api.md
-- surface has no delete route; immutability is trigger-enforced),
-- matching the least-privilege pattern of 0002 and 0003. platform_ops
-- receives nothing new.

-- Migration hygiene: bound the time any statement can hold a lock or run
-- (same as 0001 to 0003; squawk requirement).
SET lock_timeout = '1s';
SET statement_timeout = '5s';

CREATE TABLE IF NOT EXISTS campaign (                   -- tenant, mutable
  tenant_id         uuid NOT NULL,
  campaign_id       uuid NOT NULL,
  name              text NOT NULL,
  status            text NOT NULL CHECK (status IN ('DRAFT','PENDING_APPROVAL','APPROVED','ACTIVE','BUDGET_EXHAUSTED',
                                                      'PAUSED','ENDED','CLOSED','REJECTED')),
  can_stack         boolean NOT NULL DEFAULT false,
  live_version      int,                                -- the approved version in force
  first_started_at  timestamptz,                        -- "started earliest wins" (section 6)
  budget_account_id uuid,
  PRIMARY KEY (tenant_id, campaign_id)
);
CREATE INDEX IF NOT EXISTS campaign_active ON campaign (tenant_id, status) WHERE status IN ('ACTIVE','BUDGET_EXHAUSTED');

CREATE TABLE IF NOT EXISTS campaign_version (           -- tenant; immutable once approved
  tenant_id        uuid NOT NULL,
  campaign_id      uuid NOT NULL,
  version          int NOT NULL,
  starts_on        date NOT NULL,
  ends_on          date NOT NULL,
  grace_days       smallint NOT NULL DEFAULT 7 CHECK (grace_days BETWEEN 0 AND 30),
  price_basis      text NOT NULL DEFAULT 'PRE_TAX' CHECK (price_basis IN ('PRE_TAX','POST_TAX')),
  scope            jsonb NOT NULL,                      -- channels, outlet types, territories, distributors
  caps             jsonb NOT NULL DEFAULT '{}',         -- {daily, weekly, monthly} points per shop
  budget_cap       bigint NOT NULL CHECK (budget_cap > 0),
  approved_at      timestamptz,
  PRIMARY KEY (tenant_id, campaign_id, version),
  FOREIGN KEY (tenant_id, campaign_id) REFERENCES campaign,
  CHECK (ends_on >= starts_on)
);
-- A trigger rejects UPDATE on a row whose approved_at is set; the approval
-- itself (NULL -> value) is the one UPDATE that passes.
CREATE FUNCTION reject_approved_version_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.approved_at IS NOT NULL THEN
    RAISE EXCEPTION 'campaign version %.% is immutable once approved', OLD.campaign_id, OLD.version;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER no_approved_version_change BEFORE UPDATE ON campaign_version
  FOR EACH ROW EXECUTE FUNCTION reject_approved_version_change();

CREATE TABLE IF NOT EXISTS campaign_rule (              -- tenant; immutable with its version
  tenant_id     uuid NOT NULL,
  campaign_id   uuid NOT NULL,
  version       int NOT NULL,
  rule_id       text NOT NULL,                          -- stable across versions
  position      smallint NOT NULL,
  rule          jsonb NOT NULL,                         -- one member of the Rule union (S9-04), validated by the API
  PRIMARY KEY (tenant_id, campaign_id, version, rule_id),
  FOREIGN KEY (tenant_id, campaign_id, version) REFERENCES campaign_version
);
-- Rules are immutable once their version is approved: a rule row of an
-- unapproved version updates freely with its version, an approved one
-- never changes.
CREATE FUNCTION reject_approved_version_rule_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  approved boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.version <> NEW.version THEN
    RAISE EXCEPTION 'campaign_rule rows are keyed by their version and never move';
  END IF;
  SELECT approved_at IS NOT NULL INTO approved
    FROM campaign_version
    WHERE tenant_id = OLD.tenant_id AND campaign_id = OLD.campaign_id AND version = OLD.version;
  IF approved THEN
    RAISE EXCEPTION 'campaign_rule rows of approved version %.% are immutable', OLD.campaign_id, OLD.version;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER no_approved_version_rule_change BEFORE UPDATE OR DELETE ON campaign_rule
  FOR EACH ROW EXECUTE FUNCTION reject_approved_version_rule_change();

CREATE TABLE IF NOT EXISTS exclusion_list (             -- tenant
  tenant_id     uuid NOT NULL,
  list_id       uuid NOT NULL,
  scope         text NOT NULL CHECK (scope IN ('LEGAL','CAMPAIGN')),  -- LEGAL cannot be overridden
  campaign_id   uuid,
  kind          text NOT NULL CHECK (kind IN ('SKU','SHOP')),
  value         text NOT NULL,                          -- sku_code or membership_id
  PRIMARY KEY (tenant_id, list_id, kind, value),
  CHECK ((scope = 'LEGAL') = (campaign_id IS NULL))
);

-- Budget versions: the {budget_version} in the fund and topup keys.
CREATE TABLE IF NOT EXISTS campaign_budget_change (     -- tenant
  tenant_id       uuid NOT NULL,
  campaign_id     uuid NOT NULL,
  budget_version  int NOT NULL,
  new_cap         bigint NOT NULL,
  approval_id     uuid NOT NULL,
  PRIMARY KEY (tenant_id, campaign_id, budget_version)
);

-- Earned-so-far for cap windows (section 6 step 5).
CREATE TABLE IF NOT EXISTS campaign_earned (            -- tenant, mutable counter
  tenant_id      uuid NOT NULL,
  campaign_id    uuid NOT NULL,
  membership_id  uuid NOT NULL,
  window_kind    text NOT NULL CHECK (window_kind IN ('DAY','WEEK','MONTH')),
  window_start   date NOT NULL,                         -- ISO week start for WEEK
  points         bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, campaign_id, membership_id, window_kind, window_start)
);
-- Updated in the same transaction as each EARN, EARN_TOPUP and RETURN_DEDUCTION.
-- Windows are keyed by the invoice date, not the posting date.

CREATE TABLE IF NOT EXISTS over_budget_line (           -- tenant
  tenant_id       uuid NOT NULL,
  campaign_id     uuid NOT NULL,
  line_id         uuid NOT NULL,
  run_date        date NOT NULL,
  order_position  bigint NOT NULL,                      -- place in the fixed order of section 7
  membership_id   uuid NOT NULL,
  points_due      bigint NOT NULL CHECK (points_due > 0),
  points_paid     bigint NOT NULL DEFAULT 0,            -- raised by EARN_TOPUP
  status          text NOT NULL CHECK (status IN ('WAITING','PAID','PARTLY_PAID','DECLINED')),
  decline_reason  text,                                 -- shown to the shop
  PRIMARY KEY (tenant_id, campaign_id, line_id)
);
CREATE INDEX IF NOT EXISTS over_budget_in_order ON over_budget_line (tenant_id, campaign_id, run_date, order_position)
  WHERE status IN ('WAITING','PARTLY_PAID');

-- Row level security on all seven tables (schema.md 0004's recipe line).
SELECT apply_tenant_rls('campaign');
SELECT apply_tenant_rls('campaign_version');
SELECT apply_tenant_rls('campaign_rule');
SELECT apply_tenant_rls('exclusion_list');
SELECT apply_tenant_rls('campaign_budget_change');
SELECT apply_tenant_rls('campaign_earned');
SELECT apply_tenant_rls('over_budget_line');

-- Grants for app (the plan's written assumption: no DELETE route exists in
-- api.md; immutability is trigger-enforced, so UPDATE is granted and the
-- triggers refuse what the spec forbids).
GRANT INSERT, SELECT, UPDATE ON campaign, campaign_version, campaign_rule, exclusion_list, campaign_budget_change, campaign_earned, over_budget_line TO app;
