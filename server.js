const {
  Client, GatewayIntentBits, Partials,
  EmbedBuilder, ActionRowBuilder, ButtonBuilder,
  ButtonStyle, StringSelectMenuBuilder,
  SlashCommandBuilder, REST, Routes,
  ChannelType, PermissionFlagsBits
} = require("discord.js");

const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, "database.json");

let db = {};
try {
  db = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
} catch {
  db = {};
}

function saveDB() {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function settings(id) {
  if (!db[id]) {
    db[id] = {
      welcome: {
        enabled: false,
        channel: null,
        message: "Welcome {user} to {server}!",
        title: "WELCOME",
        color: "#e50925",
        image: null,
        mention: true
      },
      goodbye: {
        enabled: false,
        channel: null,
        message: "Goodbye {user}!",
        title: "GOODBYE",
        color: "#e50925",
        image: null,
        mention: true
      },
      autorole: null,
      reactionRoles: {},
      tickets: {
        category: null,
        support: null,
        logs: null
      },
      suggestions: null,
      logs: null
    };
    saveDB();
  }
  return db[id];
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions
  ],
  partials: [
    Partials.Channel,
    Partials.Message,
    Partials.Reaction,
    Partials.User
  ]
});

// WEBSITE

app.get("/", (req, res) => {
  res.send(`
  <!DOCTYPE html>
  <html lang="ar">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>NOVIX</title>
    <style>
      *{box-sizing:border-box}
      body{
        margin:0;background:#090909;color:white;
        font-family:Arial;text-align:center;
        padding:90px 15px
      }
      .box{
        max-width:600px;margin:auto;padding:40px 20px;
        background:#151515;border:1px solid #333;
        border-radius:20px
      }
      h1{font-size:60px;color:#e50925;margin:10px}
      p{color:#aaa}
      a{
        display:inline-block;background:#e50925;
        color:white;text-decoration:none;
        padding:13px 25px;border-radius:10px
      }
    </style>
  </head>
  <body>
    <div class="box">
      <h1>NOVIX</h1>
      <p>Advanced Discord Management System</p>
      <p>بوت NOVIX يعمل بنجاح</p>
      <a href="/health">System Status</a>
    </div>
  </body>
  </html>
  `);
});

app.get("/health", (req, res) => {
  res.json({
    website: "online",
    bot: client.isReady() ? "online" : "offline"
  });
});

app.listen(PORT, () => console.log("NOVIX Website Online"));

// MESSAGE FORMAT

function format(text, member) {
  return String(text || "")
    .replaceAll("{user}", `<@${member.id}>`)
    .replaceAll("{username}", member.user.username)
    .replaceAll("{server}", member.guild.name)
    .replaceAll("{count}", String(member.guild.memberCount))
    .replaceAll("{userid}", member.id)
    .replaceAll("{tag}", member.user.tag);
}

function memberEmbed(member, type, config) {
  const welcome = type === "welcome";

  const embed = new EmbedBuilder()
    .setColor(config.color || "#e50925")
    .setTitle(config.title || (welcome ? "WELCOME" : "GOODBYE"))
    .setDescription(format(config.message, member))
    .setThumbnail(member.user.displayAvatarURL({ size: 1024 }))
    .addFields(
      {
        name: "Member",
        value: member.user.username,
        inline: true
      },
      {
        name: "Server Members",
        value: String(member.guild.memberCount),
        inline: true
      }
    )
    .setFooter({ text: member.guild.name })
    .setTimestamp();

  if (config.image) embed.setImage(config.image);
  return embed;
}

// WELCOME

client.on("guildMemberAdd", async member => {
  const s = settings(member.guild.id);

  if (s.welcome.enabled && s.welcome.channel) {
    const channel = member.guild.channels.cache.get(s.welcome.channel);

    if (channel) {
      await channel.send({
        content: s.welcome.mention ? `<@${member.id}>` : null,
        embeds: [memberEmbed(member, "welcome", s.welcome)]
      }).catch(console.error);
    }
  }

  if (s.autorole) {
    await member.roles.add(s.autorole).catch(console.error);
  }
});

// GOODBYE

