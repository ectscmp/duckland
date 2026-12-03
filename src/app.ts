import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import attemptDatabaseConnection from "./database/connect.js";
import openApiSpec from "./docs/openapi.js";
import duckRouter from "./routes/ducks.js";
import { meRouter, userRouter } from "./routes/users.js";
import skinRouter from "./routes/skins.js";
import session from "express-session";
import { ConfidentialClientApplication } from "@azure/msal-node";
import dotenv from "dotenv";
import {
  requireAdminPage,
  requireUserPage,
} from "./middleware/auth.js";
import { me } from "./controllers/user.js";
import { ensureUserFromAccount } from "./services/userService.js";
import { uploadRoot } from "./lib/uploads.js";
import crypto from "crypto";

await attemptDatabaseConnection();
const app: express.Application = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, "..", "public");
const clientId = process.env.CLIENT_ID as string;
const clientSecret = process.env.SECRET_VALUE as string;
const tenantId = process.env.TENANT_ID as string;
const redirectUri = process.env.REDIRECT_URI as string;
dotenv.config();

const PORT: number = Number(process.env.PORT ?? 3000);
const msalConfig = {
  auth: {
    clientId: clientId,
    authority: `https://login.microsoftonline.com/${tenantId}`,
    clientSecret: clientSecret,
  },
};
const msalClient = new ConfidentialClientApplication(msalConfig);

app.use(cors());
app.use(
  session({
    secret: process.env.SESSION_SECRET || "dev_secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: false, // true only in HTTPS
    },
  }),
);
app.use(express.json());

app.get("/", async (_req, res) => {
  let admin_issue = Boolean(_req.query.admin_issue);

  if (admin_issue) {
    return res.sendFile(path.join(publicDir, "index_bad_admin.html"));
  } else if (_req.session.user && !admin_issue) {
    return res.sendFile(path.join(publicDir, "index.html"));
  }

  const authCodeUrlParameters = {
    scopes: ["user.read"],
    redirectUri: redirectUri,
  };

  const authUrl = await msalClient.getAuthCodeUrl(authCodeUrlParameters);
  res.redirect(authUrl);
});

app.get("/api/key", (_req, res) => {
  const apiKey = crypto.randomBytes(32).toString("hex");
  res.json({ key: apiKey });
});

app.get("/signout", (_req, res) => {
  _req.session.destroy((err) => {
    if (err) {
      return console.error(err);
    }
    res.clearCookie("connect.sid");
    const logoutUrl =
      "https://login.microsoftonline.com/common/oauth2/v2.0/logout" +
      `?post_logout_redirect_uri=${process.env.BASE_URL}`;

    return res.redirect(logoutUrl);
  });
});

app.get("/admin", requireUserPage, requireAdminPage, (_req, res) => {
  res.sendFile(path.join(publicDir, "admin", "index.html"));
});

app.get("/users", requireUserPage, (_req, res) => {
  res.sendFile(path.join(publicDir, "users", "index.html"));
});

app.get("/dashboard", requireUserPage, (_req, res) => {
  res.sendFile(path.join(publicDir, "dashboard", "index.html"));
});

app.get("/admin-aprove", requireUserPage, requireAdminPage, (_req, res) => {
  res.sendFile(path.join(publicDir, "admin-aprove", "index.html"));
});

app.get("/admin-review", requireUserPage, requireAdminPage, (_req, res) => {
  res.sendFile(path.join(publicDir, "admin-review", "index.html"));
});

app.get("/admin-users", requireUserPage, requireAdminPage, (_req, res) => {
  res.sendFile(path.join(publicDir, "admin-users", "index.html"));
});

app.get("/admin-skins", requireUserPage, requireAdminPage, (_req, res) => {
  res.sendFile(path.join(publicDir, "admin-skins", "index.html"));
});

app.get("/form-submitted", (_req, res) => {
  res.sendFile(path.join(publicDir, "form-submitted", "index.html"));
});

app.use(
  "/uploads/skins",
  express.static(path.join(uploadRoot, "skins"), {
    index: false,
    dotfiles: "deny",
  }),
);

app.use(express.static(publicDir));

app.get("/api/me", me);

app.get("/redirect", async (_req, res) => {
  const code = _req.query.code as string;
  const tokenRequest = {
    code: code,
    scopes: ["user.read"],
    redirectUri: redirectUri,
  };

  try {
    const response = await msalClient.acquireTokenByCode(tokenRequest);

    if (!response.account) {
      return res.status(500).send("Authentication failed: no account returned");
    }
    _req.session.user = response.account;

    try {
      await ensureUserFromAccount(response.account);
    } catch (error) {
      console.error("Could not synchronize the signed-in user:", error);
    }

    res.redirect("/");
  } catch (err) {
    console.error(err);
    res.send("Auth failed");
  }
});

app.use("/ducks", duckRouter);
app.use("/api/users", userRouter);
app.use("/api/me", meRouter);
app.use("/api/skins", skinRouter);

app.get("/docs.json", (_req, res) => {
  res.status(200).json(openApiSpec);
});

app.get("/docs", requireUserPage, (_req, res) => {
  res.type("html").send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Duckland API Docs</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist/swagger-ui.css" />
    <link rel="stylesheet" href="/styles.css" />
  </head>
  <body>
    <nav class="nav-bar">
      <img
        class="nav-bar-img"
        src="../images/cropped-ects-logo.png"
        alt="ECTS logo"
      />
      <div class="nav-buttons">
        <a class="btn nav-bar-btn" href="/">Home</a>
        <a class="btn nav-bar-btn" href="/dashboard">My Ducks</a>
        <a class="btn nav-bar-btn" href="/users">Submit a Duck</a>
        <a class="btn nav-bar-btn" href="/admin">Admin</a>
        <a class="btn nav-bar-btn" style="margin-right: 20px" href="/signout"
          >Sign Out</a
        >
      </div>
    </nav>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist/swagger-ui-bundle.js"></script>
    <script>
      window.ui = SwaggerUIBundle({
        url: "/docs.json",
        dom_id: "#swagger-ui"
      });
    </script>
  </body>
</html>`);
});

app.listen(PORT, () => {
  console.log(`server listening at http://localhost:${PORT}`);
});
