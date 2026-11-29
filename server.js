require("dotenv").config();

const express = require("express");
const session = require("express-session");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const {
  Client,
  GatewayIntentBits,
  Partials,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder
} = require("discord.js");

// =============================
// NOVIX CONFIG
// =============================

const session = require("express-session");
const PORT = process.env.PORT || 3000;
const BASE_URL = (process.env.BASE_URL || "").replace(/\/$/, "");
const DB_FILE = path.join(__dirname, "database.json");
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.set("trust proxy", 1);

app.use(session({
  secret: process.env.SESSION_SECRET || "novix-secret",
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: true,
    httpOnly: true,
    sameSite: "lax"
  }
}));
function loadDB() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  } catch {
    return { guilds: {}, warnings: {} };
  }
}

const db = loadDB();

function saveDB() {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function cfg(id) {
  db.guilds[id] ||= {
    welcomeChannel: "",
    welcomeText: "أهلًا {user} في {server}! أنت العضو رقم {count}.",
    goodbyeChannel: "",
    goodbyeText: "غادر {user} السيرفر. عدد الأعضاء الآن {count}.",
    autoRole: "",
    supportRole: "",
    ticketCategory: "",
    ticketLog: "",
    suggestionChannel: "",
    reactionPanels: {},
    tickets: {}
  };

  return db.guilds[id];
}

function fillMessage(text, member, count) {
  return String(text || "")
    .replaceAll("{user}", `<@${member.id}>`)
    .replaceAll("{username}", member.user.username)
    .replaceAll("{server}", member.guild.name)
    .replaceAll("{count}", String(count));
}

// =============================
// DISCORD CLIENT
// =============================

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],
  partials: [
    Partials.Channel,
    Partials.Message,
    Partials.User
  ]
});

// =============================
// SLASH COMMANDS
// =============================

