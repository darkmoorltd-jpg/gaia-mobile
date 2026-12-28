# GAIA Supabase Migration Drift Audit

**Repository:** `darkmoorltd-jpg/gaia-mobile`  
**Branch:** `main`  
**Supabase project:** `pxvtvuwlpzwlkdoxjrep`  
**Audit date:** 2026-12-28  
**Scope:** filename/version inventory only. No migrations were applied, reverted, repaired, or marked as applied by this audit.

## Executive summary

| Measure | Count |
|---|---:|
| Remote migration ledger entries | 275 |
| Local SQL migration files | 156 |
| Remote versions with no matching local version prefix | 170 |
| Local files whose version prefix is absent remotely | 51 |
| Duplicate local version prefixes | 7 |
| Single-file prefixes whose filename suffix differs from remote ledger name | 12 |

**This repository is not currently a reproducible representation of the live database migration history.** Do not run `supabase db push`, `db reset`, or attempt bulk repair until the drift is classified and the exact historical SQL is recovered or independently reconstructed and reviewed.

## Interpretation and safety

1. A remote migration with no local matching version prefix means the database records an applied version for which this branch has no corresponding SQL file.
2. A local file with a version prefix absent from the remote ledger is not automatically safe to apply. It may be an unapplied migration, an obsolete duplicate, a migration applied under a different version, or a file from an abandoned branch.
3. Duplicate local version prefixes are a hard migration-directory hygiene issue. Supabase CLI migration ordering/version semantics must be checked before any rename.
4. A ledger-name/suffix mismatch is reported as metadata drift, not automatically as a missing migration. Confirm exact remote `version` and `name` semantics before renaming.
5. The lifecycle v1.4.6 versions were previously reconciled separately. This audit does not imply the rest of the repository has been fixed.
6. No migration SQL was synthesized from current schema and inserted as a historical replacement. Current schema state cannot prove the original sequence of changes.

## A. Remote migrations missing local source

