CREATE TABLE "activation_bridge_policy" (
  "id" INTEGER PRIMARY KEY CHECK ("id" = 1),
  "startsAt" TIMESTAMPTZ(3) NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "primarySaltFingerprint" TEXT NOT NULL,
  "legacySaltFingerprint" TEXT NOT NULL,
  "recordIds" TEXT[] NOT NULL,
  "configuredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("expiresAt" > "startsAt" AND "expiresAt" <= "startsAt" + INTERVAL '14 days'),
  CHECK ("primarySaltFingerprint" <> "legacySaltFingerprint"),
  CHECK (NOT ('7937e79d-4a92-4e84-949c-5c74d316078a' = ANY("recordIds")))
);
CREATE FUNCTION prevent_activation_bridge_changes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Activation bridge policy is immutable';
END;
$$;
CREATE TRIGGER immutable_activation_bridge BEFORE UPDATE OR DELETE ON "activation_bridge_policy"
  FOR EACH ROW EXECUTE FUNCTION prevent_activation_bridge_changes();
CREATE TRIGGER immutable_activation_bridge_truncate BEFORE TRUNCATE ON "activation_bridge_policy"
  FOR EACH STATEMENT EXECUTE FUNCTION prevent_activation_bridge_changes();
CREATE TABLE "security_rate_limits" (
  "key" TEXT PRIMARY KEY,
  "resetsAt" TIMESTAMPTZ(3) NOT NULL,
  "attempts" INTEGER NOT NULL CHECK ("attempts" > 0)
);
