const express = require("express");
const session = require("express-session");
const passport = require("passport");
const DiscordStrategy = require("passport-discord").Strategy;
const {
  Client,
  GatewayIntentBits,
  ChannelType,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events
} = require("discord.js");

const fs = require("fs");
const path = require("path");

const app = express();

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use(session({
  secret: process.env.SESSION_SECRET || "novix-session-secret",
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: "auto",
    maxAge: 7 * 24 * 60 * 60 * 1000
  }
}));

app.use(passport.initialize());
app.use(passport.session());

passport.serializeUser((user, done) => done(null, user));
passport.deserializeUser((user, done) => done(null, user));

passport.use(new DiscordStrategy({
  clientID: process.env.DISCORD_CLIENT_ID,
  clientSecret: process.env.DISCORD_CLIENT_SECRET,
  callbackURL: process.env.CALLBACK_URL,
  scope: ["identify", "guilds"]
}, (accessToken, refreshToken, profile, done) => {
  done(null, profile);
}));

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers
  ]
});

const dataFile = path.join(__dirname, "novix-data.json");

let database = {};

try {
  if (fs.existsSync(dataFile)) {
    database = JSON.parse(fs.readFileSync(dataFile, "utf8"));
  }
} catch (error) {
  console.log("Database error:", error);
}

function saveDatabase() {
  fs.writeFileSync(dataFile, JSON.stringify(database, null, 2));
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function page(title, content) {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | NOVIX</title>

<style>
* {
  box-sizing: border-box;
}

body {
  margin: 0;
  background: #090909;
  color: white;
  font-family: Arial, sans-serif;
}

header {
  background: #111;
  padding: 20px;
  border-bottom: 1px solid #292929;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.logo {
  color: #ff3030;
  font-size: 27px;
  font-weight: bold;
  letter-spacing: 3px;
}

main {
  max-width: 1050px;
  margin: auto;
  padding: 25px;
}

h1 {
  font-size: 30px;
}

h2 {
  color: #ff4444;
}

.card {
  background: #151515;
  border: 1px solid #292929;
  border-radius: 13px;
  padding: 20px;
  margin: 15px 0;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit,minmax(220px,1fr));
  gap: 15px;
}

button, .btn {
  background: #d92323;
  color: white;
  border: none;
  border-radius: 8px;
  padding: 12px 18px;
  text-decoration: none;
  display: inline-block;
  cursor: pointer;
  font-size: 14px;
}

button:hover, .btn:hover {
  background: #ff3838;
}

input, select {
  width: 100%;
  padding: 13px;
  background: #090909;
  color: white;
  border: 1px solid #333;
  border-radius: 7px;
  margin: 10px 0;
}

a {
  color: white;
}

.muted {
  color: #aaa;
}

footer {
  text-align: center;
  color: #777;
  padding: 30px;
}
</style>
</head>

<body>

<header>
  <div class="logo">NOVIX</div>

  <select onchange="setLanguage(this.value)" style="width:auto">
    <option value="en">English</option>
    <option value="ar">العربية</option>
  </select>
</header>

${content}

<footer>NOVIX © 2026 | Discord Management</footer>

<script>
function setLanguage(lang) {
  localStorage.setItem("novix-language", lang);
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";

  document.querySelectorAll("[data-en]").forEach(element => {
    element.textContent =
      lang === "ar" ? element.dataset.ar : element.dataset.en;
  });
}

const savedLanguage = localStorage.getItem("novix-language") || "en";
document.querySelector("select").value = savedLanguage;
setLanguage(savedLanguage);
</script>

</body>
</html>`;
}

function requireLogin(req, res, next) {
  if (!req.isAuthenticated()) {
    return res.redirect("/");
  }
  next();
}

function getGuild(req, res, next) {
  const guild = req.user.guilds.find(g => g.id === req.params.id);

  if (!guild) {
    return res.status(403).send("You do not have access to this server.");
  }

  if ((BigInt(guild.permissions) & 0x20n) === 0n) {
    return res.status(403).send("Administrator permission required.");
  }

  if (!client.guilds.cache.has(guild.id)) {
    return res.send(page("NOVIX", `
      <main>
        <div class="card">
          <h1>Bot not found</h1>
          <p>Add NOVIX to this Discord server first.</p>
          <a class="btn" href="/">Home</a>
        </div>
      </main>
    `));
  }

  req.selectedGuild = client.guilds.cache.get(guild.id);
  next();
}

// HOME

app.get("/", (req, res) => {
  if (req.isAuthenticated()) {
    return res.redirect("/dashboard");
  }

  const invite =
    `https://discord.com/oauth2/authorize?client_id=${process.env.DISCORD_CLIENT_ID}&scope=bot%20applications.commands&permissions=84992`;

  res.send(page("Home", `
    <main>
      <div class="card" style="text-align:center;padding:45px 20px">
        <div class="logo" style="font-size:55px">NOVIX</div>

        <h1 data-en="Your Discord, Your Control"
            data-ar="تحكم كامل بسيرفرك">
          Your Discord, Your Control
        </h1>

        <p class="muted"
           data-en="The next generation Discord dashboard."
           data-ar="لوحة تحكم متطورة لسيرفر الديسكورد.">
          The next generation Discord dashboard.
        </p>

        <br>

        <a class="btn" href="${invite}"
           data-en="Add NOVIX to Your Server"
           data-ar="أضف NOVIX إلى سيرفرك">
          Add NOVIX to Your Server
        </a>

        <a class="btn" href="/auth/discord"
           data-en="Login with Discord"
           data-ar="تسجيل الدخول عبر Discord">
          Login with Discord
        </a>
      </div>
    </main>
  `));
});