const commands = [

  new SlashCommandBuilder()
    .setName("set-welcome")
    .setDescription("تحديد الترحيب")
    .addChannelOption(o =>
      o.setName("channel")
        .setDescription("روم الترحيب")
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true))
    .addStringOption(o =>
      o.setName("message")
        .setDescription("رسالة الترحيب")),

  new SlashCommandBuilder()
    .setName("set-goodbye")
    .setDescription("تحديد المغادرة")
    .addChannelOption(o =>
      o.setName("channel")
        .setDescription("روم المغادرة")
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true))
    .addStringOption(o =>
      o.setName("message")
        .setDescription("رسالة المغادرة")),

  new SlashCommandBuilder()
    .setName("set-autorole")
    .setDescription("تحديد الرتبة التلقائية")
    .addRoleOption(o =>
      o.setName("role")
        .setDescription("الرتبة")
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName("set-ticket")
    .setDescription("إعداد نظام التكت")
    .addRoleOption(o =>
      o.setName("support")
        .setDescription("رتبة الدعم")
        .setRequired(true))
    .addChannelOption(o =>
      o.setName("category")
        .setDescription("تصنيف التكت")
        .addChannelTypes(ChannelType.GuildCategory)
        .setRequired(true))
    .addChannelOption(o =>
      o.setName("logs")
        .setDescription("روم سجلات التكت")
        .addChannelTypes(ChannelType.GuildText)),

  new SlashCommandBuilder()
    .setName("ticket-panel")
    .setDescription("إرسال لوحة التكت"),

  new SlashCommandBuilder()
    .setName("reaction-panel")
    .setDescription("إنشاء لوحة رياكشن رولز")
    .addStringOption(o =>
      o.setName("title")
        .setDescription("عنوان اللوحة")
        .setRequired(true))
    .addStringOption(o =>
      o.setName("mode")
        .setDescription("طريقة إعطاء الرتب")
        .addChoices(
          { name: "تبديل", value: "toggle" },
          { name: "إعطاء فقط", value: "give" },
          { name: "إزالة فقط", value: "remove" }
        )
        .setRequired(true))
    .addRoleOption(o =>
      o.setName("role1")
        .setDescription("الرتبة الأولى")
        .setRequired(true))
    .addRoleOption(o =>
      o.setName("role2").setDescription("الرتبة الثانية"))
    .addRoleOption(o =>
      o.setName("role3").setDescription("الرتبة الثالثة"))
    .addRoleOption(o =>
      o.setName("role4").setDescription("الرتبة الرابعة"))
    .addRoleOption(o =>
      o.setName("role5").setDescription("الرتبة الخامسة")),

  new SlashCommandBuilder()
    .setName("set-suggestions")
    .setDescription("تحديد روم الاقتراحات")
    .addChannelOption(o =>
      o.setName("channel")
        .setDescription("روم الاقتراحات")
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName("suggest")
    .setDescription("إرسال اقتراح")
    .addStringOption(o =>
      o.setName("text")
        .setDescription("الاقتراح")
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName("warn")
    .setDescription("تحذير عضو")
    .addUserOption(o =>
      o.setName("user")
        .setDescription("العضو")
        .setRequired(true))
    .addStringOption(o =>
      o.setName("reason")
        .setDescription("السبب")
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName("timeout")
    .setDescription("إعطاء مهلة لعضو")
    .addUserOption(o =>
      o.setName("user")
        .setDescription("العضو")
        .setRequired(true))
    .addIntegerOption(o =>
      o.setName("minutes")
        .setDescription("المدة بالدقائق")
        .setMinValue(1)
        .setMaxValue(40320)
        .setRequired(true))
    .addStringOption(o =>
      o.setName("reason")
        .setDescription("السبب")),

  new SlashCommandBuilder()
    .setName("kick")
    .setDescription("طرد عضو")
    .addUserOption(o =>
      o.setName("user")
        .setDescription("العضو")
        .setRequired(true))
    .addStringOption(o =>
      o.setName("reason")
        .setDescription("السبب")),

  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("حظر عضو")
    .addUserOption(o =>
      o.setName("user")
        .setDescription("العضو")
        .setRequired(true))
    .addStringOption(o =>
      o.setName("reason")
        .setDescription("السبب")),

  new SlashCommandBuilder()
    .setName("clear")
    .setDescription("حذف رسائل")
    .addIntegerOption(o =>
      o.setName("amount")
        .setDescription("عدد الرسائل")
        .setMinValue(1)
        .setMaxValue(100)
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName("ticket-add")
    .setDescription("إضافة عضو للتكت")
    .addUserOption(o =>
      o.setName("user")
        .setDescription("العضو")
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName("ticket-remove")
    .setDescription("إزالة عضو من التكت")
    .addUserOption(o =>
      o.setName("user")
        .setDescription("العضو")
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName("ticket-rename")
    .setDescription("تغيير اسم التكت")
    .addStringOption(o =>
      o.setName("name")
        .setDescription("الاسم الجديد")
        .setRequired(true))

].map(command => command.toJSON());

// =============================
// REGISTER COMMANDS
// =============================

async function registerCommands() {
  const rest = new REST({ version: "10" })
    .setToken(process.env.DISCORD_BOT_TOKEN);

  await rest.put(
    Routes.applicationCommands(process.env.CLIENT_ID),
    { body: commands }
  );

  console.log("NOVIX commands registered");
}

// =============================
// BOT READY
// =============================

client.once("ready", () => {
  console.log(`NOVIX ONLINE: ${client.user.tag}`);
});

// =============================
// WELCOME
// =============================

client.on("guildMemberAdd", async member => {
  const c = cfg(member.guild.id);

  if (c.autoRole) {
    const role = member.guild.roles.cache.get(c.autoRole);
    const botMember = member.guild.members.me;

    if (
      role &&
      botMember &&
      role.position < botMember.roles.highest.position
    ) {
      await member.roles.add(role).catch(console.error);
    }
  }

  if (!c.welcomeChannel) return;

  const channel = member.guild.channels.cache.get(c.welcomeChannel);

  if (!channel || !channel.isTextBased()) return;

  const embed = new EmbedBuilder()
    .setColor(0xD71920)
    .setTitle(`Welcome to ${member.guild.name}`)
    .setDescription(
      fillMessage(c.welcomeText, member, member.guild.memberCount)
    )
    .setThumbnail(member.user.displayAvatarURL())
    .setTimestamp();

  await channel.send({ embeds: [embed] }).catch(console.error);
});

// =============================
// GOODBYE
// =============================

client.on("guildMemberRemove", async member => {
  const c = cfg(member.guild.id);

  if (!c.goodbyeChannel) return;

  const channel = member.guild.channels.cache.get(c.goodbyeChannel);

  if (!channel || !channel.isTextBased()) return;

  const embed = new EmbedBuilder()
    .setColor(0x333333)
    .setTitle("Goodbye")
    .setDescription(
      fillMessage(c.goodbyeText, member, member.guild.memberCount)
    )
    .setThumbnail(member.user.displayAvatarURL())
    .setTimestamp();

  await channel.send({ embeds: [embed] }).catch(console.error);
});

// =============================
// TICKET PANELS
// =============================

function ticketPanelRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("novix_open_support")
      .setLabel("دعم فني")
      .setEmoji("🛠️")
      .setStyle(ButtonStyle.Secondary),

    new ButtonBuilder()
      .setCustomId("novix_open_complaint")
      .setLabel("شكوى")
      .setEmoji("📢")
      .setStyle(ButtonStyle.Secondary),

    new ButtonBuilder()
      .setCustomId("novix_open_inquiry")
      .setLabel("استفسار")
      .setEmoji("❔")
      .setStyle(ButtonStyle.Secondary),

    new ButtonBuilder()
      .setCustomId("novix_open_application")
      .setLabel("تقديم")
      .setEmoji("📝")
      .setStyle(ButtonStyle.Secondary)
  );
}

function ticketButtons() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("novix_ticket_claim")
      .setLabel("استلام التكت")
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId("novix_ticket_close")
      .setLabel("إغلاق")
      .setStyle(ButtonStyle.Danger)
  );
}

// =============================
// CREATE TICKET
// =============================

async function createTicket(interaction, kind) {
  const c = cfg(interaction.guildId);

  if (!c.supportRole || !c.ticketCategory) {
    return interaction.reply({
      content: "إعداد التكت غير مكتمل. استخدم /set-ticket أولًا.",
      ephemeral: true
    });
  }

  const existing = Object.entries(c.tickets).find(
    ([channelId, ticket]) =>
      ticket.owner === interaction.user.id &&
      ticket.open &&
      interaction.guild.channels.cache.has(channelId)
  );

  if (existing) {
    return interaction.reply({
      content: `لديك تكت مفتوح بالفعل: <#${existing[0]}>`,
      ephemeral: true
    });
  }

  const channel = await interaction.guild.channels.create({
    name: `ticket-${interaction.user.username}`
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
      .slice(0, 90) || `ticket-${interaction.user.id.slice(-4)}`,

    type: ChannelType.GuildText,
    parent: c.ticketCategory,

    permissionOverwrites: [
      {
        id: interaction.guild.roles.everyone.id,
        deny: [PermissionFlagsBits.ViewChannel]
      },
      {
        id: interaction.user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles
        ]
      },
      {
        id: c.supportRole,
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
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.ManageMessages
        ]
      }
    ]
  });

  c.tickets[channel.id] = {
    owner: interaction.user.id,
    open: true,
    kind,
    claimedBy: null
  };

  saveDB();

  const embed = new EmbedBuilder()
    .setColor(0xD71920)
    .setTitle(`NOVIX | ${kind}`)
    .setDescription(
      `مرحبًا <@${interaction.user.id}>!\n\n` +
      "اشرح طلبك بالتفصيل وسيقوم فريق الدعم بمساعدتك."
    )
    .setTimestamp();

  await channel.send({
    content: `<@${interaction.user.id}> <@&${c.supportRole}>`,
    embeds: [embed],
    components: [ticketButtons()]
  });

  return interaction.reply({
    content: `تم فتح تكتك: ${channel}`,
    ephemeral: true
  });
}

