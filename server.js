require("dotenv").config();

const express = require("express");
const session = require("express-session");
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
  Events
} = require("discord.js");

const TOKEN = process.env.DISCORD_BOT_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const CLIENT_SECRET = process.env.CLIENT_SECRET;
const SESSION_SECRET = process.env.SESSION_SECRET;

const PORT = process.env.PORT || 3000;
const REDIRECT_URI =
  "https://novix-tye2.onrender.com/auth/discord/callback";

if (!TOKEN || !CLIENT_ID) {
  console.error("Missing DISCORD_BOT_TOKEN or CLIENT_ID");
  process.exit(1);
}

if (!SESSION_SECRET) {
  console.error("Missing SESSION_SECRET");
  process.exit(1);
}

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
    Partials.GuildMember
  ]
});

// =====================================
// EXPRESS
// =====================================

const app = express();

app.set("trust proxy", 1);
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: "auto",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 24 * 60 * 60 * 1000
  }
}));

// =====================================
// SETTINGS
// =====================================

const STAFF_ROLE = process.env.STAFF_ROLE_ID || "";
const TICKET_CATEGORY = process.env.TICKET_CATEGORY_ID || "";
const LOG_CHANNEL = process.env.TICKET_LOG_CHANNEL_ID || "";
const SUGGESTION_CHANNEL = process.env.SUGGESTION_CHANNEL_ID || "";

function escapeHTML(value) {
  return String(value || "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function isStaff(member) {
  if (!member) return false;

  return member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(PermissionFlagsBits.ManageChannels) ||
    (STAFF_ROLE && member.roles.cache.has(STAFF_ROLE));
}

async function sendLog(guild, message) {
  if (!LOG_CHANNEL) return;

  const channel = guild.channels.cache.get(LOG_CHANNEL);

  if (channel && channel.isTextBased()) {
    channel.send(message).catch(console.error);
  }
}

// =====================================
// SLASH COMMANDS
// =====================================

const commands = [
  new SlashCommandBuilder()
    .setName("ticket-panel")
    .setDescription("Send NOVIX ticket panel")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName("say")
    .setDescription("Send a message")
    .addStringOption(option =>
      option.setName("message")
        .setDescription("Message")
        .setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  new SlashCommandBuilder()
    .setName("clear")
    .setDescription("Delete messages")
    .addIntegerOption(option =>
      option.setName("amount")
        .setDescription("Amount")
        .setMinValue(1)
        .setMaxValue(100)
        .setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  new SlashCommandBuilder()
    .setName("kick")
    .setDescription("Kick member")
    .addUserOption(option =>
      option.setName("member")
        .setDescription("Member")
        .setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers),

  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Ban member")
    .addUserOption(option =>
      option.setName("member")
        .setDescription("Member")
        .setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers),

  new SlashCommandBuilder()
    .setName("suggest")
    .setDescription("Send suggestion")
    .addStringOption(option =>
      option.setName("idea")
        .setDescription("Your suggestion")
        .setRequired(true)
    )
].map(command => command.toJSON());

// =====================================
// TICKET PANEL
// =====================================

function ticketPanel() {
  const embed = new EmbedBuilder()
    .setColor(0xD71920)
    .setTitle("NOVIX | مركز التذاكر")
    .setDescription(
      "مرحبًا بك في نظام الدعم.\n\n" +
      "اختر القسم المناسب:\n\n" +
      "🛠️ الدعم الفني\n" +
      "📢 الشكاوى\n" +
      "❔ الاستفسارات"
    )
    .setFooter({
      text: "NOVIX • SUPPORT SYSTEM"
    });

  const menu = new StringSelectMenuBuilder()
    .setCustomId("novix_ticket_create")
    .setPlaceholder("اختر نوع التذكرة")
    .addOptions(
      {
        label: "الدعم الفني",
        value: "support",
        emoji: "🛠️"
      },
      {
        label: "شكوى",
        value: "complaint",
        emoji: "📢"
      },
      {
        label: "استفسار",
        value: "inquiry",
        emoji: "❔"
      }
    );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(menu)
    ]
  };
}

function ticketButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("novix_ticket_claim")
        .setLabel("استلام التذكرة")
        .setEmoji("🙋")
        .setStyle(ButtonStyle.Primary),

      new ButtonBuilder()
        .setCustomId("novix_ticket_close")
        .setLabel("إغلاق")
        .setEmoji("🔒")
        .setStyle(ButtonStyle.Secondary),

      new ButtonBuilder()
        .setCustomId("novix_ticket_delete")
        .setLabel("حذف")
        .setEmoji("🗑️")
        .setStyle(ButtonStyle.Danger)
    )
  ];
}

