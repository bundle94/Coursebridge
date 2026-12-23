-- Creates the role and database CourseBridge expects, for an existing PostgreSQL server.
-- Run as a superuser:
--   psql -U postgres -h localhost -f infra/db/init.sql
--
-- Not needed if you use the bundled container (npm run db:up), which provisions both.

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'coursebridge') THEN
        CREATE ROLE coursebridge LOGIN PASSWORD 'coursebridge';
    END IF;
END
$$;

SELECT 'CREATE DATABASE coursebridge OWNER coursebridge'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'coursebridge')\gexec

GRANT ALL PRIVILEGES ON DATABASE coursebridge TO coursebridge;
