-- AlterTable
ALTER TABLE "OAuthClient" ADD COLUMN     "secretHash" TEXT;

-- AlterTable
ALTER TABLE "OAuthCode" ADD COLUMN     "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "ApiKey" ADD COLUMN     "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[];