// =====================================
// CREATE TICKET
// =====================================

async function createTicket(interaction, type) {
  const guild = interaction.guild;

  const existing = guild.channels.cache.find(channel =>
    channel.type === ChannelType.GuildText &&
    channel.topic === `novix-ticket:${interaction.user.id}:${type}`
  );

  if (existing) {
    return interaction.reply({
      content: `لديك تذكرة مفتوحة بالفعل: ${existing}`,
      ephemeral: true
    });
  }

  const names = {
    support: "support",
    complaint: "complaint",
    inquiry: "inquiry"
  };

  const permissions = [
    {
      id: guild.roles.everyone.id,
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
      id: client.user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageChannels
      ]
    }
  ];

  if (STAFF_ROLE && guild.roles.cache.has(STAFF_ROLE)) {
    permissions.push({
      id: STAFF_ROLE,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageMessages
      ]
    });
  }

  const channel = await guild.channels.create({
    name: `${names[type]}-${interaction.user.username}`
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
      .slice(0, 90),

    type: ChannelType.GuildText,
    topic: `novix-ticket:${interaction.user.id}:${type}`,

    parent: TICKET_CATEGORY &&
      guild.channels.cache.has(TICKET_CATEGORY)
      ? TICKET_CATEGORY
      : undefined,

    permissionOverwrites: permissions
  });

  const titles = {
    support: "الدعم الفني",
    complaint: "الشكوى",
    inquiry: "الاستفسار"
  };

  const embed = new EmbedBuilder()
    .setColor(0xD71920)
    .setTitle(`🎟️ تذكرة ${titles[type]}`)
    .setDescription(
      `أهلًا ${interaction.user}!\n\n` +
      "اكتب تفاصيل طلبك وسيقوم فريق الدعم بمساعدتك."
    )
    .setFooter({
      text: "NOVIX TICKET SYSTEM"
    });

  await channel.send({
    content: `${interaction.user}` +
      (STAFF_ROLE ? ` <@&${STAFF_ROLE}>` : ""),
    embeds: [embed],
    components: ticketButtons(),
    allowedMentions: {
      users: [interaction.user.id],
      roles: STAFF_ROLE ? [STAFF_ROLE] : []
    }
  });

  await interaction.reply({
    content: `تم فتح تذكرتك بنجاح: ${channel}`,
    ephemeral: true
  });

  sendLog(
    guild,
    `🎟️ تم فتح تذكرة بواسطة ${interaction.user.tag}: ${channel}`
  );
}

// =====================================
// BOT READY
// =====================================

client.once(Events.ClientReady, async () => {
  console.log(`NOVIX ONLINE: ${client.user.tag}`);

  try {
    const rest = new REST({ version: "10" }).setToken(TOKEN);

    await rest.put(
      Routes.applicationCommands(CLIENT_ID),
      { body: commands }
    );

    console.log("NOVIX COMMANDS REGISTERED");
  } catch (error) {
    console.error("COMMAND REGISTER ERROR:", error);
  }
});

// =====================================
// WELCOME
// =====================================

client.on(Events.GuildMemberAdd, async member => {
  const roleID = process.env.AUTO_ROLE_ID;

  if (roleID) {
    const role = member.guild.roles.cache.get(roleID);

    if (role) {
      await member.roles.add(role).catch(console.error);
    }
  }

  const channelID = process.env.WELCOME_CHANNEL_ID;
  const channel = channelID
    ? member.guild.channels.cache.get(channelID)
    : null;

  if (!channel || !channel.isTextBased()) return;

  const embed = new EmbedBuilder()
    .setColor(0xD71920)
    .setTitle("أهلًا بك في السيرفر")
    .setDescription(
      `نرحب بك ${member}\n\n` +
      `أنت العضو رقم **${member.guild.memberCount}**.\n` +
      "نتمنى لك وقتًا ممتعًا!"
    )
    .setThumbnail(member.user.displayAvatarURL())
    .setFooter({
      text: "NOVIX WELCOME SYSTEM"
    });

  channel.send({ embeds: [embed] }).catch(console.error);
});

// =====================================
// GOODBYE
// =====================================