// =============================
// TICKET TRANSCRIPT
// =============================

async function sendTranscript(channel, c) {
  if (!c.ticketLog) return;

  const log = channel.guild.channels.cache.get(c.ticketLog);

  if (!log || !log.isTextBased()) return;

  const messages = await channel.messages.fetch({ limit: 100 });

  const transcript = [...messages.values()]
    .reverse()
    .map(message =>
      `[${message.createdAt.toISOString()}] ` +
      `${message.author.tag}: ${message.content || "[مرفق أو تضمين]"}`
    )
    .join("\n");

  const file = Buffer.from(transcript || "Empty ticket", "utf8");

  await log.send({
    content: `Transcript: ${channel.name}`,
    files: [{
      attachment: file,
      name: `${channel.id}-transcript.txt`
    }]
  }).catch(console.error);
}

// =============================
// REACTION ROLES
// =============================

async function handleReactionSelect(interaction) {
  const panelId = interaction.customId.slice("rrselect_".length);
  const panel = cfg(interaction.guildId).reactionPanels[panelId];

  if (!panel) {
    return interaction.reply({
      content: "هذه اللوحة غير موجودة.",
      ephemeral: true
    });
  }

  const selected = interaction.values;
  const member = interaction.member;
  const botMember = interaction.guild.members.me;

  for (const roleId of panel.roles) {
    const role = interaction.guild.roles.cache.get(roleId);

    if (!role || !botMember || role.position >= botMember.roles.highest.position) {
      continue;
    }

    const hasRole = member.roles.cache.has(roleId);

    if (panel.mode === "toggle") {
      if (selected.includes(roleId) && !hasRole) {
        await member.roles.add(roleId).catch(() => {});
      }

      if (!selected.includes(roleId) && hasRole) {
        await member.roles.remove(roleId).catch(() => {});
      }
    }

    if (panel.mode === "give" && selected.includes(roleId) && !hasRole) {
      await member.roles.add(roleId).catch(() => {});
    }

    if (panel.mode === "remove" && selected.includes(roleId) && hasRole) {
      await member.roles.remove(roleId).catch(() => {});
    }
  }

  return interaction.reply({
    content: "تم تحديث اختيار الرتب.",
    ephemeral: true
  });
}

