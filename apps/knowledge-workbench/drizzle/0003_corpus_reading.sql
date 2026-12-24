CREATE TABLE `corpus_reading_documents` (
 `owner` text NOT NULL,
 `id` text NOT NULL,
 `source_hash` text NOT NULL,
 `data` text NOT NULL,
 `updated_at` text NOT NULL,
 PRIMARY KEY(`owner`, `id`)
);
CREATE INDEX `corpus_reading_owner_updated` ON `corpus_reading_documents` (`owner`, `updated_at`);