// LOGIN

app.get("/auth/discord",
  passport.authenticate("discord")
);

app.get("/auth/discord/callback",
  passport.authenticate("discord", {
    failureRedirect: "/"
  }),
  (req, res) => res.redirect("/dashboard")
);

// DASHBOARD

app.get("/dashboard", requireLogin, (req, res) => {
  const guilds = req.user.guilds.filter(g =>
    (BigInt(g.permissions) & 0x20n) !== 0n
  );

  const cards = guilds.map(g => `
    <div class="card">
      <h2>${escapeHTML(g.name)}</h2>
      <p class="muted">Discord Server</p>
      <a class="btn" href="/dashboard/${g.id}">
        Manage Server
      </a>
    </div>
  `).join("");

  res.send(page("Dashboard", `
    <main>
      <div class="card">
        <h1>Welcome, ${escapeHTML(req.user.username)}</h1>
        <p class="muted">NOVIX Dashboard</p>
      </div>

      <h2>Your Servers | سيرفراتك</h2>

      <div class="grid">
        ${cards || "<p>No servers found.</p>"}
      </div>

      <br>
      <a class="btn" href="/logout">Logout</a>
    </main>
  `));
});

// SERVER SETTINGS

app.get("/dashboard/:id", requireLogin, getGuild, (req, res) => {
  const guild = req.selectedGuild;
  const settings = database[guild.id] || {};

  res.send(page("Server Settings", `
    <main>
      <div class="card">
        <h1>${escapeHTML(guild.name)}</h1>
        <p class="muted">NOVIX Server Management</p>
      </div>

      <div class="grid">

        <div class="card">
          <h2>🎟️ Tickets</h2>
          <p>Create a ticket panel in your server.</p>
          <form method="POST" action="/tickets/${guild.id}">
            <button type="submit">Create Ticket Panel</button>
          </form>
        </div>

        <div class="card">
          <h2>👋 Welcome</h2>
          <p>Set your welcome channel.</p>
          <form method="POST" action="/welcome/${guild.id}">
            <input name="channel" placeholder="Welcome Channel ID" required>
            <button type="submit">Save Welcome</button>
          </form>
          <p class="muted">
            Current: ${escapeHTML(settings.welcomeChannel || "Not set")}
          </p>
        </div>

        <div class="card">
          <h2>🛡️ Protection</h2>
          <p>Protection settings will be added in the next update.</p>
        </div>

        <div class="card">
          <h2>💬 Auto Messages</h2>
          <p>Automatic messages settings will be added in the next update.</p>
        </div>

        <div class="card">
          <h2>📢 Embeds</h2>
          <p>Custom embed tools will be added in the next update.</p>
        </div>

        <div class="card">
          <h2>⚙️ Settings</h2>
          <p>Manage your NOVIX server settings.</p>
        </div>

      </div>

      <a class="btn" href="/dashboard">Back to Servers</a>
    </main>
  `));
});

