CREATE TABLE `invoice_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`invoice_id` text NOT NULL,
	`position` integer NOT NULL,
	`service_id` text,
	`description` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_price_cents` integer NOT NULL,
	`discount_type` text,
	`discount_value` integer NOT NULL,
	`taxable` integer NOT NULL,
	`line_total_cents` integer NOT NULL,
	FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `invoice_lines_invoice` ON `invoice_lines` (`invoice_id`);--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`archived_at` text,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`number_year` integer,
	`number_seq` integer,
	`number` text,
	`customer_id` text NOT NULL,
	`vehicle_id` text,
	`quote_id` text,
	`credited_invoice_id` text,
	`issued_on` text,
	`due_on` text,
	`subtotal_cents` integer NOT NULL,
	`discount_cents` integer NOT NULL,
	`taxable_base_cents` integer NOT NULL,
	`tps_cents` integer NOT NULL,
	`tvq_cents` integer NOT NULL,
	`total_cents` integer NOT NULL,
	`paid_cents` integer DEFAULT 0 NOT NULL,
	`credited_cents` integer DEFAULT 0 NOT NULL,
	`tax_snapshot` text,
	`billing_snapshot` text,
	`notes` text NOT NULL,
	`metadata` text DEFAULT '{}' NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invoices_number` ON `invoices` (`kind`,`number_year`,`number_seq`);--> statement-breakpoint
CREATE INDEX `invoices_customer` ON `invoices` (`customer_id`);--> statement-breakpoint
CREATE INDEX `invoices_status` ON `invoices` (`kind`,`status`);--> statement-breakpoint
-- A finalized document is immutable: only its status, paid/credited amounts and archiving may change.
CREATE TRIGGER `invoices_immutable` BEFORE UPDATE ON `invoices`
WHEN OLD.`status` <> 'draft' AND (
  NEW.`status` = 'draft' OR NEW.`kind` IS NOT OLD.`kind` OR NEW.`number` IS NOT OLD.`number`
  OR NEW.`number_year` IS NOT OLD.`number_year` OR NEW.`number_seq` IS NOT OLD.`number_seq`
  OR NEW.`customer_id` IS NOT OLD.`customer_id` OR NEW.`vehicle_id` IS NOT OLD.`vehicle_id`
  OR NEW.`quote_id` IS NOT OLD.`quote_id` OR NEW.`credited_invoice_id` IS NOT OLD.`credited_invoice_id`
  OR NEW.`issued_on` IS NOT OLD.`issued_on` OR NEW.`due_on` IS NOT OLD.`due_on`
  OR NEW.`subtotal_cents` IS NOT OLD.`subtotal_cents` OR NEW.`discount_cents` IS NOT OLD.`discount_cents`
  OR NEW.`taxable_base_cents` IS NOT OLD.`taxable_base_cents` OR NEW.`tps_cents` IS NOT OLD.`tps_cents`
  OR NEW.`tvq_cents` IS NOT OLD.`tvq_cents` OR NEW.`total_cents` IS NOT OLD.`total_cents`
  OR NEW.`tax_snapshot` IS NOT OLD.`tax_snapshot` OR NEW.`billing_snapshot` IS NOT OLD.`billing_snapshot`
  OR NEW.`notes` IS NOT OLD.`notes`
)
BEGIN SELECT RAISE(ABORT, 'finalized document is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `invoices_no_delete` BEFORE DELETE ON `invoices`
BEGIN SELECT RAISE(ABORT, 'documents are never deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `invoice_lines_immutable_insert` BEFORE INSERT ON `invoice_lines`
WHEN (SELECT `status` FROM `invoices` WHERE `id` = NEW.`invoice_id`) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'finalized document is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `invoice_lines_immutable_update` BEFORE UPDATE ON `invoice_lines`
WHEN (SELECT `status` FROM `invoices` WHERE `id` = OLD.`invoice_id`) <> 'draft'
  OR (SELECT `status` FROM `invoices` WHERE `id` = NEW.`invoice_id`) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'finalized document is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `invoice_lines_no_delete` BEFORE DELETE ON `invoice_lines`
BEGIN SELECT RAISE(ABORT, 'document lines are never deleted'); END;
