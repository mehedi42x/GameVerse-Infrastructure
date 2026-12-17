# Versioning

Umbrella version **0.1.0**; every module in `modules.json` is versioned
separately with SemVer and tagged `<module>/v<version>` (umbrella tag
`v<version>`), matching GameVerse-Engine and GameVerse-SDK.

- Breaking public API / wire / package-format change = major.
- New module or backward-compatible capability = minor.
- Fix with no API change = patch.

Cross-repo compatibility is declared in `modules.json`
(`compatibleWith`) and explained in `docs/COMPATIBILITY.md`. A change
that breaks another repo must bump major here and update that repo's
`compatibleWith` in the same release train. Never silently change a
shared contract (API routes, package format, protocol version,
migration numbering).
