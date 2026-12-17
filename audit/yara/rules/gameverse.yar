// GameVerse YARA rules: suspicious-pattern heuristics only.
// A match is NOT proof of malice; classify per docs/security/POLICIES.md.
rule GV_Suspicious_Shell_Download
{
    meta:
        description = "curl/wget piped to shell in a text artifact"
        severity = "high"
    strings:
        $a = /curl[^\n]*\|\s*(ba)?sh/
        $b = /wget[^\n]*\|\s*(ba)?sh/
    condition:
        any of them
}
rule GV_Private_Key_Material
{
    meta:
        description = "PEM private key header"
        severity = "critical"
    strings:
        $a = "-----BEGIN"
        $b = "PRIVATE KEY-----"
    condition:
        all of them
}
