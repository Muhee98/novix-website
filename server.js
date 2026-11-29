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
    httpOnly: true,
    sameSite: "lax",
    secure: "auto"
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

function escapeHTML(text) {
  return String(text).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function languagePicker() {
  return `
  <select id="language" onchange="setLang(this.value)">
    <option value="en">English</option>
    <option value="ar">العربية</option>
  </select>`;
}

function page(title, content) {
  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | NOVIX</title>

<style>
*{box-sizing:border-box}
body{
 margin:0;
 background:#09090d;
 color:white;
 font-family:Arial,sans-serif
}
header{
 padding:20px 6%;
 display:flex;
 justify-content:space-between;
 align-items:center;
 border-bottom:1px solid #333
}
.logo{
 font-size:28px;
 color:#ff334f;
 font-weight:900;
 letter-spacing:2px
}
main{
 max-width:1000px;
 margin:60px auto;
 padding:20px
}
.card{
 background:#17151c;
 border:1px solid #30252c;
 padding:30px;
 border-radius:16px;
 margin-bottom:20px
}
h1{font-size:40px}
p{color:#bbb;line-height:1.7}
button,.btn{
 background:#ed2948;
 color:white;
 border:0;
 padding:13px 20px;
 border-radius:9px;
 text-decoration:none;
 display:inline-block;
 margin:5px;
 cursor:pointer;
 font-weight:bold
}
.secondary{background:#29252e}
select{
 padding:10px;
 background:#222;
 color:white;
 border-radius:8px
}
.grid{
 display:grid;
 grid-template-columns:repeat(auto-fit,minmax(220px,1fr));
 gap:15px
}
.item{
 background:#211d26;
 padding:20px;
 border-radius:12px
}
.small{color:#999;font-size:13px}
@media(max-width:600px){
 h1{font-size:30px}
 main{margin:25px auto}
}
</style>
</head>

<body>
${content}

<script>
let lang=localStorage.getItem("novix-language")||"en";

function setLang(value){
 lang=value;
 localStorage.setItem("novix-language",value);
 translate();
}

function translate(){
 document.documentElement.lang=lang;
 document.documentElement.dir=lang==="ar"?"rtl":"ltr";

 document.querySelectorAll("[data-en]").forEach(el=>{
  el.textContent=lang==="ar"
   ?el.dataset.ar
   :el.dataset.en;
 });

 const picker=document.getElementById("language");
 if(picker) picker.value=lang;
}

document.addEventListener("DOMContentLoaded",translate);
</script>

</body>
</html>`;
}

app.get("/", (req,res) => {

 if(req.isAuthenticated()){
  return res.redirect("/dashboard");
 }

 const inviteUrl =
 `https://discord.com/oauth2/authorize?client_id=${process.env.DISCORD_CLIENT_ID}&scope=bot%20applications.commands&permissions=84992`;

 res.send(page("Home",`

<header>
 <div class="logo">NOVIX</div>
 ${languagePicker()}
</header>

<main>
 <div class="card">

  <div class="small">DISCORD BOT DASHBOARD</div>

  <h1
   data-en="Welcome to NOVIX"
   data-ar="أهلاً بك في NOVIX">
   Welcome to NOVIX
  </h1>

  <p
   data-en="Your Discord server, under your control."
   data-ar="سيرفر Discord الخاص بك، تحت تحكمك.">
   Your Discord server, under your control.
  </p>

  <a class="btn"
   href="${inviteUrl}"
   data-en="Add NOVIX to Your Server"
   data-ar="أضف NOVIX إلى سيرفرك">
   Add NOVIX to Your Server
  </a>

  <a class="btn secondary"
   href="/auth/discord"
   data-en="Login with Discord"
   data-ar="تسجيل الدخول عبر Discord">
   Login with Discord
  </a>

 </div>
</main>

`));
});

app.get("/auth/discord",
 passport.authenticate("discord"));

app.get("/auth/discord/callback",
 passport.authenticate("discord",{
  failureRedirect:"/"
 }),
 (req,res)=>{
  res.redirect("/dashboard");
 });

app.get("/dashboard",(req,res)=>{

 if(!req.isAuthenticated()){
  return res.redirect("/");
 }

 const guilds=req.user.guilds||[];

 const servers=guilds.map(g=>`
 <div class="item">
  <h3>${escapeHTML(g.name)}</h3>
  <p class="small">Server ID: ${escapeHTML(g.id)}</p>
 </div>
 `).join("");

 res.send(page("Dashboard",`

<header>
 <div class="logo">NOVIX</div>
 <div>
  ${languagePicker()}
  <a class="btn secondary" href="/logout"
   data-en="Logout"
   data-ar="تسجيل الخروج">Logout</a>
 </div>
</header>

<main>

 <div class="card">
  <h1 data-en="Dashboard"
      data-ar="لوحة التحكم">Dashboard</h1>

  <p>${escapeHTML(req.user.username)}</p>
 </div>

 <div class="card">
  <h2 data-en="Your Servers"
      data-ar="سيرفراتك">Your Servers</h2>

  <div class="grid">
   ${servers || "<p>No servers found.</p>"}
  </div>
 </div>

 <div class="card">
  <h2>NOVIX TOOLS</h2>

  <div class="grid">

   <div class="item">
    <h3>🎟 Tickets</h3>
    <p>Coming soon</p>
   </div>

   <div class="item">
    <h3>👋 Welcome</h3>
    <p>Coming soon</p>
   </div>

   <div class="item">
    <h3>🛡 Protection</h3>
    <p>Coming soon</p>
   </div>

   <div class="item">
    <h3>💬 Auto Messages</h3>
    <p>Coming soon</p>
   </div>

   <div class="item">
    <h3>📨 Embeds</h3>
    <p>Coming soon</p>
   </div>

   <div class="item">
    <h3>⚙ Settings</h3>
    <p>Coming soon</p>
   </div>

  </div>
 </div>

</main>
 `));
});

app.get("/logout",(req,res)=>{
 req.logout(err=>{
  if(err) return res.status(500).send("Logout error");

  req.session.destroy(()=>{
   res.redirect("/");
  });
 });
});

app.get("/health",(req,res)=>{
 res.send("NOVIX is running!");
});

app.listen(process.env.PORT||3000,()=>{
 console.log("NOVIX is running!");
});
