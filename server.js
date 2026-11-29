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

const app = express();

const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL;
const DB_FILE = path.join(__dirname, "database.json");

if (!process.env.DISCORD_BOT_TOKEN ||
    !process.env.CLIENT_ID ||
    !process.env.CLIENT_SECRET ||
    !process.env.SESSION_SECRET ||
    !BASE_URL) {
  throw new Error("NOVIX: Missing environment variables.");
}

// =============================
// EXPRESS
// =============================

app.set("trust proxy", 1);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: true,
    httpOnly: true,
    sameSite: "lax"
  }
}));

// =============================
// DATABASE
// =============================

function loadDB() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  } catch {
    return {
      guilds: {},
      warnings: {}
    };
  }
}

const db = loadDB();

function saveDB() {
  fs.writeFileSync(
    DB_FILE,
    JSON.stringify(db, null, 2)
  );
}

function cfg(id) {
  db.guilds[id] ||= {
    welcomeChannel: "",
    welcomeText: "أهلًا {user} في {server}! أنت العضو رقم {count}.",
    goodbyeChannel: "",
    goodbyeText: "غادر {user} السيرفر.",
    autoRole: "",
    supportRole: "",
    ticketCategory: "",
    ticketLog: "",
    suggestionChannel: "",
    logsChannel: "",
    automod: true,
    blockLinks: false,
    tickets: {},
    reactionPanels: {}
  };

  return db.guilds[id];
}

// =============================
// MESSAGE VARIABLES
// =============================

