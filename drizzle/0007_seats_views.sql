ALTER TABLE `seat_layouts` ADD `view` text;--> statement-breakpoint
ALTER TABLE `seat_layouts` ADD `aisles` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `seat_layouts` ADD `extras` text DEFAULT '[]' NOT NULL;