- `20261226102205` — `gaia_veterinary_aquaculture_foundation_v1`
- `20261226102336` — `gaia_vet_aqua_enable_rls_all_tables`
- `20261226103632` — `gaia_ddx_v2_core_water_alerts_history`
- `20261226104031` — `gaia_diagnostic_validation_framework_v1`
- `20261226104054` — `gaia_ddx_validation_unit_and_metrics_fix`
- `20261226104349` — `gaia_scientific_knowledge_seed_core_pending_v1`
- `20261226104409` — `gaia_scientific_evidence_links_pathogens_tests_v1`
- `20261226104824` — `gaia_ddx_input_normalization_and_escalation_v31`
- `20261226104856` — `gaia_fix_diagnostic_normalizer_null_and_units`
- `20261226104925` — `gaia_aquaculture_water_quality_source_reconciliation_v2`
- `20261226104947` — `gaia_diagnostic_contract_tests_and_risk_flags_v31`
- `20261226105005` — `gaia_diagnostic_conflict_normalization_and_contract_fix`
- `20261226105014` — `gaia_fix_input_conflict_normalizer_aliases`
- `20261226105041` — `gaia_isolated_vet_aqua_reasoning_smoke_test`
- `20261226105051` — `gaia_fix_veterinary_differential_v3_array_operator_bug`
- `20261226105110` — `gaia_reportable_aquatic_disease_escalation_v32`
- `20261226105119` — `gaia_expand_isolated_tests_to_reportable_escalation`
- `20261226105131` — `gaia_tighten_veterinary_reportable_status_logic`
- `20261226105140` — `gaia_water_quality_evidence_source_linking`
- `20261226105157` — `gaia_water_screen_life_stage_and_reference_conflicts`
- `20261226105216` — `gaia_fix_water_screen_decimal_measurements`
- `20261226105232` — `gaia_seed_source_backed_clinical_benchmark_proposals`
- `20261226105236` — `gaia_update_contract_suite_engine_version`
- `20261226105254` — `gaia_lock_internal_diagnostic_rpc_permissions`
- `20261226105624` — `gaia_scientific_review_validation_workflow`
- `20261226105630` — `gaia_scientific_reviewer_onboarding`
- `20261226105641` — `gaia_review_submission_target_and_auth_fix`
- `20261226105653` — `gaia_review_secure_rpc_and_benchmark_adjudication`
- `20261226114153` — `gaia_domain_vision_storage`
- `20261227062216` — `gaia_universal_taxonomy_identity_registry`
- `20261227062224` — `seed_gaia_weed_taxa_registry`
- `20261227062609` — `gaia_universal_identity_stage1_architecture`
- `20261227062922` — `gaia_animalid_breed_ingestion_pipeline`
- `20261227063717` — `gaia_animalid_stage5_veterinary_knowledge_schema`
- `20261227064346` — `gaia_vet_stage7_verified_review_workflow`
- `20261227085820` — `farmer_identity_uniqueness_and_verified_nin`
- `20261227085835` — `farmer_nin_server_verification_proofs`
- `20261227090600` — `require_bvn_for_farmer_registration`
- `20261227092156` — `sync_farmer_verification_farm_data`
- `20261227092225` — `fix_farmer_farm_data_array_casts`
- `20261227092925` — `farmer_consent_bvn_and_storage_security`
- `20261227093133` — `hash_and_enforce_full_consent_documents`
- `20261227093302` — `sensitive_data_consent_and_identity_audit`
- `20261227093325` — `separate_primary_and_sensitive_consent_audit`
- `20261227093352` — `enforce_cross_table_farmer_identity_uniqueness`
- `20261227093444` — `normalize_ng_phone_identity_claims`
- `20261227093456` — `farmer_consent_withdrawal_and_audit_status`
- `20261227093617` — `record_farmer_self_withdrawal_actor`
- `20261227093755` — `restrict_farmer_and_admin_rpc_execution`
- `20261227093822` — `remove_anon_access_to_admin_agent_rpc_and_pii_views`
- `20261227093856` — `consume_bvn_proof_after_registry_insert`
- `20261227093915` — `consume_nin_proof_after_registry_insert`
- `20261227094016` — `separate_notice_acknowledgement_from_explicit_consent`
- `20261227094347` — `close_anon_farmer_data_rpc_access`
- `20261227094359` — `mask_ministry_farmer_identity_and_bank_details`
- `20261227094603` — `restrict_farm_polygon_history_access`
- `20261227094815` — `restrict_staged_farmer_preview_to_authenticated_agents`
- `20261227095455` — `erase_optional_sensitive_fields_on_consent_withdrawal`
- `20261227095739` — `revoke_direct_execution_of_agent_wallet_trigger`
- `20261227095801` — `count_privacy_notice_acknowledgements_in_ndfr_metrics`
- `20261227095913` — `restrict_admin_stats_rpc_to_authenticated_users`
- `20261227103251` — `mask_nin_bvn_in_admin_farmer_review`
- `20261227121009` — `darkmoorai_bioid_secure_foundation`
- `20261227121524` — `bioid_liveness_session_protocol`
- `20261227121708` — `bioid_liveness_create_rpc`
- `20261227121851` — `bioid_liveness_session_access`
- `20261227122953` — `bioid_atomic_attempts_and_session_throttle`
- `20261227123206` — `bioid_consume_capture_attempt`
- `20261227123610` — `bioid_capture_digest_replay_guard`
- `20261227125738` — `bioid_live_frame_receipts`
- `20261227131957` — `bioid_encrypted_temporal_observations`
- `20261227132143` — `bioid_observation_retention_purge`
- `20261227134310` — `bioid_temporal_challenge_completion`
- `20261227134416` — `bioid_temporal_finalize_challenge_binding`
- `20261227135634` — `bioid_android_play_integrity_attestation`
- `20261227135738` — `bioid_android_attestation_strict_licensing`
- `20261227141116` — `gaia_farm_boundary_overlap_guard`
- `20261227141249` — `gaia_farm_boundary_guard_all_write_paths`
- `20261227142454` — `agent_dashboard_realtime`
- `20261227142630` — `agent_dashboard_wallet_realtime`
- `20261227142745` — `20261227201000_wallet_transactions_realtime`
- `20261227142822` — `20261227202000_agent_dashboard_realtime_security`
- `20261227143250` — `20261227203000_agent_wallet_refund_canonical`
- `20261227150644` — `dr_vinc_family_invite_hardening_20261227`
- `20261227150655` — `fix_family_link_attempt_tracking_20261227`
- `20261227150731` — `family_link_rate_limit_concurrency_hardening_20261227`
- `20261227150811` — `handle_family_code_collision_20261227`
- `20261227153108` — `dr_vinc_clinical_safety_escalation_engine`
- `20261227153158` — `dr_vinc_clinician_patient_scope`
- `20261227153220` — `dr_vinc_threshold_two_person_approval_audit`
- `20261227154907` — `dr_vinc_staff_access_management_audit`
- `20261227160145` — `dr_vinc_clinical_care_plan_workflow`
- `20261227161422` — `dr_vinc_patient_adherence_engine`
- `20261227161528` — `dr_vinc_adherence_atomic_audit`
- `20261227161612` — `dr_vinc_stop_adherence_on_plan_close`
- `20261227161729` — `dr_vinc_bound_recurring_adherence_tasks`
- `20261227170530` — `agent_farm_map_points`
- `20261227180805` — `marketplace_checkout_financial_integrity_v1`
- `20261227180916` — `marketplace_financial_integrity_edge_fixes_v1`
- `20261227181048` — `marketplace_commerce_rpc_execute_hardening_v1`
- `20261227181215` — `marketplace_multi_seller_delivery_pricing_v1`
- `20261227181256` — `marketplace_seller_tier_commission_and_escrow_balance_v1`
- `20261227181546` — `marketplace_shipping_id_and_rpc_acl_hardening_v1`
- `20261227182149` — `organic_market_disputes_and_atomic_escrow_payout_v1`
- `20261228041333` — `gaia_scientific_contradiction_causal_cross_domain_reliability_engine_v9`
- `20261228080742` — `gaia_farm_to_consumer_traceability_foundation_v1`
- `20261228080852` — `gaia_batch_partner_access_v2`
- `20261228082020` — `gaia_v1_1_1_verified_warehouse_identity_and_receiver_memberships`
- `20261228082041` — `gaia_guard_warehouse_self_verification`
- `20261228082742` — `gaia_v1_1_3_pre_departure_warehouse_assignment_lock`
- `20261228082824` — `gaia_v1_1_3_driver_departure_and_delivery_lifecycle`
- `20261228083350` — `gaia_warehouse_verified_onboarding_activation_v1`
- `20261228083412` — `gaia_remove_legacy_warehouse_review_overload`
- `20261228083957` — `warehouse_require_paid_application_and_live_cac_verification`
- `20261228084643` — `warehouse_registration_payment_reconciliation_and_admin_gate`
- `20261228085605` — `warehouse_physical_due_diligence_evidence_v1`
- `20261228090210` — `gaia_warehouse_independent_inspection_geospatial_risk_v1_1_5`
- `20261228090218` — `warehouse_risk_flag_disposition_audit_v1`
- `20261228090222` — `warehouse_approval_inspection_and_risk_gate_v1`
- `20261228090255` — `warehouse_registration_payments_admin_read_policy`
- `20261228090342` — `warehouse_inspector_assignment_and_data_minimisation_v1`
- `20261228090402` — `warehouse_final_payment_and_inspection_approval_invariants_v1`
- `20261228090446` — `warehouse_admin_rpc_only_and_final_approval_guard_v2`
- `20261228090452` — `warehouse_extended_company_and_payment_risk_signals`
- `20261228090532` — `warehouse_inspection_geofence_capacity_and_site_checks`
- `20261228090549` — `warehouse_append_only_compliance_audit_events_v1`
- `20261228090631` — `warehouse_latest_inspection_and_review_note_guard`
- `20261228090638` — `warehouse_inspector_role_grant_and_revocation_controls`
- `20261228090652` — `warehouse_assign_inspector_target_role_validation_fix`
- `20261228090655` — `warehouse_inspector_role_reactivation_fix`
- `20261228090903` — `warehouse_gps_and_capacity_database_constraints`
- `20261228091744` — `seller_verification_field_corrections_v1`
- `20261228091857` — `seller_verification_corrections_null_guard_v1`
- `20261228091903` — `seller_document_correction_rpc_v1`
- `20261228093738` — `driver_due_diligence_engine_v1`
- `20261228093803` — `driver_due_diligence_admin_review_rpc_v1`
- `20261228094028` — `make_driver_documents_private_v1`
- `20261228094044` — `enforce_driver_due_diligence_dispatch_gate_v1`
- `20261228094150` — `admin_driver_due_diligence_check_review_v1`
- `20261228094346` — `notify_driver_of_due_diligence_decisions_v1`
- `20261228094454` — `enforce_driver_minimum_age_in_due_diligence_v1`
- `20261228094530` — `driver_review_status_compat_and_legacy_lockdown_v1`
- `20261228094605` — `driver_registration_agreement_version_2_0_v1`
- `20261228095906` — `gaia_v1_1_5_custody_integrity_reconciliation`
- `20261228095927` — `gaia_v1_1_5_delivery_guard_order_fix`
- `20261228100036` — `gaia_v1_1_6_reconciliation_evidence_and_review`
- `20261228100104` — `gaia_v1_1_6_review_status_semantics_fix`
- `20261228100112` — `gaia_v1_1_6_admin_reconciliation_queue_rpc`
- `20261228100130` — `gaia_v1_1_6_variance_json_expression_fix`
- `20261228100218` — `gaia_v1_1_7_private_custody_evidence_storage`
- `20261228100506` — `gaia_v1_1_8_shipment_acceptance_preflight`
- `20261228100742` — `gaia_v1_1_9_traceability_data_governance`
- `20261228100747` — `gaia_v1_1_9_restore_full_shipment_preflight`
- `20261228100809` — `gaia_v1_1_9_enforce_origin_through_movement`
- `20261228101048` — `gaia_v1_2_0_align_farm_origin_approval_state`
- `20261228101215` — `gaia_v1_2_1_auditable_farm_boundary_review`
- `20261228101831` — `gaia_v1_2_5_server_side_evidence_idempotency`
- `20261228101951` — `gaia_v1_2_6_farm_evidence_audit_timeline`
- `20261228102541` — `gaia_v1_3_0_farm_boundary_invalidation_and_locking`
- `20261228105335` — `gaia_v1_4_0_public_consumer_qr_trace`
- `20261228105406` — `gaia_v1_4_0_consumer_qr_status_gate`
- `20261228105531` — `gaia_v1_4_1_product_serialization_packaging_integrity`
- `20261228105543` — `gaia_v1_4_1_processor_packaging_batch_queue`
- `20261228105611` — `gaia_v1_4_1_packaging_idempotency_payload_binding`
- `20261228105641` — `gaia_v1_4_1_enforce_batch_packaging_grant`
- `20261228110532` — `gaia_v1_4_2_farmer_processor_access_governance`
- `20261228110917` — `gaia_v1_4_4_packaging_concurrency_and_dml_lockdown`
- `20261228111026` — `gaia_v1_4_5_immutable_product_serialization_consumer_traceability`
- `20261228111032` — `gaia_v1_4_5_traceability_guard_correction`
- `20261228111059` — `gaia_v1_4_5_terminal_product_visibility`