function fillMessage(text, member, count) {
  return String(text || "")
    .replaceAll("{user}", `<@${member.id}>`)
    .replaceAll("{username}", member.user.username)
    .replaceAll("{server}", member.guild.name)
    .replaceAll("{count}", String(count));
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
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

console.log("NOVIX CORE LOADED");

// =============================
// SLASH COMMANDS
// =============================

const commands = [

  new SlashCommandBuilder()
    .setName("set-welcome")
    .setDescription("إعداد الترحيب")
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
    .setDescription("إعداد المغادرة")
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
    .setDescription("إعداد الرتبة التلقائية")
    .addRoleOption(o =>
      o.setName("role")
        .setDescription("الرتبة")
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName("set-ticket")
    .setDescription("إعداد التذاكر")
    .addRoleOption(o =>
      o.setName("support")
        .setDescription("رتبة الدعم")
        .setRequired(true))
    .addChannelOption(o =>
      o.setName("category")
        .setDescription("تصنيف التذاكر")
        .addChannelTypes(ChannelType.GuildCategory)
        .setRequired(true))
    .addChannelOption(o =>
      o.setName("logs")
        .setDescription("روم السجلات")),

  new SlashCommandBuilder()
    .setName("ticket-panel")
    .setDescription("إرسال لوحة التذاكر"),

  new SlashCommandBuilder()
    .setName("suggest")
    .setDescription("إرسال اقتراح")
    .addStringOption(o =>
      o.setName("text")
        .setDescription("الاقتراح")
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName("set-suggestions")
    .setDescription("تحديد روم الاقتراحات")
    .addChannelOption(o =>
      o.setName("channel")
        .setDescription("الروم")
        .addChannelTypes(ChannelType.GuildText)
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
    .setDescription("إعطاء مهلة")
    .addUserOption(o =>
      o.setName("user")
        .setDescription("العضو")
        .setRequired(true))
    .addIntegerOption(o =>
      o.setName("minutes")
        .setDescription("المدة بالدقائق")
        .setMinValue(1)
        .setMaxValue(40320)
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName("kick")
    .setDescription("طرد عضو")
    .addUserOption(o =>
      o.setName("user")
        .setDescription("العضو")
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("حظر عضو")
    .addUserOption(o =>
      o.setName("user")
        .setDescription("العضو")
        .setRequired(true)),

  new SlashCommandBuilder()
    .setName("clear")
    .setDescription("حذف رسائل")
    .addIntegerOption(o =>
      o.setName("amount")
        .setDescription("العدد")
        .setMinValue(1)
        .setMaxValue(100)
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

  console.log("NOVIX COMMANDS REGISTERED");
}

// =============================
// BOT READY
// =============================

client.once("ready", async () => {
  console.log(`NOVIX ONLINE: ${client.user.tag}`);

  try {
    await registerCommands();
  } catch (error) {
    console.error("COMMAND REGISTER ERROR:", error);
  }
});

// =============================
// WELCOME
// =============================

client.on("guildMemberAdd", async member => {
  const settings = cfg(member.guild.id);

  // AUTO ROLE
  if (settings.autoRole) {
    const role = member.guild.roles.cache.get(settings.autoRole);
    const botMember = member.guild.members.me;

    if (
      role &&
      botMember &&
      role.position < botMember.roles.highest.position
    ) {
      await member.roles.add(role).catch(console.error);
    }
  }

  // WELCOME MESSAGE
  if (!settings.welcomeChannel) return;

  const channel = member.guild.channels.cache.get(
    settings.welcomeChannel
  );

  if (!channel || !channel.isTextBased()) return;

  const embed = new EmbedBuilder()
    .setColor(0xD71920)
    .setTitle(`Welcome to ${member.guild.name}`)
    .setDescription(
      fillMessage(
        settings.welcomeText,
        member,
        member.guild.memberCount
      )
    )
    .setThumbnail(member.user.displayAvatarURL())
    .setTimestamp();

  await channel.send({ embeds: [embed] }).catch(console.error);
});

// =============================
// GOODBYE
// =============================

client.on("guildMemberRemove", async member => {
  const settings = cfg(member.guild.id);

  if (!settings.goodbyeChannel) return;

  const channel = member.guild.channels.cache.get(
    settings.goodbyeChannel
  );

  if (!channel || !channel.isTextBased()) return;

  const embed = new EmbedBuilder()
    .setColor(0x333333)
    .setTitle("Goodbye")
    .setDescription(
      fillMessage(
        settings.goodbyeText,
        member,
        member.guild.memberCount
      )
    )
    .setThumbnail(member.user.displayAvatarURL())
    .setTimestamp();

  await channel.send({ embeds: [embed] }).catch(console.error);
});

// =============================
// TICKET PANEL
// =============================

function ticketPanelRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ticket_support")
      .setLabel("دعم فني")
      .setEmoji("🛠️")
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId("ticket_complaint")
      .setLabel("شكوى")
      .setEmoji("📢")
      .setStyle(ButtonStyle.Secondary),

    new ButtonBuilder()
      .setCustomId("ticket_inquiry")
      .setLabel("استفسار")
      .setEmoji("❔")
      .setStyle(ButtonStyle.Secondary)
  );
}

function ticketActionRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ticket_claim")
      .setLabel("استلام")
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId("ticket_close")
      .setLabel("إغلاق")
      .setStyle(ButtonStyle.Danger)
  );
}

// =============================
// CREATE TICKET
// =============================

async function createTicket(interaction, type) {
  const settings = cfg(interaction.guildId);

  if (!settings.supportRole || !settings.ticketCategory) {
    return interaction.reply({
      content: "إعداد التذاكر غير مكتمل. استخدم /set-ticket أولاً.",
      ephemeral: true
    });
  }

  const existing = Object.entries(settings.tickets).find(
    ([channelId, ticket]) =>
      ticket.owner === interaction.user.id &&
      ticket.open &&
      interaction.guild.channels.cache.has(channelId)
  );

  if (existing) {
    return interaction.reply({
      content: `لديك تذكرة مفتوحة بالفعل: <#${existing[0]}>`,
      ephemeral: true
    });
  }

  const channel = await interaction.guild.channels.create({
    name: `ticket-${interaction.user.username}`
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
      .slice(0, 90) || `ticket-${interaction.user.id.slice(-4)}`,

    type: ChannelType.GuildText,
    parent: settings.ticketCategory,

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
          PermissionFlagsBits.ReadMessageHistory
        ]
      },
      {
        id: settings.supportRole,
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
          PermissionFlagsBits.ManageChannels
        ]
      }
    ]
  });

  settings.tickets[channel.id] = {
    owner: interaction.user.id,
    open: true,
    type,
    claimedBy: null
  };

  saveDB();

  const embed = new EmbedBuilder()
    .setColor(0xD71920)
    .setTitle(`NOVIX | ${type}`)
    .setDescription(
      `مرحباً <@${interaction.user.id}>!\n` +
      "اكتب طلبك وسيقوم فريق الدعم بمساعدتك."
    )
    .setTimestamp();

  await channel.send({
    content: `<@${interaction.user.id}> <@&${settings.supportRole}>`,
    embeds: [embed],
    components: [ticketActionRow()]
  });

  return interaction.reply({
    content: `تم فتح تذكرتك: ${channel}`,
    ephemeral: true
  });
}

