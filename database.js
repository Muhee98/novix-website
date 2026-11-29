const { Pool } = require("pg");

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is missing");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 5
});

pool.on("error", error => {
  console.error("NOVIX DATABASE ERROR:", error);
});

async function initDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS novix_settings (
      guild_id TEXT PRIMARY KEY,
      settings JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS novix_tickets (
      id SERIAL PRIMARY KEY,
      guild_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      status TEXT DEFAULT 'open',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS novix_giveaways (
      id SERIAL PRIMARY KEY,
      guild_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      message_id TEXT NOT NULL,
      prize TEXT NOT NULL,
      ends_at TIMESTAMPTZ NOT NULL,
      ended BOOLEAN DEFAULT FALSE
    )
  `);

  console.log("NOVIX DATABASE CONNECTED");
}

async function getSettings(guildId) {
  const result = await pool.query(
    "SELECT settings FROM novix_settings WHERE guild_id=$1",
    [guildId]
  );

  return result.rows[0]?.settings || {};
}

async function saveSettings(guildId, settings) {
  await pool.query(`
    INSERT INTO novix_settings(guild_id, settings)
    VALUES($1,$2)
    ON CONFLICT(guild_id)
    DO UPDATE SET
      settings=$2,
      updated_at=NOW()
  `, [guildId, JSON.stringify(settings)]);
}

module.exports = {
  pool,
  initDatabase,
  getSettings,
  saveSettings
};
