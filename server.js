// ==========================================
// NOVIX V4 - THE NEXT GENERATION
// ==========================================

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
  Events,
  EmbedBuilder
} = require("discord.js");

const {
  initDatabase,
  getSettings,
  saveSettings
} = require("./database");

// ==========================================
// ENVIRONMENT
// ==========================================

const required = [
  "SESSION_SECRET",
  "DISCORD_CLIENT_ID",
  "DISCORD_CLIENT_SECRET",
  "CALLBACK_URL"
];

for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing environment variable: ${key}`);
  }
}

// ==========================================
// EXPRESS
// ==========================================

const app = express();

app.set("trust proxy", 1);

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: "auto",
    maxAge: 7 * 24 * 60 * 60 * 1000
  }
}));

app.use(passport.initialize());
app.use(passport.session());

// ==========================================
// DISCORD LOGIN
// ==========================================

passport.serializeUser((user, done) => {
  done(null, user);
});

passport.deserializeUser((user, done) => {
  done(null, user);
});

passport.use(new DiscordStrategy({
  clientID: process.env.DISCORD_CLIENT_ID,
  clientSecret: process.env.DISCORD_CLIENT_SECRET,
  callbackURL: process.env.CALLBACK_URL,
  scope: ["identify", "guilds"]
}, (accessToken, refreshToken, profile, done) => {
  done(null, profile);
}));

// ==========================================
// DISCORD BOT
// ==========================================

const bot = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers
  ]
});

// ==========================================
// DATABASE SETTINGS
// ==========================================

const cache = new Map();
const autoMessageLastSent = new Map();

const defaults = {
  language: "ar",

  ticketEnabled: true,
  ticketChannel: "",
  supportRole: "",
  ticketTitle: "NOVIX SUPPORT",
  ticketDescription: "اضغط الزر أدناه لفتح تذكرة دعم.",

  welcomeChannel: "",
  welcomeMessage:
    "أهلًا {user} في {server}! أنت العضو رقم {count} 🎉",

  goodbyeChannel: "",
  goodbyeMessage:
    "غادر {user} السيرفر. نتمنا لك التوفيق.",

  autoRole: "",

  autoMessageChannel: "",
  autoMessageText: "",
  autoMessageMinutes: 60
};

async function settingsFor(guildId) {
  if (!cache.has(guildId)) {
    const saved = await getSettings(guildId);

    cache.set(guildId, {
      ...defaults,
      ...(saved || {})
    });
  }

  return cache.get(guildId);
}

async function updateSettings(guildId, patch) {
  const next = {
    ...(await settingsFor(guildId)),
    ...patch
  };

  cache.set(guildId, next);

  await saveSettings(guildId, next);

  return next;
}

// ==========================================
// HELPERS
// ==========================================

const esc = (value = "") =>
  String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));

function language(req, settings) {
  const lang =
    req.query.lang ||
    req.body.lang ||
    settings?.language ||
    "ar";

  return lang === "en" ? "en" : "ar";
}

function tr(lang, ar, en) {
  return lang === "en" ? en : ar;
}

function templateMessage(text, member) {
  return String(text || "")
    .replaceAll("{user}", `<@${member.id}>`)
    .replaceAll("{server}", member.guild.name)
    .replaceAll("{count}", String(member.guild.memberCount));
}

function loginRequired(req, res, next) {
  if (!req.isAuthenticated()) {
    return res.redirect("/");
  }

  next();
}

function guildAccess(req, res, next) {
  const item = (req.user.guilds || []).find(
    g => g.id === req.params.id
  );

  if (!item) {
    return res.status(403).send("Access denied.");
  }

  try {
    if ((BigInt(item.permissions) & 0x20n) === 0n) {
      return res.status(403).send("Manage Server required.");
    }
  } catch {
    return res.status(403).send("Permission error.");
  }

  const guild = bot.guilds.cache.get(item.id);

  if (!guild) {
    return res.status(404).send(
      "NOVIX is not in this server. Add the bot first."
    );
  }

  req.guild = guild;

  next();
}

// ==========================================
// WEBSITE DESIGN
// ==========================================

function layout(title, content, user, lang = "ar") {
  const rtl = lang === "ar";

  const languageLink = user
    ? `/dashboard?lang=${rtl ? "en" : "ar"}`
    : `/?lang=${rtl ? "en" : "ar"}`;

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${rtl ? "rtl" : "ltr"}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">

<title>${esc(title)} | NOVIX</title>

<style>

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  background: #08090d;
  color: #f5f5f7;
  font-family: Arial, sans-serif;
}

header {
  min-height: 75px;
  padding: 15px 5%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #101116;
  border-bottom: 1px solid #292a33;
  position: sticky;
  top: 0;
  z-index: 5;
}

.logo {
  font-size: 28px;
  font-weight: 900;
  letter-spacing: 4px;
  color: #ff424b;
  text-decoration: none;
}

nav {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

main {
  width: min(1120px, 92%);
  margin: 32px auto;
}

.hero,
.card {
  background: linear-gradient(145deg, #171820, #101116);
  border: 1px solid #2a2c36;
  border-radius: 18px;
  padding: 22px;
  margin-bottom: 17px;
}

.hero {
  text-align: center;
  padding: 55px 20px;
}

h1 {
  font-size: clamp(26px, 5vw, 42px);
}

h2 {
  font-size: 20px;
}

.muted {
  color: #a7a8b2;
  line-height: 1.7;
}

.grid {
  display: grid;
  grid-template-columns:
    repeat(auto-fit, minmax(260px, 1fr));
  gap: 16px;
}

.btn,
button {
  display: inline-block;
  border: 0;
  border-radius: 10px;
  padding: 12px 17px;
  background: #df303b;
  color: white;
  text-decoration: none;
  font-weight: bold;
  cursor: pointer;
  font-size: 14px;
}

.secondary {
  background: #292b35;
}

.toplink {
  color: #ddd;
  text-decoration: none;
  padding: 10px;
}

input,
textarea,
select {
  display: block;
  width: 100%;
  padding: 12px;
  margin: 8px 0 15px;
  background: #0b0c11;
  border: 1px solid #383a46;
  border-radius: 9px;
  color: white;
  font: inherit;
}

textarea {
  min-height: 95px;
}

label {
  display: block;
  color: #ddd;
  font-size: 14px;
}

small {
  color: #aaa;
}

footer {
  text-align: center;
  color: #777;
  padding: 25px;
}

@media(max-width:600px) {
  header {
    gap: 8px;
    padding: 12px 4%;
  }

  nav {
    gap: 4px;
  }

  .toplink {
    padding: 7px;
    font-size: 12px;
  }
}

</style>
</head>

<body>

<header>

<a class="logo" href="/">NOVIX</a>

<nav>
${user ? `
<span class="muted">${esc(user.username)}</span>
<a class="toplink" href="/dashboard">
${tr(lang, "لوحة التحكم", "Dashboard")}
</a>
<a class="toplink" href="/logout">
${tr(lang, "خروج", "Logout")}
</a>
` : ""}

<a class="toplink" href="${languageLink}">
${tr(lang, "English", "العربية")}
</a>
</nav>

</header>

${content}

<footer>
NOVIX V4 · BUILT TO LEAD
</footer>

</body>
</html>`;
}

