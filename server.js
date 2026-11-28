const express = require("express");
const session = require("express-session");
const passport = require("passport");
const DiscordStrategy = require("passport-discord").Strategy;

const app = express();
app.set("trust proxy", 1);

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: true,
    sameSite: "lax",
    httpOnly: true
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
  done(null, {
    id: profile.id,
    username: profile.username,
    avatar: profile.avatar,
    guilds: profile.guilds || []
  });
}));

app.get("/auth/discord",
  passport.authenticate("discord")
);

app.get("/auth/discord/callback",
  passport.authenticate("discord", { failureRedirect: "/" }),
  (req, res) => res.redirect("/dashboard")
);

app.get("/logout", (req, res, next) => {
  req.logout(err => {
    if (err) return next(err);
    req.session.destroy(() => res.redirect("/"));
  });
});

app.get("/", (req, res) => {
  if (req.isAuthenticated()) return res.redirect("/dashboard");

  res.send(`
  <!DOCTYPE html>
  <html lang="en">
  <head>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>NOVIX</title>
  <style>
  *{box-sizing:border-box}
  body{margin:0;background:#090909;color:white;font-family:Arial;display:grid;place-items:center;min-height:100vh}
  .box{background:#151515;padding:40px 25px;border:1px solid #292929;border-radius:20px;text-align:center;width:min(90%,420px)}
  h1{font-size:55px;color:#ff3030;margin:0}
  p{color:#aaa}
  a{display:inline-block;background:#e52b2b;color:white;padding:15px 25px;border-radius:10px;text-decoration:none;margin-top:20px}
  </style>
  </head>
  <body>
  <div class="box">
  <h1>NOVIX</h1>
  <p>Your Discord Server Manager</p>
  <a href="/auth/discord">Login with Discord</a>
  </div>
  </body>
  </html>
  `);
});

