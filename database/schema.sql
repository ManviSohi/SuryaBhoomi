CREATE EXTENSION IF NOT EXISTS postgis;

DROP TABLE IF EXISTS audio_surveys CASCADE;
DROP TABLE IF EXISTS solar_simulations CASCADE;
DROP TABLE IF EXISTS wasteland_parcels CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- 1. USERS
CREATE TABLE users (
    id             SERIAL PRIMARY KEY,
    name           VARCHAR(100) NOT NULL,
    email          VARCHAR(255) NOT NULL UNIQUE,
    password_hash  TEXT NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. WASTELAND PARCELS
CREATE TABLE wasteland_parcels (
    id             SERIAL PRIMARY KEY,
    user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title          VARCHAR(150) NOT NULL,
    location_name  VARCHAR(255),
    boundary       GEOGRAPHY(Polygon, 4326) NOT NULL,
    area_sqm       DOUBLE PRECISION CHECK (area_sqm >= 0),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. SOLAR SIMULATIONS
CREATE TABLE solar_simulations (
    id                    SERIAL PRIMARY KEY,
    parcel_id             INTEGER NOT NULL REFERENCES wasteland_parcels(id) ON DELETE CASCADE,
    irradiance_ghi        DOUBLE PRECISION NOT NULL CHECK (irradiance_ghi > 0),
    panel_efficiency      DOUBLE PRECISION NOT NULL CHECK (panel_efficiency > 0 AND panel_efficiency <= 1),
    estimated_kwh_yearly  DOUBLE PRECISION,
    estimated_cost_inr    NUMERIC(15, 2),
    roi_years             DOUBLE PRECISION,
    co2_saved_tons        DOUBLE PRECISION
);

-- 4. AUDIO SURVEYSnpm 
CREATE TABLE audio_surveys (
    id                SERIAL PRIMARY KEY,
    parcel_id         INTEGER NOT NULL REFERENCES wasteland_parcels(id) ON DELETE CASCADE,
    audio_file_path   TEXT NOT NULL,
    pitch_mean        DOUBLE PRECISION,
    rms_energy        DOUBLE PRECISION,
    hesitation_score  DOUBLE PRECISION CHECK (hesitation_score BETWEEN 0 AND 1),
    sentiment_label   VARCHAR(20) CHECK (sentiment_label IN ('positive', 'neutral', 'negative')),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- =====================================================
-- INDEXES
-- =====================================================

-- Spatial index
CREATE INDEX idx_parcels_boundary ON wasteland_parcels USING GIST (boundary);

-- B-tree indexes on foreign keys (Postgres does NOT create these automatically)
CREATE INDEX idx_parcels_user_id       ON wasteland_parcels(user_id);
CREATE INDEX idx_simulations_parcel_id ON solar_simulations(parcel_id);
CREATE INDEX idx_audio_parcel_id       ON audio_surveys(parcel_id);