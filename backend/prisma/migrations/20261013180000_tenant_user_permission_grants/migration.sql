BEGIN;
-- Additive only: no existing users, roles, role mappings or grants are changed.
CREATE UNIQUE INDEX "users_id_companyId_key" ON "users"("id", "companyId");
CREATE TABLE "user_permission_grants" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "permissionId" TEXT NOT NULL,
  "grantedByUserId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_permission_grants_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_permission_grants_reason_check" CHECK (length(btrim("reason")) BETWEEN 10 AND 500),
  CONSTRAINT "user_permission_grants_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "user_permission_grants_userId_companyId_fkey" FOREIGN KEY ("userId", "companyId") REFERENCES "users"("id", "companyId") ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT "user_permission_grants_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "permissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "user_permission_grants_grantedByUserId_fkey" FOREIGN KEY ("grantedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "user_permission_grants_companyId_userId_permissionId_key" ON "user_permission_grants"("companyId", "userId", "permissionId");
CREATE INDEX "user_permission_grants_userId_idx" ON "user_permission_grants"("userId");
CREATE INDEX "user_permission_grants_permissionId_idx" ON "user_permission_grants"("permissionId");
CREATE INDEX "user_permission_grants_grantedByUserId_idx" ON "user_permission_grants"("grantedByUserId");
COMMIT;
