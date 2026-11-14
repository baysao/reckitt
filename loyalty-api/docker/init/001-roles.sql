-- Local development roles for the loyalty-api docker compose stack. This
-- script runs once, on first use of the postgres-data volume, as the
-- postgres superuser. Passwords come from .env: compose passes
-- SCHEMA_OWNER_PASSWORD, APP_PASSWORD and PLATFORM_OPS_PASSWORD into the
-- container and psql reads them here with \getenv. Editing .env does not
-- change an existing role; recreate the volume (docker compose down -v) to
-- re-run this script.
--
-- Local difference from schema.md S9-13: there, migration 0001 creates
-- schema_owner NOLOGIN and the migration runner connects as a member of
-- schema_owner. Locally the runner logs in as schema_owner directly, so all
-- three roles already exist when 0001 runs and 0001 must tolerate that.
--
-- app keeps NOBYPASSRLS and is never granted membership of platform_ops, so
-- no SET ROLE path exists (schema.md S9-13). Table-level DML is granted per
-- table by the migrations, never blanket, because platform tables such as
-- raw_line and platform_audit_record must stay closed to app.

\getenv schema_owner_pw SCHEMA_OWNER_PASSWORD
\getenv app_pw APP_PASSWORD
\getenv platform_ops_pw PLATFORM_OPS_PASSWORD
\getenv db_name POSTGRES_DB

CREATE ROLE schema_owner LOGIN PASSWORD :'schema_owner_pw';
CREATE ROLE app LOGIN NOBYPASSRLS PASSWORD :'app_pw';
CREATE ROLE platform_ops LOGIN PASSWORD :'platform_ops_pw';
ALTER ROLE platform_ops BYPASSRLS;

GRANT CONNECT ON DATABASE :"db_name" TO schema_owner, app, platform_ops;

-- schema_owner owns the schema and everything created in it, so migrations
-- running as schema_owner can create every object. CREATE on the database
-- lets schema_owner install trusted extensions (citext) from migration
-- 0001.
GRANT CREATE ON DATABASE :"db_name" TO schema_owner;
ALTER SCHEMA public OWNER TO schema_owner;
GRANT USAGE ON SCHEMA public TO app, platform_ops;

-- app gets CONNECT above and USAGE on schemas schema_owner creates later.
-- Privileges on the objects themselves stay with the per-table migration
-- grants.
ALTER DEFAULT PRIVILEGES FOR ROLE schema_owner GRANT USAGE ON SCHEMAS TO app;
