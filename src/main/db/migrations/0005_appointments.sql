CREATE TABLE `appointment_services` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`appointment_id` text NOT NULL,
	`position` integer NOT NULL,
	`service_id` text,
	`description` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_price_cents` integer NOT NULL,
	`duration_min` integer NOT NULL,
	`taxable` integer NOT NULL,
	FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `appointment_services_appointment` ON `appointment_services` (`appointment_id`);--> statement-breakpoint
CREATE TABLE `appointments` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`customer_id` text NOT NULL,
	`vehicle_id` text,
	`starts_at` text NOT NULL,
	`duration_min` integer NOT NULL,
	`status` text NOT NULL,
	`notes` text NOT NULL,
	`invoice_id` text,
	`metadata` text DEFAULT '{}' NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `appointments_starts` ON `appointments` (`starts_at`);--> statement-breakpoint
CREATE INDEX `appointments_vehicle` ON `appointments` (`vehicle_id`);--> statement-breakpoint
ALTER TABLE `payments` ADD `appointment_id` text REFERENCES appointments(id);--> statement-breakpoint
CREATE INDEX `payments_appointment` ON `payments` (`appointment_id`);