## B. Local migration files absent from remote version ledger

- `20261227193000_gaia_farm_boundary_overlap_guard.sql`
- `20261227194000_gaia_farm_boundary_guard_all_write_paths.sql`
- `20261227200000_agent_dashboard_realtime.sql`
- `20261227201000_wallet_transactions_realtime.sql`
- `20261227202000_agent_dashboard_realtime_security.sql`
- `20261227203000_agent_wallet_refund_canonical.sql`
- `20261227210000_marketplace_checkout_payload_bound_idempotency_v2.sql`
- `20261227220000_restrict_direct_wallet_mutation_rpc.sql`
- `20261228080000_gaia_farm_to_consumer_traceability_foundation_v1.sql`
- `20261228082000_gaia_batch_partner_access_v2.sql`
- `20261228090000_gaia_harvest_batch_farm_binding_and_atomic_event_v1.sql`
- `20261228090500_gaia_harvest_qr_url_preservation_v1.sql`
- `20261228092000_lock_down_unscoped_receive_trip.sql`
- `20261228100000_gaia_v1_1_1_verified_warehouse_identity_and_receiver_memberships.sql`
- `20261228100500_gaia_guard_warehouse_self_verification.sql`
- `20261228110000_gaia_v1_1_2_warehouse_bound_dispatch_atomic_receipt.sql`
- `20261228113000_gaia_v1_1_5_custody_integrity_reconciliation.sql`
- `20261228114500_gaia_v1_1_5_delivery_guard_order_fix.sql`
- `20261228120000_gaia_v1_1_6_reconciliation_evidence_and_review.sql`
- `20261228121500_gaia_v1_1_6_review_status_semantics_fix.sql`
- `20261228123000_gaia_v1_1_6_admin_reconciliation_queue_rpc.sql`
- `20261228124500_gaia_v1_1_6_variance_json_expression_fix.sql`
- `20261228130000_gaia_v1_1_3_warehouse_dispatch_integration.sql`
- `20261228130000_gaia_v1_1_7_private_custody_evidence_storage.sql`
- `20261228140000_gaia_v1_1_8_shipment_acceptance_preflight.sql`
- `20261228140000_gaia_warehouse_verified_onboarding_activation_v1.sql`
- `20261228150000_gaia_v1_1_9_traceability_data_governance.sql`
- `20261228150000_warehouse_require_paid_application_and_live_cac_verification.sql`
- `20261228151500_gaia_v1_1_9_restore_full_shipment_preflight.sql`
- `20261228153000_gaia_v1_1_9_enforce_origin_through_movement.sql`
- `20261228160000_gaia_v1_2_0_align_farm_origin_approval_state.sql`
- `20261228170000_gaia_v1_2_1_auditable_farm_boundary_review.sql`
- `20261228170000_warehouse_registration_payment_reconciliation_and_admin_gate.sql`
- `20261228180000_gaia_v1_2_5_server_side_evidence_idempotency.sql`
- `20261228190000_gaia_v1_2_6_farm_evidence_audit_timeline.sql`
- `20261228190000_warehouse_physical_due_diligence_evidence_v1.sql`
- `20261228193000_seller_verification_field_corrections_v1.sql`
- `20261228200000_gaia_v1_3_0_farm_boundary_invalidation_and_locking.sql`
- `20261228203000_seller_admin_complete_fields_and_cac_registry_v1.sql`
- `20261228210000_gaia_v1_1_4_unified_movement_custody_events.sql`
- `20261228220000_gaia_v1_4_0_public_consumer_qr_trace.sql`
- `20261228221000_gaia_v1_4_0_consumer_qr_status_gate.sql`
- `20261228230000_gaia_v1_4_1_product_serialization_packaging_integrity.sql`
- `20261228230000_gaia_v1_4_5_immutable_product_serialization_consumer_traceability.sql`
- `20261228231000_gaia_v1_4_1_processor_packaging_batch_queue.sql`
- `20261228232000_gaia_v1_4_1_packaging_idempotency_payload_binding.sql`
- `20261228233000_gaia_v1_4_1_enforce_batch_packaging_grant.sql`
- `20261228240000_gaia_v1_4_2_farmer_processor_access_governance.sql`
- `20261228240000_gaia_v1_4_4_packaging_concurrency_and_dml_lockdown.sql`
- `20261228250000_gaia_v1_4_5_traceability_guard_correction.sql`
- `20261228251000_gaia_v1_4_5_terminal_product_visibility.sql`

