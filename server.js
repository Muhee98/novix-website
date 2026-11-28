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

app.get("/", (req, res) => {
    if (req.isAuthenticated()) {
        return res.redirect("/dashboard");
    }

    res.send(`
    <html>
    <head>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>NOVIX</title>
    <style>
    body {
        background:#090909;
        color:white;
        font-family:Arial;
        text-align:center;
        padding-top:130px;
    }
    h1 {font-size:55px;color:#ff3030;}
    p {color:#aaa;}
    a {
        background:#e52b2b;
        color:white;
        padding:15px 30px;
        border-radius:10px;
        text-decoration:none;
        display:inline-block;
    }
    </style>
    </head>
    <body>
    <h1>NOVIX</h1>
    <p>Your Discord Server Manager</p>
    <a href="/auth/discord">Login with Discord</a>
    </body>
    </html>
    `);
});

app.get("/auth/discord",
    passport.authenticate("discord")
);

app.get("/auth/discord/callback",
    passport.authenticate("discord", {
        failureRedirect: "/"
    }),
    (req, res) => res.redirect("/dashboard")
);

app.get("/dashboard", (req, res) => {
    if (!req.isAuthenticated()) {
        return res.redirect("/auth/discord");
    }

    const user = req.user;
    const servers = user.guilds.map(guild => `
        <div class="server">
            ${guild.name}
        </div>
    `).join("");

    res.send(`
    <html>
    <head>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>NOVIX Dashboard</title>
    <style>
    * {box-sizing:border-box;}
    body {
        margin:0;
        background:#090909;
        color:white;
        font-family:Arial;
    }
    header {
        background:#151515;
        padding:22px;
        border-bottom:2px solid #e52b2b;
        font-size:25px;
        color:#ff3030;
        font-weight:bold;
    }
    .container {padding:25px;}
    .welcome {
        background:#171717;
        padding:25px;
        border-radius:12px;
        margin-bottom:25px;
    }
    .welcome h2 {color:#ff3030;}
    .card {
        background:#171717;
        padding:20px;
        border-radius:12px;
        margin-bottom:15px;
        border:1px solid #292929;
    }
    .server {
        background:#222;
        padding:15px;
        margin:10px 0;
        border-radius:8px;
    }
    a {
        color:white;
        text-decoration:none;
    }
    .logout {
        display:inline-block;
        background:#e52b2b;
        padding:12px 20px;
        border-radius:8px;
        margin-top:20px;
    }
    </style>
    </head>
    <body>
    <header>NOVIX</header>
    <div class="container">
        <div class="welcome">
            <h2>Welcome, ${user.username}</h2>
            <p>Welcome to NOVIX Dashboard.</p>
        </div>

        <div class="card">
            <h2>Dashboard</h2>
            <p>Manage your Discord servers with NOVIX.</p>
        </div>

        <div class="card">
            <h2>Your Servers</h2>
            ${servers || "<p>No servers found.</p>"}
        </div>

        <div class="card">
            <h2>Coming Soon</h2>
            <p>Tickets</p>
            <p>Welcome System</p>
            <p>Embeds & Components</p>
            <p>Server Protection</p>
        </div>

        <a class="logout" href="/logout">Logout</a>
    </div>
    </body>
    </html>
    `);
});

app.get("/logout", (req, res, next) => {
    req.logout(err => {
        if (err) return next(err);
        req.session.destroy(() => res.redirect("/"));
    });
});

app.listen(process.env.PORT || 3000);