async function handleReactionButton(interaction) {
  const parts = interaction.customId.split("_");
  const panelId = parts[1];
  const roleId = parts[2];

  const panel = cfg(interaction.guildId).reactionPanels[panelId];

  if (!panel || !panel.roles.includes(roleId)) {
    return interaction.reply({
      content: "هذه اللوحة غير متاحة.",
      ephemeral: true
    });
  }

  const role = interaction.guild.roles.cache.get(roleId);
  const botMember = interaction.guild.members.me;

  if (!role || !botMember || role.position >= botMember.roles.highest.position) {
    return interaction.reply({
      content: "ارفع رتبة البوت فوق الرتبة المطلوبة.",
      ephemeral: true
    });
  }

  const hasRole = interaction.member.roles.cache.has(roleId);

  if (panel.mode === "toggle") {
    if (hasRole) {
      await interaction.member.roles.remove(roleId);
    } else {
      await interaction.member.roles.add(roleId);
    }
  }

  if (panel.mode === "give" && !hasRole) {
    await interaction.member.roles.add(roleId);
  }

  if (panel.mode === "remove" && hasRole) {
    await interaction.member.roles.remove(roleId);
  }

  return interaction.reply({
    content: "تم تحديث رتبتك.",
    ephemeral: true
  });
}

// ================= INTERACTIONS =================

