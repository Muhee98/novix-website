require("dotenv").config();

const express = require("express");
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
const app = express();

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

            // REOPEN TICKET

      if (id === "ticket_reopen") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "هذه الخاصية لفريق الدعم فقط.",
            ephemeral: true
          });
        }

        const settings = getSettings(interaction.guild.id);
        const ticket = settings.tickets[interaction.channel.id];

        if (!ticket) {
          return interaction.reply({
            content: "التذكرة غير مسجلة.",
            ephemeral: true
          });
        }

        ticket.status = "open";
        saveDB();

        await interaction.channel.permissionOverwrites.edit(
          ticket.owner,
          { SendMessages: true }
        );

        return interaction.reply("تم إعادة فتح التذكرة.");
      }

      // DELETE TICKET

      if (id === "ticket_delete") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "هذه الخاصية لفريق الدعم فقط.",
            ephemeral: true
          });
        }

        const settings = getSettings(interaction.guild.id);

        if (settings.ticketLogs) {
          const logChannel = interaction.guild.channels.cache.get(
            settings.ticketLogs
          );

          if (logChannel) {
            const messages = await interaction.channel.messages
              .fetch({ limit: 100 })
              .catch(() => null);

            if (messages) {
              const transcript = messages
                .reverse()
                .map(m =>
                  `[${m.createdAt.toISOString()}] ${m.author.tag}: ${m.content}`
                )
                .join("\n");

              await logChannel.send({
                content: `سجل التذكرة ${interaction.channel.name}`,
                files: [{
                  attachment: Buffer.from(
                    transcript || "لا توجد رسائل"
                  ),
                  name: "transcript.txt"
                }]
              }).catch(() => {});
            }
          }
        }

        delete settings.tickets[interaction.channel.id];
        saveDB();

        await interaction.reply("سيتم حذف التذكرة.");

        setTimeout(() => {
          interaction.channel.delete().catch(() => {});
        }, 2000);

        return;
      }

      // REACTION ROLES

      if (id.startsWith("rr_")) {
        const roleId = id.slice(3);
        const role = interaction.guild.roles.cache.get(roleId);

        if (!role) {
          return interaction.reply({
            content: "الرتبة غير موجودة.",
            ephemeral: true
          });
        }

        const member = await interaction.guild.members.fetch(
          interaction.user.id
        );

        if (member.roles.cache.has(roleId)) {
          await member.roles.remove(role);

          return interaction.reply({
            content: `تمت إزالة رتبة ${role.name}.`,
            ephemeral: true
          });
        }

        await member.roles.add(role);

        return interaction.reply({
          content: `تم منحك رتبة ${role.name}.`,
          ephemeral: true
        });
      }
    }

  } catch (error) {
    console.error("INTERACTION ERROR:", error);

    if (
      interaction.isRepliable() &&
      !interaction.replied &&
      !interaction.deferred
    ) {
      await interaction.reply({
        content: "حدث خطأ أثناء تنفيذ الطلب.",
        ephemeral: true
      }).catch(() => {});
    }
  }
});

// =================================
// DISCORD OAUTH
// =================================

app.get("/auth/discord", (req, res) => {
  const url = new URL(
    "https://discord.com/oauth2/authorize"
  );

  url.searchParams.set("client_id", process.env.CLIENT_ID);
  url.searchParams.set(
    "redirect_uri",
    process.env.BASE_URL + "/auth/discord/callback"
  );
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "identify guilds");

  res.redirect(url.toString());
});

app.get("/auth/discord/callback", async (req, res) => {
  try {
    const code = req.query.code;

    if (!code) return res.redirect("/");

    const tokenResponse = await fetch(
      "https://discord.com/api/oauth2/token",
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
          redirect_uri:
            process.env.BASE_URL + "/auth/discord/callback"
        })
      }
    );

    const tokens = await tokenResponse.json();

    if (!tokenResponse.ok) {
      console.error("OAUTH ERROR:", tokens);
      return res.status(401).send("Discord login failed.");
    }

    const userResponse = await fetch(
      "https://discord.com/api/users/@me",
      {
        headers: {
          Authorization: `Bearer ${tokens.access_token}`
        }
      }
    );

    const user = await userResponse.json();

    const guildResponse = await fetch(
      "https://discord.com/api/users/@me/guilds",
      {
        headers: {
          Authorization: `Bearer ${tokens.access_token}`
        }
      }
    );

    const guilds = await guildResponse.json();

    req.session.user = user;
    req.session.guilds = guilds;

    res.redirect("/dashboard");

  } catch (error) {
    console.error("CALLBACK ERROR:", error);
    res.status(500).send("Login error.");
  }
});

