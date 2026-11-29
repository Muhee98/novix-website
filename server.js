const express = require('express');
const session = require('express-session');
const passport = require('passport');
const DiscordStrategy = require('passport-discord').Strategy;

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
} = require('discord.js');

const {
  initDatabase,
  getSettings,
  saveSettings
} = require('./database');

const app = express();

app.set('trust proxy', 1);
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: 'auto',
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
  scope: ['identify', 'guilds']
}, (accessToken, refreshToken, profile, done) => {
  done(null, profile);
}));

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers
  ]
});

const memory = new Map();

const esc = (v = '') => String(v).replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c]));

const defaultSettings = () => ({
  ticketChannel: '',
  supportRole: '',
  welcomeChannel: '',
  welcomeMessage: 'أهلًا {user} في {server}! أنت العضو رقم {count} 🎉',
  goodbyeChannel: '',
  goodbyeMessage: 'غادر {user} السيرفر. نتمنا لك التوفيق.',
  autoRole: '',
  autoMessageChannel: '',
  autoMessageText: '',
  autoMessageMinutes: 60,
  embedChannel: '',
  embedTitle: '',
  embedDescription: '',
  protectionEnabled: false
});

async function settingsFor(guildId) {
  if (!memory.has(guildId)) {
    memory.set(guildId, {
      ...defaultSettings(),
      ...(await getSettings(guildId))
    });
  }

  return memory.get(guildId);
}

async function updateSettings(guildId, patch) {
  const current = await settingsFor(guildId);
  const next = { ...current, ...patch };

  memory.set(guildId, next);
  await saveSettings(guildId, next);

  return next;
}

function render(title, body, user) {
  const who = user
    ? `<span class="muted">${esc(user.username)}</span>
       <a class="btn" href="/logout">خروج / Logout</a>`
    : '';

  return `<!doctype html>
<html lang="ar">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} | NOVIX</title>

<style>
*{box-sizing:border-box}
body{margin:0;background:#090909;color:#f5f5f5;font-family:Arial,sans-serif}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 20px;background:#121212;border-bottom:1px solid #292929;position:sticky;top:0}
.logo{font-size:25px;font-weight:800;letter-spacing:3px;color:#ff3838}
.right{display:flex;align-items:center;gap:14px}
main{max-width:1100px;margin:auto;padding:22px}
.card{background:#151515;border:1px solid #2b2b2b;border-radius:14px;padding:18px;margin:14px 0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px}
.btn,button{display:inline-block;background:#d92323;color:white;text-decoration:none;border:0;border-radius:8px;padding:11px 15px;cursor:pointer;font-size:14px}
.btn.secondary{background:#333}
input,textarea,select{width:100%;padding:12px;margin:8px 0 14px;background:#090909;color:white;border:1px solid #393939;border-radius:8px}
textarea{min-height:90px}
label{display:block;color:#ddd;font-size:14px}
.muted{color:#aaa}
.menu{position:fixed;inset:0 auto 0 0;width:280px;max-width:85vw;background:#111;border-right:1px solid #333;padding:20px;transform:translateX(-105%);transition:.2s;z-index:9}
.menu.open{transform:translateX(0)}
.menu a{display:block;padding:12px;color:white;text-decoration:none;border-bottom:1px solid #292929}
.shade{display:none;position:fixed;inset:0;background:#0009;z-index:8}
.shade.open{display:block}
.hamb{background:#292929;font-size:20px;padding:8px 12px}
.ok{color:#76e39a}
.warn{color:#ffc46b}
</style>
</head>

<body>
<header>
<div class="right">
<button class="hamb" onclick="toggleMenu()">☰</button>
<div class="logo">NOVIX</div>
</div>
<div class="right">${who}</div>
</header>

<div id="shade" class="shade" onclick="toggleMenu()"></div>

<nav id="menu" class="menu">
<div class="logo">NOVIX</div>
<a href="/dashboard">لوحة التحكم / Dashboard</a>
<a href="/dashboard">السيرفرات / Servers</a>
<a href="/health">حالة الموقع / Status</a>
<a href="/logout">تسجيل الخروج / Logout</a>
</nav>

${body}

<footer style="text-align:center;color:#777;padding:25px">
NOVIX © 2026
</footer>

<script>
function toggleMenu(){
document.getElementById('menu').classList.toggle('open');
document.getElementById('shade').classList.toggle('open');
}
</script>
</body>
</html>`;
}

