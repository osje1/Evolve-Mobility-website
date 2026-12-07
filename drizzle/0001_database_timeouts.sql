-- Server side time limits, so a connection that dies in the middle of a transaction can never keep rows
-- locked and make later requests wait forever. Settings only, no data. Undo with:
--   ALTER DATABASE <name> RESET idle_in_transaction_session_timeout; (same for lock_timeout, statement_timeout)
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET idle_in_transaction_session_timeout = %L', current_database(), '30s');
  EXECUTE format('ALTER DATABASE %I SET lock_timeout = %L', current_database(), '10s');
  EXECUTE format('ALTER DATABASE %I SET statement_timeout = %L', current_database(), '30s');
END
$$;