// =============================
// TICKET TRANSCRIPT
// =============================

async function sendTranscript(channel, settings) {
  if (!settings.ticketLog) return;

  const logChannel = channel.guild.channels.cache.get(
    settings.ticketLog
  );

  if (!logChannel || !logChannel.isTextBased()) return;

  const messages = await channel.messages.fetch({ limit: 100 });

  const transcript = [...messages.values()]
    .reverse()
    .map(message =>
      `[${message.createdAt.toISOString()}] ` +
      `${message.author.tag}: ${message.content || "[مرفق]"}`
    )
    .join("\n");

  await logChannel.send({
    content: `سجل التذكرة: ${channel.name}`,
    files: [{
      attachment: Buffer.from(transcript || "لا توجد رسائل"),
      name: `${channel.id}-transcript.txt`
    }]
  });
    }

// =============================
// TICKET INTERACTIONS
// =============================

async function handleTicketButton(interaction) {
  const settings = cfg(interaction.guildId);
  const ticket = settings.tickets[interaction.channelId];

  if (interaction.customId.startsWith("ticket_") &&
      !ticket &&
      interaction.customId !== "ticket_support" &&
      interaction.customId !== "ticket_complaint" &&
      interaction.customId !== "ticket_inquiry") {
    return interaction.reply({
      content: "هذه التذكرة غير مسجلة.",
      ephemeral: true
    });
  }

  // CLAIM
  if (interaction.customId === "ticket_claim") {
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
        content: `تم استلام التذكرة بواسطة <@${ticket.claimedBy}>.`,
        ephemeral: true
      });
    }

    ticket.claimedBy = interaction.user.id;
    saveDB();

    return interaction.reply({
      content: `تم استلام التذكرة بواسطة ${interaction.user}.`
    });
  }

  // CLOSE
  if (interaction.customId === "ticket_close") {
    const isOwner = ticket.owner === interaction.user.id;
    const isStaff = interaction.member.permissions.has(
      PermissionFlagsBits.ManageChannels
    );

    if (!isOwner && !isStaff) {
      return interaction.reply({
        content: "ليس لديك صلاحية إغلاق هذه التذكرة.",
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
        .setCustomId("ticket_reopen")
        .setLabel("إعادة فتح")
        .setStyle(ButtonStyle.Success),

      new ButtonBuilder()
        .setCustomId("ticket_delete")
        .setLabel("حذف مع حفظ السجل")
        .setStyle(ButtonStyle.Danger)
    );

    return interaction.reply({
      content: "تم إغلاق التذكرة.",
      components: [row]
    });
  }

  // REOPEN
  if (interaction.customId === "ticket_reopen") {
    if (!interaction.member.permissions.has(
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

    return interaction.reply("تم إعادة فتح التذكرة.");
  }

  // DELETE
  if (interaction.customId === "ticket_delete") {
    if (!interaction.member.permissions.has(
      PermissionFlagsBits.ManageChannels
    )) {
      return interaction.reply({
        content: "هذه الخاصية لفريق الدعم فقط.",
        ephemeral: true
      });
    }

    await sendTranscript(interaction.channel, settings);

    delete settings.tickets[interaction.channelId];
    saveDB();

    await interaction.reply("سيتم حذف التذكرة.");
    return interaction.channel.delete().catch(console.error);
  }
}

// =============================
// COMMAND HANDLER
// =============================

async function handleCommand(interaction) {
  const { commandName, guildId, guild } = interaction;
  const settings = cfg(guildId);

  // SET WELCOME
  if (commandName === "set-welcome") {
    const channel = interaction.options.getChannel("channel");
    const message = interaction.options.getString("message");

    settings.welcomeChannel = channel.id;
    if (message) settings.welcomeText = message;

    saveDB();

    return interaction.reply({
      content: "تم إعداد الترحيب بنجاح.",
      ephemeral: true
    });
  }

  // SET GOODBYE
  if (commandName === "set-goodbye") {
    const channel = interaction.options.getChannel("channel");
    const message = interaction.options.getString("message");

    settings.goodbyeChannel = channel.id;
    if (message) settings.goodbyeText = message;

    saveDB();

    return interaction.reply({
      content: "تم إعداد المغادرة بنجاح.",
      ephemeral: true
    });
  }

  // SET AUTO ROLE
  if (commandName === "set-autorole") {
    const role = interaction.options.getRole("role");

    settings.autoRole = role.id;
    saveDB();

    return interaction.reply({
      content: "تم إعداد الرتبة التلقائية.",
      ephemeral: true
    });
  }

  // SET TICKET
  if (commandName === "set-ticket") {
    settings.supportRole = interaction.options.getRole("support").id;
    settings.ticketCategory = interaction.options.getChannel("category").id;

    const logs = interaction.options.getChannel("logs");
    settings.ticketLog = logs?.id || "";

    saveDB();

    return interaction.reply({
      content: "تم إعداد نظام التذاكر.",
      ephemeral: true
    });
  }

  // TICKET PANEL
  if (commandName === "ticket-panel") {
    const embed = new EmbedBuilder()
      .setColor(0xD71920)
      .setTitle("NOVIX | الدعم الفني")
      .setDescription("اختر نوع التذكرة من الأزرار بالأسفل.");

    await interaction.channel.send({
      embeds: [embed],
      components: [ticketPanelRow()]
    });

    return interaction.reply({
      content: "تم إرسال لوحة التذاكر.",
      ephemeral: true
    });
  }

  // SET SUGGESTIONS
  if (commandName === "set-suggestions") {
    settings.suggestionChannel =
      interaction.options.getChannel("channel").id;

    saveDB();

    return interaction.reply({
      content: "تم تحديد روم الاقتراحات.",
      ephemeral: true
    });
  }

  // SUGGEST
  if (commandName === "suggest") {
    if (!settings.suggestionChannel) {
      return interaction.reply({
        content: "لم يتم تحديد روم الاقتراحات.",
        ephemeral: true
      });
    }

    const channel = guild.channels.cache.get(settings.suggestionChannel);

    if (!channel || !channel.isTextBased()) {
      return interaction.reply({
        content: "روم الاقتراحات غير موجود.",
        ephemeral: true
      });
    }

    const suggestion = interaction.options.getString("text");

    const embed = new EmbedBuilder()
      .setColor(0xD71920)
      .setTitle("اقتراح جديد")
      .setDescription(suggestion)
      .setFooter({
        text: `بواسطة ${interaction.user.username}`
      })
      .setTimestamp();

    const message = await channel.send({ embeds: [embed] });

    await message.react("👍");
    await message.react("👎");

    return interaction.reply({
      content: "تم إرسال اقتراحك.",
      ephemeral: true
    });
  }
}

// =============================
// MODERATION COMMANDS
// =============================

async function handleModeration(interaction) {
  const { commandName } = interaction;

  if (commandName === "warn") {
    const user = interaction.options.getUser("user");
    const reason = interaction.options.getString("reason");

    const settings = cfg(interaction.guildId);
    db.warnings[interaction.guildId] ||= {};
    db.warnings[interaction.guildId][user.id] ||= [];

    db.warnings[interaction.guildId][user.id].push({
      reason,
      moderator: interaction.user.id,
      date: new Date().toISOString()
    });

    saveDB();

    return interaction.reply({
      content: `تم تسجيل تحذير لـ ${user.tag}. السبب: ${reason}`,
      ephemeral: true
    });
  }

  if (commandName === "timeout") {
    const user = interaction.options.getUser("user");
    const minutes = interaction.options.getInteger("minutes");
    const member = await interaction.guild.members.fetch(user.id);

    await member.timeout(minutes * 60 * 1000);

    return interaction.reply({
      content: `تم إعطاء ${user.tag} مهلة لمدة ${minutes} دقيقة.`,
      ephemeral: true
    });
  }

  if (commandName === "kick") {
    const user = interaction.options.getUser("user");
    const member = await interaction.guild.members.fetch(user.id);

    await member.kick();

    return interaction.reply({
      content: `تم طرد ${user.tag}.`,
      ephemeral: true
    });
  }

  if (commandName === "ban") {
    const user = interaction.options.getUser("user");

    await interaction.guild.members.ban(user.id);

    return interaction.reply({
      content: `تم حظر ${user.tag}.`,
      ephemeral: true
    });
  }

  if (commandName === "clear") {
    const amount = interaction.options.getInteger("amount");

    await interaction.channel.bulkDelete(amount, true);

    return interaction.reply({
      content: `تم حذف ${amount} رسالة.`,
      ephemeral: true
    });
  }
}

// =============================
// BASIC AUTOMOD
// =============================

const messageCooldown = new Map();

client.on("messageCreate", async message => {
  if (!message.guild || message.author.bot) return;

  const settings = cfg(message.guild.id);

  if (!settings.automod) return;

  const now = Date.now();
  const previous = messageCooldown.get(message.author.id) || 0;

  if (now - previous < 1500) {
    await message.delete().catch(() => {});
    return;
  }

  messageCooldown.set(message.author.id, now);

  if (
    settings.blockLinks &&
    /(https?:\/\/|discord\.gg\/)/i.test(message.content) &&
    !message.member.permissions.has(
      PermissionFlagsBits.ManageMessages
    )
  ) {
    await message.delete().catch(() => {});
    return;
  }
});

// =============================
// INTERACTION HANDLER
// =============================

client.on("interactionCreate", async interaction => {
  try {

    if (!interaction.inGuild()) return;

    // =============================
    // TICKET BUTTONS
    // =============================

    if (interaction.isButton()) {

      const ticketTypes = {
        ticket_support: "دعم فني",
        ticket_complaint: "شكوى",
        ticket_inquiry: "استفسار"
      };

      if (ticketTypes[interaction.customId]) {
        return await createTicket(
          interaction,
          ticketTypes[interaction.customId]
        );
      }

      if ([
        "ticket_claim",
        "ticket_close",
        "ticket_reopen",
        "ticket_delete"
      ].includes(interaction.customId)) {
        return await handleTicketButton(interaction);
      }
    }

    // =============================
    // SLASH COMMANDS
    // =============================

    if (!interaction.isChatInputCommand()) return;

    const commandName = interaction.commandName;

    const configCommands = [
      "set-welcome",
      "set-goodbye",
      "set-autorole",
      "set-ticket",
      "ticket-panel",
      "set-suggestions"
    ];

    if (
      configCommands.includes(commandName) &&
      !interaction.memberPermissions.has(
        PermissionFlagsBits.ManageGuild
      )
    ) {
      return interaction.reply({
        content: "تحتاج صلاحية إدارة السيرفر لاستخدام هذا الأمر.",
        ephemeral: true
      });
    }

    // Moderation permissions
    const permissions = {
      warn: PermissionFlagsBits.ModerateMembers,
      timeout: PermissionFlagsBits.ModerateMembers,
      kick: PermissionFlagsBits.KickMembers,
      ban: PermissionFlagsBits.BanMembers,
      clear: PermissionFlagsBits.ManageMessages
    };

    if (
      permissions[commandName] &&
      !interaction.memberPermissions.has(permissions[commandName])
    ) {
      return interaction.reply({
        content: "ليس لديك صلاحية استخدام هذا الأمر.",
        ephemeral: true
      });
    }

    // =============================
    // COMMAND ROUTING
    // =============================

    const configHandled = [
      "set-welcome",
      "set-goodbye",
      "set-autorole",
      "set-ticket",
      "ticket-panel",
      "set-suggestions",
      "suggest"
    ];

    if (configHandled.includes(commandName)) {
      return await handleCommand(interaction);
    }

    const moderationHandled = [
      "warn",
      "timeout",
      "kick",
      "ban",
      "clear"
    ];

    if (moderationHandled.includes(commandName)) {
      return await handleModeration(interaction);
    }

  } catch (error) {
    console.error("INTERACTION ERROR:", error);

    const response = {
      content: "حدث خطأ أثناء تنفيذ الأمر.",
      ephemeral: true
    };

    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(response).catch(() => {});
    } else {
      await interaction.reply(response).catch(() => {});
    }
  }
});

// =============================
// AUTHENTICATION
// =============================

function requireLogin(req, res, next) {
  if (!req.session.user) {
    return res.redirect("/auth/discord");
  }

  next();
}

// =============================
// HOME
// =============================

app.get("/", (req, res) => {
  res.send(`
    <html>
      <head>
        <meta charset="UTF-8">
        <title>NOVIX</title>
      </head>
      <body style="
        background:#111;
        color:white;
        font-family:Arial;
        text-align:center;
        padding:80px 20px;
      ">
        <h1 style="color:#e71920">NOVIX</h1>
        <h2>Discord Bot Dashboard</h2>
        <p>مرحباً بك في لوحة تحكم NOVIX</p>
        <a href="/auth/discord" style="
          background:#5865F2;
          color:white;
          padding:15px 25px;
          text-decoration:none;
          border-radius:8px;
        ">Login with Discord</a>
      </body>
    </html>
  `);
});

// =============================
// DISCORD LOGIN
// =============================

app.get("/auth/discord", (req, res) => {
  const state = crypto.randomBytes(24).toString("hex");

  req.session.oauthState = state;

  const params = new URLSearchParams({
    client_id: process.env.CLIENT_ID,
    redirect_uri: `${BASE_URL}/auth/discord/callback`,
    response_type: "code",
    scope: "identify guilds",
    state
  });

  res.redirect(
    `https://discord.com/oauth2/authorize?${params}`
  );
});

// =============================
// OAUTH CALLBACK
// =============================

app.get("/auth/discord/callback", async (req, res) => {
  try {
    const { code, state } = req.query;

    if (
      !code ||
      !state ||
      state !== req.session.oauthState
    ) {
      return res.status(400).send("Invalid OAuth state.");
    }

    delete req.session.oauthState;

    const tokenResponse = await fetch(
      "https://discord.com/api/v10/oauth2/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({
          client_id: process.env.CLIENT_ID,
          client_secret: process.env.CLIENT_SECRET,
          grant_type: "authorization_code",
          code,
          redirect_uri: `${BASE_URL}/auth/discord/callback`
        })
      }
    );

    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok) {
      console.error("OAUTH TOKEN ERROR:", tokenData);
      return res.status(400).send("Discord login failed.");
    }

    const headers = {
      Authorization: `Bearer ${tokenData.access_token}`
    };

    const [userResponse, guildResponse] = await Promise.all([
      fetch("https://discord.com/api/v10/users/@me", { headers }),
      fetch("https://discord.com/api/v10/users/@me/guilds", { headers })
    ]);

    if (!userResponse.ok || !guildResponse.ok) {
      return res.status(400).send("Could not load Discord account.");
    }

    const user = await userResponse.json();
    const guilds = await guildResponse.json();

    req.session.user = user;

    req.session.guilds = guilds.filter(guild => {
      return (BigInt(guild.permissions) & 0x20n) === 0x20n;
    });

    req.session.save(error => {
      if (error) {
        console.error(error);
        return res.status(500).send("Session error.");
      }

      res.redirect("/dashboard");
    });

  } catch (error) {
    console.error("OAUTH ERROR:", error);
    res.status(500).send("Login error.");
  }
});

