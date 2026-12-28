# UAIA Gate 3.5.5 — Mobile Trusted Ingestion

Mobile CropID/WeedID requests include case and evidence IDs. The client retains the exact inference response excluding the receipt field and submits it with the signed receipt to `/uaia/observations/ingest`. The app no longer inserts specialist observation rows directly. Missing or invalid receipts fail closed. The API validates and writes through service role.

The API signing key is never shipped to the app. Production key provisioning, deployment and end-to-end testing remain required.
