#!/usr/bin/env python3
"""Auditor self-tests. Run: python3 -m unittest audit/tests/test_auditor.py
or python3 audit/tests/test_auditor.py"""
import json, sqlite3, sys, tempfile, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/"audit/scripts"))
import audit_lib as A
FIX = ROOT/"audit/tests/fixtures"

class TestAuditor(unittest.TestCase):
    def test_config_valid(self):
        sys.path.insert(0, str(ROOT/"audit/scripts"))
        import importlib.util
        spec = importlib.util.spec_from_file_location(
            "vc", ROOT/"audit/scripts/validate-config.py")
        vc = importlib.util.module_from_spec(spec); spec.loader.exec_module(vc)
        self.assertEqual(vc.main(str(ROOT)), 0)
    def test_vulnerable_fixture(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)/"v.cpp"; p.write_text((FIX/"vulnerable.cpp.txt").read_text())
            rules = {f["analyzer_rule_id"] for f in
                     A.scan_text_rules(d, d, {".cpp"}, A.CPP_RULES, "gv-custom-cpp")}
            self.assertTrue({"GV-CPP-001","GV-CPP-002","GV-CPP-003"} <= rules)
            secrets = A.scan_secrets(d, d)
            # fixture line contains EXAMPLE marker? api_key value has EXAMPLE -> skipped by design;
            # assert scanner catches same shape without marker:
            p.write_text('const char* api_key = "abcd1234efgh5678ijkl";\n')
            self.assertTrue(A.scan_secrets(d, d))
            for f in A.scan_secrets(d, d):
                self.assertNotIn("abcd1234", json.dumps(f))  # value never stored
    def test_clean_fixture(self):
        with tempfile.TemporaryDirectory() as d:
            (Path(d)/"c.cpp").write_text((FIX/"clean.cpp.txt").read_text())
            bad = [f for f in A.scan_text_rules(d, d, {".cpp"}, A.CPP_RULES, "gv-custom-cpp")
                   if A.SEV_INT[f["severity"]] >= A.SEV_INT["medium"]]
            self.assertEqual(bad, [])
    def test_workflow_fixture(self):
        with tempfile.TemporaryDirectory() as d:
            (Path(d)/"w.yml").write_text((FIX/"workflow-bad.yml.txt").read_text())
            rules = {f["analyzer_rule_id"] for f in
                     A.scan_text_rules(d, d, {".yml"}, A.WORKFLOW_RULES, "gv-custom-workflow")}
            self.assertTrue({"GV-WF-001","GV-WF-002","GV-WF-004","GV-WF-005"} <= rules)
    def test_wasm_policy(self):
        got = A.check_wasm((FIX/"forbidden-import.wasm").read_bytes())
        self.assertEqual([f["analyzer_rule_id"] for f in got], ["GV-WASM-003"])
        self.assertIn("env.system", got[0]["title"])
        self.assertEqual(A.check_wasm(b"not wasm")[0]["analyzer_rule_id"], "GV-WASM-001")
    def test_archive_paths(self):
        got = A.check_archive_paths(["../evil.txt", "/abs.txt", "ok/model.glb", "x.dll"])
        self.assertEqual(len(got), 3)
    def test_dedupe_and_fingerprint_stability(self):
        f1 = A.finding("a","R1","t","high","security","x.cpp",10,line_text="strcpy(a,b);")
        f2 = A.finding("a","R1","t","high","security","x.cpp",99,line_text="strcpy(a,b);")
        self.assertEqual(f1["fingerprint"], f2["fingerprint"])  # line move stable
        merged = A.dedupe([f1, f2]); self.assertEqual(len(merged), 1)
        self.assertEqual(len(merged[0]["evidence"]), 2)
    def test_suppression_expiry(self):
        f = A.finding("a","R1","t","high","security","x.cpp",1)
        sup = [{"fingerprint": f["fingerprint"], "justification": "reviewed",
                "expires_at": "2000-01-01"}]
        A.apply_suppressions([f], sup); self.assertEqual(f["status"], "new")  # expired
        sup[0]["expires_at"] = "2999-01-01"
        A.apply_suppressions([f], sup); self.assertEqual(f["status"], "accepted_risk")
    def test_baseline_only_full_closes(self):
        f = A.finding("a","R1","t","high","security","x.cpp",1)
        _, fixed = A.compare_baseline([], [f["fingerprint"]], full_audit=False)
        self.assertEqual(fixed, [])
        _, fixed = A.compare_baseline([], [f["fingerprint"]], full_audit=True)
        self.assertEqual(fixed, [f["fingerprint"]])
    def test_gates_skipped_is_incomplete_not_pass(self):
        gates, overall = A.evaluate_gates([], jobs=[
            {"job_name":"cppcheck","job_status":"not_available"}])
        static = [g for g in gates if g["gate_name"]=="static_analysis"][0]
        self.assertEqual(static["status"], "INCOMPLETE")
        self.assertEqual(overall, "INCOMPLETE")
        bad = A.finding("a","R","t","critical","secret_exposure","x",1)
        _, overall = A.evaluate_gates([bad], jobs=[])
        self.assertEqual(overall, "FAIL")
    def test_reports_and_sarif(self):
        f = A.finding("a","R1","t","high","security","x.cpp",3)
        sarif = A.to_sarif([f]); self.assertEqual(sarif["version"], "2.1.0")
        run = {"audit_id":"x","audit_mode":"standard","started_at":"t",
               "commit_sha":"abc","overall_gate_status":"FAIL"}
        gates, _ = A.evaluate_gates([f], [])
        self.assertIn("FAIL", A.to_markdown(run, [f], gates))
        self.assertIn("<html", A.to_html(run, [f], gates))
    def test_malformed_sarif_normalize(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location(
            "nf", ROOT/"audit/scripts/normalize-findings.py")
        nf = importlib.util.module_from_spec(spec); spec.loader.exec_module(nf)
        self.assertEqual(nf.normalize_sarif({"runs": []}), [])
        self.assertEqual(nf.normalize_sarif({}), [])
    def test_database_roundtrip(self):
        with tempfile.TemporaryDirectory() as d:
            conn = A.db_init(Path(d)/"a.db", ROOT/"audit/database/schema.sql")
            run = {"audit_id":"test-1","audit_mode":"standard","started_at":A.now_iso(),
                   "overall_gate_status":"PASS","commit_sha":"abc"}
            f = A.finding("a","R1","t","low","security","x.cpp",1)
            gates, _ = A.evaluate_gates([f], [])
            A.db_record(conn, run, [{"job_name":"x","job_status":"completed"}],
                        [f], gates)
            n = conn.execute("SELECT COUNT(*) FROM audit_findings").fetchone()[0]
            self.assertEqual(n, 1)
            tables = {r[0] for r in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table'")}
            self.assertTrue({"audit_runs","audit_tools","audit_jobs","audit_findings",
              "finding_history","approved_suppressions","audit_gates",
              "dependency_inventory","benchmark_results","artifact_records",
              "tool_license_records","audit_policy_versions",
              "audit_notifications"} <= tables)
            conn.close()
    def test_sbom(self):
        sbom = A.generate_sbom(ROOT)
        self.assertEqual(sbom["bomFormat"], "CycloneDX")
    def test_yaml_parser(self):
        cfg = A.load_yaml(ROOT/"audit/config/audit-config.yml")
        self.assertEqual(cfg["cpp_standard"], "c++20")
        self.assertIn("codeql", cfg["analyzers"])

if __name__ == "__main__":
    unittest.main(verbosity=2)
