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

passport.serializeUser((user, done) => {
  done(null, user);
});

passport.deserializeUser((user, done) => {
  done(null, user);
});

passport.use(new DiscordStrategy({
  clientID: process.env.DISCORD_CLIENT_ID,
  clientSecret: process.env.DISCORD_CLIENT_SECRET,
  callbackURL: process.env.CALLBACK_URL,
  scope: ["identify", "guilds"]
}, (accessToken, refreshToken, profile, done) => {
  done(null, profile);
}));
function page(title, content) {
  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | NOVIX</title>
<style>
body{margin:0;background:#09090d;color:white;font-family:Arial}
header{padding:20px 6%;display:flex;justify-content:space-between;border-bottom:1px solid #333}
.logo{font-size:27px;color:#ff334f;font-weight:bold}
main{max-width:900px;margin:50px auto;padding:20px}
.card{background:#17151c;padding:30px;border-radius:15px;margin-bottom:20px}
h1{font-size:38px}
p{color:#bbb;line-height:1.7}
button,.btn{background:#ed2948;color:white;border:0;padding:12px 18px;border-radius:9px;text-decoration:none;cursor:pointer}
select{padding:10px;background:#222;color:white;border-radius:8px}
</style>
</head>
<body>
${content}
<script>
let lang=localStorage.getItem("novix-language")||"en";
function setLang(v){
lang=v;
localStorage.setItem("novix-language",v);
translate();
}
function translate(){
document.documentElement.lang=lang;
document.documentElement.dir=lang==="ar"?"rtl":"ltr";
document.querySelectorAll("[data-en]").forEach(el=>{
el.textContent=lang==="ar"?el.dataset.ar:el.dataset.en;
});
}
document.addEventListener("DOMContentLoaded",()=>{
translate();
const s=document.getElementById("language");
if(s)s.value=lang;
});
</script>
</body>
</html>`;
}

function languagePicker(){
return '<select id="language" onchange="setLang(this.value)"><option value="en">English</option><option value="ar">العربية</option></select>';
}

app.get("/",(req,res)=>{
if(req.isAuthenticated())return res.redirect("/dashboard");

res.send(page("Home",`
<header>
<div class="logo">NOVIX</div>
${languagePicker()}
</header>
<main>
<div class="card">
<h1 data-en="Welcome to NOVIX" data-ar="أهلاً بك في NOVIX">Welcome to NOVIX</h1>
<p data-en="Your Discord server control panel." data-ar="لوحة التحكم الخاصة بسيرفرات Discord.">Your Discord server control panel.</p>
<a class="btn" href="/auth/discord" data-en="Login with Discord" data-ar="تسجيل الدخول عبر Discord">Login with Discord</a>
</div>
</main>
`));
});
app.get("/auth/discord",passport.authenticate("discord"));

app.get("/auth/discord/callback",
passport.authenticate("discord",{failureRedirect:"/"}),
(req,res)=>res.redirect("/dashboard")
);

app.get("/dashboard",(req,res)=>{
if(!req.isAuthenticated())return res.redirect("/");

const guilds=req.user.guilds||[];

const servers=guilds.map(g=>`
<div class="card">
<h3>${escapeHTML(g.name)}</h3>
<p>Server ID: ${escapeHTML(g.id)}</p>
</div>
`).join("");

res.send(page("Dashboard",`
<header>
<div class="logo">NOVIX</div>
${languagePicker()}
<a class="btn" href="/logout">Logout</a>
</header>
<main>
<div class="card">
<h1 data-en="Dashboard" data-ar="لوحة التحكم">Dashboard</h1>
<p>${escapeHTML(req.user.username)}</p>
</div>

<div class="card">
<h2 data-en="Your servers" data-ar="سيرفراتك">Your servers</h2>
${servers||"No servers found"}
</div>

<div class="card">
<h2>NOVIX TOOLS</h2>
<p>🎟 Tickets</p>
<p>👋 Welcome</p>
<p>🛡 Protection</p>
<p>💬 Auto Messages</p>
<p>⚙ Settings</p>
</div>
</main>
`));
});

function escapeHTML(text){
return String(text).replace(/[&<>"']/g,c=>({
"&":"&amp;",
"<":"&lt;",
">":"&gt;",
'"':"&quot;",
"'":"&#39;"
}[c]));
}

app.get("/logout",(req,res)=>{
req.logout(()=>{
req.session.destroy(()=>res.redirect("/"));
});
});

app.get("/health",(req,res)=>{
res.send("NOVIX is running!");
});

app.listen(process.env.PORT||3000,()=>{
console.log("NOVIX is running!");
});
