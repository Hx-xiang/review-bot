CREATE TABLE `message_receipts` (
	`message_id` varchar(191) NOT NULL,
	`task_id` varchar(191),
	`reply_text` text NOT NULL,
	`mr_url` text,
	`created_at` bigint NOT NULL,
	CONSTRAINT `message_receipts_message_id` PRIMARY KEY(`message_id`)
);