// =============================
// DASHBOARD HOME
// =============================

app.get("/dashboard", requireLogin, (req, res) => {
  const guilds = req.session.guilds || [];

  const cards = guilds.map(guild => `
    <a href="/dashboard/${guild.id}" style="
      display:block;
      background:#222;
      color:white;
      padding:18px;
      margin:12px auto;
      max-width:450px;
      border-radius:10px;
      text-decoration:none;
    ">
      ${escapeHTML(guild.name)}
    </a>
  `).join("");

  res.send(`
    <html>
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width,initial-scale=1">
        <title>NOVIX Dashboard</title>
      </head>
      <body style="
        background:#111;
        color:white;
        font-family:Arial;
        text-align:center;
        padding:30px 15px;
      ">
        <h1 style="color:#e71920">NOVIX</h1>
        <h2>اختر السيرفر</h2>
        ${cards || "<p>لا توجد سيرفرات لديك صلاحية إدارتها.</p>"}
        <a href="/logout" style="color:#ff5555">تسجيل الخروج</a>
      </body>
    </html>
  `);
});

// =============================
// CHECK SERVER ACCESS
// =============================

function canManageGuild(req, guildId) {
  return (req.session.guilds || []).some(
    guild => guild.id === guildId
  );
}

// =============================
// SERVER DASHBOARD
// =============================