// ==========================================
// HOME PAGE
// ==========================================

app.get("/", (req, res) => {
  const lang = language(req);

  if (req.isAuthenticated()) {
    return res.redirect(`/dashboard?lang=${lang}`);
  }

  const content = `
  <main>

  <section class="hero">

  <div class="logo" style="font-size:75px">
  NOVIX
  </div>

  <p class="muted">
  NOT JUST A BOT. AN EXPERIENCE.
  </p>

  <h1>
  ${tr(
    lang,
    "تحكم بسيرفرك بأسلوب جديد",
    "A new way to manage your Discord server"
  )}
  </h1>

  <p class="muted">
  ${tr(
    lang,
    "لوحة تحكم عصرية لإدارة سيرفر Discord.",
    "A modern dashboard for your Discord server."
  )}
  </p>

  <a class="btn" href="/auth/discord">
  ${tr(
    lang,
    "تسجيل الدخول عبر Discord",
    "Login with Discord"
  )}
  </a>

  </section>

  </main>
  `;

  res.send(layout("Home", content, null, lang));
});

// ==========================================
// AUTHENTICATION
// ==========================================

app.get(
  "/auth/discord",
  passport.authenticate("discord")
);

app.get(
  "/auth/discord/callback",

  passport.authenticate("discord", {
    failureRedirect: "/"
  }),

  (req, res) => {
    res.redirect("/dashboard");
  }
);

