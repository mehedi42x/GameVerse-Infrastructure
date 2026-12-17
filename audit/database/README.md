# Audit database
SQLite history DB (audit.db) created by run-audit.py from schema.sql.
Parameterized SQL only; foreign keys on; report imports size/finding-capped.
Back up by copying the file; restore by copying back and re-running any audit
(schema is CREATE IF NOT EXISTS + schema_migrations versioning). Keep audit.db
out of git: it is a CI artifact / local file, may contain finding metadata.
D1 is NOT used for the auditor (only if a cross-repo dashboard is later approved).