app.get("/dashboard/:guildId", requireLogin, async (req, res) => {
  const guildId = req.params.guildId

  if (!canManageGuild(req, guildId)) {
    return res.status(403).send("ليس لديك صلاحية إدارة هذا السيرفر.");
  }

  const guild = (req.session.guilds || []).find(
    item => item.id === guildId
  );

  const settings = cfg(guildId);

  res.send(`
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>NOVIX | إعدادات السيرفر</title>
      <style>
        body {
          background:#101010;
          color:white;
          font-family:Arial,sans-serif;
          padding:20px;
          max-width:700px;
          margin:auto;
        }
        h1 { color:#e71920; }
        .box {
          background:#202020;
          padding:20px;
          margin:15px 0;
          border-radius:12px;
        }
        label {
          display:block;
          margin:12px 0 6px;
        }
        input, textarea, select {
          width:100%;
          box-sizing:border-box;
          padding:12px;
          border:0;
          border-radius:7px;
          background:#303030;
          color:white;
        }
        button {
          background:#d71920;
          color:white;
          border:0;
          padding:13px 22px;
          border-radius:8px;
          cursor:pointer;
        }
        a { color:#ff5555; }
      </style>
    </head>
    <body>
      <h1>NOVIX</h1>
      <h2>${escapeHTML(guild.name)}</h2>

      <form method="POST" action="/dashboard/${guildId}/save">

        <div class="box">
          <h3>الترحيب</h3>

          <label>اختر روم الترحيب</label>
<select name="welcomeChannel">
  <option value="">اختر رومًا</option>
  ${channelOptions(settings.welcomeChannel)}
</select>

          <label>رسالة الترحيب</label>
          <textarea name="welcomeText">${escapeHTML(settings.welcomeText)}</textarea>
        </div>

        <div class="box">
          <h3>المغادرة</h3>

          <label>اختر روم المغادرة</label>
<select name="goodbyeChannel">
  <option value="">اختر رومًا</option>
  ${channelOptions(settings.goodbyeChannel)}
</select>

          <label>رسالة المغادرة</label>
          <textarea name="goodbyeText">${escapeHTML(settings.goodbyeText)}</textarea>
        </div>

        <div class="box">
          <h3>الرتبة التلقائية</h3>

          <label>اختر الرتبة التلقائية</label>
<select name="autoRole">
  <option value="">بدون رتبة</option>
  ${roleOptions(settings.autoRole)}
</select>
        </div>

        <div class="box">
          <h3>التذاكر</h3>

          <label>اختر رتبة الدعم</label>
<select name="supportRole">
  <option value="">اختر رتبة</option>
  ${roleOptions(settings.supportRole)}
</select>

          <label>اختر تصنيف التذاكر</label>
<select name="ticketCategory">
  <option value="">اختر تصنيفًا</option>
  ${categoryOptions(settings.ticketCategory)}
</select>

          <label>اختر روم سجلات التذاكر</label>
<select name="ticketLog">
  <option value="">اختر رومًا</option>
  ${channelOptions(settings.ticketLog)}
</select>

        <div class="box">
          <h3>الاقتراحات والسجلات</h3>

          <label>اختر روم الاقتراحات</label>
<select name="suggestionChannel">
  <option value="">اختر رومًا</option>
  ${channelOptions(settings.suggestionChannel)}
</select>

          <label>اختر روم السجلات</label>
<select name="logsChannel">
  <option value="">اختر رومًا</option>
  ${channelOptions(settings.logsChannel)}
</select>

        <div class="box">
          <h3>الحماية</h3>

          <label>
            <input type="checkbox" name="automod" value="true"
              ${settings.automod ? "checked" : ""}
              style="width:auto">
            تفعيل الحماية الأساسية
          </label>

          <label>
            <input type="checkbox" name="blockLinks" value="true"
              ${settings.blockLinks ? "checked" : ""}
              style="width:auto">
            منع الروابط
          </label>
        </div>

        <button type="submit">حفظ الإعدادات</button>
      </form>

      <p><a href="/dashboard">العودة للسيرفرات</a></p>
      <p><a href="/logout">تسجيل الخروج</a></p>
    </body>
    </html>
  `);
});

