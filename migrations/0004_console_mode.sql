-- Console mode per instance (Full or Server), kept per account because every
-- instance has one owner. Same change as migrateConsoleMode() in server/index.ts.
ALTER TABLE instances ADD COLUMN console_mode TEXT NOT NULL DEFAULT 'full';