function loginRequired(req, res, next) {
  if (!req.isAuthenticated()) {
    return res.redirect('/');
  }

  next();
}

function guildAccess(req, res, next) {
  const g = (req.user.guilds || []).find(
    x => x.id === req.params.id
  );

  if (!g) {
    return res.status(403).send('لا تملك صلاحية الوصول لهذا السيرفر.');
  }

  try {
    if ((BigInt(g.permissions) & 0x20n) === 0n) {
      return res.status(403).send('تحتاج صلاحية Manage Server.');
    }
  } catch {
    return res.status(403).send('تعذر التحقق من الصلاحيات.');
  }

  const live = client.guilds.cache.get(g.id);

  if (!live) {
    return res.status(404).send('البوت غير موجود في هذا السيرفر. أضفه أولًا.');
  }

  req.guild = live;
  next();
}

function msgTemplate(text, member) {
  return String(text || '')
    .replaceAll('{user}', `<@${member.id}>`)
    .replaceAll('{server}', member.guild.name)
    .replaceAll('{count}', String(member.guild.memberCount));
}

app.get('/', (req, res) => {
  if (req.isAuthenticated()) {
    return res.redirect('/dashboard');
  }

  res.send(render('الرئيسية', `
    <main>
      <section class="card" style="text-align:center;padding:45px 18px">
        <div class="logo" style="font-size:52px">NOVIX</div>
        <h1>تحكم كامل بسيرفرك</h1>
        <p class="muted">لوحة إدارة عربية وإنجليزية لسيرفرات Discord</p>
        <a class="btn" href="/auth/discord">تسجيل الدخول عبر Discord</a>
      </section>
    </main>
  `));
});

app.get('/auth/discord', passport.authenticate('discord'));

app.get(
  '/auth/discord/callback',
  passport.authenticate('discord', { failureRedirect: '/' }),
  (req, res) => res.redirect('/dashboard')
);