// ==========================================
// DASHBOARD
// ==========================================

app.get("/dashboard", loginRequired, (req, res) => {
  const lang = language(req);

  const guilds = (req.user.guilds || []).filter(g => {
    try {
      return (BigInt(g.permissions) & 0x20n) !== 0n;
    } catch {
      return false;
    }
  });

  const cards = guilds.map(g => `
    <section class="card">

      <h2>${esc(g.name)}</h2>

      <p class="muted">${g.id}</p>

      <a class="btn"
      href="/dashboard/${g.id}?lang=${lang}">
      ${tr(lang, "إدارة السيرفر", "Manage Server")}
      </a>

    </section>
  `).join("");

  const content = `
  <main>

    <section class="card">

      <h1>
      ${tr(lang, "أهلًا", "Welcome")},
      ${esc(req.user.username)}
      </h1>

      <p class="muted">
      ${tr(
        lang,
        "اختر السيرفر الذي تريد إدارته.",
        "Choose a server to manage."
      )}
      </p>

    </section>

    <div class="grid">

      ${cards || `
      <section class="card">
      ${tr(
        lang,
        "لا توجد سيرفرات بصلاحية الإدارة.",
        "No manageable servers found."
      )}
      </section>
      `}

    </div>

  </main>
  `;

  res.send(layout("Dashboard", content, req.user, lang));
});

// ==========================================
// SERVER SETTINGS PAGE
// ==========================================

