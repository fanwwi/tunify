-- CreateEnum
CREATE TYPE "LyricsFormat" AS ENUM ('PLAIN', 'LRC', 'WORD_TIMED');

-- CreateEnum
CREATE TYPE "SubtitleFormat" AS ENUM ('VTT', 'SRT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PlaybackAvailability" ADD VALUE 'FULL_TRACK';
ALTER TYPE "PlaybackAvailability" ADD VALUE 'VIDEO_ONLY';

-- AlterTable
ALTER TABLE "artists" ADD COLUMN     "region" TEXT;

-- AlterTable
ALTER TABLE "tracks" ADD COLUMN     "country_code" TEXT,
ADD COLUMN     "has_lyrics" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "has_subtitles" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isrc" TEXT,
ADD COLUMN     "video_embed_url" TEXT,
ADD COLUMN     "video_id" TEXT,
ADD COLUMN     "video_provider" TEXT;

-- CreateTable
CREATE TABLE "track_lyrics" (
    "id" TEXT NOT NULL,
    "track_id" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "label" TEXT NOT NULL DEFAULT 'English',
    "format" "LyricsFormat" NOT NULL DEFAULT 'LRC',
    "content" TEXT NOT NULL,
    "lines_json" JSONB,
    "is_translation" BOOLEAN NOT NULL DEFAULT false,
    "source_provider" TEXT NOT NULL,
    "attribution" TEXT NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'PUBLISHED',
    "submitted_by_id" TEXT,
    "reviewed_by_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "review_notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "track_lyrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "track_subtitles" (
    "id" TEXT NOT NULL,
    "track_id" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "label" TEXT NOT NULL DEFAULT 'English',
    "format" "SubtitleFormat" NOT NULL DEFAULT 'VTT',
    "content" TEXT NOT NULL,
    "source_provider" TEXT NOT NULL,
    "attribution" TEXT NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'PUBLISHED',
    "submitted_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "track_subtitles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "track_lyrics_track_id_status_idx" ON "track_lyrics"("track_id", "status");

-- CreateIndex
CREATE INDEX "track_lyrics_status_created_at_idx" ON "track_lyrics"("status", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "track_lyrics_track_id_language_is_translation_key" ON "track_lyrics"("track_id", "language", "is_translation");

-- CreateIndex
CREATE INDEX "track_subtitles_track_id_status_idx" ON "track_subtitles"("track_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "track_subtitles_track_id_language_key" ON "track_subtitles"("track_id", "language");

-- CreateIndex
CREATE INDEX "artists_region_idx" ON "artists"("region");

-- CreateIndex
CREATE INDEX "artists_country_idx" ON "artists"("country");

-- CreateIndex
CREATE INDEX "artists_popularity_idx" ON "artists"("popularity" DESC);

-- CreateIndex
CREATE INDEX "tracks_isrc_idx" ON "tracks"("isrc");

-- CreateIndex
CREATE INDEX "tracks_country_code_idx" ON "tracks"("country_code");

-- CreateIndex
CREATE INDEX "tracks_playback_availability_status_idx" ON "tracks"("playback_availability", "status");

-- CreateIndex
CREATE INDEX "tracks_popularity_idx" ON "tracks"("popularity" DESC);

-- AddForeignKey
ALTER TABLE "track_lyrics" ADD CONSTRAINT "track_lyrics_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "tracks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "track_lyrics" ADD CONSTRAINT "track_lyrics_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "track_lyrics" ADD CONSTRAINT "track_lyrics_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "track_subtitles" ADD CONSTRAINT "track_subtitles_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "tracks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "track_subtitles" ADD CONSTRAINT "track_subtitles_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