## C. Duplicate local version prefixes

- `20261228130000`
  - `20261228130000_gaia_v1_1_3_warehouse_dispatch_integration.sql`
  - `20261228130000_gaia_v1_1_7_private_custody_evidence_storage.sql`
- `20261228140000`
  - `20261228140000_gaia_v1_1_8_shipment_acceptance_preflight.sql`
  - `20261228140000_gaia_warehouse_verified_onboarding_activation_v1.sql`
- `20261228150000`
  - `20261228150000_gaia_v1_1_9_traceability_data_governance.sql`
  - `20261228150000_warehouse_require_paid_application_and_live_cac_verification.sql`
- `20261228170000`
  - `20261228170000_gaia_v1_2_1_auditable_farm_boundary_review.sql`
  - `20261228170000_warehouse_registration_payment_reconciliation_and_admin_gate.sql`
- `20261228190000`
  - `20261228190000_gaia_v1_2_6_farm_evidence_audit_timeline.sql`
  - `20261228190000_warehouse_physical_due_diligence_evidence_v1.sql`
- `20261228230000`
  - `20261228230000_gaia_v1_4_1_product_serialization_packaging_integrity.sql`
  - `20261228230000_gaia_v1_4_5_immutable_product_serialization_consumer_traceability.sql`
- `20261228240000`
  - `20261228240000_gaia_v1_4_2_farmer_processor_access_governance.sql`
  - `20261228240000_gaia_v1_4_4_packaging_concurrency_and_dml_lockdown.sql`

