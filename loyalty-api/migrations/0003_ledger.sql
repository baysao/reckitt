-- 0003_ledger.sql
--
-- The ledger (schema.md section 0003, which implements spec section 4 plus
-- the section 6 points lots): the seven ledger tables, ledger_posting
-- partitioned by month with the deferred zero-sum constraint trigger,
-- append-only enforcement on the transaction and posting tables, the
-- account_balance projection, and the app grant table. Column definitions
-- follow schema.md column for column. Ids are app-supplied UUIDv7; the
-- database generates none.
--
-- Written assumption (plan 02-01 Facts): schema.md's section defines SEVEN
-- tables while its RLS note says "apply apply_tenant_rls to all eight
-- tables" - seven is the correct count; the eighth reference is the
-- companion file's own error.
--
-- DEVIATION (DEBT-011), the only one: the two platform_ops SELECT grant
-- lines at the bottom. schema.md's 0001 grant section gives platform_ops
-- INSERT only on platform_audit_record and DELETE on staff_user writes go
-- through app, but api.md section 15 (GET /v1/platform/audit) reads
-- platform_audit_record through platform_ops (42501 at runtime without the
-- grant), and the staff login flows run on the platform pool. The grants
-- are additive and non-structural; the companion grant tables get
-- reconciled at the next schema review (DEBT-010's event).

-- Migration hygiene: bound the time any statement can hold a lock or run
-- (same as 0001 and 0002; squawk requirement).
SET lock_timeout = '1s';
SET statement_timeout = '5s';

CREATE TABLE IF NOT EXISTS ledger_account (             -- tenant
  tenant_id     uuid NOT NULL,
  account_id    uuid NOT NULL,
  account_type  text NOT NULL CHECK (account_type IN ('campaign_budget','shop_points','redeemed',
                                                      'expired','adjustment','issuer','migration')),
  owner_ref     text NOT NULL,                          -- campaign_id, membership_id, provider code, or 'tenant'
  PRIMARY KEY (tenant_id, account_id),
  UNIQUE (tenant_id, account_type, owner_ref)
);

CREATE TABLE IF NOT EXISTS ledger_transaction (         -- tenant, append-only
  tenant_id        uuid NOT NULL,
  txn_id           uuid NOT NULL,
  txn_type         text NOT NULL CHECK (txn_type IN ('EARN','EARN_TOPUP','RETURN_DEDUCTION','REDEEM','REFUND',
                                                     'EXPIRE','ADJUSTMENT','BUDGET_FUND','OPENING_BALANCE')),
  idempotency_key  text NOT NULL,                       -- formats in spec section 4
  membership_id    uuid,
  campaign_id      uuid,
  campaign_version int,
  rule_id          text,
  rule_version     int,
  source_line_id   uuid,                                -- staged_line for EARN, EARN_TOPUP, RETURN_DEDUCTION
  source_ref       uuid,                                -- redemption_id, adjustment_request_id, migration_batch_id
  explanation      jsonb,                               -- the rule engine Explanation (S9-04)
  posted_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, txn_id),
  UNIQUE (tenant_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS txn_by_membership ON ledger_transaction (tenant_id, membership_id, posted_at);
CREATE INDEX IF NOT EXISTS txn_by_line ON ledger_transaction (tenant_id, source_line_id);

CREATE TABLE IF NOT EXISTS ledger_posting (             -- tenant, append-only, partitioned
  tenant_id    uuid NOT NULL,
  posting_id   uuid NOT NULL,
  txn_id       uuid NOT NULL,
  account_id   uuid NOT NULL,
  points       bigint NOT NULL CHECK (points <> 0),
  posted_at    timestamptz NOT NULL,                    -- copied from the transaction
  PRIMARY KEY (tenant_id, posted_at, posting_id)        -- the partition key must be in the key
) PARTITION BY RANGE (posted_at);
CREATE INDEX IF NOT EXISTS posting_by_account ON ledger_posting (tenant_id, account_id, posted_at);
CREATE INDEX IF NOT EXISTS posting_by_txn ON ledger_posting (tenant_id, txn_id);

-- Sum to zero, checked at commit (the trigger is deferred, so the whole
-- posting set of the transaction is visible when it runs).
CREATE FUNCTION check_txn_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT coalesce(sum(points),0) FROM ledger_posting
        WHERE tenant_id = NEW.tenant_id AND txn_id = NEW.txn_id) <> 0 THEN
    RAISE EXCEPTION 'ledger transaction % does not sum to zero', NEW.txn_id;
  END IF;
  RETURN NULL;
END $$;

-- Append-only, even for the owner.
CREATE FUNCTION reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;
CREATE TRIGGER no_change BEFORE UPDATE OR DELETE ON ledger_transaction
  FOR EACH ROW EXECUTE FUNCTION reject_change();
CREATE TRIGGER no_change BEFORE UPDATE OR DELETE ON ledger_posting
  FOR EACH ROW EXECUTE FUNCTION reject_change();

CREATE TABLE IF NOT EXISTS account_balance (            -- tenant, projection, mutable
  tenant_id   uuid NOT NULL,
  account_id  uuid NOT NULL,
  balance     bigint NOT NULL DEFAULT 0,
  held        bigint NOT NULL DEFAULT 0 CHECK (held >= 0),
  version     bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, account_id),
  FOREIGN KEY (tenant_id, account_id) REFERENCES ledger_account
);

