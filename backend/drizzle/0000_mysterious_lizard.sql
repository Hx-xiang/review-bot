CREATE TABLE `audit_events` (
	`id` varchar(191) NOT NULL,
	`task_id` varchar(191) NOT NULL,
	`event_type` varchar(64) NOT NULL,
	`event_payload_json` json,
	`created_at` bigint NOT NULL,
	CONSTRAINT `audit_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `project_rule_bindings` (
	`id` varchar(191) NOT NULL,
	`project_path` varchar(255) NOT NULL,
	`rule_id` varchar(191) NOT NULL,
	`enabled` boolean NOT NULL DEFAULT true,
	`priority` int NOT NULL DEFAULT 100,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `project_rule_bindings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `rules` (
	`id` varchar(191) NOT NULL,
	`name` varchar(191) NOT NULL,
	`code` varchar(191) NOT NULL,
	`description` text,
	`enabled` boolean NOT NULL DEFAULT true,
	`content_json` json NOT NULL,
	`version` int NOT NULL DEFAULT 1,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `rules_id` PRIMARY KEY(`id`),
	CONSTRAINT `rules_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `task_rule_snapshots` (
	`id` varchar(191) NOT NULL,
	`task_id` varchar(191) NOT NULL,
	`rule_id` varchar(191) NOT NULL,
	`rule_version` int NOT NULL,
	`content_json` json NOT NULL,
	`created_at` bigint NOT NULL,
	CONSTRAINT `task_rule_snapshots_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` varchar(191) NOT NULL,
	`task_key` varchar(255) NOT NULL,
	`status` varchar(32) NOT NULL,
	`mr_url` text NOT NULL,
	`project_path` varchar(255),
	`mr_iid` int,
	`head_sha` varchar(191),
	`result_json` json,
	`sender_staff_id` varchar(191),
	`sender_dingtalk_id` varchar(191),
	`sender_nick` varchar(191),
	`conversation_id` varchar(191),
	`session_webhook` text,
	`session_webhook_expired_at` bigint,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `tasks_id` PRIMARY KEY(`id`),
	CONSTRAINT `tasks_task_key_unique` UNIQUE(`task_key`)
);