## D. Ledger name versus local filename suffix

- Version `20261227185033`: remote name `20261227195000_marketplace_seller_buyer_realtime_publication_v1`; local file `20261227185033_marketplace_seller_buyer_realtime_publication_v1.sql`
- Version `20261227185405`: remote name `20261227195500_marketplace_seller_operations_order_timeline_v1`; local file `20261227185405_marketplace_seller_operations_order_timeline_v1.sql`
- Version `20261227185414`: remote name `20261227195600_marketplace_acceptance_status_semantics_fix_v1`; local file `20261227185414_marketplace_acceptance_status_semantics_fix_v1.sql`
- Version `20261227185440`: remote name `20261227195700_marketplace_order_timeline_lifecycle_events_v1`; local file `20261227185440_marketplace_order_timeline_lifecycle_events_v1.sql`
- Version `20261227185510`: remote name `20261227195800_marketplace_ship_after_acceptance_fix_v1`; local file `20261227185510_marketplace_ship_after_acceptance_fix_v1.sql`
- Version `20261227213337`: remote name `20261227213500_gaia_scientific_evidence_adjudication_engine_v1`; local file `20261227213337_gaia_scientific_evidence_adjudication_engine_v1.sql`
- Version `20261227213419`: remote name `20261227213600_gaia_adjudication_independence_evidence_hardening_v1`; local file `20261227213419_gaia_adjudication_independence_evidence_hardening_v1.sql`
- Version `20261227213559`: remote name `20261227214000_gaia_research_command_centre_snapshot_v1`; local file `20261227213559_gaia_research_command_centre_snapshot_v1.sql`
- Version `20261227213739`: remote name `20261227213800_gaia_research_command_centre_completed_reviews_v1`; local file `20261227213739_gaia_research_command_centre_completed_reviews_v1.sql`
- Version `20261227213824`: remote name `20261227213900_gaia_research_snapshot_limit_guard_v1`; local file `20261227213824_gaia_research_snapshot_limit_guard_v1.sql`
- Version `20261227213915`: remote name `20261227213945_gaia_adjudication_fk_indexes_v1`; local file `20261227213915_gaia_adjudication_fk_indexes_v1.sql`
- Version `20261227214120`: remote name `20261227214100_gaia_research_evidence_vault_v1`; local file `20261227214120_gaia_research_evidence_vault_v1.sql`

