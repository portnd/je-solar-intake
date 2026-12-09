-- Validates the check added NOT VALID in 0004. VALIDATE takes a SHARE UPDATE EXCLUSIVE lock, so
-- reads and writes continue while existing rows are checked.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE survey.intakes VALIDATE CONSTRAINT intakes_consent_version_known;
