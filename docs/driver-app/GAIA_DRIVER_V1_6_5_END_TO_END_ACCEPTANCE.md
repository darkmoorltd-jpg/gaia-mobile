# GAIA Driver v1.6.6 — Full Driver-to-Warehouse End-to-End Acceptance

## Purpose

This is the release acceptance protocol for the complete driver custody path. It is deliberately not a synthetic production test. Do not insert fabricated GPS, dispatch, warehouse receipt, inventory, payout or audit events to make the dashboard look complete.

## Required participants and prerequisites

- One genuinely registered driver with approved identity, valid licence/vehicle due diligence and an active driver profile.
- A separate authenticated administrator account.
- A separately authenticated warehouse owner or active receiver membership.
- A formally verified warehouse company, active warehouse unit, and independently surveyed coordinates.
- A genuine approved farm/batch with a real dispatch movement and quantity.
- A physical Android device with location permission enabled; network connectivity that can be disabled and restored.
- A dispatcher-verified or provider-verified route baseline and warehouse geofence provisioned by an administrator with documented source evidence.
- A real bank account on the driver's profile. Never paste access tokens, service-role keys, bank credentials or private documents into test logs.

## Acceptance sequence

### 0. Driver identity and shift authorization

1. Submit a driver application only through the authenticated registration RPC; confirm the profile and vehicle are created as pending.
2. Confirm the driver cannot directly insert/update/delete driver profile, vehicle or shift rows, and cannot self-change approval, licence expiry, insurance expiry or bank verification fields.
3. Sign the current agreement through the driver agreement RPC.
4. Go online through the server-side shift RPC. Confirm a second concurrent start returns the same active shift and does not create another.
5. Attempt to end a shift while a movement is assigned or in transit; the server must reject it even if the client UI is bypassed.
6. End the shift only after no active movement remains. Confirm direct client shift writes are denied.


### 1. Dispatch marketplace and authorization

1. Put the verified driver online using the app.
2. Dispatch a real movement from the authorized farmer/dispatcher workflow.
3. Confirm only the offered driver can read the offer and related movement details.
4. Confirm an unrelated authenticated driver cannot read or accept the offer.
5. Confirm expired offers cannot be accepted.
6. Submit two competing accept attempts for the same driver from separate sessions; exactly one may assign a movement.
7. Confirm a driver without an active shift or current due-diligence eligibility cannot accept.

### 2. Departure and journey state machine

1. Assign a verified warehouse, active unit and receiver.
2. Confirm the driver cannot depart if any destination/receiver verification has expired or been revoked.
3. Start the trip through the authenticated RPC.
4. Confirm movement state changes to `in_transit` and the custody event is appended once.
5. Attempt direct client mutation of movement status and confirm it is denied.
6. Confirm a driver with another active movement cannot accept a second dispatch.

### 3. GPS and offline recovery

1. Record a real moving route with GPS timestamps and accuracy.
2. Disable network connectivity while the vehicle is moving; allow the local account-scoped queue to accumulate points.
3. Force-close and reopen the app while offline; verify queued points remain.
4. Restore connectivity and verify FIFO replay, stable event IDs, no cross-account replay and no duplicate server rows.
5. Replay an older point after a newer server point; it must be marked delayed/out-of-order and must not be treated as live geofence evidence.
6. Verify impossible speed and route deviation produce trajectory events when thresholds are exceeded.
7. Verify geofence proximity creates an advisory candidate only; it must never deliver the movement or post inventory.
8. Repeat with poor GPS accuracy and confirm low-quality points are excluded from route assessment.

**Important limitation:** the current GPS pipeline validates plausibility, timestamps, accuracy, sequence and route deviation. It does not cryptographically attest the handset's GNSS sensor or prove resistance to a rooted device, mocked location provider or sophisticated GPS spoofing. Do not market it as spoof-proof.

### 4. Delivery evidence