app.get(
  "/dashboard/:id",
  loginRequired,
  guildAccess,
  async (req, res) => {

    const guild = req.guild;
    const s = await settingsFor(guild.id);
    const lang = language(req, s);

    const channels = [
      ...guild.channels.cache.values()
    ]
      .filter(c => c.type === ChannelType.GuildText)
      .map(c => ({
        id: c.id,
        name: "#" + c.name
      }));

    const roles = [
      ...guild.roles.cache.values()
    ]
      .filter(r => !r.managed && r.id !== guild.id)
      .map(r => ({
        id: r.id,
        name: r.name
      }));

    function options(items, selected, placeholder) {
      return `
      <option value="">${esc(placeholder)}</option>
      ` + items.map(item => `
      <option value="${item.id}"
      ${item.id === selected ? "selected" : ""}>
      ${esc(item.name)}
      </option>
      `).join("");
    }

    function form(inner, action = `/settings/${guild.id}`) {
      return `
      <form method="POST" action="${action}">

      <input type="hidden" name="lang" value="${lang}">

      ${inner}

      <button type="submit">
      ${tr(lang, "حفظ الإعدادات", "Save Settings")}
      </button>

      </form>
      `;
    }

    const L = (ar, en) => tr(lang, ar, en);

    const content = `
    <main>

    <section class="card">

      <h1>${esc(guild.name)}</h1>

      <p class="muted">
      ${L("الأعضاء", "Members")}:
      ${guild.memberCount ?? "—"}
      </p>

      <a class="toplink" href="/dashboard?lang=${lang}">
      ← ${L("السيرفرات", "Servers")}
      </a>

    </section>

    <div class="grid">

    <!-- TICKETS -->

    <section class="card">

      <h2>🎟️ ${L("التكت", "Tickets")}</h2>

      ${form(`

      <label>
      ${L("تفعيل التكت", "Enable Tickets")}

      <select name="ticketEnabled">

      <option value="true"
      ${s.ticketEnabled ? "selected" : ""}>
      ON
      </option>

      <option value="false"
      ${!s.ticketEnabled ? "selected" : ""}>
      OFF
      </option>

      </select>
      </label>

      <label>
      ${L("روم التكت", "Ticket Channel")}

      <select name="ticketChannel">
      ${options(channels, s.ticketChannel, L("اختر رومًا", "Choose Channel"))}
      </select>
      </label>

      <label>
      ${L("رتبة الدعم", "Support Role")}

      <select name="supportRole">
      ${options(roles, s.supportRole, L("بدون رتبة", "No Role"))}
      </select>
      </label>

      <label>
      ${L("عنوان التكت", "Ticket Title")}

      <input name="ticketTitle"
      maxlength="100"
      value="${esc(s.ticketTitle)}">
      </label>

      <label>
      ${L("وصف التكت", "Ticket Description")}

      <textarea name="ticketDescription">
      ${esc(s.ticketDescription)}
      </textarea>
      </label>

      `)}

      <form method="POST" action="/tickets/${guild.id}">

      <input type="hidden" name="lang" value="${lang}">

      <button>
      ${L("نشر لوحة التكت", "Publish Ticket Panel")}
      </button>

      </form>

    </section>

    <!-- WELCOME -->

    <section class="card">

      <h2>👋 ${L("الترحيب", "Welcome")}</h2>

      ${form(`

      <label>
      ${L("روم الترحيب", "Welcome Channel")}

      <select name="welcomeChannel">
      ${options(channels, s.welcomeChannel, L("تعطيل", "Disabled"))}
      </select>
      </label>

      <label>
      ${L("رسالة الترحيب", "Welcome Message")}

      <textarea name="welcomeMessage">
      ${esc(s.welcomeMessage)}
      </textarea>
      </label>

      <small>{user} · {server} · {count}</small>

      `)}

    </section>

    <!-- GOODBYE -->

    <section class="card">

      <h2>🚪 ${L("المغادرة", "Goodbye")}</h2>

      ${form(`

      <label>
      ${L("روم المغادرة", "Goodbye Channel")}

      <select name="goodbyeChannel">
      ${options(channels, s.goodbyeChannel, L("تعطيل", "Disabled"))}
      </select>
      </label>

      <label>
      ${L("رسالة المغادرة", "Goodbye Message")}

      <textarea name="goodbyeMessage">
      ${esc(s.goodbyeMessage)}
      </textarea>
      </label>

      <small>{user} · {server} · {count}</small>

      `)}

    </section>

    <!-- AUTO ROLE -->

    <section class="card">

      <h2>🎖️ ${L("الرتب التلقائية", "Auto Role")}</h2>

      ${form(`

      <label>
      ${L("الرتبة عند دخول العضو", "Role on Join")}

      <select name="autoRole">
      ${options(roles, s.autoRole, L("تعطيل", "Disabled"))}
      </select>
      </label>

      `)}

    </section>

    <!-- AUTO MESSAGE -->

    <section class="card">

      <h2>💬 ${L("الرسائل التلقائية", "Auto Messages")}</h2>

      ${form(`

      <label>
      ${L("الروم", "Channel")}

      <select name="autoMessageChannel">
      ${options(channels, s.autoMessageChannel, L("تعطيل", "Disabled"))}
      </select>
      </label>

      <label>
      ${L("نص الرسالة", "Message Text")}

      <textarea name="autoMessageText">
      ${esc(s.autoMessageText)}
      </textarea>
      </label>

      <label>
      ${L("الفاصل بالدقائق", "Interval in Minutes")}

      <input
      type="number"
      min="15"
      max="10080"
      name="autoMessageMinutes"
      value="${Number(s.autoMessageMinutes) || 60}">
      </label>

      `)}

    </section>

    <!-- EMBED -->

    <section class="card">

      <h2>📢 ${L("إنشاء Embed", "Create Embed")}</h2>

      ${form(`

      <label>
      ${L("الروم", "Channel")}

      <select name="embedChannel">
      ${options(channels, "", L("اختر رومًا", "Choose Channel"))}
      </select>
      </label>

      <label>
      ${L("العنوان", "Title")}

      <input name="embedTitle"
      maxlength="256" required>
      </label>

      <label>
      ${L("الوصف", "Description")}

      <textarea name="embedDescription"
      maxlength="4000" required></textarea>
      </label>

      `, `/embed/${guild.id}`)}

    </section>

    <!-- LANGUAGE -->

    <section class="card">

      <h2>🌐 ${L("اللغة", "Language")}</h2>

      ${form(`

      <label>
      ${L("لغة لوحة التحكم", "Dashboard Language")}

      <select name="language">

      <option value="ar"
      ${lang === "ar" ? "selected" : ""}>
      العربية
      </option>

      <option value="en"
      ${lang === "en" ? "selected" : ""}>
      English
      </option>

      </select>
      </label>

      `)}

    </section>

    </div>
    </main>
    `;

    res.send(layout("Server Settings", content, req.user, lang));
  }
);

