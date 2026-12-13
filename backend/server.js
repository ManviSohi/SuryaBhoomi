require('dotenv').config();
const express = require('express');
const cors = require('cors');
const db = require('./db');
const { getSolarData } = require('./services/openMeteo');
const app = express();

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Health check: confirms server AND database are alive
app.get('/api/health', async (req, res) => {
  try {
    const result = await db.query('SELECT PostGIS_Version() AS postgis');
    res.json({ status: 'ok', postgis: result.rows[0].postgis });
  } catch (err) {
    res.status(500).json({ status: 'db_error', message: err.message });
  }
});

// Create a new wasteland parcel
app.post('/api/parcels', async (req, res) => {
  const { user_id, title, location_name, boundary } = req.body;

  // --- Validation ---
  if (!Number.isInteger(user_id)) {
    return res.status(400).json({ error: 'user_id must be an integer' });
  }
  if (!title || typeof title !== 'string') {
    return res.status(400).json({ error: 'title is required' });
  }
  if (!boundary || boundary.type !== 'Polygon' || !Array.isArray(boundary.coordinates)) {
    return res.status(400).json({ error: 'boundary must be a GeoJSON Polygon geometry' });
  }

  // --- SQL: PostGIS does the heavy work ---
  const sql = `
    WITH shape AS (
      SELECT ST_GeomFromGeoJSON($4::text)::geography AS geom
    )
    INSERT INTO wasteland_parcels (user_id, title, location_name, boundary, area_sqm)
    SELECT $1::int, $2::text, $3::text, shape.geom, ST_Area(shape.geom)
    FROM shape
    RETURNING id, user_id, title, location_name, area_sqm,
              ST_AsGeoJSON(boundary)::json AS boundary, created_at
  `;

  try {
    const result = await db.query(sql, [
      user_id,
      title,
      location_name || null,
      JSON.stringify(boundary),
    ]);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Create parcel failed:', err.message);

    if (err.code === '23503') {
      return res.status(400).json({ error: 'user_id does not exist' });
    }
    if (err.message.includes('geometry') || err.message.includes('GeoJSON') || err.code === 'XX000') {
      return res.status(400).json({ error: 'Invalid polygon geometry', detail: err.message });
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Fetch solar data for a parcel's centroid and save a simulation row

app.post('/api/parcels/:id/solar-data', async (req, res) => {
  const parcelId = Number(req.params.id);
  const panelEfficiency = req.body?.panel_efficiency ?? 0.2;

  if (!Number.isInteger(parcelId) || parcelId <= 0) {
    return res.status(400).json({ error: 'Invalid parcel id' });
  }
  if (typeof panelEfficiency !== 'number' || panelEfficiency <= 0 || panelEfficiency > 1) {
    return res.status(400).json({ error: 'panel_efficiency must be a number between 0 and 1' });
  }

  try {
    // 1. Centroid from PostGIS
    const centroidSql = `
      SELECT id,
             ST_Y(ST_Centroid(boundary::geometry)) AS lat,
             ST_X(ST_Centroid(boundary::geometry)) AS lng
      FROM wasteland_parcels
      WHERE id = $1
    `;
    const parcel = await db.query(centroidSql, [parcelId]);
    if (parcel.rows.length === 0) {
      return res.status(404).json({ error: 'Parcel not found' });
    }
    const { lat, lng } = parcel.rows[0];

    // 2. External API call
    const solar = await getSolarData(lat, lng);

    // 3. Save
    const insertSql = `
      INSERT INTO solar_simulations (parcel_id, irradiance_ghi, panel_efficiency, avg_temperature_c)
      VALUES ($1, $2, $3, $4)
      RETURNING id, parcel_id, irradiance_ghi, panel_efficiency, avg_temperature_c
    `;
    const saved = await db.query(insertSql, [
      parcelId,
      solar.ghi_kwh_m2_day,
      panelEfficiency,
      solar.avg_temperature_c,
    ]);

    res.status(201).json({
      centroid: { lat, lng },
      source: { provider: 'Open-Meteo ERA5 archive', year: solar.year_used, days: solar.days_used },
      simulation: saved.rows[0],
    });
  } catch (err) {
    console.error('Solar data failed:', err.message);
    if (err.isAxiosError) {
      const reason = err.response?.data?.reason || err.message;
      return res.status(502).json({ error: 'Weather service failed', detail: reason });
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`SuryaBhoomi API running on http://localhost:${PORT}`);
});