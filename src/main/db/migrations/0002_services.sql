CREATE TABLE `packages` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`items` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `service_prices` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`service_id` text NOT NULL,
	`size_id` text NOT NULL,
	`price_cents` integer NOT NULL,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`size_id`) REFERENCES `vehicle_sizes`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `service_prices_service_size` ON `service_prices` (`service_id`,`size_id`);--> statement-breakpoint
CREATE INDEX `service_prices_service` ON `service_prices` (`service_id`);--> statement-breakpoint
CREATE TABLE `services` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`category` text NOT NULL,
	`duration_min` integer NOT NULL,
	`base_price_cents` integer NOT NULL,
	`taxable` integer NOT NULL,
	`is_addon` integer NOT NULL
);
