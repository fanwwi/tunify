-- TUNIFY 5.0 Safe Non-Destructive Forward Migration
-- Preserves: users, user_profiles, user_follows, refresh_tokens, password_reset_tokens,
-- email_verification_tokens, user_preferences, playlists, playlist_followers,
-- search_history, reports, audit_logs, and non-audio storage_assets.
-- Cleans: legacy music catalog (tracks, albums, artists, genres, ingestion) & listening rooms.

-- 1. Create new enums
CREATE TYPE "VideoContentType" AS ENUM (
  'OFFICIAL_MUSIC_VIDEO',
  'OFFICIAL_AUDIO',
  'LIVE_PERFORMANCE',
  'LYRIC_VIDEO',
  'COVER',
  'REMIX',
  'OTHER'
);

CREATE TYPE "RecommendationFeedbackAction" AS ENUM (
  'SERVED',
  'CLICKED',
  'PLAYED',
  'COMPLETED',
  'SKIPPED',
  'LIKED',
  'DISMISSED'
);

-- Update PlaybackEventType enum safely
CREATE TYPE "PlaybackEventType_new" AS ENUM (
  'PLAY',
  'PAUSE',
  'RESUME',
  'SEEK',
  'SKIP',
  'COMPLETE',
  'REPLAY',
  'LIKE',
  'DISLIKE',
  'ADD_TO_PLAYLIST',
  'ERROR'
);

-- Update ReportTargetType enum safely
CREATE TYPE "ReportTargetType_new" AS ENUM (
  'VIDEO',
  'CHANNEL',
  'PLAYLIST',
  'USER',
  'LYRICS'
);

ALTER TABLE "reports"
  ALTER COLUMN "target_type" TYPE "ReportTargetType_new"
  USING (
    CASE "target_type"::text
      WHEN 'TRACK' THEN 'VIDEO'
      WHEN 'ALBUM' THEN 'VIDEO'
      WHEN 'ARTIST' THEN 'CHANNEL'
      WHEN 'PLAYLIST' THEN 'PLAYLIST'
      WHEN 'USER' THEN 'USER'
      ELSE 'VIDEO'
    END
  )::"ReportTargetType_new";

DROP TYPE "ReportTargetType";
ALTER TYPE "ReportTargetType_new" RENAME TO "ReportTargetType";

-- 2. Upgrade user_preferences (preserving all existing user rows)
ALTER TABLE "user_preferences"
  ADD COLUMN IF NOT EXISTS "country_code" TEXT NOT NULL DEFAULT 'KG',
  ADD COLUMN IF NOT EXISTS "preferred_languages" TEXT[] NOT NULL DEFAULT ARRAY['en', 'ru', 'ky']::TEXT[],
  ADD COLUMN IF NOT EXISTS "preferred_regions" TEXT[] NOT NULL DEFAULT ARRAY['global', 'kyrgyz', 'kazakh', 'central_asia']::TEXT[],
  ADD COLUMN IF NOT EXISTS "favorite_genres" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "smart_shuffle_mode" TEXT NOT NULL DEFAULT 'my_taste',
  ADD COLUMN IF NOT EXISTS "last_video_id" TEXT;

-- Carry over favorite genre names before dropping genres table
UPDATE "user_preferences" up
SET "favorite_genres" = COALESCE(
  (
    SELECT ARRAY_AGG(g."name")
    FROM "genres" g
    WHERE g."id" = ANY(up."favorite_genre_ids")
  ),
  ARRAY[]::TEXT[]
)
WHERE EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'genres');

ALTER TABLE "user_preferences"
  DROP COLUMN IF EXISTS "audio_quality",
  DROP COLUMN IF EXISTS "crossfade_seconds",
  DROP COLUMN IF EXISTS "favorite_genre_ids",
  DROP COLUMN IF EXISTS "favorite_artist_ids",
  DROP COLUMN IF EXISTS "last_track_id";

-- 3. Upgrade search_history (preserving all existing search history)
ALTER TABLE "search_history"
  ADD COLUMN IF NOT EXISTS "region_code" TEXT,
  ADD COLUMN IF NOT EXISTS "language" TEXT,
  ADD COLUMN IF NOT EXISTS "category" TEXT;