1. Capture a real proof-of-delivery photo in the driver app.
2. Confirm the object is uploaded to the private `delivery-photos` bucket under the driver's own folder.
3. Confirm anonymous access and access by an unrelated authenticated user are denied.
4. Submit the delivery weight and loss reason through the driver RPC.
5. Confirm a missing, foreign-folder or nonexistent evidence object is rejected.
6. Confirm delivery changes state once, stamps arrival evidence, and appends one custody event.
7. Retry the same submission after a simulated client timeout; confirm the UI reconciles server state and does not create a second custody transition.

### 5. Independent warehouse receipt and quantity conservation

1. Sign in as the assigned warehouse receiver, not the driver.
2. Capture receiver signature evidence in the private `receiver-signatures` bucket.
3. Record actual calibrated warehouse weight.
4. For an exact match, confirm one receipt ledger row, one inventory balance increment and one custody event.
5. Retry with the same idempotency key; confirm the same receipt is returned and inventory does not increment again.
6. Retry with a different key; confirm a second receipt is rejected.
7. For a genuine discrepancy, provide a reason and separate evidence. Confirm the measured quantity is recorded, a reconciliation case is opened, and driver payout is blocked.
8. Confirm an unassigned receiver, revoked membership or unverified warehouse cannot accept custody.
9. Confirm the receiver cannot alter the driver's delivery evidence or rewrite prior custody events.

### 6. Wallet and financial reconciliation

1. Confirm driver wallet balance comes only from the ledger and excludes pending/approved withdrawal reservations.
2. Confirm a withdrawal request cannot exceed available ledger funds.
3. Submit concurrent withdrawal requests; only one open request per driver may exist.
4. Confirm direct client writes to withdrawal, ledger and payout tables are denied.
5. An administrator approves or rejects with a documented reason.
6. Only after an actual external bank transfer succeeds may the administrator record its unique transfer reference as completed.
7. Confirm the completed withdrawal debits the driver ledger exactly once.
8. Confirm duplicate references, replayed completion and insufficient funds are rejected.

The current workflow records manual bank-transfer confirmation; it does not initiate an automated Paystack transfer. Do not tell drivers that an automatic transfer has occurred.

## Security negative tests

- Anonymous callers cannot invoke dispatch, departure, delivery, receipt, GPS mutation, withdrawal or admin operations.
- Driver A cannot view Driver B's offers, movements, GPS evidence, wallet or withdrawal history.
- A driver cannot accept an offer addressed to another driver.
- A receiver cannot accept a movement assigned to another receiver.
- A non-admin cannot create/replace/deactivate route baselines or provision/disable warehouse geofences.
- Authenticated clients cannot directly insert/update/delete payout or warehouse inventory ledger rows.
- Private delivery, expense and receiver evidence cannot be read anonymously.
- Custody and withdrawal audit records reject update/delete.

## Evidence required for sign-off

Attach:
- CI run URL and APK artifact identifier.
- Driver, administrator and receiver test account IDs (never passwords or tokens).
- Movement ID and batch code.
- Route baseline and warehouse geofence audit IDs.
- GPS event IDs, offline replay result and trajectory event IDs.
- Delivery evidence object path and SHA-256 hash.
- Warehouse receipt ID, inventory ledger row and before/after stock quantities.
- Reconciliation case and audit IDs where applicable.
- Withdrawal ID, administrator decision, transfer reference and ledger transaction IDs.
- Screenshots/video from the physical device and receiver console.

## Current production baseline (2026-12-28)

At the time this protocol was committed, the production snapshot showed:
- Driver profiles: 1; eligible profile status count: 1.
- Dispatch offers: 0.
- Batch movements: 0.
- Driver GPS rows: 0.
- Trajectory events: 0.
- Active route baselines: 0.
- Warehouse geofences: 0.
- Warehouse receipts: 0.
- Driver payout transfer rows: 0.
- Ledger entries: 0.
- Driver withdrawal requests: 0.

Therefore the static security contracts can pass, but the physical driver-to-warehouse E2E gate remains **BLOCKED — no genuine movement or independent warehouse receipt exists to test**.