// ==========================================
// SAVE SETTINGS
// ==========================================

app.post(
  "/settings/:id",
  loginRequired,
  guildAccess,
  async (req, res) => {

    const b = req.body;
    const patch = {};

    const fields = [
      "ticketChannel",
      "supportRole",
      "ticketTitle",
      "ticketDescription",
      "welcomeChannel",
      "welcomeMessage",
      "goodbyeChannel",
      "goodbyeMessage",
      "autoRole",
      "autoMessageChannel",
      "autoMessageText",
      "language"
    ];

    for (const key of fields) {
      if (Object.hasOwn(b, key)) {
        patch[key] = String(b[key]).slice(0, 4000);
      }
    }

    if (Object.hasOwn(b, "ticketEnabled")) {
      patch.ticketEnabled = b.ticketEnabled === "true";
    }

    if (Object.hasOwn(b, "autoMessageMinutes")) {
      patch.autoMessageMinutes = Math.max(
        15,
        Math.min(
          10080,
          Number(b.autoMessageMinutes) || 60
        )
      );
    }

    await updateSettings(req.guild.id, patch);

    res.redirect(
      `/dashboard/${req.guild.id}?lang=${patch.language || b.lang || "ar"}`
    );
  }
);

// ==========================================
// CREATE EMBED
// ==========================================

app.post(
  "/embed/:id",
  loginRequired,
  guildAccess,
  async (req, res) => {

    const guild = req.guild;

    const channel = guild.channels.cache.get(
      req.body.embedChannel
    );

    if (!channel || !channel.isTextBased()) {
      return res.status(400).send("Invalid channel.");
    }

    const title = String(
      req.body.embedTitle || ""
    ).slice(0, 256);

    const description = String(
      req.body.embedDescription || ""
    ).slice(0, 4000);

    await channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(0xe33442)
          .setTitle(title)
          .setDescription(description)
      ]
    });

    res.redirect(
      `/dashboard/${guild.id}?lang=${req.body.lang || "ar"}`
    );
  }
);

// ==========================================
// TICKET PANEL
// ==========================================

app.post(
  "/tickets/:id",
  loginRequired,
  guildAccess,
  async (req, res) => {

    const guild = req.guild;
    const s = await settingsFor(guild.id);

    if (!s.ticketEnabled) {
      return res.status(400).send("Tickets are disabled.");
    }

    const channel = guild.channels.cache.get(
      s.ticketChannel
    );

    if (!channel || !channel.isTextBased()) {
      return res.status(400).send(
        "Choose a ticket channel first."
      );
    }

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("novix_ticket_open")
        .setLabel("Open Ticket / فتح تذكرة")
        .setEmoji("🎟️")
        .setStyle(ButtonStyle.Danger)
    );

    await channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(0xe33442)
          .setTitle(s.ticketTitle || "NOVIX SUPPORT")
          .setDescription(s.ticketDescription || "Open a ticket.")
      ],
      components: [row]
    });

    res.redirect(
      `/dashboard/${guild.id}?lang=${req.body.lang || "ar"}`
    );
  }
);

// ==========================================
// TICKET INTERACTIONS
// ==========================================

