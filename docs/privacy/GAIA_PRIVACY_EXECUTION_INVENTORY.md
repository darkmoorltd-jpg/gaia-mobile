# GAIA Privacy Execution Inventory — production schema snapshot

Snapshot scope: Supabase production project schema metadata inspected 28 December 2026. Metadata only; no user row contents were exported or inspected.

## Findings

- 149 public tables expose a user_id ownership column.
- 201 public tables contain at least one candidate ownership/actor key (user_id, owner_id, created_by, sender_id, buyer_id, seller_id, agent_id, registered_by_agent, or registered_by_agent_id).
- 36 Storage buckets exist. Public and private buckets are mixed.
- Every public application table returned by the RLS audit had RLS enabled; the only RLS-disabled public relation returned was PostGIS spatial_ref_sys.
- Existing governance foundations include gaia_data_consent, gaia_agricultural_data_events, data_deletion_requests, research/answer-intake governance and curation tables.
- Dedicated staging project ceyngigjjkdpejvqeuzq currently returns zero public tables. Production project pxvtvuwlpzwlkdoxjrep contains the live schema and user data. Do not run the production privacy migration against empty staging until a schema baseline is restored.

## Why a generic table loop is unsafe

1. A table's user_id may mean subject, actor, reviewer, recipient, or creator; it does not always mean ownership.
2. Shared records (chat messages, marketplace orders, disputes, group memberships, institutional records) can contain data about multiple people. Deleting one user's row may destroy another person's evidence or contractual records.
3. Sensitive columns include BVN/NIN, bank account numbers, wallet PIN material, authentication/access/refresh tokens, claim session tokens, and webhook secrets.
4. Financial, KYC, verification, marketplace, dispute, insurance, loan, and government/Ministry records may require restricted export, retention, redaction, or legal review.
5. Storage objects require a separate ownership mapping and bucket-specific retention policy. Deleting a database row does not delete its object; deleting by guessed URL can destroy shared evidence.

## Export and deletion classification

| Class | Examples | Handling |
|---|---|---|
| User profile | user_profiles, farmer_profiles, seller_profiles, driver_profiles | Allowlisted fields only; never return authentication or wallet secrets |
| Farm and agricultural activity | farmer_registry, farms, farm_maps, scan_history, farmer_diagnoses, field_journal, gaia_agricultural_data_events | Include subject-owned data after verifying ownership and linked-user semantics |
| Conversations and files | chat_history, agronomist_conversations, agronomist_messages, documents, document_chunks | Include own messages/files; shared-room messages require sender/participant-aware handling |
| Commerce and finance | marketplace_orders, wallet_transactions, loan_applications, insurance_claims, payment_history | Separate export classification; preserve counterparties and legally required transaction records |
| Identity and verification | farmer_verifications, farmer_registry, user_profiles, verification proof tables | High-risk; exclude secrets by default, require legal/security review for full copies |
| Platform/security | login_history, user_sessions, gaia_device_sessions, gaia_auth_tokens, admin_audit tables | Never export tokens, PINs, secrets or other users' audit records |
| Shared/institutional | Ministry, agent, cooperative, warehouse, custody and traceability tables | Resolve controller/processor role and other-person impact before export/deletion |

## Hard exclusions from ordinary client exports

- wallet_pin, wallet_pin_hash, PIN attempts/lock metadata;
- raw BVN/NIN values and identity-document files;
- access tokens, refresh tokens, session tokens, API keys and webhook secrets;
- other users' records or shared evidence without an explicit subject-access decision;
- service-role keys or internal administrative credentials.

A data subject may have a legal right to access some sensitive personal data. That is not permission to return it through a generic endpoint. It requires identity verification, field-level access review, encrypted delivery and audited handling.

## Storage inventory

Metadata inspection found these 36 buckets:

agent-docs, avatars, batch-photos, chat-attachments, chat-media, course-videos, delivery-photos, dispute-evidence, driver-docs, eudr-docs, expense-receipts, farm-photos, farm-vertex-photos, farmer-assets, field-journal, gaia-domain-images, gaia-product-lifecycle-evidence, gaia-research-evidence, input-product-media, input-provider-docs, input-store-images, knowledge-extracted, knowledge-files, listing-images, marketplace-delivery-proof, message_attachment, models, organic-reports, receiver-signatures, scan-images, seller-docs, store-docs, support_attachments, verification-docs, verifications, warehouse-docs.

Bucket privacy is mixed. Public buckets must not be treated as safe for private identity or diagnostic material merely because they are public today. Each bucket needs an object-path ownership contract, upload policy, signed-access rule, retention period, and deletion behavior.

## Execution gates

1. Restore staging schema parity before applying any privacy migration there.
2. Apply and verify the consent/request ledger migration in staging; test RLS as owner, unrelated user, admin, agent and Ministry user.
3. Create a versioned, reviewed export manifest with explicit table and field allowlists. No dynamic SQL over arbitrary ownership columns.
4. Create deletion manifests with dependency order, shared-record preservation, financial/KYC retention exceptions, storage object mapping and downstream research-dataset withdrawal.
5. Execute deletion only through an authenticated, audited server-side worker with idempotency, dry-run, approval gates and postcondition verification.
6. Keep account deletion separate from data erasure; revoke sessions and credentials, then process each record class under its retention policy.

## Current status

This inventory is a schema-discovery deliverable, not proof that export or deletion has been implemented. No production data was deleted, no storage object was removed, and no user export was generated.