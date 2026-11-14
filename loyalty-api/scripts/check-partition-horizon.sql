-- DEBT-019's gate: 'ok' while a ledger_posting partition exists for the
-- month containing current_date + 90 days, 'expired' once the horizon is
-- within 90 days (0003 created partitions only through 2027-03-01; the
-- phase 5 monthly cron owns renewal). Deliberately inline-free: this file
-- exists because a psql -c one-liner with comparison operators breaks
-- cmd.exe quoting on the host (the shell debt.py runs checks through) and
-- created junk redirect files per run.
SELECT CASE WHEN EXISTS (
  SELECT 1 FROM pg_class c
  JOIN pg_inherits i ON i.inhrelid = c.oid
  WHERE i.inhparent = 'ledger_posting'::regclass
    AND c.relname = 'ledger_posting_y' || to_char(date_trunc('month', current_date + 90), 'YYYY') || 'm' || to_char(date_trunc('month', current_date + 90), 'MM')
) THEN 'ok' ELSE 'expired' END AS horizon;