bot.on(Events.InteractionCreate, async interaction => {
  try {

    if (!interaction.isButton()) return;

    // OPEN TICKET
    if (interaction.customId === "novix_ticket_open") {

      if (!interaction.guild) return;

      const guild = interaction.guild;
      const member = interaction.member;

      const existing = guild.channels.cache.find(channel =>
        channel.type === ChannelType.GuildText &&
        channel.topic === `NOVIX_TICKET_OWNER:${member.id}`
      );

      if (existing) {
        return interaction.reply({
          content: `لديك تكت مفتوح بالفعل: ${existing}`,
          ephemeral: true
        });
      }

      const settings = await settingsFor(guild.id);

      if (!settings.ticketEnabled) {
        return interaction.reply({
          content: "نظام التكت معطل حاليًا.",
          ephemeral: true
        });
      }

      await interaction.deferReply({
        ephemeral: true
      });

      const overwrites = [
        {
          id: guild.id,
          deny: [PermissionFlagsBits.ViewChannel]
        },
        {
          id: member.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory
          ]
        },
        {
          id: bot.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ManageChannels,
            PermissionFlagsBits.ReadMessageHistory
          ]
        }
      ];

      if (settings.supportRole) {
        overwrites.push({
          id: settings.supportRole,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory
          ]
        });
      }

      const ticket = await guild.channels.create({
        name: `ticket-${member.user.username}`
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, "")
          .slice(0, 90),
        type: ChannelType.GuildText,
        topic: `NOVIX_TICKET_OWNER:${member.id}`,
        permissionOverwrites: overwrites
      });

      const closeRow = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId("novix_ticket_close")
            .setLabel("Close Ticket / إغلاق")
            .setEmoji("🔒")
            .setStyle(ButtonStyle.Danger)
        );

      await ticket.send({
        content:
          `${member} ` +
          (settings.supportRole
            ? `<@&${settings.supportRole}>`
            : ""),
        embeds: [
          new EmbedBuilder()
            .setColor(0xe33442)
            .setTitle("NOVIX SUPPORT")
            .setDescription(
              `أهلًا ${member}!\n\n` +
              "يرجى توضيح مشكلتك وسيتم الرد عليك قريبًا."
            )
            .setFooter({
              text: "NOVIX V4 SUPPORT SYSTEM"
            })
        ],
        components: [closeRow],
        allowedMentions: {
          users: [member.id],
          roles: settings.supportRole
            ? [settings.supportRole]
            : []
        }
      });

      await interaction.editReply({
        content: `تم إنشاء تذكرتك بنجاح: ${ticket}`
      });
    }

    // CLOSE TICKET
    if (interaction.customId === "novix_ticket_close") {

      const channel = interaction.channel;

      if (!channel || !channel.topic ||
          !channel.topic.startsWith("NOVIX_TICKET_OWNER:")) {
        return interaction.reply({
          content: "هذه ليست تذكرة NOVIX.",
          ephemeral: true
        });
      }

      const ownerId = channel.topic.split(":")[1];

      const isOwner = interaction.user.id === ownerId;

      const isStaff =
        interaction.memberPermissions?.has(
          PermissionFlagsBits.ManageChannels
        ) ||
        interaction.memberPermissions?.has(
          PermissionFlagsBits.Administrator
        ) ||
        interaction.member.roles?.cache?.some(role =>
          role.permissions.has(
            PermissionFlagsBits.ManageChannels
          )
        );

      if (!isOwner && !isStaff) {
        return interaction.reply({
          content: "ليس لديك صلاحية إغلاق هذه التذكرة.",
          ephemeral: true
        });
      }

      await interaction.reply({
        content: "سيتم إغلاق التذكرة خلال 5 ثوانٍ..."
      });

      setTimeout(async () => {
        try {
          await channel.delete("NOVIX Ticket Closed");
        } catch (error) {
          console.error("Ticket close error:", error);
        }
      }, 5000);
    }

  } catch (error) {
    console.error("NOVIX Interaction Error:", error);

    if (interaction.isRepliable() && !interaction.replied &&
        !interaction.deferred) {
      await interaction.reply({
        content: "حدث خطأ أثناء تنفيذ العملية.",
        ephemeral: true
      }).catch(() => {});
    }
  }
});


// ==========================================
// WELCOME SYSTEM
// ==========================================