// CREATE TICKET PANEL

app.post("/tickets/:id", requireLogin, getGuild, async (req, res) => {
  try {
    const guild = req.selectedGuild;

    const channel = await guild.channels.create({
      name: "tickets",
      type: ChannelType.GuildText
    });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("novix_ticket")
        .setLabel("Open Ticket")
        .setStyle(ButtonStyle.Danger)
        .setEmoji("🎟️")
    );

    await channel.send({
      content: "**NOVIX SUPPORT**\nPress the button below to open a ticket.",
      components: [row]
    });

    res.redirect("/dashboard/" + guild.id);
  } catch (error) {
    console.log(error);
    res.status(500).send("Could not create ticket panel.");
  }
});

// SAVE WELCOME CHANNEL

app.post("/welcome/:id", requireLogin, getGuild, (req, res) => {
  const guild = req.selectedGuild;
  const channelId = req.body.channel;

  const channel = guild.channels.cache.get(channelId);

  if (!channel || channel.type !== ChannelType.GuildText) {
    return res.send("Invalid text channel ID.");
  }

  if (!database[guild.id]) database[guild.id] = {};

  database[guild.id].welcomeChannel = channelId;

  saveDatabase();

  res.redirect("/dashboard/" + guild.id);
});

// TICKET INTERACTIONS

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isButton()) return;

  if (interaction.customId === "novix_ticket") {
    try {
      const existing = interaction.guild.channels.cache.find(
        c => c.name === `ticket-${interaction.user.id}`
      );

      if (existing) {
        return interaction.reply({
          content: `You already have a ticket: ${existing}`,
          ephemeral: true
        });
      }

      const channel = await interaction.guild.channels.create({
        name: `ticket-${interaction.user.id}`,
        type: ChannelType.GuildText,
        permissionOverwrites: [
          {
            id: interaction.guild.id,
            deny: [PermissionFlagsBits.ViewChannel]
          },
          {
            id: interaction.user.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.ReadMessageHistory
            ]
          },
          {
            id: client.user.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.ManageChannels
            ]
          }
        ]
      });

      const closeRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("novix_close")
          .setLabel("Close Ticket")
          .setStyle(ButtonStyle.Danger)
      );

      await channel.send({
        content: `Welcome ${interaction.user}!\nSupport will help you soon.`,
        components: [closeRow]
      });

      await interaction.reply({
        content: `Your ticket is ready: ${channel}`,
        ephemeral: true
      });

    } catch (error) {
      console.log(error);

      if (!interaction.replied) {
        await interaction.reply({
          content: "Could not create ticket.",
          ephemeral: true
        });
      }
    }
  }

  if (interaction.customId === "novix_close") {
    if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageChannels)) {
      return interaction.reply({
        content: "Only staff can close this ticket.",
        ephemeral: true
      });
    }

    await interaction.reply("Ticket will close in 3 seconds.");

    setTimeout(() => {
      interaction.channel.delete().catch(console.log);
    }, 3000);
  }
});

// WELCOME SYSTEM

client.on(Events.GuildMemberAdd, async member => {
  const settings = database[member.guild.id];

  if (!settings || !settings.welcomeChannel) return;

  const channel = member.guild.channels.cache.get(
    settings.welcomeChannel
  );

  if (!channel) return;

  channel.send({
    content: `Welcome ${member} to **${member.guild.name}**! 🎉`
  }).catch(console.log);
});

// BOT STATUS

client.once(Events.ClientReady, () => {
  console.log(`NOVIX online as ${client.user.tag}`);
});

if (process.env.DISCORD_BOT_TOKEN) {
  client.login(process.env.DISCORD_BOT_TOKEN)
    .catch(error => console.log("Bot login failed:", error));
}

// LOGOUT

app.get("/logout", (req, res) => {
  req.logout(() => {
    req.session.destroy(() => res.redirect("/"));
  });
});

// HEALTH CHECK

app.get("/health", (req, res) => {
  res.send("NOVIX is running!");
});

app.listen(process.env.PORT || 3000, () => {
  console.log("NOVIX Dashboard is running!");
});
