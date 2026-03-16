CREATE TABLE IF NOT EXISTS tasks (
  id VARCHAR(191) PRIMARY KEY,
  task_key VARCHAR(255) NOT NULL UNIQUE,
  status VARCHAR(32) NOT NULL,
  mr_url TEXT NOT NULL,
  project_path VARCHAR(255) NULL,
  mr_iid INT NULL,
  head_sha VARCHAR(191) NULL,
  result_json JSON NULL,
  sender_staff_id VARCHAR(191) NULL,
  sender_dingtalk_id VARCHAR(191) NULL,
  sender_nick VARCHAR(191) NULL,
  conversation_id VARCHAR(191) NULL,
  session_webhook TEXT NULL,
  session_webhook_expired_at BIGINT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_events (
  id VARCHAR(191) PRIMARY KEY,
  task_id VARCHAR(191) NOT NULL,
  event_type VARCHAR(64) NOT NULL,
  event_payload_json JSON NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS rules (
  id VARCHAR(191) PRIMARY KEY,
  name VARCHAR(191) NOT NULL,
  code VARCHAR(191) NOT NULL UNIQUE,
  description TEXT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  content_json JSON NOT NULL,
  version INT NOT NULL DEFAULT 1,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS project_rule_bindings (
  id VARCHAR(191) PRIMARY KEY,
  project_path VARCHAR(255) NOT NULL,
  rule_id VARCHAR(191) NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  priority INT NOT NULL DEFAULT 100,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS task_rule_snapshots (
  id VARCHAR(191) PRIMARY KEY,
  task_id VARCHAR(191) NOT NULL,
  rule_id VARCHAR(191) NOT NULL,
  rule_version INT NOT NULL,
  content_json JSON NOT NULL,
  created_at BIGINT NOT NULL
);