bot.on(Events.GuildMemberAdd, async member => {
  try {

    const settings = await settingsFor(member.guild.id);

    // AUTO ROLE
    if (settings.autoRole) {
      const role = member.guild.roles.cache.get(
        settings.autoRole
      );

      if (role) {
        await member.roles.add(role).catch(error => {
          console.error("NOVIX Auto Role Error:", error);
        });
      }
    }

    // WELCOME MESSAGE
    if (settings.welcomeChannel) {

      const channel = member.guild.channels.cache.get(
        settings.welcomeChannel
      );

      if (channel && channel.isTextBased()) {

        const message = templateMessage(
          settings.welcomeMessage,
          member
        );

        await channel.send({
          content: message,
          allowedMentions: {
            users: [member.id]
          }
        });
      }
    }

  } catch (error) {
    console.error("NOVIX Welcome Error:", error);
  }
});


// ==========================================
// GOODBYE SYSTEM
// ==========================================

bot.on(Events.GuildMemberRemove, async member => {
  try {

    const settings = await settingsFor(member.guild.id);

    if (!settings.goodbyeChannel) return;

    const channel = member.guild.channels.cache.get(
      settings.goodbyeChannel
    );

    if (!channel || !channel.isTextBased()) return;

    const message = templateMessage(
      settings.goodbyeMessage,
      member
    );

    await channel.send({
      content: message,
      allowedMentions: {
        users: []
      }
    });

  } catch (error) {
    console.error("NOVIX Goodbye Error:", error);
  }
});


// ==========================================
// AUTO MESSAGE SYSTEM
// ==========================================

async function runAutoMessages() {

  for (const guild of bot.guilds.cache.values()) {

    try {

      const settings = await settingsFor(guild.id);

      if (
        !settings.autoMessageChannel ||
        !settings.autoMessageText
      ) continue;

      const channel = guild.channels.cache.get(
        settings.autoMessageChannel
      );

      if (!channel || !channel.isTextBased()) continue;

      const interval =
        (Number(settings.autoMessageMinutes) || 60) *
        60 * 1000;

      const lastSent =
        autoMessageLastSent.get(guild.id) || 0;

      if (Date.now() - lastSent < interval) continue;

      await channel.send({
        content: settings.autoMessageText
      });

      autoMessageLastSent.set(guild.id, Date.now());

    } catch (error) {
      console.error("NOVIX Auto Message Error:", error);
    }
  }
}


// ==========================================
// BOT READY
// ==========================================

bot.once(Events.ClientReady, async client => {

  console.log("--------------------------------");
  console.log("NOVIX V4 IS ONLINE");
  console.log(`Bot: ${client.user.tag}`);
  console.log(`Servers: ${client.guilds.cache.size}`);
  console.log("--------------------------------");

  client.user.setPresence({
    activities: [
      {
        name: "NOVIX V4 | BUILT TO LEAD",
        type: 3
      }
    ],
    status: "online"
  });

  setInterval(runAutoMessages, 60 * 1000);

});


// ==========================================
// LOGOUT
// ==========================================

app.get("/logout", (req, res, next) => {

  req.logout(error => {

    if (error) return next(error);

    req.session.destroy(() => {
      res.redirect("/");
    });

  });

});


// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/health", (req, res) => {

  res.json({
    name: "NOVIX",
    version: "4.0.0",
    status: "online",
    bot: bot.isReady(),
    servers: bot.guilds.cache.size
  });

});


// ==========================================
// ERROR HANDLING
// ==========================================

process.on("unhandledRejection", error => {
  console.error("NOVIX Unhandled Rejection:", error);
});

process.on("uncaughtException", error => {
  console.error("NOVIX Uncaught Exception:", error);
});


// ==========================================
// DATABASE + BOT + WEBSITE START
// ==========================================

async function startNOVIX() {

  try {

    console.log("NOVIX is starting...");

    await initDatabase();

    console.log("Database connected.");

    if (!process.env.DISCORD_BOT_TOKEN) {
      throw new Error("DISCORD_BOT_TOKEN is missing!");
    }

    await bot.login(process.env.DISCORD_BOT_TOKEN);

    console.log("Discord bot login successful.");

    const PORT = process.env.PORT || 3000;

    app.listen(PORT, "0.0.0.0", () => {

      console.log("--------------------------------");
      console.log("NOVIX DASHBOARD IS RUNNING");
      console.log(`PORT: ${PORT}`);
      console.log("--------------------------------");

    });

  } catch (error) {

    console.error("NOVIX STARTUP FAILED:", error);

    process.exit(1);

  }

}

startNOVIX();