## Required remediation sequence

1. Freeze migration pushes and resets for this project.
2. Recover historical source files from Git objects, deleted branches, deployment artifacts, developer workspaces, and CI artifacts. The first representative missing veterinary/aquaculture files had no path-specific commit history on the current repository.
3. For every unrecoverable remote migration, inspect the live schema objects and migration-dependent application code. Produce a separately reviewed reconstruction dossier; do not pretend a reconstructed current-state snapshot is the original migration.
4. For local-only files, determine whether each is unapplied, superseded, or already represented by another remote version. Do not mark versions applied solely to silence drift.
5. Resolve duplicate prefixes and suffix differences only after proving the remote version mapping and checking dependencies.
6. Build a clean migration chain in a disposable Supabase project or local PostgreSQL environment, then compare resulting schema, functions, triggers, policies, grants, extensions, and storage configuration with production.
7. Only after parity is proven, define a controlled baseline/repair plan. Never reset the production project to manufacture parity.

## Verification limitations

- This audit compares migration ledger metadata and Git tree paths; it does not compare migration SQL hashes or prove schema parity.
- GitHub's recursive tree response was not truncated.
- The audit is inventory evidence, not a green release gate.


## Historical source recovery — Phase 1 (2026-12-28)

The repository recovery pass inspected all currently visible refs:

