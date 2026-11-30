-- Recuperação de senha passa a usar link com token: o banco guarda só o hash
-- SHA-256. Os códigos antigos (texto puro) são descartados.
DELETE FROM "password_resets";

ALTER TABLE "password_resets" DROP COLUMN "code";

ALTER TABLE "password_resets" ADD COLUMN "token_hash" TEXT NOT NULL;

CREATE UNIQUE INDEX "password_resets_token_hash_key" ON "password_resets"("token_hash");
