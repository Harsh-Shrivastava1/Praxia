# Praxia — Data Dictionary

Exact inventory of the **45 SQLAlchemy tables** registered in `apps/backend/app/core/database/models_registry.py` (`Base.metadata.tables`).

---

## 1. Identity, Access & Organizations (8 Tables)

| Table | Columns | Foreign Keys |
|---|---|---|
| `users` | `email`, `password_hash`, `full_name`, `avatar_url`, `job_title`, `auth_provider`, `oauth_subject_id`, `is_email_verified`, `is_active`, `last_login_at`, `id`, `created_at`, `updated_at` | — |
| `user_sessions` | `user_id`, `refresh_token_hash`, `family_id`, `user_agent`, `ip_address`, `expires_at`, `revoked_at`, `replaced_by_id`, `created_at`, `id` | `users` |
| `user_settings` | `user_id`, `default_organization_id`, `theme`, `timezone`, `default_ai_provider`, `default_ai_model`, `notification_prefs_json`, `updated_at`, `id` | `organizations`, `users` |
| `password_reset_tokens` | `user_id`, `token_hash`, `expires_at`, `used_at`, `created_at`, `id` | `users` |
| `organizations` | `name`, `slug`, `description`, `owner_id`, `plan_tier`, `settings_json`, `id`, `created_at`, `updated_at`, `deleted_at` | `users` |
| `organization_members` | `organization_id`, `user_id`, `role`, `status`, `joined_at`, `last_active_at`, `id`, `created_at`, `updated_at` | `organizations`, `users` |
| `organization_invitations` | `organization_id`, `email`, `role`, `message`, `token_hash`, `invited_by`, `status`, `expires_at`, `accepted_at`, `created_at`, `id` | `organizations`, `users` |
| `audit_logs` | `organization_id`, `user_id`, `event_type`, `resource_type`, `resource_id`, `outcome`, `ip_address`, `user_agent`, `details_json`, `created_at`, `id` | `organizations`, `users` |

## 2. Projects, Governance & Telemetry (5 Tables)

| Table | Columns | Foreign Keys |
|---|---|---|
| `projects` | `organization_id`, `name`, `description`, `color`, `status`, `visibility`, `created_by`, `id`, `created_at`, `updated_at`, `deleted_at` | `organizations`, `users` |
| `project_members` | `organization_id`, `project_id`, `user_id`, `project_role`, `assigned_by`, `created_at`, `id` | `organizations`, `projects`, `users` |
| `activity_logs` | `organization_id`, `project_id`, `actor_user_id`, `actor_name`, `action`, `resource`, `resource_type`, `resource_id`, `module`, `status`, `metadata_json`, `created_at`, `id` | `organizations`, `projects`, `users` |
| `notifications` | `organization_id`, `user_id`, `category`, `title`, `body`, `details`, `action_route`, `is_read`, `read_at`, `created_at`, `id` | `organizations`, `users` |
| `usage_records` | `organization_id`, `project_id`, `user_id`, `module`, `usage_type`, `request_type`, `provider`, `model_name`, `input_units`, `output_units`, `total_units`, `duration_ms`, `status`, `estimated_cost_usd`, `reference_id`, `created_at`, `id` | `organizations`, `projects`, `users` |

## 3. Praxia Docs (5 Tables)

| Table | Columns | Foreign Keys |
|---|---|---|
| `document_folders` | `organization_id`, `project_id`, `parent_folder_id`, `name`, `created_by`, `id`, `created_at`, `updated_at`, `deleted_at` | `document_folders`, `organizations`, `projects`, `users` |
| `documents` | `organization_id`, `project_id`, `folder_id`, `title`, `original_filename`, `mime_type`, `file_extension`, `size_bytes`, `checksum_sha256`, `storage_bucket`, `storage_path`, `category`, `tags_json`, `summary`, `key_points_json`, `entities_json`, `outline_json`, `page_count`, `ocr_applied`, `processing_status`, `embedding_status`, `error_message`, `current_version`, `uploaded_by`, `id`, `created_at`, `updated_at`, `deleted_at` | `document_folders`, `organizations`, `projects`, `users` |
| `document_versions` | `organization_id`, `document_id`, `version_number`, `storage_bucket`, `storage_path`, `size_bytes`, `checksum_sha256`, `uploaded_by`, `created_at`, `id` | `documents`, `organizations`, `users` |
| `document_chunks` | `organization_id`, `document_id`, `chunk_index`, `page_number`, `section_heading`, `content`, `token_count`, `metadata_json`, `created_at`, `id` | `documents`, `organizations` |
| `document_embeddings` | `organization_id`, `project_id`, `document_id`, `chunk_id`, `embedding_model`, `dimensions`, `embedding`, `created_at`, `id` | `document_chunks`, `documents`, `organizations`, `projects` |

