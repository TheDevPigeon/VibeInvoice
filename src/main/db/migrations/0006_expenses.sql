CREATE TABLE `expense_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`name` text NOT NULL,
	`position` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`spent_on` text NOT NULL,
	`vendor` text NOT NULL,
	`category_id` text NOT NULL,
	`total_cents` integer NOT NULL,
	`tps_cents` integer,
	`tvq_cents` integer,
	`method` text NOT NULL,
	`receipt_attachment_id` text,
	`note` text NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `expense_categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`receipt_attachment_id`) REFERENCES `attachments`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `expenses_spent` ON `expenses` (`spent_on`);--> statement-breakpoint
INSERT INTO `expense_categories` (`id`, `created_at`, `updated_at`, `archived_at`, `name`, `position`) VALUES
	('7c1e2f30-4a5b-4c6d-8e9f-0a1b2c3d0001', '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z', NULL, 'Produits', 1),
	('7c1e2f30-4a5b-4c6d-8e9f-0a1b2c3d0002', '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z', NULL, 'Matériel', 2),
	('7c1e2f30-4a5b-4c6d-8e9f-0a1b2c3d0003', '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z', NULL, 'Véhicule et essence', 3),
	('7c1e2f30-4a5b-4c6d-8e9f-0a1b2c3d0004', '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z', NULL, 'Assurance', 4),
	('7c1e2f30-4a5b-4c6d-8e9f-0a1b2c3d0005', '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z', NULL, 'Publicité', 5),
	('7c1e2f30-4a5b-4c6d-8e9f-0a1b2c3d0006', '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z', NULL, 'Logiciels', 6),
	('7c1e2f30-4a5b-4c6d-8e9f-0a1b2c3d0007', '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z', NULL, 'Autres', 7);
