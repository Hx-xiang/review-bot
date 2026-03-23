CREATE TABLE `system_settings` (
	`setting_key` varchar(191) NOT NULL,
	`value_json` json NOT NULL,
	`description` text,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `system_settings_setting_key` PRIMARY KEY(`setting_key`)
);
