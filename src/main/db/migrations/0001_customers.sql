CREATE TABLE `attachments` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`sha256` text NOT NULL,
	`relative_path` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`original_name` text NOT NULL,
	`owner_type` text NOT NULL,
	`owner_id` text NOT NULL,
	`label` text
);
--> statement-breakpoint
CREATE TABLE `customers` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`name` text NOT NULL,
	`company_name` text NOT NULL,
	`email` text NOT NULL,
	`phone` text NOT NULL,
	`address` text NOT NULL,
	`notes` text NOT NULL,
	`search_text` text NOT NULL,
	`metadata` text DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `customers_search` ON `customers` (`search_text`);--> statement-breakpoint
CREATE TABLE `vehicle_sizes` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`name` text NOT NULL,
	`position` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `vehicle_treatments` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`vehicle_id` text NOT NULL,
	`appointment_id` text,
	`product` text NOT NULL,
	`applied_on` text NOT NULL,
	`warranty_months` integer,
	`next_maintenance_on` text,
	`notes` text NOT NULL,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `vehicle_treatments_vehicle` ON `vehicle_treatments` (`vehicle_id`);--> statement-breakpoint
CREATE TABLE `vehicles` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`customer_id` text NOT NULL,
	`make` text NOT NULL,
	`model` text NOT NULL,
	`year` integer,
	`color` text NOT NULL,
	`plate` text NOT NULL,
	`vin` text NOT NULL,
	`size_id` text NOT NULL,
	`condition_notes` text NOT NULL,
	`search_text` text NOT NULL,
	`metadata` text DEFAULT '{}' NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`size_id`) REFERENCES `vehicle_sizes`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `vehicles_customer` ON `vehicles` (`customer_id`);--> statement-breakpoint
CREATE INDEX `vehicles_search` ON `vehicles` (`search_text`);--> statement-breakpoint
INSERT INTO `vehicle_sizes` (`id`, `created_at`, `updated_at`, `archived_at`, `name`, `position`) VALUES
	('5b0b6a52-6f7e-4c1a-9b1e-2d0d3c1a0001', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', NULL, 'Compacte', 1),
	('5b0b6a52-6f7e-4c1a-9b1e-2d0d3c1a0002', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', NULL, 'Berline', 2),
	('5b0b6a52-6f7e-4c1a-9b1e-2d0d3c1a0003', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', NULL, 'VUS', 3),
	('5b0b6a52-6f7e-4c1a-9b1e-2d0d3c1a0004', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', NULL, 'Camion', 4);