client.on("guildMemberRemove", async member => {
  const s = settings(member.guild.id);

  if (!s.goodbye.enabled || !s.goodbye.channel) return;

  const channel = member.guild.channels.cache.get(s.goodbye.channel);
  if (!channel) return;

  await channel.send({
    content: s.goodbye.mention ? `<@${member.id}>` : null,
    embeds: [memberEmbed(member, "goodbye", s.goodbye)]
  }).catch(console.error);
});

// COMMANDS

const commands = [
  new SlashCommandBuilder()
    .setName("set-welcome")
    .setDescription("تحديد روم الترحيب")
    .addChannelOption(o =>
      o.setName("channel").setDescription("الروم")
        .addChannelTypes(ChannelType.GuildText).setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("set-goodbye")
    .setDescription("تحديد روم المغادرة")
    .addChannelOption(o =>
      o.setName("channel").setDescription("الروم")
        .addChannelTypes(ChannelType.GuildText).setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("set-autorole")
    .setDescription("تحديد الرتبة التلقائية")
    .addRoleOption(o =>
      o.setName("role").setDescription("الرتبة").setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("ticket-panel")
    .setDescription("إرسال لوحة التكت"),

  new SlashCommandBuilder()
    .setName("set-ticket")
    .setDescription("إعداد التكت")
    .addChannelOption(o =>
      o.setName("category").setDescription("الكاتيجوري")
        .addChannelTypes(ChannelType.GuildCategory).setRequired(true)
    )
    .addRoleOption(o =>
      o.setName("support").setDescription("رتبة الدعم").setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("set-ticket-logs")
    .setDescription("تحديد سجلات التكت")
    .addChannelOption(o =>
      o.setName("channel").setDescription("الروم")
        .addChannelTypes(ChannelType.GuildText).setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("reaction-role")
    .setDescription("إنشاء لوحة رتب تفاعلية")
    .addRoleOption(o =>
      o.setName("role").setDescription("الرتبة").setRequired(true)
    )
    .addStringOption(o =>
      o.setName("emoji").setDescription("الإيموجي").setRequired(true)
    )
    .addStringOption(o =>
      o.setName("label").setDescription("اسم الزر").setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("set-suggestions")
    .setDescription("تحديد روم الاقتراحات")
    .addChannelOption(o =>
      o.setName("channel").setDescription("الروم")
        .addChannelTypes(ChannelType.GuildText).setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("suggest")
    .setDescription("إرسال اقتراح")
    .addStringOption(o =>
      o.setName("text").setDescription("الاقتراح").setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("clear")
    .setDescription("حذف رسائل")
    .addIntegerOption(o =>
      o.setName("amount").setDescription("العدد")
        .setMinValue(1).setMaxValue(100).setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  new SlashCommandBuilder()
    .setName("kick")
    .setDescription("طرد عضو")
    .addUserOption(o =>
      o.setName("user").setDescription("العضو").setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers),

  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("حظر عضو")
    .addUserOption(o =>
      o.setName("user").setDescription("العضو").setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
].map(c => c.toJSON());

// READY

client.once("ready", async () => {
  console.log(`NOVIX ONLINE: ${client.user.tag}`);

  try {
    const rest = new REST({ version: "10" })
      .setToken(process.env.DISCORD_BOT_TOKEN);

    await rest.put(
      Routes.applicationCommands(process.env.CLIENT_ID),
      { body: commands }
    );

    console.log("NOVIX COMMANDS REGISTERED");
  } catch (error) {
    console.error(error);
  }
});

// INTERACTIONS

client.on("interactionCreate", async interaction => {
  if (!interaction.guild) return;

  const s = settings(interaction.guild.id);

  if (interaction.isChatInputCommand()) {
    const name = interaction.commandName;

    if (name === "set-welcome") {
      s.welcome.channel = interaction.options.getChannel("channel").id;
      s.welcome.enabled = true;
      saveDB();
      return interaction.reply({ content: "تم إعداد الترحيب.", ephemeral: true });
    }

    if (name === "set-goodbye") {
      s.goodbye.channel = interaction.options.getChannel("channel").id;
      s.goodbye.enabled = true;
      saveDB();
      return interaction.reply({ content: "تم إعداد المغادرة.", ephemeral: true });
    }

    if (name === "set-autorole") {
      s.autorole = interaction.options.getRole("role").id;
      saveDB();
      return interaction.reply({ content: "تم إعداد الرتبة التلقائية.", ephemeral: true });
    }

    if (name === "set-ticket") {
      s.tickets.category = interaction.options.getChannel("category").id;
      s.tickets.support = interaction.options.getRole("support").id;
      saveDB();
      return interaction.reply({ content: "تم إعداد التكت.", ephemeral: true });
    }

    if (name === "set-ticket-logs") {
      s.tickets.logs = interaction.options.getChannel("channel").id;
      saveDB();
      return interaction.reply({ content: "تم إعداد سجلات التكت.", ephemeral: true });
    }

    if (name === "set-suggestions") {
      s.suggestions = interaction.options.getChannel("channel").id;
      saveDB();
      return interaction.reply({ content: "تم إعداد الاقتراحات.", ephemeral: true });
    }

    if (name === "ticket-panel") {
      if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({ content: "ليس لديك صلاحية.", ephemeral: true });
      }

      const menu = new StringSelectMenuBuilder()
        .setCustomId("novix_ticket")
        .setPlaceholder("اختر نوع التكت")
        .addOptions(
          { label: "الدعم الفني", value: "support", emoji: "🛠️" },
          { label: "الشكاوى", value: "complaint", emoji: "📩" },
          { label: "الاستفسارات", value: "inquiry", emoji: "❓" },
          { label: "التقديم", value: "application", emoji: "📝" }
        );

      const embed = new EmbedBuilder()
        .setColor("#e50925")
        .setTitle("NOVIX SUPPORT")
        .setDescription("اختر نوع التذكرة من القائمة.");

      return interaction.reply({
        embeds: [embed],
        components: [new ActionRowBuilder().addComponents(menu)]
      });
    }

    if (name === "reaction-role") {
      const role = interaction.options.getRole("role");
      const emoji = interaction.options.getString("emoji");
      const label = interaction.options.getString("label");

      const id = `rr_${Date.now()}`;

      s.reactionRoles[id] = role.id;
      saveDB();

      const button = new ButtonBuilder()
        .setCustomId(id)
        .setLabel(label)
        .setStyle(ButtonStyle.Secondary);

      if (/^\d{17,20}$/.test(emoji)) {
        button.setEmoji({ id: emoji });
      } else {
        button.setEmoji(emoji);
      }

      const embed = new EmbedBuilder()
        .setColor("#e50925")
        .setTitle("NOVIX ROLES")
        .setDescription("اضغط الزر للحصول على الرتبة أو إزالتها.");

      return interaction.reply({
        embeds: [embed],
        components: [
          new ActionRowBuilder().addComponents(button)
        ]
      });
    }

    if (name === "suggest") {
      if (!s.suggestions) {
        return interaction.reply({ content: "لم يتم إعداد روم الاقتراحات.", ephemeral: true });
      }

      const channel = interaction.guild.channels.cache.get(s.suggestions);
      if (!channel) return interaction.reply({ content: "الروم غير موجود.", ephemeral: true });

      const embed = new EmbedBuilder()
        .setColor("#e50925")
        .setTitle("NEW SUGGESTION")
        .setDescription(interaction.options.getString("text"))
        .setFooter({ text: `By ${interaction.user.username}` })
        .setTimestamp();

      await channel.send({
        embeds: [embed],
        components: [
          new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId("vote_yes").setLabel("👍").setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId("vote_no").setLabel("👎").setStyle(ButtonStyle.Danger)
          )
        ]
      });

      return interaction.reply({ content: "تم إرسال اقتراحك.", ephemeral: true });
    }

    if (name === "clear") {
      await interaction.deferReply({ ephemeral: true });
      const amount = interaction.options.getInteger("amount");
      await interaction.channel.bulkDelete(amount, true);
      return interaction.editReply(`تم حذف ${amount} رسالة.`);
    }

    if (name === "kick" || name === "ban") {
      const user = interaction.options.getUser("user");
      const member = await interaction.guild.members.fetch(user.id).catch(() => null);

      if (!member) {
        return interaction.reply({ content: "العضو غير موجود.", ephemeral: true });
      }

      if (member.id === interaction.user.id ||
          member.id === interaction.guild.ownerId ||
          !member.manageable) {
        return interaction.reply({ content: "لا يمكن تنفيذ الإجراء على هذا العضو.", ephemeral: true });
      }

      if (name === "kick") await member.kick();
      else await member.ban();

      return interaction.reply({
        content: name === "kick" ? "تم طرد العضو." : "تم حظر العضو.",
        ephemeral: true
      });
    }
  }

  // TICKET MENU

  if (interaction.isStringSelectMenu() && interaction.customId === "novix_ticket") {
    if (!s.tickets.category) {
      return interaction.reply({ content: "إعداد التكت غير مكتمل.", ephemeral: true });
    }

    const old = interaction.guild.channels.cache.find(
      c => c.topic === `NOVIX:${interaction.user.id}`
    );

    if (old) return interaction.reply({ content: `لديك تكت مفتوح: ${old}`, ephemeral: true });

    const type = interaction.values[0];

    const overwrites = [
      { id: interaction.guild.id, deny: [PermissionFlagsBits.ViewChannel] },
      {
        id: interaction.user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory
        ]
      }
    ];

    if (s.tickets.support) {
      overwrites.push({
        id: s.tickets.support,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory
        ]
      });
    }

    const channel = await interaction.guild.channels.create({
      name: `ticket-${interaction.user.username.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 15) || "member"}`,
      type: ChannelType.GuildText,
      parent: s.tickets.category,
      topic: `NOVIX:${interaction.user.id}`,
      permissionOverwrites: overwrites
    });

    const embed = new EmbedBuilder()
      .setColor("#e50925")
      .setTitle("NOVIX TICKET")
      .setDescription(`مرحباً ${interaction.user}\nنوع التكت: **${type}**\nاشرح طلبك هنا.`);

    const buttons = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("ticket_claim").setLabel("استلام").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId("ticket_close").setLabel("إغلاق").setStyle(ButtonStyle.Danger)
    );

    await channel.send({
      content: s.tickets.support
        ? `<@&${s.tickets.support}> ${interaction.user}`
        : `${interaction.user}`,
      embeds: [embed],
      components: [buttons]
    });

    return interaction.reply({ content: `تم فتح التكت: ${channel}`, ephemeral: true });
  }

  // BUTTONS

  if (interaction.isButton()) {
    if (s.reactionRoles[interaction.customId]) {
      const roleId = s.reactionRoles[interaction.customId];
      const member = interaction.member;

      if (member.roles.cache.has(roleId)) {
        await member.roles.remove(roleId);
        return interaction.reply({ content: "تمت إزالة الرتبة.", ephemeral: true });
      }

      await member.roles.add(roleId);
      return interaction.reply({ content: "تم إعطاؤك الرتبة.", ephemeral: true });
    }

    if (interaction.customId === "ticket_claim") {
      if (
        s.tickets.support &&
        !interaction.member.roles.cache.has(s.tickets.support) &&
        !interaction.memberPermissions.has(PermissionFlagsBits.ManageChannels)
      ) {
        return interaction.reply({ content: "هذه العملية لفريق الدعم.", ephemeral: true });
      }

      return interaction.reply({ content: `تم استلام التكت بواسطة ${interaction.user}.` });
    }

    if (interaction.customId === "ticket_close") {
      const ownerId = interaction.channel.topic?.replace("NOVIX:", "");

      if (
        interaction.user.id !== ownerId &&
        !interaction.memberPermissions.has(PermissionFlagsBits.ManageChannels)
      ) {
        return interaction.reply({ content: "ليس لديك صلاحية إغلاق هذا التكت.", ephemeral: true });
      }

      await interaction.channel.permissionOverwrites.edit(ownerId, {
        SendMessages: false
      }).catch(() => {});

      return interaction.reply({ content: "تم إغلاق التكت." });
    }

    if (interaction.customId === "vote_yes" || interaction.customId === "vote_no") {
      return interaction.reply({ content: "تم تسجيل تفاعلك.", ephemeral: true });
    }
  }
});

// ERROR HANDLING

client.on("error", console.error);
process.on("unhandledRejection", console.error);

if (!process.env.DISCORD_BOT_TOKEN || !process.env.CLIENT_ID) {
  console.error("Missing DISCORD_BOT_TOKEN or CLIENT_ID");
} else {
  client.login(process.env.DISCORD_BOT_TOKEN);
        }