## 4. Praxia Data (4 Tables)

| Table | Columns | Foreign Keys |
|---|---|---|
| `datasets` | `organization_id`, `project_id`, `name`, `original_filename`, `file_format`, `size_bytes`, `checksum_sha256`, `storage_bucket`, `storage_path`, `row_count`, `column_count`, `duplicate_count`, `completeness_pct`, `preview_rows_json`, `summary_stats_json`, `quality_report_json`, `processing_status`, `error_message`, `uploaded_by`, `id`, `created_at`, `updated_at`, `deleted_at` | `organizations`, `projects`, `users` |
| `dataset_columns` | `organization_id`, `dataset_id`, `column_index`, `name`, `inferred_type`, `missing_count`, `invalid_count`, `unique_count`, `stats_json`, `created_at`, `id` | `datasets`, `organizations` |
| `dataset_analyses` | `organization_id`, `project_id`, `dataset_id`, `name`, `operation`, `question`, `plan_json`, `status`, `created_by`, `created_at`, `id` | `datasets`, `organizations`, `projects`, `users` |
| `dataset_analysis_results` | `organization_id`, `analysis_id`, `metrics_json`, `chart_spec_json`, `calculated_summary`, `ai_explanation`, `ai_provider`, `ai_model`, `execution_ms`, `created_at`, `id` | `dataset_analyses`, `organizations` |

## 5. Praxia Research (5 Tables)

| Table | Columns | Foreign Keys |
|---|---|---|
| `research_projects` | `organization_id`, `project_id`, `title`, `topic`, `main_question`, `description`, `objective`, `scope`, `status`, `report_json`, `created_by`, `id`, `created_at`, `updated_at`, `deleted_at` | `organizations`, `projects`, `users` |
| `research_questions` | `organization_id`, `research_project_id`, `order_index`, `question_text`, `search_topics_json`, `status`, `answer_summary`, `id`, `created_at`, `updated_at` | `organizations`, `research_projects` |
| `research_sources` | `organization_id`, `research_project_id`, `title`, `url`, `domain`, `author`, `published_at`, `source_type`, `verification_status`, `excerpt`, `document_id`, `retrieved_at`, `created_at`, `id` | `documents`, `organizations`, `research_projects` |
| `research_findings` | `organization_id`, `research_project_id`, `title`, `evidence`, `source_ids_json`, `verification_status`, `conflict_notes`, `created_by`, `id`, `created_at`, `updated_at` | `organizations`, `research_projects`, `users` |
| `research_notes` | `organization_id`, `research_project_id`, `author_id`, `title`, `content`, `id`, `created_at`, `updated_at` | `organizations`, `research_projects`, `users` |

## 6. Praxia Agents (6 Tables)

| Table | Columns | Foreign Keys |
|---|---|---|
| `agents` | `organization_id`, `project_id`, `name`, `description`, `category`, `icon_name`, `role_title`, `status`, `active_version_id`, `execution_count`, `success_count`, `last_execution_at`, `created_by`, `id`, `created_at`, `updated_at`, `deleted_at` | `agent_versions`, `organizations`, `projects`, `users` |
| `agent_versions` | `organization_id`, `agent_id`, `version_number`, `objectives`, `system_instructions`, `response_behavior`, `provider`, `model_identifier`, `temperature`, `max_tokens`, `max_steps`, `knowledge_sources_json`, `workspace_access`, `requires_approval`, `config_json`, `created_by`, `created_at`, `id` | `agents`, `organizations`, `users` |
| `agent_tools` | `organization_id`, `agent_version_id`, `tool_name`, `is_enabled`, `requires_approval`, `permissions_json`, `created_at`, `id` | `agent_versions`, `organizations` |
| `agent_runs` | `organization_id`, `project_id`, `agent_id`, `agent_version_id`, `workflow_run_id`, `triggered_by`, `task`, `status`, `output`, `error_message`, `input_tokens`, `output_tokens`, `total_tokens`, `duration_ms`, `started_at`, `completed_at`, `created_at`, `id` | `agent_versions`, `agents`, `organizations`, `projects`, `users` |
| `agent_run_steps` | `organization_id`, `agent_run_id`, `step_index`, `step_type`, `tool_name`, `input_summary`, `output_summary`, `status`, `duration_ms`, `created_at`, `id` | `agent_runs`, `organizations` |
| `agent_evaluations` | `organization_id`, `agent_run_id`, `evaluator_id`, `score`, `criteria`, `feedback`, `outcome`, `error_category`, `created_at`, `id` | `agent_runs`, `organizations`, `users` |