client.on(Events.GuildMemberRemove, async member => {
  const channelID = process.env.GOODBYE_CHANNEL_ID;
  const channel = channelID
    ? member.guild.channels.cache.get(channelID)
    : null;

  if (channel && channel.isTextBased()) {
    channel.send(
      `👋 غادرنا **${member.user.tag}**. نتمنى له التوفيق.`
    ).catch(console.error);
  }
});

// =====================================
// AUTOMOD
// =====================================

client.on(Events.MessageCreate, async message => {
  if (!message.guild || message.author.bot) return;

  if (process.env.AUTOMOD_ENABLED !== "true") return;

  if (isStaff(message.member)) return;

  const invite =
    /(discord\.gg\/|discord\.com\/invite\/)/i.test(message.content);

  const blockLinks =
    process.env.BLOCK_ALL_LINKS === "true" &&
    /https?:\/\/\S+/i.test(message.content);

  if (invite || blockLinks) {
    await message.delete().catch(() => {});

    const warning = await message.channel.send(
      `${message.author} تم حذف رسالتك بسبب فلتر الروابط.`
    ).catch(() => null);

    if (warning) {
      setTimeout(() => {
        warning.delete().catch(() => {});
      }, 5000);
    }
  }
});

// =====================================
// INTERACTIONS
// =====================================

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand()) {

      if (interaction.commandName === "ticket-panel") {
        return interaction.reply(ticketPanel());
      }

      if (interaction.commandName === "say") {
        const text = interaction.options.getString("message");

        await interaction.reply({
          content: "تم إرسال الرسالة.",
          ephemeral: true
        });

        return interaction.channel.send({
          content: text,
          allowedMentions: { parse: [] }
        });
      }

      if (interaction.commandName === "clear") {
        const amount = interaction.options.getInteger("amount");

        const deleted = await interaction.channel.bulkDelete(
          amount,
          true
        );

        return interaction.reply({
          content: `تم حذف ${deleted.size} رسالة.`,
          ephemeral: true
        });
      }

      if (interaction.commandName === "kick") {
        const user = interaction.options.getUser("member");
        const member = await interaction.guild.members.fetch(user.id);

        if (!member.kickable) {
          return interaction.reply({
            content: "لا أستطيع طرد هذا العضو.",
            ephemeral: true
          });
        }

        await member.kick("NOVIX moderation");

        return interaction.reply({
          content: `تم طرد ${user.tag}.`,
          ephemeral: true
        });
      }

      if (interaction.commandName === "ban") {
        const user = interaction.options.getUser("member");

        const member = await interaction.guild.members
          .fetch(user.id)
          .catch(() => null);

        if (member && !member.bannable) {
          return interaction.reply({
            content: "لا أستطيع حظر هذا العضو.",
            ephemeral: true
          });
        }

        await interaction.guild.members.ban(user.id, {
          reason: "NOVIX moderation"
        });

        return interaction.reply({
          content: `تم حظر ${user.tag}.`,
          ephemeral: true
        });
      }

      if (interaction.commandName === "suggest") {
        const idea = interaction.options.getString("idea");

        const channel = SUGGESTION_CHANNEL
          ? interaction.guild.channels.cache.get(SUGGESTION_CHANNEL)
          : interaction.channel;

        if (!channel || !channel.isTextBased()) {
          return interaction.reply({
            content: "قناة الاقتراحات غير مضبوطة.",
            ephemeral: true
          });
        }

        const embed = new EmbedBuilder()
          .setColor(0xD71920)
          .setTitle("💡 اقتراح جديد")
          .setDescription(idea)
          .addFields({
            name: "صاحب الاقتراح",
            value: `${interaction.user}`
          })
          .setFooter({
            text: "NOVIX SUGGESTIONS"
          })
          .setTimestamp();

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("novix_suggest_yes")
            .setLabel("مؤيد 0")
            .setStyle(ButtonStyle.Success),

          new ButtonBuilder()
            .setCustomId("novix_suggest_no")
            .setLabel("غير مؤيد 0")
            .setStyle(ButtonStyle.Danger)
        );

        await channel.send({
          embeds: [embed],
          components: [row]
        });

        return interaction.reply({
          content: "تم إرسال اقتراحك.",
          ephemeral: true
        });
      }
    }

    // CREATE TICKET

    if (
      interaction.isStringSelectMenu() &&
      interaction.customId === "novix_ticket_create"
    ) {
      return createTicket(interaction, interaction.values[0]);
    }

    // TICKET BUTTONS

    if (
      interaction.isButton() &&
      interaction.customId.startsWith("novix_ticket_")
    ) {
      const channel = interaction.channel;

      if (
        !channel ||
        channel.type !== ChannelType.GuildText ||
        !channel.topic?.startsWith("novix-ticket:")
      ) {
        return interaction.reply({
          content: "هذا الزر يعمل داخل التكت فقط.",
          ephemeral: true
        });
      }

      const openerID = channel.topic.split(":")[1];

      const action = interaction.customId.replace(
        "novix_ticket_",
        ""
      );

      if (action === "claim") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "هذا الإجراء لفريق الدعم فقط.",
            ephemeral: true
          });
        }

        return interaction.reply({
          content: `🙋 تم استلام التذكرة بواسطة ${interaction.user}.`
        });
      }

      if (action === "close") {
        if (
          interaction.user.id !== openerID &&
          !isStaff(interaction.member)
        ) {
          return interaction.reply({
            content: "لا تملك صلاحية إغلاق هذه التذكرة.",
            ephemeral: true
          });
        }

        await channel.permissionOverwrites.edit(
          openerID,
          { SendMessages: false }
        );

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("novix_ticket_reopen")
            .setLabel("إعادة فتح")
            .setStyle(ButtonStyle.Success),

          new ButtonBuilder()
            .setCustomId("novix_ticket_delete")
            .setLabel("حذف")
            .setStyle(ButtonStyle.Danger)
        );

        return interaction.reply({
          content: "🔒 تم إغلاق التذكرة.",
          components: [row]
        });
      }

      if (action === "reopen") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "إعادة الفتح لفريق الدعم فقط.",
            ephemeral: true
          });
        }

        await channel.permissionOverwrites.edit(
          openerID,
          { SendMessages: true }
        );

        return interaction.reply({
          content: "🔓 تمت إعادة فتح التذكرة."
        });
      }

      if (action === "delete") {
        if (!isStaff(interaction.member)) {
          return interaction.reply({
            content: "حذف التذكرة لفريق الدعم فقط.",
            ephemeral: true
          });
        }

        await interaction.reply({
          content: "سيتم حذف التذكرة خلال 3 ثوانٍ."
        });

        sendLog(
          interaction.guild,
          `🗑️ حذف ${interaction.user.tag} التذكرة ${channel.name}.`
        );

        setTimeout(() => {
          channel.delete().catch(console.error);
        }, 3000);
      }

      return;
    }

    // SUGGESTION VOTES

    if (
      interaction.isButton() &&
      [
        "novix_suggest_yes",
        "novix_suggest_no"
      ].includes(interaction.customId)
    ) {
      const row = ActionRowBuilder.from(
        interaction.message.components[0]
      );

      const button = row.components.find(
        component =>
          component.customId === interaction.customId
      );

      const current = Number(
        (button.data.label.match(/\d+/) || ["0"])[0]
      );

      const label = interaction.customId.endsWith("yes")
        ? "مؤيد"
        : "غير مؤيد";

      button.setLabel(`${label} ${current + 1}`);

      await interaction.message.edit({
        components: [row]
      });

      return interaction.reply({
        content: "تم تسجيل تصويتك.",
        ephemeral: true
      });
    }

  } catch (error) {
    console.error("NOVIX ERROR:", error);

    if (interaction.isRepliable()) {
      const response = {
        content: "حدث خطأ. تحقق من صلاحيات البوت وإعداداته.",
        ephemeral: true
      };

      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(response).catch(() => {});
      } else {
        await interaction.reply(response).catch(() => {});
      }
    }
  }
});

