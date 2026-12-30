# GAIA Nigeria Phase 1 — Retention and Deletion Schedule

**Status:** PROPOSED CONTROL SCHEDULE — NOT LEGALLY APPROVED OR IMPLEMENTED.  
**Owner:** Darkmoor Ltd (accountable owner to be appointed).  
**Approval required:** Designated DPO/privacy lead, Nigerian counsel, security owner and accountable executive.

The periods below are conservative design proposals for review, not statements of Nigerian statutory retention periods. Counsel must identify any applicable statutory, contractual, funding-programme or litigation-hold requirement before adoption.

| Record class | Proposed retention trigger/period | Disposal |
|---|---|---|
| Abandoned unsubmitted registration draft | Delete after 30 days of inactivity, after applicant warning where contact is available | Delete payload and draft evidence; retain only minimal non-identifying operational metric if justified |
| Rejected/withdrawn application | 90 days after final notice/withdrawal, unless appeal, legal obligation or documented fraud investigation requires hold | Delete evidence and identifiers; minimise audit record |
| Approved Phase 1 identity case | While account remains active plus 24 months after closure, subject to counsel's legal-obligation assessment | Delete/restrict evidence and identifiers; retain minimal decision audit if justified |
| Raw NIN/BVN | Do not collect under interim policy; if any legacy data exists, quarantine and obtain counsel/DPO deletion instruction | Secure deletion from primary stores and scheduled backup expiry; log deletion outcome without reproducing value |
| Uploaded identity documents | Delete 90 days after final decision unless a specific documented legal requirement justifies longer | Delete object and derivatives, thumbnails, caches and scanner temp copies |
| Selfie/biometric material | Not collected by default; any approved exception requires a separate schedule | No biometric templates; immediate purpose-limited disposal after review unless lawfully justified |
| Malware scan result and document hash | 24 months after document disposal, subject to necessity | Retain minimal signed result/audit only; no document content |
| Admin/Agent access and decision audit | 24 months after event, subject to legal/security review | Immutable minimal event; remove unnecessary personal data |
| Authentication/security logs | 12 months proposed, subject to security and statutory review | Automated expiry and access restrictions |
| Backups | Rolling 35-day target, to be confirmed against actual provider configuration | Expire through provider lifecycle; deletion may complete on backup rotation |
| Legal hold | Until authorised release by counsel | Suspend normal deletion only for identified records and documented scope |

## Mandatory operational controls

1. Maintain a record of processing activities and an inventory of each data store, object bucket, log, cache, analytics destination and backup.
2. Link every record to a retention class and a calculable expiry timestamp.
3. Run scheduled deletion with a service identity, idempotency, bounded batches and immutable deletion audit.
4. Deletion must cover primary database rows, private storage objects, derivatives, scanner workspaces, export files and connected processors where applicable.
5. Define backup expiry and explain that backup copies may persist until the documented rotation completes; do not claim immediate erasure from immutable backups.
6. Legal holds require a named authorised approver, reason, scope, start date, review date and release event.
7. Access, correction, objection, restriction and deletion requests must be tracked to completion with identity-safe verification.
8. Test deletion and restoration scenarios; a restored backup must reapply deletion tombstones before access is reopened.
9. Never log raw NIN, BVN, document contents, passwords, OTPs or full signed URLs.

## Approval record

DPO/privacy lead: NOT SIGNED  
Nigerian counsel: NOT SIGNED  
Security owner: NOT SIGNED  
Accountable executive: NOT SIGNED  
Implementation ticket and verification evidence: OUTSTANDING