// =================================
// DASHBOARD HELPERS
// =================================

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function fillMessage(text, member, count) {

function requireLogin(req, res, next) {
  if (!req.session.user) {
    return res.redirect("/auth/discord");
  }

  next();
}

// =================================
// HOME
// =================================

app.get("/", (req, res) => {
  res.send(`
  <!DOCTYPE html>
  <html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>NOVIX</title>
    <style>
      *{box-sizing:border-box}
      body{
        margin:0;
        background:#090909;
        color:white;
        font-family:Arial,sans-serif;
        display:flex;
        align-items:center;
        justify-content:center;
        min-height:100vh;
      }
      .box{
        width:90%;
        max-width:550px;
        padding:35px;
        border:1px solid #292929;
        border-radius:20px;
        background:#111;
        text-align:center;
      }
      h1{font-size:45px;color:#ed3544}
      p{color:#aaa;line-height:2}
      a{
        display:inline-block;
        padding:14px 30px;
        background:#e53945;
        color:white;
        text-decoration:none;
        border-radius:10px;
        font-weight:bold;
      }
    </style>
  </head>
  <body>
    <div class="box">
      <h1>NOVIX</h1>
      <p>لوحة تحكم بوت NOVIX</p>
      <a href="/auth/discord">
        تسجيل الدخول باستخدام Discord
      </a>
    </div>
  </body>
  </html>
  `);
});

// =================================
// GUILD SELECT
// =================================

app.get("/dashboard", requireLogin, (req, res) => {
  const guilds = (req.session.guilds || []).filter(guild =>
    (BigInt(guild.permissions) & 0x20n) === 0x20n
  );

  const cards = guilds.map(guild => `
    <a class="card" href="/dashboard/${guild.id}">
      <span>${escapeHTML(guild.name)}</span>
      <small>فتح الإعدادات ←</small>
    </a>
  `).join("");

  res.send(`
  <!DOCTYPE html>
  <html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>NOVIX Dashboard</title>
    <style>
      *{box-sizing:border-box}
      body{margin:0;background:#090909;color:white;font-family:Arial}
      header{padding:25px;background:#111;border-bottom:1px solid #292929}
      h1{color:#e53945;margin:0}
      main{padding:25px;max-width:1000px;margin:auto}
      .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:15px}
      .card{
        display:block;padding:25px;background:#151515;
        border:1px solid #292929;border-radius:14px;
        color:white;text-decoration:none
      }
      .card:hover{border-color:#e53945}
      small{display:block;color:#e53945;margin-top:12px}
      a.logout{color:#ff737d}
    </style>
  </head>
  <body>
    <header>
      <h1>NOVIX</h1>
      <p>مرحبًا ${escapeHTML(req.session.user.username)}</p>
      <a class="logout" href="/logout">تسجيل الخروج</a>
    </header>
    <main>
      <h2>اختر السيرفر</h2>
      <div class="grid">
        ${cards || "لا توجد سيرفرات تملك صلاحية إدارتها."}
      </div>
    </main>
  </body>
  </html>
  `);
});

// =================================
// GUILD SETTINGS
// =================================

app.get("/dashboard/:guildId", requireLogin, (req, res) => {
  const guildId = req.params.guildId;

  const guild = (req.session.guilds || []).find(
    item => item.id === guildId
  );

  if (!guild || !(BigInt(guild.permissions) & 0x20n)) {
    return res.status(403).send("ليس لديك صلاحية إدارة هذا السيرفر.");
  }

  const settings = getSettings(guildId);

  const fields = [
    ["welcomeChannel", "قناة الترحيب"],
    ["goodbyeChannel", "قناة المغادرة"],
    ["welcomeText", "رسالة الترحيب"],
    ["goodbyeText", "رسالة المغادرة"],
    ["autoRole", "رتبة تلقائية"],
    ["supportRole", "رتبة الدعم"],
    ["ticketCategory", "تصنيف التذاكر"],
    ["ticketLog", "سجل التذاكر"],
    ["suggestionChannel", "قناة الاقتراحات"],
    ["logsChannel", "قناة السجلات"]
  ];

  const inputs = fields.map(([key, label]) => `
    <label>${label}</label>
    <input name="${key}" value="${escapeHTML(settings[key])}">
  `).join("");

  res.send(`
  <!DOCTYPE html>
  <html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>NOVIX Settings</title>
    <style>
      *{box-sizing:border-box}
      body{margin:0;background:#090909;color:white;font-family:Arial}
      header{padding:22px;background:#111;border-bottom:1px solid #292929}
      h1{color:#e53945}
      main{max-width:750px;margin:auto;padding:20px}
      .panel{background:#121212;padding:22px;border-radius:16px;border:1px solid #292929}
      label{display:block;margin:18px 0 8px;color:#ccc}
      input{
        width:100%;padding:13px;border-radius:8px;
        background:#080808;border:1px solid #333;color:white
      }
      button{
        width:100%;padding:15px;margin-top:25px;
        background:#e53945;color:white;border:0;
        border-radius:9px;font-weight:bold;font-size:16px
      }
      a{color:#ff737d}
      .check{display:flex;align-items:center;gap:10px;margin-top:18px}
      .check input{width:auto}
    </style>
  </head>
  <body>
    <header>
      <h1>NOVIX</h1>
      <p>${escapeHTML(guild.name)}</p>
      <a href="/dashboard">العودة للسيرفرات</a>
    </header>
    <main>
      <form class="panel" method="POST">
        <h2>إعدادات السيرفر</h2>
        ${inputs}

        <label class="check">
          <input type="checkbox" name="automod" value="true"
            ${settings.automod ? "checked" : ""}>
          تفعيل الحماية
        </label>

        <label class="check">
          <input type="checkbox" name="blockLinks" value="true"
            ${settings.blockLinks ? "checked" : ""}>
          منع الروابط
        </label>

        <button type="submit">حفظ الإعدادات</button>
      </form>
    </main>
  </body>
  </html>
  `);
});

// =================================
// SAVE SETTINGS
// =================================

app.post("/dashboard/:guildId", requireLogin, (req, res) => {
  const guildId = req.params.guildId;

  const guild = (req.session.guilds || []).find(
    item => item.id === guildId
  );

  if (!guild || !(BigInt(guild.permissions) & 0x20n)) {
    return res.status(403).send("غير مصرح.");
  }

  const settings = cfg(guildId);

  const allowedFields = [
    "welcomeChannel",
    "goodbyeChannel",
    "welcomeText",
    "goodbyeText",
    "autoRole",
    "supportRole",
    "ticketCategory",
    "ticketLogs",
    "suggestionChannel",
    "logsChannel"
  ];

  for (const field of allowedFields) {
    if (typeof req.body[field] === "string") {
      settings[field] = req.body[field].slice(0, 1000);
    }
  }

  settings.automod = req.body.automod === "true";
  settings.blockLinks = req.body.blockLinks === "true";

  saveDB();

  res.redirect(`/dashboard/${guildId}`);
});

// =================================
// LOGOUT
// =================================

app.get("/logout", (req, res) => {
  req.session.destroy(() => {
    res.redirect("/");
  });
});

// =================================
// HEALTH
// =================================

app.get("/health", (req, res) => {
  res.json({
    status: "online",
    bot: client.isReady()
  });
});

// =================================
// ERROR HANDLING
// =================================

app.use((error, req, res, next) => {
  console.error("SERVER ERROR:", error);
  res.status(500).send("حدث خطأ في NOVIX.");
});

// =================================
// START SERVER
// =================================

app.listen(PORT, () => {
  console.log(`NOVIX WEBSITE RUNNING ON ${PORT}`);
});

client.login(process.env.DISCORD_BOT_TOKEN)
  .catch(error => {
    console.error("DISCORD LOGIN ERROR:", error);
  });
