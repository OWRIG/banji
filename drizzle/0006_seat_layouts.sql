CREATE TABLE `seat_layouts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`class_id` integer NOT NULL,
	`rows` integer NOT NULL,
	`cols` integer NOT NULL,
	`podium` text DEFAULT 'front' NOT NULL,
	`cells` text NOT NULL,
	FOREIGN KEY (`class_id`) REFERENCES `classes`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `seat_layouts_class_idx` ON `seat_layouts` (`class_id`);