app.get("/dashboard", (req, res) => {
  if (!req.isAuthenticated()) return res.redirect("/auth/discord");

  const user = req.user;
  const avatar = user.avatar
    ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png`
    : "https://cdn.discordapp.com/embed/avatars/0.png";

  const servers = user.guilds.map(g => `
    <button class="server" onclick="selectServer('${g.id}','${escapeText(g.name)}')">
      <span>▣</span> ${escapeText(g.name)}
    </button>
  `).join("");

  res.send(`
  <!DOCTYPE html>
  <html lang="en">
  <head>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>NOVIX Dashboard</title>
  <style>
  *{box-sizing:border-box}
  body{margin:0;background:#090909;color:#eee;font-family:Arial}
  header{height:70px;background:#141414;border-bottom:1px solid #292929;display:flex;align-items:center;justify-content:space-between;padding:0 20px;position:sticky;top:0;z-index:5}
  .logo{font-size:27px;color:#ff3030;font-weight:bold;letter-spacing:2px}
  button{cursor:pointer}
  .lang{background:#222;color:white;border:1px solid #444;padding:10px 15px;border-radius:8px}
  .layout{display:flex;min-height:calc(100vh - 70px)}
  aside{width:245px;background:#111;padding:20px;border-right:1px solid #252525;flex-shrink:0}
  .user{display:flex;align-items:center;gap:10px;padding:12px;background:#1b1b1b;border-radius:12px;margin-bottom:25px}
  .user img{width:38px;height:38px;border-radius:50%}
  .user small{color:#aaa}
  .nav{width:100%;text-align:left;background:transparent;color:#aaa;border:0;padding:14px;border-radius:9px;margin:3px 0;font-size:14px}
  .nav:hover,.nav.active{background:#291414;color:#ff5555}
  main{padding:30px;width:100%;min-width:0}
  h1{font-size:27px;margin-top:0}
  .muted{color:#999}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:16px;margin-top:25px}
  .card{background:#151515;border:1px solid #292929;border-radius:14px;padding:22px;min-height:125px}
  .card h3{margin-top:0;color:#ff5555}
  .card p{color:#999;font-size:13px}
  .server{display:block;width:100%;text-align:left;padding:13px;background:#191919;border:1px solid #292929;border-radius:9px;color:white;margin:8px 0}
  .server:hover{border-color:#ff3030}
  .section{display:none}
  .section.active{display:block}
  .empty{padding:20px;background:#151515;border-radius:12px;color:#aaa}
  .logout{color:#ff5555;text-decoration:none}
  .section-title{margin-top:0}
  @media(max-width:700px){
    .layout{display:block}
    aside{width:100%;border-right:0;border-bottom:1px solid #292929}
    .nav{width:auto;display:inline-block;padding:10px}
    main{padding:20px}
  }
  </style>
  </head>
  <body>
  <header>
    <div class="logo">NOVIX</div>
    <button class="lang" onclick="toggleLang()">العربية / English</button>
  </header>

  <div class="layout">
  <aside>
    <div class="user">
      <img src="${avatar}" alt="Avatar">
      <div><b>${escapeText(user.username)}</b><br><small>Discord Account</small></div>
    </div>

    <button class="nav active" onclick="show('home',this)" data-en="⌂ Dashboard" data-ar="⌂ الرئيسية">⌂ Dashboard</button>
    <button class="nav" onclick="show('servers',this)" data-en="▣ Servers" data-ar="▣ السيرفرات">▣ Servers</button>
    <button class="nav" onclick="show('tickets',this)" data-en="🎟 Tickets" data-ar="🎟 التذاكر">🎟 Tickets</button>
    <button class="nav" onclick="show('welcome',this)" data-en="👋 Welcome" data-ar="👋 الترحيب">👋 Welcome</button>
    <button class="nav" onclick="show('protection',this)" data-en="🛡 Protection" data-ar="🛡 الحماية">🛡 Protection</button>
    <button class="nav" onclick="show('messages',this)" data-en="✉ Auto Messages" data-ar="✉ الرسائل التلقائية">✉ Auto Messages</button>
    <button class="nav" onclick="show('embeds',this)" data-en="🎨 Embeds & Components" data-ar="🎨 الإمبد والمكونات">🎨 Embeds & Components</button>
    <button class="nav" onclick="show('settings',this)" data-en="⚙ Server Settings" data-ar="⚙ إعدادات السيرفر">⚙ Server Settings</button>

    <br><br><a class="logout" href="/logout" data-en="Logout" data-ar="تسجيل الخروج">Logout</a>
  </aside>

  <main>
    <section id="home" class="section active">
      <h1 data-en="Dashboard" data-ar="الرئيسية">Dashboard</h1>
      <p class="muted" data-en="Welcome to NOVIX control panel." data-ar="أهلاً بك في لوحة تحكم NOVIX.">Welcome to NOVIX control panel.</p>
      <div class="grid">
        <div class="card"><h3>🎟 Tickets</h3><p data-en="Manage your ticket system." data-ar="إدارة نظام التذاكر.">Manage your ticket system.</p></div>
        <div class="card"><h3>👋 Welcome</h3><p data-en="Configure welcome messages." data-ar="إعداد رسائل الترحيب.">Configure welcome messages.</p></div>
        <div class="card"><h3>🛡 Protection</h3><p data-en="Server safety settings." data-ar="إعدادات حماية السيرفر.">Server safety settings.</p></div>
        <div class="card"><h3>🎨 Embeds</h3><p data-en="Create embeds and components." data-ar="إنشاء الإمبد والأزرار والقوائم.">Create embeds and components.</p></div>
      </div>
    </section>

    <section id="servers" class="section">
      <h1 data-en="Your Servers" data-ar="سيرفراتك">Your Servers</h1>
      <p class="muted" data-en="Choose a server to manage." data-ar="اختر سيرفراً لإدارته.">Choose a server to manage.</p>
      ${servers || '<div class="empty">No servers found.</div>'}
      <p id="selected" class="muted"></p>
    </section>

    <section id="tickets" class="section">
      <h1 data-en="Tickets" data-ar="التذاكر">Tickets</h1>
      <div class="card"><h3 data-en="Ticket System" data-ar="نظام التذاكر">Ticket System</h3><p data-en="Ticket panel, categories, support roles and messages." data-ar="لوحة التذاكر والأقسام ورتب الدعم والرسائل.">Ticket panel, categories, support roles and messages.</p><p>Coming soon</p></div>
    </section>

    <section id="welcome" class="section">
      <h1 data-en="Welcome & Leave" data-ar="الترحيب والمغادرة">Welcome & Leave</h1>
      <div class="card"><h3 data-en="Welcome Messages" data-ar="رسائل الترحيب">Welcome Messages</h3><p data-en="Customize join and leave messages." data-ar="خصص رسائل دخول الأعضاء ومغادرتهم.">Customize join and leave messages.</p><p>Coming soon</p></div>
    </section>

    <section id="protection" class="section">
      <h1 data-en="Protection" data-ar="الحماية">Protection</h1>
      <div class="card"><h3>🛡 Anti-Spam</h3><p data-en="Protection tools will be configured here." data-ar="ستتم إضافة إعدادات الحماية هنا.">Protection tools will be configured here.</p></div>
    </section>

    <section id="messages" class="section">
      <h1 data-en="Auto Messages" data-ar="الرسائل التلقائية">Auto Messages</h1>
      <div class="card"><h3 data-en="Automatic Messages" data-ar="الرسائل التلقائية">Automatic Messages</h3><p data-en="Create scheduled and automatic messages." data-ar="إنشاء رسائل تلقائية ومجدولة.">Create scheduled and automatic messages.</p></div>
    </section>

    <section id="embeds" class="section">
      <h1 data-en="Embeds & Components" data-ar="الإمبد والمكونات">Embeds & Components</h1>
      <div class="card"><h3 data-en="Message Builder" data-ar="منشئ الرسائل">Message Builder</h3><p data-en="Create rich embeds, buttons and select menus." data-ar="أنشئ إمبد وأزرار وقوائم اختيار تفاعلية.">Create rich embeds, buttons and select menus.</p><p>Coming soon</p></div>
    </section>

    <section id="settings" class="section">
      <h1 data-en="Server Settings" data-ar="إعدادات السيرفر">Server Settings</h1>
      <div class="card"><h3 data-en="Settings" data-ar="الإعدادات">Settings</h3><p data-en="Choose a server first to configure settings." data-ar="اختر سيرفراً أولاً لتعديل إعداداته.">Choose a server first to configure settings.</p></div>
    </section>
  </main>
  </div>

  <script>
  let lang = localStorage.getItem("novix-language") || "en";

  function translate(){
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.querySelectorAll("[data-en]").forEach(el => {
      el.textContent = el.dataset[lang];
    });
    document.querySelectorAll(".nav").forEach(el => {
      el.style.textAlign = lang === "ar" ? "right" : "left";
    });
  }

  function toggleLang(){
    lang = lang === "en" ? "ar" : "en";
    localStorage.setItem("novix-language",lang);
    translate();
  }

  function show(id,button){
    document.querySelectorAll(".section").forEach(s=>s.classList.remove("active"));
    document.querySelectorAll(".nav").forEach(n=>n.classList.remove("active"));
    document.getElementById(id).classList.add("active");
    button.classList.add("active");
  }

  function selectServer(id,name){
    document.getElementById("selected").textContent =
      (lang === "ar" ? "السيرفر المختار: " : "Selected server: ") + name;
  }

  function escapeText(s){
    return String(s).replace(/[&<>"']/g, c => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[c]));
  }

  translate();
  </script>
  </body>
  </html>
  `);
});

app.listen(process.env.PORT || 3000);