client.on("interactionCreate", async interaction => {
  try {
    // Select Menus
    if (interaction.isStringSelectMenu()) {
      if (interaction.customId.startsWith("rrselect_")) {
        return await handleReactionSelect(interaction);
      }
    }

    // Buttons
    if (interaction.isButton()) {

      if (interaction.customId.startsWith("novix_open_")) {
        return await createTicket(
          interaction,
          interaction.customId.replace("novix_open_", "")
        );
      }

      if (interaction.customId.startsWith("rr_")) {
        return await handleReactionButton(interaction);
      }

      // Claim Ticket
      if (interaction.customId === "novix_ticket_claim") {
        const c = cfg(interaction.guildId);
        const ticket = c.tickets[interaction.channelId];

        if (!ticket) {
          return interaction.reply({
            content: "بيانات التكت غير موجودة.",
            ephemeral: true
          });
        }

        if (!interaction.member.permissions.has(
          PermissionFlagsBits.ManageChannels
        )) {
          return interaction.reply({
            content: "هذه الخاصية لفريق الدعم فقط.",
            ephemeral: true
          });
        }

        if (ticket.claimedBy) {
          return interaction.reply({
            content: `تم استلام التكت بواسطة <@${ticket.claimedBy}>.`,
            ephemeral: true
          });
        }

        ticket.claimedBy = interaction.user.id;
        saveDB();

        return interaction.reply({
          content: `تم استلام التكت بواسطة ${interaction.user}.`
        });
      }

      // Close Ticket
      if (interaction.customId === "novix_ticket_close") {
        const c = cfg(interaction.guildId);
        const ticket = c.tickets[interaction.channelId];

        if (!ticket) {
          return interaction.reply({
            content: "هذا ليس تكت NOVIX.",
            ephemeral: true
          });
        }

        const isOwner = ticket.owner === interaction.user.id;
        const isStaff = interaction.member.permissions.has(
          PermissionFlagsBits.ManageChannels
        );

        if (!isOwner && !isStaff) {
          return interaction.reply({
            content: "ليس لديك صلاحية إغلاق هذا التكت.",
            ephemeral: true
          });
        }

        ticket.open = false;
        saveDB();

        await interaction.channel.permissionOverwrites.edit(
          ticket.owner,
          { SendMessages: false }
        );

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("novix_ticket_reopen")
            .setLabel("إعادة فتح")
            .setStyle(ButtonStyle.Success),

          new ButtonBuilder()
            .setCustomId("novix_ticket_delete")
            .setLabel("حذف مع حفظ السجل")
            .setStyle(ButtonStyle.Danger)
        );

        return interaction.reply({
          content: "تم إغلاق التكت.",
          components: [row]
        });
      }

      // Reopen Ticket
      if (interaction.customId === "novix_ticket_reopen") {
        const c = cfg(interaction.guildId);
        const ticket = c.tickets[interaction.channelId];

        if (!ticket ||
          !interaction.member.permissions.has(
            PermissionFlagsBits.ManageChannels
          )) {
          return interaction.reply({
            content: "هذه الخاصية لفريق الدعم فقط.",
            ephemeral: true
          });
        }

        ticket.open = true;
        saveDB();

        await interaction.channel.permissionOverwrites.edit(
          ticket.owner,
          { SendMessages: true }
        );

        return interaction.reply({
          content: "تمت إعادة فتح التكت."
        });
      }

      // Delete Ticket
      if (interaction.customId === "novix_ticket_delete") {
        const c = cfg(interaction.guildId);
        const ticket = c.tickets[interaction.channelId];

        if (!ticket ||
          !interaction.member.permissions.has(
            PermissionFlagsBits.ManageChannels
          )) {
          return interaction.reply({
            content: "هذه الخاصية لفريق الدعم فقط.",
            ephemeral: true
          });
        }

        await interaction.reply({
          content: "جاري حفظ سجل التكت وحذفه...",
          ephemeral: true
        });

        await sendTranscript(interaction.channel, c);

        delete c.tickets[interaction.channelId];
        saveDB();

        return interaction.channel.delete();
      }
    }

    // Slash Commands
    if (!interaction.isChatInputCommand()) return;

    const commandName = interaction.commandName;

    // Ticket Add
    if (commandName === "ticket-add") {
      if (!interaction.member.permissions.has(
        PermissionFlagsBits.ManageChannels
      )) {
        return interaction.reply({
          content: "هذه الخاصية لفريق الدعم فقط.",
          ephemeral: true
        });
      }

      const user = interaction.options.getUser("user");

      await interaction.channel.permissionOverwrites.edit(user.id, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true
      });

      return interaction.reply({
        content: `تمت إضافة ${user} إلى التكت.`,
        ephemeral: true
      });
    }

    // Ticket Remove
    if (commandName === "ticket-remove") {
      if (!interaction.member.permissions.has(
        PermissionFlagsBits.ManageChannels
      )) {
        return interaction.reply({
          content: "هذه الخاصية لفريق الدعم فقط.",
          ephemeral: true
        });
      }

      const user = interaction.options.getUser("user");

      await interaction.channel.permissionOverwrites.delete(user.id);

      return interaction.reply({
        content: `تمت إزالة ${user} من التكت.`,
        ephemeral: true
      });
    }

    // Ticket Rename
    if (commandName === "ticket-rename") {
      if (!interaction.member.permissions.has(
        PermissionFlagsBits.ManageChannels
      )) {
        return interaction.reply({
          content: "هذه الخاصية لفريق الدعم فقط.",
          ephemeral: true
        });
      }

      const name = interaction.options.getString("name")
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, "-")
        .slice(0, 90);

      await interaction.channel.setName(
        name || `ticket-${interaction.user.id.slice(-4)}`
      );

      return interaction.reply({
        content: "تم تغيير اسم التكت.",
        ephemeral: true
      });
    }

  } catch (error) {
    console.error("NOVIX Interaction Error:", error);

    if (!interaction.replied && !interaction.deferred) {
      await interaction.reply({
        content: "حدث خطأ أثناء تنفيذ الأمر.",
        ephemeral: true
      }).catch(() => {});
    }
  }
});

// ================= DASHBOARD =================

app.get("/", (req, res) => {
  res.redirect("/dashboard");
});