// =====================================
// DISCORD OAUTH LOGIN
// =====================================

app.get("/auth/discord", (req, res) => {
  if (!CLIENT_SECRET) {
    return res.status(500).send("CLIENT_SECRET is missing");
  }

  const state = crypto.randomBytes(24).toString("hex");

  req.session.oauthState = state;

  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope: "identify guilds",
    state
  });

  res.redirect(
    "https://discord.com/oauth2/authorize?" + params.toString()
  );
});

// =====================================
// OAUTH CALLBACK
// =====================================

app.get("/auth/discord/callback", async (req, res) => {
  try {
    const { code, state } = req.query;

    if (!code || !state || state !== req.session.oauthState) {
      return res.status(400).send("Invalid OAuth state");
    }

    delete req.session.oauthState;

    const tokenResponse = await fetch(
      "https://discord.com/api/oauth2/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
          grant_type: "authorization_code",
          code,
          redirect_uri: REDIRECT_URI
        })
      }
    );

    const tokens = await tokenResponse.json();

    if (!tokenResponse.ok) {
      console.error("OAuth error:", tokens);
      return res.status(400).send("Discord login failed");
    }

    const headers = {
      Authorization: `Bearer ${tokens.access_token}`
    };

    const [userResponse, guildResponse] = await Promise.all([
      fetch("https://discord.com/api/users/@me", { headers }),
      fetch("https://discord.com/api/users/@me/guilds", { headers })
    ]);

    if (!userResponse.ok || !guildResponse.ok) {
      return res.status(400).send("Could not load Discord data");
    }

    const user = await userResponse.json();
    const guilds = await guildResponse.json();

    req.session.discordUser = user;

    req.session.guilds = guilds.filter(guild => {
      const permissions = BigInt(guild.permissions);

      return (
        (permissions & 0x8n) === 0x8n ||
        (permissions & 0x20n) === 0x20n
      );
    });

    res.redirect("/dashboard");

  } catch (error) {
    console.error("OAuth CALLBACK ERROR:", error);
    res.status(500).send("Internal server error");
  }
});

