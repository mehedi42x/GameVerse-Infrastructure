# Security tests
Auditor self-tests live in the separate GameVerse-Auditor repo
(`audit/tests/test_auditor.py`, `audit/tests/test_audit_source.py`);
the auditor never lives in this or the main repo. Native security
tests and fuzz targets live with the engine/native sources
(GameVerse-Engine / GameVerse-Android), not here. PR fuzz budget 60s, nightly 600s, weekly 3600s (audit-config.yml) — budgets configured, fuzz runs not yet wired into audit workflows.
