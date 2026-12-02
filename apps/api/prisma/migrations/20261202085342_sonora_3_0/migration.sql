-- CreateEnum
CREATE TYPE "PlaybackAvailability" AS ENUM ('FULL_STREAM', 'PREVIEW_ONLY', 'METADATA_ONLY');

-- AlterTable
ALTER TABLE "albums" ADD COLUMN     "external_urls" JSONB,
ADD COLUMN     "popularity" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "artists" ADD COLUMN     "external_urls" JSONB,
ADD COLUMN     "genres" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "popularity" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "playlists" ADD COLUMN     "mood" TEXT;

-- AlterTable
ALTER TABLE "tracks" ADD COLUMN     "external_urls" JSONB,
ADD COLUMN     "playback_availability" "PlaybackAvailability" NOT NULL DEFAULT 'FULL_STREAM',
ADD COLUMN     "popularity" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "preview_url" TEXT,
ALTER COLUMN "audio_url" DROP NOT NULL;

-- CreateTable
CREATE TABLE "email_verification_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_verification_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recently_viewed_albums" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "album_id" TEXT NOT NULL,
    "viewed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recently_viewed_albums_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_verification_tokens_token_hash_key" ON "email_verification_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "email_verification_tokens_user_id_idx" ON "email_verification_tokens"("user_id");

-- CreateIndex
CREATE INDEX "recently_viewed_albums_user_id_viewed_at_idx" ON "recently_viewed_albums"("user_id", "viewed_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "recently_viewed_albums_user_id_album_id_key" ON "recently_viewed_albums"("user_id", "album_id");

-- AddForeignKey
ALTER TABLE "email_verification_tokens" ADD CONSTRAINT "email_verification_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recently_viewed_albums" ADD CONSTRAINT "recently_viewed_albums_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recently_viewed_albums" ADD CONSTRAINT "recently_viewed_albums_album_id_fkey" FOREIGN KEY ("album_id") REFERENCES "albums"("id") ON DELETE CASCADE ON UPDATE CASCADE;