## 7. Praxia Flow (5 Tables)

| Table | Columns | Foreign Keys |
|---|---|---|
| `workflows` | `organization_id`, `project_id`, `name`, `description`, `trigger_type`, `trigger_config_json`, `status`, `version`, `execution_count`, `last_execution_at`, `created_by`, `id`, `created_at`, `updated_at`, `deleted_at` | `organizations`, `projects`, `users` |
| `workflow_nodes` | `organization_id`, `workflow_id`, `node_key`, `category`, `kind`, `label`, `description`, `config_json`, `input_mapping`, `output_mapping`, `retry_policy_json`, `is_valid`, `position_x`, `position_y`, `created_at`, `id` | `organizations`, `workflows` |
| `workflow_edges` | `organization_id`, `workflow_id`, `edge_key`, `source_node_key`, `target_node_key`, `label`, `condition_expr_json`, `created_at`, `id` | `organizations`, `workflows` |
| `workflow_runs` | `organization_id`, `project_id`, `workflow_id`, `workflow_version`, `triggered_by_type`, `triggered_by_user_id`, `idempotency_key`, `status`, `trigger_payload_json`, `context_state_json`, `error_message`, `duration_ms`, `started_at`, `completed_at`, `created_at`, `id` | `organizations`, `projects`, `users`, `workflows` |
| `workflow_execution_logs` | `organization_id`, `workflow_run_id`, `node_key`, `node_label`, `attempt_number`, `status`, `input_snapshot_json`, `output_snapshot_json`, `message`, `error_code`, `duration_ms`, `started_at`, `completed_at`, `id` | `organizations`, `workflow_runs` |

## 8. Praxia Insights & AI Assistant (7 Tables)

| Table | Columns | Foreign Keys |
|---|---|---|
| `dashboards` | `organization_id`, `project_id`, `name`, `description`, `date_range`, `created_by`, `id`, `created_at`, `updated_at`, `deleted_at` | `organizations`, `projects`, `users` |
| `dashboard_widgets` | `organization_id`, `dashboard_id`, `order_index`, `title`, `widget_type`, `span`, `position_x`, `position_y`, `data_source`, `data_source_label`, `config_json`, `metric_value`, `metric_delta`, `description`, `id`, `created_at`, `updated_at` | `dashboards`, `organizations` |
| `reports` | `organization_id`, `project_id`, `title`, `report_type`, `source_module`, `source_references_json`, `references_json`, `status`, `export_format`, `export_storage_path`, `created_by`, `id`, `created_at`, `updated_at`, `deleted_at` | `organizations`, `projects`, `users` |
| `report_sections` | `organization_id`, `report_id`, `order_index`, `kind`, `title`, `content`, `metadata_json`, `id`, `created_at`, `updated_at` | `organizations`, `reports` |
| `conversations` | `organization_id`, `project_id`, `user_id`, `module_context`, `context_modules_json`, `context_resource_ids_json`, `title`, `id`, `created_at`, `updated_at`, `deleted_at` | `organizations`, `projects`, `users` |
| `messages` | `organization_id`, `conversation_id`, `role`, `content`, `citations_json`, `metadata_json`, `token_count`, `feedback`, `created_at`, `id` | `conversations`, `organizations` |
| `message_attachments` | `organization_id`, `message_id`, `resource_type`, `resource_id`, `filename`, `metadata_json`, `created_at`, `id` | `messages`, `organizations` |