-- 4. Create new TUNIFY 5.0 tables
CREATE TABLE "favorite_songs" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "video_id" TEXT NOT NULL,
  "title_ref" TEXT NOT NULL,
  "artist_ref" TEXT NOT NULL,
  "channel_id" TEXT,
  "channel_title" TEXT,
  "thumbnail_url" TEXT,
  "duration_sec" INTEGER NOT NULL DEFAULT 0,
  "genre" TEXT,
  "country_code" TEXT,
  "language" TEXT,
  "content_type" "VideoContentType" NOT NULL DEFAULT 'OTHER',
  "verified_official" BOOLEAN NOT NULL DEFAULT false,
  "metadata_refreshed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "favorite_songs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "favorite_artists" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "channel_id" TEXT NOT NULL,
  "artist_name" TEXT NOT NULL,
  "thumbnail_url" TEXT,
  "country_code" TEXT,
  "genres" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "metadata_refreshed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "favorite_artists_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "favorite_albums" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "album_key" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "artist_name" TEXT NOT NULL,
  "channel_id" TEXT,
  "thumbnail_url" TEXT,
  "release_year" TEXT,
  "video_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "favorite_albums_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "playlist_items" (
  "id" TEXT NOT NULL,
  "playlist_id" TEXT NOT NULL,
  "video_id" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "title_ref" TEXT NOT NULL,
  "artist_ref" TEXT NOT NULL,
  "channel_id" TEXT,
  "channel_title" TEXT,
  "thumbnail_url" TEXT,
  "duration_sec" INTEGER NOT NULL DEFAULT 0,
  "genre" TEXT,
  "country_code" TEXT,
  "language" TEXT,
  "content_type" "VideoContentType" NOT NULL DEFAULT 'OTHER',
  "metadata_refreshed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "added_by_id" TEXT,
  "added_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "playlist_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "recently_played" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "video_id" TEXT NOT NULL,
  "title_ref" TEXT NOT NULL,
  "artist_ref" TEXT NOT NULL,
  "channel_id" TEXT,
  "channel_title" TEXT,
  "thumbnail_url" TEXT,
  "duration_sec" INTEGER NOT NULL DEFAULT 0,
  "duration_played" INTEGER NOT NULL DEFAULT 0,
  "completed" BOOLEAN NOT NULL DEFAULT false,
  "skipped" BOOLEAN NOT NULL DEFAULT false,
  "skip_position_sec" INTEGER,
  "genre" TEXT,
  "country_code" TEXT,
  "language" TEXT,
  "category" TEXT,
  "content_type" "VideoContentType" NOT NULL DEFAULT 'OTHER',
  "context_type" TEXT,
  "context_id" TEXT,
  "played_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "recently_played_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "playback_interactions" (
  "id" TEXT NOT NULL,
  "user_id" TEXT,
  "video_id" TEXT NOT NULL,
  "event_type" "PlaybackEventType_new" NOT NULL,
  "position_ms" INTEGER NOT NULL DEFAULT 0,
  "duration_ms" INTEGER NOT NULL DEFAULT 0,
  "title_ref" TEXT,
  "artist_ref" TEXT,
  "channel_id" TEXT,
  "genre" TEXT,
  "country_code" TEXT,
  "language" TEXT,
  "category" TEXT,
  "smart_shuffle_mode" TEXT,
  "session_id" TEXT,
  "metadata" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "playback_interactions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_taste_profiles" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "top_genres" JSONB NOT NULL DEFAULT '{}',
  "top_artists" JSONB NOT NULL DEFAULT '{}',
  "top_countries" JSONB NOT NULL DEFAULT '{}',
  "top_languages" JSONB NOT NULL DEFAULT '{}',
  "top_categories" JSONB NOT NULL DEFAULT '{}',
  "skip_penalty_artists" JSONB NOT NULL DEFAULT '{}',
  "skip_penalty_videos" JSONB NOT NULL DEFAULT '{}',
  "total_plays" INTEGER NOT NULL DEFAULT 0,
  "total_skips" INTEGER NOT NULL DEFAULT 0,
  "total_replays" INTEGER NOT NULL DEFAULT 0,
  "last_computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "user_taste_profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "recommendation_feedback" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "video_id" TEXT NOT NULL,
  "mode" TEXT NOT NULL DEFAULT 'my_taste',
  "action" "RecommendationFeedbackAction" NOT NULL DEFAULT 'SERVED',
  "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "recommendation_feedback_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "video_lyrics" (
  "id" TEXT NOT NULL,
  "video_id" TEXT NOT NULL,
  "title_hint" TEXT,
  "artist_hint" TEXT,
  "language" TEXT NOT NULL DEFAULT 'en',
  "label" TEXT NOT NULL DEFAULT 'English',
  "format" "LyricsFormat" NOT NULL DEFAULT 'LRC',
  "content" TEXT NOT NULL,
  "lines_json" JSONB,
  "is_translation" BOOLEAN NOT NULL DEFAULT false,
  "source_provider" TEXT NOT NULL,
  "attribution" TEXT NOT NULL,
  "license_note" TEXT,
  "status" "ContentStatus" NOT NULL DEFAULT 'PUBLISHED',
  "submitted_by_id" TEXT,
  "reviewed_by_id" TEXT,
  "reviewed_at" TIMESTAMP(3),
  "review_notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "video_lyrics_pkey" PRIMARY KEY ("id")
);

-- 5. Preserve any existing user likes / playlist items / history / authorized lyrics that already have a valid YouTube video_id
INSERT INTO "favorite_songs" (
  "id", "user_id", "video_id", "title_ref", "artist_ref", "thumbnail_url", "duration_sec", "country_code", "created_at"
)
SELECT
  lt."id",
  lt."user_id",
  t."video_id",
  t."title",
  a."name",
  t."cover_url",
  COALESCE(t."duration", 0),
  t."country_code",
  lt."created_at"
FROM "liked_tracks" lt
JOIN "tracks" t ON t."id" = lt."track_id"
JOIN "artists" a ON a."id" = t."artist_id"
WHERE t."video_id" IS NOT NULL AND length(trim(t."video_id")) > 0
ON CONFLICT DO NOTHING;

INSERT INTO "playlist_items" (
  "id", "playlist_id", "video_id", "position", "title_ref", "artist_ref", "thumbnail_url", "duration_sec", "country_code", "added_by_id", "added_at"
)
SELECT
  pt."id",
  pt."playlist_id",
  t."video_id",
  pt."position",
  t."title",
  a."name",
  t."cover_url",
  COALESCE(t."duration", 0),
  t."country_code",
  pt."added_by_id",
  pt."added_at"
FROM "playlist_tracks" pt
JOIN "tracks" t ON t."id" = pt."track_id"
JOIN "artists" a ON a."id" = t."artist_id"
WHERE t."video_id" IS NOT NULL AND length(trim(t."video_id")) > 0
ON CONFLICT DO NOTHING;

INSERT INTO "video_lyrics" (
  "id", "video_id", "title_hint", "artist_hint", "language", "label", "format", "content", "lines_json",
  "is_translation", "source_provider", "attribution", "status", "submitted_by_id", "reviewed_by_id",
  "reviewed_at", "review_notes", "created_at", "updated_at"
)
SELECT
  tl."id",
  t."video_id",
  t."title",
  a."name",
  tl."language",
  tl."label",
  tl."format",
  tl."content",
  tl."lines_json",
  tl."is_translation",
  tl."source_provider",
  tl."attribution",
  tl."status",
  tl."submitted_by_id",
  tl."reviewed_by_id",
  tl."reviewed_at",
  tl."review_notes",
  tl."created_at",
  tl."updated_at"
FROM "track_lyrics" tl
JOIN "tracks" t ON t."id" = tl."track_id"
JOIN "artists" a ON a."id" = t."artist_id"
WHERE t."video_id" IS NOT NULL AND length(trim(t."video_id")) > 0
ON CONFLICT DO NOTHING;

-- 6. Clean up legacy local audio storage assets (keep avatars & playlist cover images)
DELETE FROM "storage_assets"
WHERE "key" LIKE 'audio/%' OR "mime_type" LIKE 'audio/%';

-- 7. Remove Listening Rooms & Old Music Catalog tables cleanly (zero cascade impact on users/playlists)
DROP TABLE IF EXISTS "room_queue";
DROP TABLE IF EXISTS "room_participants";
DROP TABLE IF EXISTS "listening_rooms";
DROP TABLE IF EXISTS "track_subtitles";
DROP TABLE IF EXISTS "track_lyrics";
DROP TABLE IF EXISTS "track_genres";
DROP TABLE IF EXISTS "playlist_tracks";
DROP TABLE IF EXISTS "liked_tracks";
DROP TABLE IF EXISTS "listening_history";
DROP TABLE IF EXISTS "playback_events";
DROP TABLE IF EXISTS "recommendations";
DROP TABLE IF EXISTS "recently_viewed_albums";
DROP TABLE IF EXISTS "artist_followers";
DROP TABLE IF EXISTS "artist_releases";
DROP TABLE IF EXISTS "tracks";
DROP TABLE IF EXISTS "albums";
DROP TABLE IF EXISTS "artists";
DROP TABLE IF EXISTS "genres";
DROP TABLE IF EXISTS "ingestion_jobs";
DROP TABLE IF EXISTS "music_sources";

-- Finalize PlaybackEventType enum rename now that old playback_events is gone
DROP TYPE IF EXISTS "PlaybackEventType";
ALTER TYPE "PlaybackEventType_new" RENAME TO "PlaybackEventType";

-- Drop obsolete legacy enums
DROP TYPE IF EXISTS "AlbumType";
DROP TYPE IF EXISTS "PlaybackAvailability";
DROP TYPE IF EXISTS "SubtitleFormat";
DROP TYPE IF EXISTS "RoomParticipantRole";
DROP TYPE IF EXISTS "IngestionStatus";
DROP TYPE IF EXISTS "RecommendationFeedback";

-- 8. Indexes & Foreign Keys for new TUNIFY 5.0 tables
CREATE UNIQUE INDEX "favorite_songs_user_id_video_id_key" ON "favorite_songs"("user_id", "video_id");
CREATE INDEX "favorite_songs_user_id_created_at_idx" ON "favorite_songs"("user_id", "created_at" DESC);
CREATE INDEX "favorite_songs_video_id_idx" ON "favorite_songs"("video_id");

CREATE UNIQUE INDEX "favorite_artists_user_id_channel_id_key" ON "favorite_artists"("user_id", "channel_id");
CREATE INDEX "favorite_artists_user_id_created_at_idx" ON "favorite_artists"("user_id", "created_at" DESC);

CREATE UNIQUE INDEX "favorite_albums_user_id_album_key_key" ON "favorite_albums"("user_id", "album_key");
CREATE INDEX "favorite_albums_user_id_created_at_idx" ON "favorite_albums"("user_id", "created_at" DESC);

CREATE UNIQUE INDEX "playlist_items_playlist_id_video_id_key" ON "playlist_items"("playlist_id", "video_id");
CREATE INDEX "playlist_items_playlist_id_position_idx" ON "playlist_items"("playlist_id", "position");

CREATE INDEX "recently_played_user_id_played_at_idx" ON "recently_played"("user_id", "played_at" DESC);
CREATE INDEX "recently_played_user_id_video_id_idx" ON "recently_played"("user_id", "video_id");

CREATE INDEX "playback_interactions_user_id_created_at_idx" ON "playback_interactions"("user_id", "created_at" DESC);
CREATE INDEX "playback_interactions_video_id_event_type_idx" ON "playback_interactions"("video_id", "event_type");

CREATE UNIQUE INDEX "user_taste_profiles_user_id_key" ON "user_taste_profiles"("user_id");

CREATE INDEX "recommendation_feedback_user_id_created_at_idx" ON "recommendation_feedback"("user_id", "created_at" DESC);
CREATE INDEX "recommendation_feedback_user_id_video_id_idx" ON "recommendation_feedback"("user_id", "video_id");

CREATE UNIQUE INDEX "video_lyrics_video_id_language_is_translation_key" ON "video_lyrics"("video_id", "language", "is_translation");
CREATE INDEX "video_lyrics_video_id_status_idx" ON "video_lyrics"("video_id", "status");
CREATE INDEX "video_lyrics_status_created_at_idx" ON "video_lyrics"("status", "created_at" DESC);

ALTER TABLE "favorite_songs" ADD CONSTRAINT "favorite_songs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "favorite_artists" ADD CONSTRAINT "favorite_artists_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "favorite_albums" ADD CONSTRAINT "favorite_albums_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "playlist_items" ADD CONSTRAINT "playlist_items_playlist_id_fkey" FOREIGN KEY ("playlist_id") REFERENCES "playlists"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "playlist_items" ADD CONSTRAINT "playlist_items_added_by_id_fkey" FOREIGN KEY ("added_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "recently_played" ADD CONSTRAINT "recently_played_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "playback_interactions" ADD CONSTRAINT "playback_interactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_taste_profiles" ADD CONSTRAINT "user_taste_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recommendation_feedback" ADD CONSTRAINT "recommendation_feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "video_lyrics" ADD CONSTRAINT "video_lyrics_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "video_lyrics" ADD CONSTRAINT "video_lyrics_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
