require("dotenv").config();

const express = require("express");
const session = require("express-session");
const passport = require("passport");
const DiscordStrategy = require("passport-discord").Strategy;
const { Pool } = require("pg");

const {
  Client,
  GatewayIntentBits,
  Partials,
  PermissionsBitField,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  REST,
  Routes,
  SlashCommandBuilder
} = require("discord.js");

const app = express();
const PORT = process.env.PORT || 3000;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

const bot = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions
  ],
  partials: [
    Partials.Message,
    Partials.Channel,
    Partials.Reaction
  ]
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production"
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

// =====================================
// DATABASE
// =====================================

async function initDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS novix_settings (
      guild_id TEXT PRIMARY KEY,
      settings JSONB NOT NULL DEFAULT '{}'::jsonb
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS novix_tickets (
      channel_id TEXT PRIMARY KEY,
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      category TEXT DEFAULT 'support',
      claimed_by TEXT,
      status TEXT DEFAULT 'open',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS novix_giveaways (
      message_id TEXT PRIMARY KEY,
      guild_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      prize TEXT NOT NULL,
      ends_at TIMESTAMPTZ NOT NULL,
      ended BOOLEAN DEFAULT FALSE
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS novix_commands (
      guild_id TEXT NOT NULL,
      command TEXT NOT NULL,
      response TEXT NOT NULL,
      PRIMARY KEY(guild_id, command)
    )
  `);

  console.log("NOVIX DATABASE READY");
}

const defaults = {
  language: "ar",
  prefix: "!",

  welcome: {
    enabled: false,
    channel: "",
    message: "أهلاً {user} بك في {server}! أنت العضو رقم {count}."
  },

  goodbye: {
    enabled: false,
    channel: "",
    message: "غادر {user} السيرفر."
  },

  autorole: {
    enabled: false,
    role: ""
  },

  tickets: {
    enabled: true,
    category: "",
    supportRole: "",
    logChannel: "",
    maxOpen: 1
  },

  automod: {
    enabled: false,
    links: false,
    invites: false,
    words: []
  },

  logs: {
    enabled: false,
    channel: ""
  },

  suggestions: {
    enabled: false,
    channel: ""
  }
};

async function getSettings(guildId) {
  const result = await pool.query(
    "SELECT settings FROM novix_settings WHERE guild_id=$1",
    [guildId]
  );

  return {
    ...defaults,
    ...(result.rows[0]?.settings || {})
  };
}

async function saveSettings(guildId, settings) {
  await pool.query(`
    INSERT INTO novix_settings(guild_id,settings)
    VALUES($1,$2)
    ON CONFLICT(guild_id)
    DO UPDATE SET settings=EXCLUDED.settings
  `, [guildId, JSON.stringify(settings)]);
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

function fillMessage(message, member) {
  return String(message || "")
    .replaceAll("{user}", `<@${member.id}>`)
    .replaceAll("{server}", member.guild.name)
    .replaceAll("{count}", String(member.guild.memberCount));
}

// =====================================
// LOGGING
// =====================================

async function sendLog(guild, message) {
  try {
    const settings = await getSettings(guild.id);
    if (!settings.logs.enabled || !settings.logs.channel) return;

    const channel = guild.channels.cache.get(settings.logs.channel);
    if (channel) {
      await channel.send({
        embeds: [
          new EmbedBuilder()
            .setColor("#e21b2d")
            .setDescription(message)
            .setTimestamp()
        ]
      });
    }
  } catch (error) {
    console.error("LOG ERROR:", error);
  }
}

// =====================================
// WELCOME / GOODBYE / AUTOROLE
// =====================================

bot.on("guildMemberAdd", async member => {
  try {
    const settings = await getSettings(member.guild.id);

    if (settings.autorole.enabled && settings.autorole.role) {
      const role = member.guild.roles.cache.get(settings.autorole.role);
      if (role && role.position < member.guild.members.me.roles.highest.position) {
        await member.roles.add(role).catch(() => {});
      }
    }

    if (settings.welcome.enabled && settings.welcome.channel) {
      const channel = member.guild.channels.cache.get(settings.welcome.channel);

      if (channel) {
        await channel.send({
          content: fillMessage(settings.welcome.message, member)
        });
      }
    }

    await sendLog(member.guild, `انضم عضو جديد: <@${member.id}>`);
  } catch (error) {
    console.error("WELCOME ERROR:", error);
  }
});

bot.on("guildMemberRemove", async member => {
  try {
    const settings = await getSettings(member.guild.id);

    if (settings.goodbye.enabled && settings.goodbye.channel) {
      const channel = member.guild.channels.cache.get(settings.goodbye.channel);

      if (channel) {
        await channel.send({
          content: fillMessage(settings.goodbye.message, member)
        });
      }
    }

    await sendLog(member.guild, `غادر عضو السيرفر: ${member.user.tag}`);
  } catch (error) {
    console.error("GOODBYE ERROR:", error);
  }
});

// =====================================
// AUTOMOD
// =====================================

bot.on("messageCreate", async message => {
  if (!message.guild || message.author.bot) return;

  try {
    const settings = await getSettings(message.guild.id);

    const custom = await pool.query(
      "SELECT response FROM novix_commands WHERE guild_id=$1 AND command=$2",
      [message.guild.id, message.content.trim().toLowerCase()]
    );

    if (custom.rows.length) {
      await message.reply(custom.rows[0].response);
    }

    if (!settings.automod.enabled) return;
    if (message.member.permissions.has(PermissionsBitField.Flags.ManageMessages)) return;

    const text = message.content.toLowerCase();

    const hasInvite = /discord\.gg\/|discord\.com\/invite\//i.test(text);
    const hasLink = /https?:\/\/|www\./i.test(text);
    const hasBadWord = (settings.automod.words || [])
      .some(word => word && text.includes(word.toLowerCase()));

    const blocked =
      (settings.automod.invites && hasInvite) ||
      (settings.automod.links && hasLink) ||
      hasBadWord;

    if (blocked) {
      await message.delete().catch(() => {});
      const warning = await message.channel.send(
        `${message.author} تم حذف رسالتك لمخالفتها قوانين السيرفر.`
      );

      setTimeout(() => warning.delete().catch(() => {}), 5000);
      await sendLog(message.guild, `حذف رسالة مخالفة من <@${message.author.id}>`);
    }
  } catch (error) {
    console.error("AUTOMOD ERROR:", error);
  }
});

// =====================================
// TICKET SYSTEM
// =====================================

const ticketCategories = {
  support: "الدعم الفني",
  complaint: "الشكاوى",
  inquiry: "الاستفسارات"
};

function ticketPanel() {
  const embed = new EmbedBuilder()
    .setColor("#e21b2d")
    .setTitle("NOVIX | مركز التذاكر")
    .setDescription(
      "أهلاً بك في نظام التذاكر.\nاختر القسم المناسب من القائمة لفتح تذكرة."
    )
    .setFooter({ text: "NOVIX TICKETS SYSTEM" });

  const menu = new StringSelectMenuBuilder()
    .setCustomId("novix_ticket_select")
    .setPlaceholder("اختر نوع التذكرة")
    .addOptions(
      {
        label: "الدعم الفني",
        value: "support",
        description: "للمساعدة والمشاكل التقنية",
        emoji: "🛠️"
      },
      {
        label: "شكوى",
        value: "complaint",
        description: "لتقديم شكوى للإدارة",
        emoji: "📩"
      },
      {
        label: "استفسار",
        value: "inquiry",
        description: "للاستفسارات العامة",
        emoji: "❔"
      }
    );

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(menu)]
  };
}

async function createTicket(interaction, category) {
  const guild = interaction.guild;
  const settings = await getSettings(guild.id);

  const existing = await pool.query(
    `SELECT channel_id FROM novix_tickets
     WHERE guild_id=$1 AND user_id=$2 AND status='open'`,
    [guild.id, interaction.user.id]
  );

  if (existing.rows.length >= Number(settings.tickets.maxOpen || 1)) {
    return interaction.reply({
      content: "لديك تذكرة مفتوحة بالفعل.",
      ephemeral: true
    });
  }

  const permissionOverwrites = [
    {
      id: guild.id,
      deny: [PermissionsBitField.Flags.ViewChannel]
    },
    {
      id: interaction.user.id,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.ReadMessageHistory
      ]
    },
    {
      id: bot.user.id,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.ManageChannels,
        PermissionsBitField.Flags.ReadMessageHistory
      ]
    }
  ];

  if (settings.tickets.supportRole) {
    permissionOverwrites.push({
      id: settings.tickets.supportRole,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.ReadMessageHistory
      ]
    });
  }

  const channel = await guild.channels.create({
    name: `ticket-${interaction.user.username}`.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 90),
    type: ChannelType.GuildText,
    parent: settings.tickets.category || null,
    permissionOverwrites
  });

  await pool.query(
    `INSERT INTO novix_tickets
     (channel_id,guild_id,user_id,category)
     VALUES($1,$2,$3,$4)`,
    [channel.id, guild.id, interaction.user.id, category]
  );

  const closeButton = new ButtonBuilder()
    .setCustomId("novix_ticket_close")
    .setLabel("إغلاق التذكرة")
    .setEmoji("🔒")
    .setStyle(ButtonStyle.Danger);

  const claimButton = new ButtonBuilder()
    .setCustomId("novix_ticket_claim")
    .setLabel("استلام التذكرة")
    .setEmoji("🙋")
    .setStyle(ButtonStyle.Success);

  const row = new ActionRowBuilder().addComponents(
    claimButton,
    closeButton
  );

  const roleMention = settings.tickets.supportRole
    ? `<@&${settings.tickets.supportRole}>`
    : "";

  await channel.send({
    content: `${interaction.user} ${roleMention}`,
    embeds: [
      new EmbedBuilder()
        .setColor("#e21b2d")
        .setTitle(ticketCategories[category])
        .setDescription(
          `مرحباً ${interaction.user}.\nاكتب تفاصيل طلبك هنا وسيقوم فريق الإدارة بمساعدتك.`
        )
        .setFooter({ text: "NOVIX TICKET SYSTEM" })
    ],
    components: [row]
  });

  await interaction.reply({
    content: `تم فتح تذكرتك: ${channel}`,
    ephemeral: true
  });

  await sendLog(guild, `تم فتح تذكرة بواسطة <@${interaction.user.id}>`);
}

async function closeTicket(interaction) {
  const result = await pool.query(
    "SELECT * FROM novix_tickets WHERE channel_id=$1",
    [interaction.channel.id]
  );

  if (!result.rows.length) {
    return interaction.reply({
      content: "هذه القناة ليست تذكرة NOVIX.",
      ephemeral: true
    });
  }

  const ticket = result.rows[0];
  const isOwner = ticket.user_id === interaction.user.id;
  const isStaff = interaction.member.permissions.has(
    PermissionsBitField.Flags.ManageChannels
  );

  if (!isOwner && !isStaff) {
    return interaction.reply({
      content: "لا تملك صلاحية إغلاق هذه التذكرة.",
      ephemeral: true
    });
  }

  await pool.query(
    "UPDATE novix_tickets SET status='closed' WHERE channel_id=$1",
    [interaction.channel.id]
  );

  await interaction.channel.permissionOverwrites.edit(ticket.user_id, {
    SendMessages: false
  }).catch(() => {});

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("novix_ticket_reopen")
      .setLabel("إعادة فتح")
      .setStyle(ButtonStyle.Success),

    new ButtonBuilder()
      .setCustomId("novix_ticket_delete")
      .setLabel("حذف التذكرة")
      .setStyle(ButtonStyle.Danger)
  );

  await interaction.reply({
    content: "تم إغلاق التذكرة.",
    components: [row]
  });

  await sendLog(interaction.guild, `تم إغلاق تذكرة ${interaction.channel}`);
}

// =====================================
// INTERACTIONS
// =====================================

bot.on("interactionCreate", async interaction => {
  try {
    if (interaction.isStringSelectMenu() &&
        interaction.customId === "novix_ticket_select") {
      return createTicket(interaction, interaction.values[0]);
    }

    if (interaction.isButton()) {
      const id = interaction.customId;

      if (id === "novix_ticket_close") {
        return closeTicket(interaction);
      }

      if (id === "novix_ticket_claim") {
        const result = await pool.query(
          "UPDATE novix_tickets SET claimed_by=$1 WHERE channel_id=$2 AND status='open' RETURNING *",
          [interaction.user.id, interaction.channel.id]
        );

        if (!result.rows.length) {
          return interaction.reply({
            content: "التذكرة مغلقة أو تم استلامها مسبقاً.",
            ephemeral: true
          });
        }

        return interaction.reply(`تم استلام التذكرة بواسطة ${interaction.user}.`);
      }

      if (id === "novix_ticket_reopen") {
        const result = await pool.query(
          "SELECT * FROM novix_tickets WHERE channel_id=$1",
          [interaction.channel.id]
        );

        if (!result.rows.length) {
          return interaction.reply({ content: "التذكرة غير موجودة.", ephemeral: true });
        }

        const ticket = result.rows[0];
        const staff = interaction.member.permissions.has(
          PermissionsBitField.Flags.ManageChannels
        );

        if (ticket.user_id !== interaction.user.id && !staff) {
          return interaction.reply({ content: "لا تملك الصلاحية.", ephemeral: true });
        }

        await pool.query(
          "UPDATE novix_tickets SET status='open' WHERE channel_id=$1",
          [interaction.channel.id]
        );

        await interaction.channel.permissionOverwrites.edit(ticket.user_id, {
          ViewChannel: true,
          SendMessages: true
        });

        return interaction.reply("تمت إعادة فتح التذكرة.");
      }

      if (id === "novix_ticket_delete") {
        if (!interaction.member.permissions.has(
          PermissionsBitField.Flags.ManageChannels
        )) {
          return interaction.reply({ content: "هذه العملية للإدارة فقط.", ephemeral: true });
        }

        await interaction.reply("سيتم حذف التذكرة.");
        await pool.query(
          "DELETE FROM novix_tickets WHERE channel_id=$1",
          [interaction.channel.id]
        );

        setTimeout(() => interaction.channel.delete().catch(() => {}), 2000);
        return;
      }

      if (id === "novix_suggestion_yes" ||
          id === "novix_suggestion_no") {
        await interaction.reply({
          content: "تم تسجيل تفاعلك مع الاقتراح.",
          ephemeral: true
        });
      }
    }

    if (interaction.isChatInputCommand()) {
      const command = interaction.commandName;

      if (command === "ticket-panel") {
        if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageGuild)) {
          return interaction.reply({ content: "للإدارة فقط.", ephemeral: true });
        }

        return interaction.reply(ticketPanel());
      }

      if (command === "say") {
        if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageMessages)) {
          return interaction.reply({ content: "ليس لديك صلاحية.", ephemeral: true });
        }

        const text = interaction.options.getString("message");
        await interaction.channel.send(text);
        return interaction.reply({ content: "تم إرسال الرسالة.", ephemeral: true });
      }

      if (command === "clear") {
        if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageMessages)) {
          return interaction.reply({ content: "ليس لديك صلاحية.", ephemeral: true });
        }

        const amount = interaction.options.getInteger("amount");
        const deleted = await interaction.channel.bulkDelete(amount, true);

        return interaction.reply({
          content: `تم حذف ${deleted.size} رسالة.`,
          ephemeral: true
        });
      }

      if (command === "ban") {
        if (!interaction.member.permissions.has(PermissionsBitField.Flags.BanMembers)) {
          return interaction.reply({ content: "ليس لديك صلاحية.", ephemeral: true });
        }

        const user = interaction.options.getUser("user");
        const reason = interaction.options.getString("reason") || "بدون سبب";

        await interaction.guild.members.ban(user.id, { reason });
        return interaction.reply(`تم حظر ${user.tag}.`);
      }

      if (command === "kick") {
        if (!interaction.member.permissions.has(PermissionsBitField.Flags.KickMembers)) {
          return interaction.reply({ content: "ليس لديك صلاحية.", ephemeral: true });
        }

        const user = interaction.options.getUser("user");
        const member = await interaction.guild.members.fetch(user.id);
        await member.kick("NOVIX moderation");

        return interaction.reply(`تم طرد ${user.tag}.`);
      }

      if (command === "suggest") {
        const settings = await getSettings(interaction.guild.id);

        if (!settings.suggestions.enabled || !settings.suggestions.channel) {
          return interaction.reply({
            content: "نظام الاقتراحات غير مفعل.",
            ephemeral: true
          });
        }

        const channel = interaction.guild.channels.cache.get(settings.suggestions.channel);
        if (!channel) {
          return interaction.reply({
            content: "روم الاقتراحات غير موجود.",
            ephemeral: true
          });
        }

        const suggestion = interaction.options.getString("text");

        const embed = new EmbedBuilder()
          .setColor("#e21b2d")
          .setTitle("اقتراح جديد")
          .setDescription(suggestion)
          .setFooter({ text: `بواسطة ${interaction.user.tag}` })
          .setTimestamp();

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("novix_suggestion_yes")
            .setLabel("موافق")
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId("novix_suggestion_no")
            .setLabel("غير موافق")
            .setStyle(ButtonStyle.Danger)
        );

        await channel.send({ embeds: [embed], components: [row] });

        return interaction.reply({
          content: "تم إرسال اقتراحك.",
          ephemeral: true
        });
}

      if (command === "giveaway") {
        if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageGuild)) {
          return interaction.reply({ content: "للإدارة فقط.", ephemeral: true });
        }

        const prize = interaction.options.getString("prize");
        const minutes = interaction.options.getInteger("minutes");

        const end = new Date(Date.now() + minutes * 60000);

        const embed = new EmbedBuilder()
          .setColor("#e21b2d")
          .setTitle("NOVIX GIVEAWAY")
          .setDescription(`الجائزة: **${prize}**\nاضغط 🎉 للمشاركة.\nينتهي: <t:${Math.floor(end.getTime() / 1000)}:R>`)
          .setTimestamp(end);

        const message = await interaction.channel.send({
          embeds: [embed]
        });

        await message.react("🎉");

        await pool.query(
          `INSERT INTO novix_giveaways
           (message_id,guild_id,channel_id,prize,ends_at)
           VALUES($1,$2,$3,$4,$5)`,
          [message.id, interaction.guild.id, interaction.channel.id, prize, end]
        );

        await interaction.reply({
          content: "تم إنشاء السحب.",
          ephemeral: true
        });
      }
    }
  } catch (error) {
    console.error("INTERACTION ERROR:", error);

    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({
        content: "حدث خطأ أثناء تنفيذ العملية.",
        ephemeral: true
      }).catch(() => {});
    }
  }
});

// =====================================
// GIVEAWAY CHECKER
// =====================================

async function checkGiveaways() {
  const result = await pool.query(
    "SELECT * FROM novix_giveaways WHERE ended=false AND ends_at <= NOW()"
  );

  for (const giveaway of result.rows) {
    try {
      const channel = await bot.channels.fetch(giveaway.channel_id);
      if (!channel) continue;

      const message = await channel.messages.fetch(giveaway.message_id);
      const reaction = message.reactions.cache.get("🎉");

      const users = reaction
        ? await reaction.users.fetch()
        : null;

      const participants = users
        ? users.filter(user => !user.bot).map(user => user.id)
        : [];

      const winner = participants.length
        ? participants[Math.floor(Math.random() * participants.length)]
        : null;

      await channel.send(
        winner
          ? `🎉 الفائز بجائزة **${giveaway.prize}** هو <@${winner}>!`
          : `انتهى السحب **${giveaway.prize}** دون مشاركين.`
      );

      await pool.query(
        "UPDATE novix_giveaways SET ended=true WHERE message_id=$1",
        [giveaway.message_id]
      );
    } catch (error) {
      console.error("GIVEAWAY ERROR:", error);
    }
  }
}

setInterval(checkGiveaways, 30000);

// =====================================
// SLASH COMMANDS
// =====================================

const commands = [
  new SlashCommandBuilder()
    .setName("ticket-panel")
    .setDescription("إرسال لوحة التكت"),

  new SlashCommandBuilder()
    .setName("say")
    .setDescription("إرسال رسالة")
    .addStringOption(o =>
      o.setName("message").setDescription("الرسالة").setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("clear")
    .setDescription("حذف رسائل")
    .addIntegerOption(o =>
      o.setName("amount")
        .setDescription("العدد من 1 إلى 100")
        .setMinValue(1)
        .setMaxValue(100)
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("حظر عضو")
    .addUserOption(o =>
      o.setName("user").setDescription("العضو").setRequired(true)
    )
    .addStringOption(o =>
      o.setName("reason").setDescription("السبب")
    ),

  new SlashCommandBuilder()
    .setName("kick")
    .setDescription("طرد عضو")
    .addUserOption(o =>
      o.setName("user").setDescription("العضو").setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("suggest")
    .setDescription("إرسال اقتراح")
    .addStringOption(o =>
      o.setName("text").setDescription("الاقتراح").setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("giveaway")
    .setDescription("إنشاء سحب")
    .addStringOption(o =>
      o.setName("prize").setDescription("الجائزة").setRequired(true)
    )
    .addIntegerOption(o =>
      o.setName("minutes").setDescription("المدة بالدقائق").setMinValue(1).setRequired(true)
    )
].map(command => command.toJSON());

async function registerCommands() {
  const rest = new REST({ version: "10" })
    .setToken(process.env.DISCORD_BOT_TOKEN);

  await rest.put(
    Routes.applicationCommands(process.env.DISCORD_CLIENT_ID),
    { body: commands }
  );

  console.log("NOVIX COMMANDS REGISTERED");
}

// =====================================
// DASHBOARD DESIGN
// =====================================

const css = `
@import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800&family=Inter:wght@400;500;600;700;800&display=swap');

*{box-sizing:border-box}
body{
 margin:0;background:#090909;color:#fff;
 font-family:Cairo,Inter,sans-serif
}
.topbar{
 height:75px;background:#111;border-bottom:1px solid #292929;
 display:flex;align-items:center;justify-content:space-between;
 padding:0 22px;position:sticky;top:0;z-index:10
}
.logo{color:#ed1c24;font-size:28px;font-weight:800;letter-spacing:3px}
.menu{
 background:#1c1c1c;color:white;border:1px solid #333;
 border-radius:10px;padding:9px 15px;font-size:23px
}
.layout{display:flex;min-height:calc(100vh - 75px)}
.sidebar{
 width:250px;background:#101010;border-left:1px solid #292929;
 padding:18px 13px
}
.sidebar a{
 display:block;padding:12px 14px;margin-bottom:7px;
 border-radius:10px;color:#aaa;text-decoration:none
}
.sidebar a:hover{background:#321014;color:#ff4b52}
.sidebar.closed{display:none}
.main{flex:1;padding:28px;max-width:1400px;margin:auto;width:100%}
.card{
 background:#151515;border:1px solid #292929;
 border-radius:16px;padding:22px;margin-bottom:18px
}
.grid{
 display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));
 gap:16px
}
.btn{
 display:inline-block;background:#d71920;color:#fff;
 padding:12px 20px;border:0;border-radius:10px;
 text-decoration:none;font-family:inherit;font-weight:700;cursor:pointer
}
.input{
 width:100%;padding:13px;margin:8px 0 17px;
 background:#0b0b0b;border:1px solid #333;
 border-radius:10px;color:white;font-family:inherit
}
label{display:block;color:#ddd}
.guild{
 background:#151515;border:1px solid #292929;
 border-radius:13px;padding:15px;margin-bottom:12px;
 display:flex;align-items:center;gap:14px
}
.guild img{width:48px;height:48px;border-radius:50%}
@media(max-width:800px){
 .sidebar{
  position:fixed;right:0;top:75px;bottom:0;
  z-index:20;overflow-y:auto
 }
 .main{padding:16px}
}
`;

function page(title, content, user) {
  return `
  <!doctype html>
  <html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${escapeHtml(title)} | NOVIX</title>
    <style>${css}</style>
  </head>
  <body>
    <header class="topbar">
      <button class="menu" onclick="document.getElementById('side').classList.toggle('closed')">☰</button>
      <div class="logo">NOVIX</div>
      <div>${escapeHtml(user?.username || "Dashboard")}</div>
    </header>

    <div class="layout">
      <aside class="sidebar" id="side">
        <a href="/dashboard">الرئيسية</a>
        <a href="/dashboard">السيرفرات</a>
        <a href="/logout">تسجيل الخروج</a>
      </aside>
      <main class="main">${content}</main>
    </div>
  </body>
  </html>`;
}

// =====================================
// AUTH
// =====================================

app.get("/", (req, res) => {
  res.send(page("Home", `
    <div class="card">
      <h1 class="logo">NOVIX</h1>
      <h2>Discord Management System</h2>
      <p>إدارة سيرفرك بطريقة أسهل.</p>
      <a class="btn" href="/auth/discord">تسجيل الدخول عبر Discord</a>
      <a class="btn" href="/invite">إضافة البوت</a>
    </div>
  `));
});

app.get("/auth/discord", passport.authenticate("discord"));

app.get("/auth/discord/callback",
  passport.authenticate("discord", { failureRedirect: "/" }),
  (req, res) => res.redirect("/dashboard")
);

app.get("/logout", (req, res) => {
  req.logout(() => res.redirect("/"));
});

app.get("/invite", (req, res) => {
  const url =
    `https://discord.com/oauth2/authorize?client_id=${process.env.DISCORD_CLIENT_ID}&permissions=8&scope=bot%20applications.commands`;

  res.redirect(url);
});

function loginRequired(req, res, next) {
  if (!req.isAuthenticated()) return res.redirect("/");
  next();
}

function canManage(req, guildId) {
  const guild = req.user.guilds.find(g => g.id === guildId);
  if (!guild) return false;

  const permissions = BigInt(guild.permissions || "0");

  return (permissions & 8n) === 8n ||
         (permissions & 32n) === 32n;
}

// =====================================
// DASHBOARD
// =====================================

app.get("/dashboard", loginRequired, (req, res) => {
  const guilds = (req.user.guilds || []).filter(g => {
    const p = BigInt(g.permissions || "0");
    return (p & 8n) === 8n || (p & 32n) === 32n;
  });

  const cards = guilds.map(g => `
    <div class="guild">
      <img src="${
        g.icon
          ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png`
          : "https://cdn.discordapp.com/embed/avatars/0.png"
      }">
      <strong>${escapeHtml(g.name)}</strong>
      <a class="btn" href="/dashboard/${g.id}">إدارة</a>
    </div>
  `).join("");

  res.send(page("Dashboard", `
    <h1>لوحة تحكم NOVIX</h1>
    <p>اختر السيرفر الذي تريد إدارته.</p>
    ${cards || "<div class='card'>لا توجد سيرفرات متاحة.</div>"}
  `, req.user));
});

app.get("/dashboard/:id", loginRequired, async (req, res) => {
  const id = req.params.id;

  if (!canManage(req, id)) return res.sendStatus(403);

  const guild = bot.guilds.cache.get(id);
  if (!guild) return res.send("البوت غير موجود في هذا السيرفر.");

  const settings = await getSettings(id);

  res.send(page(guild.name, `
    <h1>${escapeHtml(guild.name)}</h1>

    <div class="grid">
      <div class="card"><h3>الأعضاء</h3><h1>${guild.memberCount}</h1></div>
      <div class="card"><h3>القنوات</h3><h1>${guild.channels.cache.size}</h1></div>
      <div class="card"><h3>الرتب</h3><h1>${guild.roles.cache.size}</h1></div>
    </div>

    <form method="POST" action="/dashboard/${id}/save">

      <div class="card">
        <h2>Welcome | الترحيب</h2>
        <label><input type="checkbox" name="welcomeEnabled" ${settings.welcome.enabled ? "checked" : ""}> تفعيل الترحيب</label>
        <label>روم الترحيب ID</label>
        <input class="input" name="welcomeChannel" value="${escapeHtml(settings.welcome.channel)}">
        <label>رسالة الترحيب</label>
        <textarea class="input" name="welcomeMessage">${escapeHtml(settings.welcome.message)}</textarea>
      </div>

      <div class="card">
        <h2>Goodbye | المغادرة</h2>
        <label><input type="checkbox" name="goodbyeEnabled" ${settings.goodbye.enabled ? "checked" : ""}> تفعيل المغادرة</label>
        <label>روم المغادرة ID</label>
        <input class="input" name="goodbyeChannel" value="${escapeHtml(settings.goodbye.channel)}">
        <label>رسالة المغادرة</label>
        <textarea class="input" name="goodbyeMessage">${escapeHtml(settings.goodbye.message)}</textarea>
      </div>

      <div class="card">
        <h2>Auto Roles | الرتب التلقائية</h2>
        <label><input type="checkbox" name="autoroleEnabled" ${settings.autorole.enabled ? "checked" : ""}> تفعيل الرتبة</label>
        <label>Role ID</label>
        <input class="input" name="autoroleRole" value="${escapeHtml(settings.autorole.role)}">
      </div>

      <div class="card">
        <h2>Tickets | التكت</h2>
        <label><input type="checkbox" name="ticketsEnabled" ${settings.tickets.enabled ? "checked" : ""}> تفعيل النظام</label>
        <label>تصنيف التكت ID</label>
        <input class="input" name="ticketCategory" value="${escapeHtml(settings.tickets.category)}">
        <label>رتبة الدعم ID</label>
        <input class="input" name="supportRole" value="${escapeHtml(settings.tickets.supportRole)}">
        <label>روم سجلات التكت ID</label>
        <input class="input" name="ticketLog" value="${escapeHtml(settings.tickets.logChannel)}">
        <label>الحد الأقصى للتكتات المفتوحة</label>
        <input class="input" type="number" min="1" max="10" name="maxOpen" value="${settings.tickets.maxOpen}">
        <p>بعد الحفظ استخدم الأمر /ticket-panel في السيرفر.</p>
      </div>

      <div class="card">
        <h2>Auto Moderation | الحماية</h2>
        <label><input type="checkbox" name="automodEnabled" ${settings.automod.enabled ? "checked" : ""}> تفعيل الحماية</label>
        <label><input type="checkbox" name="links" ${settings.automod.links ? "checked" : ""}> منع الروابط</label>
        <label><input type="checkbox" name="invites" ${settings.automod.invites ? "checked" : ""}> منع دعوات Discord</label>
        <label>الكلمات الممنوعة، افصل بينها بفاصلة</label>
        <input class="input" name="words" value="${escapeHtml((settings.automod.words || []).join(","))}">
      </div>

      <div class="card">
        <h2>Logging | السجلات</h2>
        <label><input type="checkbox" name="logsEnabled" ${settings.logs.enabled ? "checked" : ""}> تفعيل السجلات</label>
        <label>روم السجلات ID</label>
        <input class="input" name="logsChannel" value="${escapeHtml(settings.logs.channel)}">
      </div>

      <div class="card">
        <h2>Suggestions | الاقتراحات</h2>
        <label><input type="checkbox" name="suggestionsEnabled" ${settings.suggestions.enabled ? "checked" : ""}> تفعيل الاقتراحات</label>
        <label>روم الاقتراحات ID</label>
        <input class="input" name="suggestionsChannel" value="${escapeHtml(settings.suggestions.channel)}">
        <p>بعد الحفظ استخدم الأمر /suggest.</p>
      </div>

      <button class="btn">حفظ جميع الإعدادات</button>
    </form>
  `, req.user));
});

app.post("/dashboard/:id/save", loginRequired, async (req, res) => {
  const id = req.params.id;

  if (!canManage(req, id)) return res.sendStatus(403);

  const old = await getSettings(id);

  const settings = {
    ...old,

    welcome: {
      enabled: req.body.welcomeEnabled === "on",
      channel: req.body.welcomeChannel || "",
      message: req.body.welcomeMessage || old.welcome.message
    },

    goodbye: {
      enabled: req.body.goodbyeEnabled === "on",
      channel: req.body.goodbyeChannel || "",
      message: req.body.goodbyeMessage || old.goodbye.message
    },

    autorole: {
      enabled: req.body.autoroleEnabled === "on",
      role: req.body.autoroleRole || ""
    },

    tickets: {
      ...old.tickets,
      enabled: req.body.ticketsEnabled === "on",
      category: req.body.ticketCategory || "",
      supportRole: req.body.supportRole || "",
      logChannel: req.body.ticketLog || "",
      maxOpen: Math.max(1, Math.min(10, Number(req.body.maxOpen) || 1))
    },

    automod: {
      enabled: req.body.automodEnabled === "on",
      links: req.body.links === "on",
      invites: req.body.invites === "on",
      words: String(req.body.words || "")
        .split(",")
        .map(w => w.trim())
        .filter(Boolean)
    },

    logs: {
      enabled: req.body.logsEnabled === "on",
      channel: req.body.logsChannel || ""
    },

    suggestions: {
      enabled: req.body.suggestionsEnabled === "on",
      channel: req.body.suggestionsChannel || ""
    }
  };

  await saveSettings(id, settings);
  res.redirect(`/dashboard/${id}`);
});

// =====================================
// HEALTH
// =====================================

app.get("/health", (req, res) => {
  res.json({
    name: "NOVIX",
    dashboard: "online",
    bot: bot.isReady()
  });
});

// =====================================
// START
// =====================================

async function start() {
  const required = [
    "DISCORD_CLIENT_ID",
    "DISCORD_CLIENT_SECRET",
    "DISCORD_BOT_TOKEN",
    "SESSION_SECRET",
    "CALLBACK_URL",
    "DATABASE_URL"
  ];

  for (const key of required) {
    if (!process.env[key]) {
      throw new Error(`${key} is missing`);
    }
  }

  await initDatabase();
  await registerCommands();

  app.listen(PORT, () => {
    console.log(`NOVIX DASHBOARD RUNNING ON ${PORT}`);
  });

  await bot.login(process.env.DISCORD_BOT_TOKEN);
}

bot.once("ready", () => {
  console.log(`NOVIX ONLINE: ${bot.user.tag}`);
});

start().catch(error => {
  console.error("NOVIX START ERROR:", error);
  process.exit(1);
});
    
