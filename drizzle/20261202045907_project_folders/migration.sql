DELETE FROM `messages` WHERE `conversation_id` IN (SELECT `id` FROM `conversations` WHERE `project_id` IS NOT NULL);--> statement-breakpoint
DELETE FROM `conversations` WHERE `project_id` IS NOT NULL;--> statement-breakpoint
DELETE FROM `projects`;--> statement-breakpoint
ALTER TABLE `projects` ADD `path` text NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `projects_path_unique` ON `projects` (`path`);