// =====================================
// MAIN PAGE
// =====================================

app.get("/", (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>NOVIX</title>
      <style>
        * { box-sizing: border-box; }

        body {
          margin: 0;
          background: #090909;
          color: white;
          font-family: Arial, sans-serif;
        }

        .hero {
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          padding: 25px;
        }

        .logo {
          font-size: 58px;
          font-weight: 900;
          color: #e32636;
          letter-spacing: 4px;
        }

        .subtitle {
          color: #aaa;
          margin: 15px 0 30px;
        }

        .button {
          display: inline-block;
          background: #d71920;
          color: white;
          text-decoration: none;
          padding: 15px 28px;
          border-radius: 10px;
          font-weight: bold;
          margin: 7px;
        }

        .button.secondary {
          background: #202020;
          border: 1px solid #444;
        }
      </style>
    </head>

    <body>
      <main class="hero">
        <div class="logo">NOVIX</div>

        <h1>لوحة تحكم NOVIX</h1>

        <p class="subtitle">
          نظام إدارة سيرفرات Discord
        </p>

        <a class="button" href="/auth/discord">
          تسجيل الدخول عبر Discord
        </a>

        <a class="button secondary"
          href="https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(CLIENT_ID)}&scope=bot%20applications.commands&permissions=8">
          إضافة البوت
        </a>
      </main>
    </body>
    </html>
  `);
});

// =====================================
// DASHBOARD
// =====================================

app.get("/dashboard", (req, res) => {
  if (!req.session.discordUser) {
    return res.redirect("/auth/discord");
  }

  const user = req.session.discordUser;
  const guilds = req.session.guilds || [];

  const cards = guilds.map(guild => {
    const botAdded = client.guilds.cache.has(guild.id);

    const inviteURL =
      "https://discord.com/oauth2/authorize?" +
      new URLSearchParams({
        client_id: CLIENT_ID,
        scope: "bot applications.commands",
        permissions: "8",
        guild_id: guild.id,
        disable_guild_select: "true"
      });

    return `
      <div class="card">
        <h3>${escapeHTML(guild.name)}</h3>

        <p>
          ${botAdded
            ? "🟢 NOVIX متصل بالسيرفر"
            : "⚪ البوت غير موجود"}
        </p>

        ${
          botAdded
            ? `<a href="/dashboard/${encodeURIComponent(guild.id)}">
                إدارة السيرفر
              </a>`
            : `<a href="${inviteURL}">
                إضافة NOVIX
              </a>`
        }
      </div>
    `;
  }).join("");

  res.send(`
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">

      <title>NOVIX Dashboard</title>

      <style>
        * { box-sizing: border-box; }

        body {
          margin: 0;
          background: #090909;
          color: white;
          font-family: Arial, sans-serif;
          padding: 20px;
        }

        .container {
          max-width: 1050px;
          margin: auto;
        }

        header {
          background: #141414;
          border: 1px solid #292929;
          border-radius: 15px;
          padding: 20px;
        }

        h1 {
          color: #e32636;
        }

        .grid {
          display: grid;
          grid-template-columns:
            repeat(auto-fit, minmax(230px, 1fr));
          gap: 18px;
          margin-top: 25px;
        }

        .card {
          background: #151515;
          border: 1px solid #292929;
          border-radius: 15px;
          padding: 22px;
        }

        .card a {
          display: block;
          background: #d71920;
          color: white;
          text-align: center;
          text-decoration: none;
          padding: 12px;
          border-radius: 9px;
          margin-top: 18px;
        }

        .logout {
          color: #ff7777;
          text-decoration: none;
        }

        .muted {
          color: #999;
        }
      </style>
    </head>

    <body>
      <div class="container">

        <header>
          <h1>NOVIX</h1>

          <p>
            أهلًا ${escapeHTML(user.username)}
          </p>

          <p class="muted">
            اختر السيرفر الذي تريد إدارته.
          </p>

          <a class="logout" href="/logout">
            تسجيل الخروج
          </a>
        </header>

        <h2>سيرفراتك</h2>

        <div class="grid">
          ${cards || "<p>لا توجد سيرفرات متاحة للإدارة.</p>"}
        </div>

      </div>
    </body>
    </html>
  `);
});

// =====================================
// SERVER SETTINGS PAGE
// =====================================

app.get("/dashboard/:guildId", (req, res) => {
  if (!req.session.discordUser) {
    return res.redirect("/auth/discord");
  }

  const guildID = req.params.guildId;

  const allowed = (req.session.guilds || []).some(
    guild => guild.id === guildID
  );

  if (!allowed) {
    return res.status(403).send("غير مصرح لك بإدارة هذا السيرفر.");
  }

  const guild = client.guilds.cache.get(guildID);

  if (!guild) {
    return res.send(`
      <body style="background:#090909;color:white;font-family:Arial;padding:30px">
        <h2>NOVIX</h2>
        <p>البوت غير موجود في هذا السيرفر.</p>
        <a style="color:#e32636" href="/dashboard">رجوع</a>
      </body>
    `);
  }

  res.send(`
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">

      <title>NOVIX Settings</title>

      <style>
        * { box-sizing: border-box; }

        body {
          background: #090909;
          color: white;
          font-family: Arial, sans-serif;
          padding: 20px;
        }

        .container {
          max-width: 850px;
          margin: auto;
        }

        .box {
          background: #151515;
          border: 1px solid #292929;
          border-radius: 14px;
          padding: 20px;
          margin: 15px 0;
        }

        h1, h2 {
          color: #e32636;
        }

        a {
          color: #ff7777;
        }

        .status {
          color: #65d68a;
        }
      </style>
    </head>

    <body>
      <div class="container">

        <h1>NOVIX</h1>

        <a href="/dashboard">← العودة للسيرفرات</a>

        <div class="box">
          <h2>${escapeHTML(guild.name)}</h2>
          <p class="status">● البوت متصل</p>
        </div>

        <div class="box">
          <h2>🎟️ نظام التكت</h2>
          <p>يمكنك إرسال لوحة التكت باستخدام الأمر:</p>
          <p>/ticket-panel</p>
        </div>

        <div class="box">
          <h2>👋 الترحيب</h2>
          <p>يتم تحديد قناة الترحيب من متغير WELCOME_CHANNEL_ID.</p>
        </div>

        <div class="box">
          <h2>🚪 المغادرة</h2>
          <p>يتم تحديد قناة المغادرة من متغير GOODBYE_CHANNEL_ID.</p>
        </div>

        <div class="box">
          <h2>🛡️ الحماية</h2>
          <p>يتم التحكم بفلتر الروابط من إعدادات Render.</p>
        </div>

        <div class="box">
          <h2>💡 الاقتراحات</h2>
          <p>استخدم الأمر /suggest داخل السيرفر.</p>
        </div>

      </div>
    </body>
    </html>
  `);
});

// =====================================
// LOGOUT
// =====================================

app.get("/logout", (req, res) => {
  req.session.destroy(() => {
    res.redirect("/");
  });
});

// =====================================
// HEALTH
// =====================================

app.get("/health", (req, res) => {
  res.json({
    status: "OK",
    bot: client.isReady() ? "ONLINE" : "STARTING",
    name: client.user?.tag || null
  });
});

// =====================================
// START SERVER
// =====================================

app.listen(PORT, "0.0.0.0", () => {
  console.log(`NOVIX SERVER RUNNING ON ${PORT}`);
});

// =====================================
// LOGIN BOT
// =====================================

client.login(TOKEN).catch(error => {
  console.error("LOGIN ERROR:", error);
  process.exit(1);
});
