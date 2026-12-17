# Security tests
Auditor self-tests: audit/tests/test_auditor.py. Native security tests: native/tests/security_phase567_test.cpp (ctest). Fuzz: native/fuzz/{fuzz_scene,fuzz_sandbox}.cpp (LibFuzzer, GV_FUZZ=ON, clang). PR fuzz budget 60s, nightly 600s, weekly 3600s (audit-config.yml) — budgets configured, fuzz runs not yet wired into audit workflows.