CREATE TABLE IF NOT EXISTS point_hold (                 -- tenant, mutable
  tenant_id      uuid NOT NULL,
  hold_id        uuid NOT NULL,
  membership_id  uuid NOT NULL,
  redemption_id  uuid NOT NULL,
  points         bigint NOT NULL CHECK (points > 0),
  status         text NOT NULL CHECK (status IN ('ACTIVE','CAPTURED','RELEASED')),
  PRIMARY KEY (tenant_id, hold_id),
  UNIQUE (tenant_id, redemption_id)
);
-- A hold has no time-based expiry (spec section 4).

-- Points lots (section 6 default rules). Only "remaining" ever changes.
CREATE TABLE IF NOT EXISTS point_lot (                  -- tenant
  tenant_id      uuid NOT NULL,
  lot_id         uuid NOT NULL,
  membership_id  uuid NOT NULL,
  source_txn_id  uuid NOT NULL,                         -- the EARN, EARN_TOPUP, REFUND, ADJUSTMENT(+) or OPENING_BALANCE
  campaign_id    uuid,
  source_line_id uuid,                                  -- lets a return find the lots of its own invoice first
  points         bigint NOT NULL CHECK (points > 0),
  remaining      bigint NOT NULL CHECK (remaining >= 0 AND remaining <= points),
  expires_on     date NOT NULL,                         -- last day of the month, 12 months after the posting month
  PRIMARY KEY (tenant_id, lot_id)
);
CREATE INDEX IF NOT EXISTS lot_open_oldest_first ON point_lot (tenant_id, membership_id, expires_on, lot_id)
  WHERE remaining > 0;
CREATE INDEX IF NOT EXISTS lot_by_line ON point_lot (tenant_id, source_line_id) WHERE source_line_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS point_lot_consumption (      -- tenant, append-only
  tenant_id   uuid NOT NULL,
  lot_id      uuid NOT NULL,
  txn_id      uuid NOT NULL,                            -- the REDEEM, EXPIRE or RETURN_DEDUCTION
  points      bigint NOT NULL CHECK (points > 0),
  PRIMARY KEY (tenant_id, lot_id, txn_id),
  FOREIGN KEY (tenant_id, lot_id) REFERENCES point_lot
);

-- Monthly partitions: the current and the next 3 calendar months, computed
-- from the migration date (schema.md: "0003 creates the current and next 3
-- months"; the phase 5 monthly job creates the month after). Every
-- partition carries the deferred balanced trigger and the tenant RLS
-- recipe, so a direct read of a partition is as isolated as a read through
-- the parent. The parent's no_change trigger is cloned onto each partition
-- automatically at creation time.
DO $$
DECLARE
  month_start timestamptz;
  month_end   timestamptz;
  part_name   text;
BEGIN
  FOR i IN 0..3 LOOP
    month_start := date_trunc('month', current_date)::timestamptz + make_interval(months => i);
    month_end   := month_start + make_interval(months => 1);
    part_name   := 'ledger_posting_y' || to_char(month_start, 'YYYY') || 'm' || to_char(month_start, 'MM');
    EXECUTE format(
      'CREATE TABLE IF NOT EXISTS %I PARTITION OF ledger_posting FOR VALUES FROM (%L) TO (%L)',
      part_name, month_start, month_end);
    EXECUTE format(
      'CREATE CONSTRAINT TRIGGER balanced AFTER INSERT ON %I '
        || 'DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_txn_balanced()',
      part_name);
    PERFORM apply_tenant_rls(part_name::regclass);
  END LOOP;
END $$;

-- Row level security on every ledger table (the parent covers reads and
-- writes through it; the partitions carry their own policy for direct
-- access). account_balance and point_hold are the only mutable tables;
-- the append-only triggers guard the other two besides the partitions.
SELECT apply_tenant_rls('ledger_account');
SELECT apply_tenant_rls('ledger_transaction');
SELECT apply_tenant_rls('ledger_posting');
SELECT apply_tenant_rls('account_balance');
SELECT apply_tenant_rls('point_hold');
SELECT apply_tenant_rls('point_lot');
SELECT apply_tenant_rls('point_lot_consumption');

-- Grants for app, exactly the schema.md 0003 grant table: INSERT+SELECT on
-- the append-only tables, INSERT+SELECT+UPDATE on the mutable ones, and
-- UPDATE of the remaining column only on point_lot (no row move, no
-- rewrite of points or expires_on).
GRANT INSERT, SELECT ON ledger_transaction, ledger_posting, point_lot_consumption TO app;
GRANT INSERT, SELECT, UPDATE ON account_balance, point_hold, ledger_account TO app;
GRANT INSERT, SELECT ON point_lot TO app;
GRANT UPDATE (remaining) ON point_lot TO app;

-- DEBT-011 (see the header): the two additive platform_ops read grants.
GRANT SELECT ON platform_audit_record TO platform_ops;
GRANT SELECT ON staff_user TO platform_ops;
