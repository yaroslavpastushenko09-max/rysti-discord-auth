const express = require("express");
const cors = require("cors");
const fetch = require("node-fetch");
const { createClient } = require("@supabase/supabase-js");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json());

const sb = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

app.get("/", (req, res) => {
  res.send("Rysti Discord Auth Backend працює");
});

app.get("/api/discord/login", (req, res) => {
  const user_id = req.query.user_id;

  if (!user_id) {
    return res.status(400).send("Немає user_id");
  }

  const url = new URL("https://discord.com/oauth2/authorize");

  url.searchParams.set("client_id", process.env.DISCORD_CLIENT_ID);
  url.searchParams.set("redirect_uri", process.env.DISCORD_REDIRECT_URI);
  url.searchParams.set("response_type", "code");

  // ОЦЕ ВАЖЛИВО: guilds.join додає людину на сервер
  url.searchParams.set("scope", "identify email guilds.join");

  url.searchParams.set("state", user_id);

  res.redirect(url.toString());
});

app.get("/api/discord/callback", async (req, res) => {
  try {
    const { code, state } = req.query;

    if (!code || !state) {
      return res.status(400).send("Немає code або state");
    }

    const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        client_id: process.env.DISCORD_CLIENT_ID,
        client_secret: process.env.DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code,
        redirect_uri: process.env.DISCORD_REDIRECT_URI
      })
    });

    const tokenData = await tokenRes.json();

    if (!tokenData.access_token) {
      console.log("TOKEN ERROR:", tokenData);
      return res.status(400).send("Discord token error");
    }

    const userRes = await fetch("https://discord.com/api/users/@me", {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`
      }
    });

    const user = await userRes.json();

    const avatar = user.avatar
      ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png`
      : null;

    // Додаємо користувача на Discord сервер
    const joinRes = await fetch(
      `https://discord.com/api/guilds/${process.env.DISCORD_GUILD_ID}/members/${user.id}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          access_token: tokenData.access_token
        })
      }
    );

    if (!joinRes.ok) {
      const joinError = await joinRes.text();
      console.log("GUILD JOIN ERROR:", joinError);
    }

    const { error } = await sb
      .from("profiles")
      .update({
        discord_id: user.id,
        discord_username: user.username,
        discord_avatar: avatar,
        discord_connected: true,
        discord_linked_at: new Date().toISOString()
      })
      .eq("user_id", state);

    if (error) {
      console.log("SUPABASE ERROR:", error);
      return res.status(500).send("Supabase error");
    }

    res.redirect(`${process.env.SITE_URL}/?discord=linked`);
  } catch (err) {
    console.log("SERVER ERROR:", err);
    res.status(500).send("Server error");
  }
});

app.listen(process.env.PORT || 3000, () => {
  console.log("Backend started");
});