- **11 branches**: `main` plus 10 feature/fix branches.
- **3 tags**: `models-v1`, `models-v2`, and `models-v2-plant`.
- All 14 recursive Git tree responses reported `truncated=false`.
- The remote migration ledger still contains **275** versions.
- Across all inspected refs, **149 distinct migration version prefixes** were present. No remote-ledger version absent from `main` was recovered from another inspected branch or tag. The inspected refs therefore yielded **zero additional exact historical migration files** for the 170 remote versions missing from `main`.

Targeted searches for `gaia_veterinary_aquaculture_foundation_v1`, `gaia_universal_taxonomy_identity_registry`, and the diagnostic validation framework returned no code-search results. Path-specific commit history for the two representative files below returned empty arrays:

- `supabase/migrations/20261226102205_gaia_veterinary_aquaculture_foundation_v1.sql`
- `supabase/migrations/20261227062216_gaia_universal_taxonomy_identity_registry.sql`

### Recovery disposition

| Evidence source | Result | Disposition |
|---|---|---|
| Current `main` tree | Already inventoried | No new source recovered |
| 10 other branches | Inspected recursively; no missing remote versions absent from main found | No new source recovered |
| 3 tags | Inspected recursively | No new source recovered |
| Targeted GitHub code search | No results for the representative migration identifiers | Not recovered through indexed code search |
| Path-specific commit history | Empty for the two representative paths | No path history available for those samples |
| GitHub commit search | Recent commit listing only; no matching historical SQL source established | Not evidence of recovery |
| Supabase deployment artifacts / developer workstations | Not accessible through the connected repository interface | Not inspected; external recovery remains open |

**Important boundary:** this is not proof that the SQL never existed or that no external copy exists. It establishes only that the currently visible GitHub branches, tags, indexed code search, and two sampled path histories did not yield the missing source. No SQL was reconstructed or fabricated, no migration ledger entry was modified, and no production database operation was run.

### Next recovery stage

1. Search Supabase CLI/deployment logs and CI artifacts for archived migration bundles or command output.
2. Search developer workstations and backups for the exact versioned SQL files; preserve original bytes and hashes before importing.
3. If exact source cannot be recovered, create per-migration reconstruction dossiers from schema snapshots, function definitions, triggers, policies, grants, storage state, and application dependencies. Label them as reconstructions, not historical originals.
4. Prioritize high-risk migration families first: identity/consent/BioID, veterinary/aquaculture diagnostics, scientific evidence/review, and marketplace financial integrity.
5. Do not apply, mark-as-applied, rename, squash, or reset anything in production during recovery.