app.get('/dashboard', loginRequired, (req, res) => {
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
      <a class="btn" href="/dashboard/${g.id}">إدارة السيرفر / Manage</a>
    </section>
  `).join('');

  res.send(render('لوحة التحكم', `
    <main>
      <section class="card">
        <h1>أهلًا ${esc(req.user.username)} 👋</h1>
        <p class="muted">اختر سيرفرًا لإدارة NOVIX.</p>
        <p>عدد السيرفرات المتاحة: ${guilds.length}</p>
      </section>
      <div class="grid">
        ${cards || '<p>لم نجد سيرفرات لديك فيها صلاحية Manage Server.</p>'}
      </div>
    </main>
  `, req.user));
});

app.get('/dashboard/:id', loginRequired, guildAccess, async (req, res) => {
  const g = req.guild;
  const s = await settingsFor(g.id);

  const channelOptions = [...g.channels.cache.values()]
    .filter(c => c.type === ChannelType.GuildText)
    .map(c => `<option value="${c.id}">${esc(c.name)}</option>`)
    .join('');

  const roleOptions = [...g.roles.cache.values()]
    .filter(r => !r.managed && r.id !== g.id)
    .map(r => `<option value="${r.id}">${esc(r.name)}</option>`)
    .join('');

  const form = (action, inner) =>
    `<form method="post" action="${action}">${inner}<button type="submit">حفظ الإعدادات</button></form>`;

  const body = `
  <main>
    <section class="card">
      <h1>${esc(g.name)}</h1>
      <p class="muted">عدد الأعضاء: ${g.memberCount ?? 'غير متاح'}</p>
    </section>

    <div class="grid">

      <section class="card">
        <h2>🎟️ التكت</h2>
        ${form(`/settings/${g.id}`, `
          <label>روم لوحة التكت</label>
          <select name="ticketChannel">
            <option value="">اختر رومًا</option>${channelOptions}
          </select>
          <label>رتبة الدعم (اختياري)</label>
          <select name="supportRole">
            <option value="">بدون رتبة</option>${roleOptions}
          </select>
        `)}
        <form method="post" action="/tickets/${g.id}">
          <button type="submit">نشر لوحة التكت</button>
        </form>
      </section>

      <section class="card">
        <h2>👋 الترحيب</h2>
        ${form(`/settings/${g.id}`, `
          <label>روم الترحيب</label>
          <select name="welcomeChannel">
            <option value="">تعطيل</option>${channelOptions}
          </select>
          <label>رسالة الترحيب</label>
          <textarea name="welcomeMessage">${esc(s.welcomeMessage)}</textarea>
          <p class="muted">المتغيرات: {user} و {server} و {count}</p>
        `)}
      </section>

      <section class="card">
        <h2>🚪 المغادرة</h2>
        ${form(`/settings/${g.id}`, `
          <label>روم المغادرة</label>
          <select name="goodbyeChannel">
            <option value="">تعطيل</option>${channelOptions}
          </select>
          <label>رسالة المغادرة</label>
          <textarea name="goodbyeMessage">${esc(s.goodbyeMessage)}</textarea>
          <p class="muted">المتغيرات: {user} و {server} و {count}</p>
        `)}
      </section>

      <section class="card">
        <h2>🎖️ الرتب التلقائية</h2>
        ${form(`/settings/${g.id}`, `
          <label>الرتبة عند دخول العضو</label>
          <select name="autoRole">
            <option value="">تعطيل</option>${roleOptions}
          </select>
        `)}
      </section>

      <section class="card">
        <h2>💬 الرسائل التلقائية</h2>
        ${form(`/settings/${g.id}`, `
          <label>الروم</label>
          <select name="autoMessageChannel">
            <option value="">تعطيل</option>${channelOptions}
          </select>
          <label>نص الرسالة</label>
          <textarea name="autoMessageText">${esc(s.autoMessageText)}</textarea>
          <label>الفاصل بالدقائق (15 إلى 10080)</label>
          <input type="number" min="15" max="10080"
            name="autoMessageMinutes"
            value="${Number(s.autoMessageMinutes) || 60}">
        `)}
      </section>

      <section class="card">
        <h2>📢 إنشاء Embed</h2>
        ${form(`/embed/${g.id}`, `
          <label>الروم</label>
          <select name="embedChannel">
            <option value="">اختر رومًا</option>${channelOptions}
          </select>
          <label>العنوان</label>
          <input name="embedTitle" maxlength="256" required>
          <label>الوصف</label>
          <textarea name="embedDescription" maxlength="4000" required></textarea>
        `)}
      </section>

      <section class="card">
        <h2>🛡️ الحماية</h2>
        <p class="warn">خيارات الحماية المتقدمة تحتاج إعداد قواعد إضافية.</p>
        ${form(`/settings/${g.id}`, `
          <label>
            <input style="width:auto" type="checkbox"
              name="protectionEnabled" value="true"
              ${s.protectionEnabled ? 'checked' : ''}>
            تفعيل الحماية الأساسية (قيد التجهيز)
          </label>
        `)}
      </section>

    </div>

    <a class="btn secondary" href="/dashboard">العودة للسيرفرات</a>
  </main>`;

  res.send(render('إعدادات السيرفر', body, req.user));
});

app.post('/settings/:id', loginRequired, guildAccess, async (req, res) => {
  const g = req.guild;
  const b = req.body;
  const patch = {};

  const fields = [
    'ticketChannel',
    'supportRole',
    'welcomeChannel',
    'welcomeMessage',
    'goodbyeChannel',
    'goodbyeMessage',
    'autoRole',
    'autoMessageChannel',
    'autoMessageText'
  ];

  for (const k of fields) {
    if (Object.prototype.hasOwnProperty.call(b, k)) {
      patch[k] = String(b[k]).slice(0, 4000);
    }
  }

  if (Object.prototype.hasOwnProperty.call(b, 'autoMessageMinutes')) {
    patch.autoMessageMinutes = Math.max(
      15,
      Math.min(10080, Number(b.autoMessageMinutes) || 60)
    );
  }

  if (Object.prototype.hasOwnProperty.call(b, 'protectionEnabled')) {
    patch.protectionEnabled = b.protectionEnabled === 'true';
  }

  await updateSettings(g.id, patch);
  res.redirect(`/dashboard/${g.id}`);
});

app.post('/embed/:id', loginRequired, guildAccess, async (req, res) => {
  const g = req.guild;
  const ch = g.channels.cache.get(req.body.embedChannel);

  if (!ch || !ch.isTextBased()) {
    return res.status(400).send('روم غير صالح.');
  }

  const title = String(req.body.embedTitle || '').slice(0, 256);
  const description = String(req.body.embedDescription || '').slice(0, 4000);

  await ch.send({
    embeds: [
      new EmbedBuilder()
        .setColor(0xd92323)
        .setTitle(title)
        .setDescription(description)
    ]
  });

  res.redirect(`/dashboard/${g.id}`);
});

app.post('/tickets/:id', loginRequired, guildAccess, async (req, res) => {
  const g = req.guild;
  const s = await settingsFor(g.id);
  const ch = g.channels.cache.get(s.ticketChannel);

  if (!ch || !ch.isTextBased()) {
    return res.status(400).send('حدد روم لوحة التكت أولًا من إعدادات NOVIX.');
  }

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('novix_ticket_open')
      .setLabel('فتح تذكرة / Open Ticket')
      .setEmoji('🎟️')
      .setStyle(ButtonStyle.Danger)
  );

  await ch.send({
    content: '**NOVIX SUPPORT**\nاضغط الزر لفتح تذكرة دعم.',
    components: [row]
  });

  res.redirect(`/dashboard/${g.id}`);
});

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isButton() || !interaction.guild) return;

  try {
    if (interaction.customId === 'novix_ticket_open') {
      const existing = interaction.guild.channels.cache.find(
        c => c.name === `ticket-${interaction.user.id}`
      );

      if (existing) {
        return interaction.reply({
          content: `لديك تذكرة مفتوحة: ${existing}`,
          ephemeral: true
        });
      }

      const s = await settingsFor(interaction.guild.id);

      const overwrites = [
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
      ];

      if (s.supportRole && interaction.guild.roles.cache.has(s.supportRole)) {
        overwrites.push({
          id: s.supportRole,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory
          ]
        });
      }

      const ch = await interaction.guild.channels.create({
        name: `ticket-${interaction.user.id}`,
        topic: `NOVIX ticket owner:${interaction.user.id}`,
        type: ChannelType.GuildText,
        permissionOverwrites: overwrites
      });

      const close = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('novix_ticket_close')
          .setLabel('إغلاق التكت / Close')
          .setStyle(ButtonStyle.Danger)
      );

      await ch.send({
        content: `أهلًا ${interaction.user}، ${
          s.supportRole ? `<@&${s.supportRole}>` : ''
        }\nاكتب تفاصيل طلبك هنا.`,
        allowedMentions: {
          users: [interaction.user.id],
          roles: s.supportRole ? [s.supportRole] : []
        },
        components: [close]
      });

      await interaction.reply({
        content: `تم فتح تذكرتك: ${ch}`,
        ephemeral: true
      });

    } else if (interaction.customId === 'novix_ticket_close') {
      const member = interaction.member;

      const allowed =
        member.permissions?.has(PermissionFlagsBits.ManageChannels) ||
        interaction.channel.topic === `NOVIX ticket owner:${interaction.user.id}`;

      if (!allowed) {
        return interaction.reply({
          content: 'ليس لديك صلاحية إغلاق هذه التذكرة.',
          ephemeral: true
        });
      }

      await interaction.reply({
        content: 'سيتم إغلاق التذكرة بعد 3 ثوانٍ.'
      });

      setTimeout(
        () => interaction.channel.delete().catch(() => {}),
        3000
      );
    }
  } catch (err) {
    console.error('Interaction error:', err);

    if (!interaction.replied && !interaction.deferred) {
      await interaction.reply({
        content: 'حدث خطأ. تحقق من صلاحيات البوت.',
        ephemeral: true
      }).catch(() => {});
    }
  }
});

client.on(Events.GuildMemberAdd, async member => {
  try {
    const s = await settingsFor(member.guild.id);

    if (s.autoRole) {
      const role = member.guild.roles.cache.get(s.autoRole);

      if (
        role &&
        role.position < member.guild.members.me.roles.highest.position
      ) {
        await member.roles.add(role).catch(() => {});
      }
    }

    if (s.welcomeChannel) {
      const ch = member.guild.channels.cache.get(s.welcomeChannel);

      if (ch?.isTextBased()) {
        await ch.send({
          content: msgTemplate(s.welcomeMessage, member),
          allowedMentions: { users: [member.id] }
        });
      }
    }
  } catch (e) {
    console.error('Join event error:', e.message);
  }
});

client.on(Events.GuildMemberRemove, async member => {
  try {
    const s = await settingsFor(member.guild.id);
    const ch = s.goodbyeChannel &&
      member.guild.channels.cache.get(s.goodbyeChannel);

    if (ch?.isTextBased()) {
      await ch.send({
        content: msgTemplate(s.goodbyeMessage, member),
        allowedMentions: { parse: [] }
      });
    }
  } catch (e) {
    console.error('Leave event error:', e.message);
  }
});

setInterval(async () => {
  if (!client.isReady()) return;

  for (const guild of client.guilds.cache.values()) {
    try {
      const s = await settingsFor(guild.id);

      if (!s.autoMessageChannel || !s.autoMessageText) continue;

      const channel = guild.channels.cache.get(s.autoMessageChannel);

      if (!channel?.isTextBased()) continue;

      const key = `auto:${guild.id}`;
      const now = Date.now();
      const interval =
        Math.max(15, Number(s.autoMessageMinutes) || 60) * 60000;

      if (now - (memory.get(key) || 0) >= interval) {
        await channel.send({ content: s.autoMessageText });
        memory.set(key, now);
      }
    } catch (e) {
      console.error('Auto message error:', e.message);
    }
  }
}, 60000);

app.get('/logout', (req, res) => {
  req.logout(err => {
    if (err) return res.status(500).send('Logout failed');
    req.session.destroy(() => res.redirect('/'));
  });
});

app.get('/health', (req, res) => {
  res.send('NOVIX is running');
});

async function start() {
  if (
    !process.env.SESSION_SECRET ||
    !process.env.DISCORD_CLIENT_ID ||
    !process.env.DISCORD_CLIENT_SECRET ||
    !process.env.CALLBACK_URL
  ) {
    throw new Error('Missing required OAuth/session environment variables.');
  }

  await initDatabase();

  app.listen(process.env.PORT || 3000, () => {
    console.log('NOVIX Dashboard is running');
  });
  if (process.env.DISCORD_BOT_TOKEN) {
    await client.login(process.env.DISCORD_BOT_TOKEN);
  } else {
    console.warn('DISCORD_BOT_TOKEN is not set');
  }
}

start().catch(err => {
  console.error('NOVIX startup failed:', err);
  process.exit(1);
});
