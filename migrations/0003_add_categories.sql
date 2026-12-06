CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`position` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`seq` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_seq` ON `categories` (`seq`);--> statement-breakpoint
ALTER TABLE `memos` ADD `category_id` text;