ALTER TABLE `tasks`
  ADD COLUMN `task_type` varchar(32) NOT NULL DEFAULT 'review' AFTER `status`,
  ADD COLUMN `review_status` varchar(32) NOT NULL DEFAULT 'pending' AFTER `task_type`,
  ADD COLUMN `publish_status` varchar(32) NOT NULL DEFAULT 'pending' AFTER `review_status`,
  ADD COLUMN `source_branch` varchar(191) AFTER `head_sha`,
  ADD COLUMN `target_branch` varchar(191) AFTER `source_branch`,
  ADD COLUMN `base_sha` varchar(191) AFTER `target_branch`,
  ADD COLUMN `merge_base_sha` varchar(191) AFTER `base_sha`,
  ADD COLUMN `failure_code` varchar(128) AFTER `merge_base_sha`,
  ADD COLUMN `failure_message` text AFTER `failure_code`;
