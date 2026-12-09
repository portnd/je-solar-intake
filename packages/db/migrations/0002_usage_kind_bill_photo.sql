-- A customer may answer the bill question by sending a photo of the bill in the LINE chat
-- (ADR 0001 §6, amended 2026-12-09). The photo never reaches the server; the intake records only
-- that it is coming, as usage_kind 'bill_photo', with no amount.
-- The wider check is added NOT VALID here and validated in 0003, so this transaction holds its
-- lock only briefly. It replaces the old check, which is dropped after it.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE survey.intakes
  ADD CONSTRAINT intakes_usage_kind_known
  CHECK (usage_kind IN ('pea_lookup', 'bill_amount', 'bill_photo', 'unsure')) NOT VALID;

-- The guarantee is not removed: intakes_usage_kind_known above enforces it for every new row and
-- 0003 validates it for the existing ones (all of which pass the narrower old check).
-- squawk-ignore ban-drop-constraint
ALTER TABLE survey.intakes DROP CONSTRAINT intakes_usage_kind_valid;
