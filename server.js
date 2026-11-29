require("dotenv").config();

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

const express = require("express");

const TOKEN = process.env.DISCORD_BOT_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;

if (!TOKEN || !CLIENT_ID) {
  console.error("Missing DISCORD_BOT_TOKEN or CLIENT_ID");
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

const STAFF_ROLE = process.env.STAFF_ROLE_ID || "";
const TICKET_CATEGORY = process.env.TICKET_CATEGORY_ID || "";
const LOG_CHANNEL = process.env.TICKET_LOG_CHANNEL_ID || "";
const SUGGESTION_CHANNEL = process.env.SUGGESTION_CHANNEL_ID || "";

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

function isStaff(member) {
  return member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(PermissionFlagsBits.ManageChannels) ||
    (STAFF_ROLE && member.roles.cache.has(STAFF_ROLE));
}

async function sendLog(guild, text) {
  if (!LOG_CHANNEL) return;

  const channel = guild.channels.cache.get(LOG_CHANNEL);

  if (channel && channel.isTextBased()) {
    channel.send(text).catch(console.error);
  }
}

// ===============================
// NOVIX TICKET PANEL
// ===============================

function ticketPanel() {
  const embed = new EmbedBuilder()
    .setColor(0xD71920)
    .setTitle("NOVIX | مركز التذاكر")
    .setDescription(
      "مرحبًا بك في نظام الدعم الفني.\n\n" +
      "اختر القسم المناسب من القائمة بالأسفل:\n\n" +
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

// ===============================
// CREATE TICKET
// ===============================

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
      "اكتب تفاصيل طلبك وسيقوم فريق الدعم بمساعدتك.\n" +
      "يرجى الانتظار حتى يرد عليك أحد أعضاء الإدارة."
    )
    .addFields({
      name: "صاحب التذكرة",
      value: `${interaction.user}`
    })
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

// ===============================
// BOT READY
// ===============================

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
    console.error(error);
  }
});

// ===============================
// WELCOME SYSTEM
// ===============================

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
    .setTitle("أهلًا بك في السيرفر ❤️")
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

// ===============================
// GOODBYE SYSTEM
// ===============================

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

// ===============================
// AUTOMOD
// ===============================

client.on(Events.MessageCreate, async message => {
  if (!message.guild || message.author.bot) return;

  if (process.env.AUTOMOD_ENABLED !== "true") return;

  if (isStaff(message.member)) return;

  const invite = /(discord\.gg\/|discord\.com\/invite\/)/i
    .test(message.content);

  const blockLinks = process.env.BLOCK_ALL_LINKS === "true" &&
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

// ===============================
// INTERACTIONS
// ===============================

client.on(Events.InteractionCreate, async interaction => {
  try {

    // SLASH COMMANDS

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
        const member = await interaction.guild.members
          .fetch(user.id);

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
      return createTicket(
        interaction,
        interaction.values[0]
      );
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

// ===============================
// WEB SERVER FOR RENDER
// ===============================

const app = express();

app.get("/", (req, res) => {
  res.send("NOVIX BOT IS RUNNING 🔴⚫");
});

app.get("/health", (req, res) => {
  res.json({
    status: "OK",
    bot: client.isReady() ? "ONLINE" : "STARTING",
    name: client.user?.tag || null
  });
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`NOVIX SERVER RUNNING ON ${PORT}`);
});

// ===============================
// LOGIN
// ===============================

client.login(TOKEN).catch(error => {
  console.error("LOGIN ERROR:", error);
  process.exit(1);
});
