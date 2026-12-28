# UAIA Gate 3.5.4 — Mobile Provenance Enforcement

The mobile client no longer treats route names or mutable model labels as model versions.

## Runtime contract

Each specialist adapter reads the API `model_provenance` envelope. It accepts a provenance claim as verified only when:
- API status is `verified`.
- Artifact digest is 64 lowercase hexadecimal characters.
- Fingerprint matches `sha256:<64 lowercase hexadecimal characters>` and uses `sha256-canonical-lines-v1`.
- Provider, model ID and configuration version are present.

Otherwise the observation is persisted with `specialist_version = NULL` and status `unverifiable` in the provenance JSON. A legacy API response with no provenance is also unverifiable.

## Persistence

`gaia_specialist_observations.model_provenance` stores the structured metadata. `specialist_version` is reserved for the immutable fingerprint and is not a route alias.

## Longitudinal rules

Strict farm trends require both a valid SHA-256 fingerprint and a matching `model_provenance.fingerprint` with `status = verified`. Legacy rows, unknown builds and mismatched values are excluded. This prevents silent mixing of route aliases and unverified provider versions.

## Remaining security boundary

The source audit also found that the previous PestID and SoilID mobile adapters were calling `/diagnose`, whose `model` field is used as crop context by the current L4/L5 pipeline rather than selecting dedicated pest/soil models. Those adapters and the SoilID capture mode have been disabled; only CropID and WeedID remain registered as verified frame adapters. The database write-guard also rejects other domain/specialist pairs for field-video observations.\n\nThe current client-originated insert path does not cryptographically attest that the API issued the metadata. The database recomputes the canonical fingerprint digest and prevents internally inconsistent values, but cannot prove that an operator-supplied artifact digest is genuine or that the API issued the envelope. A malicious client could still invent a self-consistent digest and claim. A server-signed inference receipt and server-mediated trusted write path are still required before describing provenance as tamper-proof. A server-signed inference receipt and server-mediated trusted write path are still required before describing provenance as tamper-proof.
