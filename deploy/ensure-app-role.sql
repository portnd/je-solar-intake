-- The API's login role: a member of je_app (created by migration 0001), nothing more.
-- Idempotent; the password comes from .env through psql's -v app_password=…
SELECT format(
  CASE WHEN EXISTS (SELECT FROM pg_roles WHERE rolname = 'je_app_login')
       THEN 'ALTER ROLE je_app_login LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD %L'
       ELSE 'CREATE ROLE je_app_login LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD %L'
  END, :'app_password') \gexec
GRANT je_app TO je_app_login;
ALTER ROLE je_app_login SET search_path = survey;