app.get("/dashboard", (req, res) => {
  if (!req.session.user) {
    return res.send(`
      <!DOCTYPE html>
      <html lang="ar" dir="rtl">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>NOVIX Dashboard</title>
      </head>
      <body>
        <h1>NOVIX</h1>
        <p>لوحة تحكم بوت NOVIX</p>
        <a href="/auth/discord">تسجيل الدخول عبر Discord</a>
      </body>
      </html>
    `);
  }

  res.redirect("/dashboard/servers");
});

// ================= SERVERS =================

app.get("/dashboard/servers", async (req, res) => {
  if (!req.session.user) return res.redirect("/dashboard");

  try {
    const response = await fetch(
      "https://discord.com/api/users/@me/guilds",
      {
        headers: {
          Authorization: `Bearer ${req.session.accessToken}`
        }
      }
    );

    const guilds = await response.json();

    const servers = guilds.filter(guild =>
      client.guilds.cache.has(guild.id) &&
      (Number(guild.permissions) & 0x20) === 0x20
    );

    res.send(`
      <html lang="ar" dir="rtl">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>NOVIX Servers</title>
      </head>
      <body>
        <h1>NOVIX</h1>
        <h2>اختر السيرفر</h2>
        ${servers.map(guild => `
          <div>
            <h3>${guild.name}</h3>
            <a href="/dashboard/${guild.id}">إدارة السيرفر</a>
          </div>
        `).join("")}
        <a href="/logout">تسجيل الخروج</a>
      </body>
      </html>
    `);
  } catch (error) {
    console.error(error);
    res.status(500).send("حدث خطأ أثناء تحميل السيرفرات.");
  }
});

// ================= SERVER SETTINGS =================

app.get("/dashboard/:guildId", (req, res) => {
  if (!req.session.user) return res.redirect("/dashboard");

  const guild = client.guilds.cache.get(req.params.guildId);

  if (!guild) return res.status(404).send("السيرفر غير موجود.");

  const settings = db[guild.id] || {};

  res.send(`
    <html lang="ar" dir="rtl">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>NOVIX Dashboard</title>
    </head>
    <body>
      <h1>NOVIX</h1>
      <h2>${guild.name}</h2>

      <form method="POST" action="/dashboard/${guild.id}/save">

        <h3>Welcome - الترحيب</h3>
        <label>روم الترحيب</label>
        <input name="welcomeChannel"
          value="${settings.welcomeChannel || ""}">

        <label>رسالة الترحيب</label>
        <input name="welcomeMessage"
          value="${settings.welcomeMessage || ""}">

        <h3>Goodbye - المغادرة</h3>
        <label>روم المغادرة</label>
        <input name="goodbyeChannel"
          value="${settings.goodbyeChannel || ""}">

        <label>رسالة المغادرة</label>
        <input name="goodbyeMessage"
          value="${settings.goodbyeMessage || ""}">

        <h3>Auto Role - الرتب التلقائية</h3>
        <label>معرف الرتبة</label>
        <input name="autoRole"
          value="${settings.autoRole || ""}">

        <button type="submit">حفظ الإعدادات</button>
      </form>

      <a href="/dashboard/servers">رجوع</a>
    </body>
    </html>
  `);
});

// ================= SAVE SETTINGS =================

app.post(
  "/dashboard/:guildId/save",
  express.urlencoded({ extended: true }),
  (req, res) => {
    if (!req.session.user) return res.redirect("/dashboard");

    const guild = client.guilds.cache.get(req.params.guildId);

    if (!guild) return res.status(404).send("السيرفر غير موجود.");

    db[guild.id] = {
      ...db[guild.id],
      welcomeChannel: req.body.welcomeChannel,
      welcomeMessage: req.body.welcomeMessage,
      goodbyeChannel: req.body.goodbyeChannel,
      goodbyeMessage: req.body.goodbyeMessage,
      autoRole: req.body.autoRole
    };

    saveDB();

    res.redirect(`/dashboard/${guild.id}`);
  }
);

// ================= LOGOUT =================

app.get("/logout", (req, res) => {
  req.session.destroy(() => {
    res.redirect("/dashboard");
  });
});

// ================= HEALTH =================

app.get("/health", (req, res) => {
  res.json({
    status: "online",
    bot: client.user ? client.user.tag : "starting",
    name: "NOVIX"
  });
});

// ================= START SERVER =================


app.listen(PORT, () => {
  console.log(`NOVIX Dashboard running on port ${PORT}`);
});

client.login(process.env.DISCORD_BOT_TOKEN);