// =============================
// SAVE SERVER SETTINGS
// =============================

app.post("/dashboard/:guildId/save", requireLogin, (req, res) => {
  const guildId = req.params.guildId;

  if (!canManageGuild(req, guildId)) {
    return res.status(403).send("ليس لديك صلاحية.");
  }

  const settings = cfg(guildId);
  const botGuild = await client.guilds.fetch(guildId);

const roles = await botGuild.roles.fetch();
const channels = await botGuild.channels.fetch();

const roleOptions = selected => roles
  .filter(role => role.id !== guildId && !role.managed)
  .map(role => `<option value="${role.id}" ${role.id === selected ? "selected" : ""}>${escapeHTML(role.name)}</option>`)
  .join("");

const channelOptions = selected => channels
  .filter(channel => channel && channel.type === ChannelType.GuildText)
  .map(channel => `<option value="${channel.id}" ${channel.id === selected ? "selected" : ""}># ${escapeHTML(channel.name)}</option>`)
  .join("");

const categoryOptions = selected => channels
  .filter(channel => channel && channel.type === ChannelType.GuildCategory)
  .map(channel => `<option value="${channel.id}" ${channel.id === selected ? "selected" : ""}>${escapeHTML(channel.name)}</option>`)
  .join("");
  .filter(role => role.id !== guildId && !role.managed)
  .map(role => `<option value="${role.id}">${escapeHTML(role.name)}</option>`)
  .join("");

const channelOptions = channels
  .filter(channel => channel && channel.type === ChannelType.GuildText)
  .map(channel => `<option value="${channel.id}"># ${escapeHTML(channel.name)}</option>`)
  .join("");

const categoryOptions = channels
  .filter(channel => channel && channel.type === ChannelType.GuildCategory)
  .map(channel => `<option value="${channel.id}">${escapeHTML(channel.name)}</option>`)
  .join("");

  const fields = [
    "welcomeChannel",
    "welcomeText",
    "goodbyeChannel",
    "goodbyeText",
    "autoRole",
    "supportRole",
    "ticketCategory",
    "ticketLog",
    "suggestionChannel",
    "logsChannel"
  ];

  for (const field of fields) {
    if (typeof req.body[field] === "string") {
      settings[field] = req.body[field].trim();
    }
  }

  settings.automod = req.body.automod === "true";
  settings.blockLinks = req.body.blockLinks === "true";

  saveDB();

  res.redirect(`/dashboard/${guildId}`);
});

// =============================
// LOGOUT
// =============================

app.get("/logout", (req, res) => {
  req.session.destroy(() => {
    res.redirect("/");
  });
});

// =============================
// HEALTH CHECK
// =============================

app.get("/health", (req, res) => {
  res.send("NOVIX OK");
});

// =============================
// START SERVER
// =============================

app.listen(PORT, () => {
  console.log(`NOVIX WEBSITE RUNNING ON PORT ${PORT}`);
});

// =============================
// START DISCORD BOT
// =============================

client.login(process.env.DISCORD_BOT_TOKEN)
  .then(() => {
    console.log("NOVIX BOT LOGIN SUCCESS");
  })
  .catch(error => {
    console.error("NOVIX BOT LOGIN ERROR:", error);
  });
