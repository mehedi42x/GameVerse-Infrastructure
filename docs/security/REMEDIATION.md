# Remediation
New blocking finding → fix or reviewed suppression with expiry (audit/suppressions/approved-suppressions.yml) → re-run audit → baseline only updated after review (--write-baseline) on a known commit. Fixed findings close only after a full comparable audit. Never auto-fix security-sensitive code without review.
