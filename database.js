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
      channel_id TEXT NOT NULL UNIQUE,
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

  await pool.query(`
    CREATE TABLE IF NOT EXISTS novix_custom_commands (
      id SERIAL PRIMARY KEY,
      guild_id TEXT NOT NULL,
      command TEXT NOT NULL,
      response TEXT NOT NULL,
      UNIQUE(guild_id, command)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS novix_reaction_roles (
      id SERIAL PRIMARY KEY,
      guild_id TEXT NOT NULL,
      message_id TEXT NOT NULL,
      role_id TEXT NOT NULL,
      emoji TEXT NOT NULL
    )
  `);

  console.log("NOVIX DATABASE READY");
}

async function getSettings(guildId) {
  const result = await pool.query(
    `SELECT settings
     FROM novix_settings
     WHERE guild_id = $1`,
    [guildId]
  );

  return result.rows[0]?.settings || {};
}

async function saveSettings(guildId, settings) {
  await pool.query(`
    INSERT INTO novix_settings
      (guild_id, settings, updated_at)
    VALUES ($1, $2, NOW())
    ON CONFLICT (guild_id)
    DO UPDATE SET
      settings = EXCLUDED.settings,
      updated_at = NOW()
  `, [guildId, JSON.stringify(settings)]);
}

async function createTicket(guildId, channelId, userId) {
  await pool.query(`
    INSERT INTO novix_tickets
      (guild_id, channel_id, user_id)
    VALUES ($1, $2, $3)
    ON CONFLICT (channel_id) DO NOTHING
  `, [guildId, channelId, userId]);
}

async function closeTicket(channelId) {
  await pool.query(`
    UPDATE novix_tickets
    SET status = 'closed'
    WHERE channel_id = $1
  `, [channelId]);
}

async function saveCustomCommand(guildId, command, response) {
  await pool.query(`
    INSERT INTO novix_custom_commands
      (guild_id, command, response)
    VALUES ($1, $2, $3)
    ON CONFLICT (guild_id, command)
    DO UPDATE SET response = EXCLUDED.response
  `, [guildId, command, response]);
}

async function getCustomCommands(guildId) {
  const result = await pool.query(
    `SELECT command, response
     FROM novix_custom_commands
     WHERE guild_id = $1`,
    [guildId]
  );

  return result.rows;
}

module.exports = {
  pool,
  initDatabase,
  getSettings,
  saveSettings,
  createTicket,
  closeTicket,
  saveCustomCommand,
  getCustomCommands
};
