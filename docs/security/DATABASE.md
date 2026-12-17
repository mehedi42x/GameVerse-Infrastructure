# Database
SQLite audit history: audit/database/schema.sql (13 tables + indexes + schema_migrations). Parameterized SQL, FK on, no secrets/source/artifacts stored. Backup = copy audit.db; restore = copy back. Keep out of git. D1 only if a cross-repo dashboard is later approved.
