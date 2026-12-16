-- The role starts without login. Provision its password separately.
-- A CLI retry after applying through the Management API must preserve the password.
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'opsdesk_app') THEN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'opsdesk')
       AND has_schema_privilege('opsdesk_app', 'opsdesk', 'USAGE')
       AND has_schema_privilege('opsdesk_app', 'opsdesk', 'CREATE') THEN
      RETURN;
    END IF;
    RAISE EXCEPTION 'Conflicting opsdesk_app role';
  END IF;

  CREATE ROLE opsdesk_app NOLOGIN NOINHERIT;
  CREATE SCHEMA opsdesk;
  REVOKE ALL ON SCHEMA opsdesk FROM PUBLIC;
  GRANT USAGE, CREATE ON SCHEMA opsdesk TO opsdesk_app;
  ALTER ROLE opsdesk_app SET search_path = opsdesk;
END
$migration$;
