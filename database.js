const { Pool } = require("pg");

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is missing");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: true
  },
  max: 5,
  connectionTimeoutMillis: 10000
});

pool.on("error", (err) => {
  console.error("NOVIX Database error:", err.message);
});

async function initDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS guild_settings (
      guild_id TEXT PRIMARY KEY,
      settings JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  console.log("NOVIX Database connected!");
}

async function getSettings(guildId) {
  const result = await pool.query(
    "SELECT settings FROM guild_settings WHERE guild_id = $1",
    [guildId]
  );

  return result.rows[0]?.settings || {};
}

async function saveSettings(guildId, settings) {
  await pool.query(
    `INSERT INTO guild_settings (guild_id, settings, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (guild_id)
     DO UPDATE SET settings = $2, updated_at = NOW()`,
    [guildId, JSON.stringify(settings)]
  );
}

module.exports = {
  pool,
  initDatabase,
  getSettings,
  saveSettings
};
