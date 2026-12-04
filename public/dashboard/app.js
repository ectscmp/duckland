import { mountDuckThumbnail } from "/shared/duckGallery.js";

const grid = document.getElementById("duck-grid");
const statusEl = document.getElementById("dashboard-status");
const assignedSkinsEl = document.getElementById("assigned-skins");

let thumbnailHandles = [];
let availableSkins = [];
let currentDucks = [];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function setStatus(text, kind = "muted") {
  statusEl.className = kind;
  statusEl.textContent = text;
}

function disposeThumbnails() {
  for (const handle of thumbnailHandles) {
    handle.dispose();
  }
  thumbnailHandles = [];
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "unknown";
  }
  return date.toISOString().slice(0, 10);
}

function renderAssignedSkins() {
  assignedSkinsEl.replaceChildren();

  if (availableSkins.length === 0) {
    assignedSkinsEl.append(
      el("span", "muted", "No skins have been assigned to you by an admin."),
    );
    return;
  }

  const label = el("span", "muted", "Available skins:");
  assignedSkinsEl.append(label);
  for (const skin of availableSkins) {
    assignedSkinsEl.append(el("span", "chip", skin.name || skin.slug));
  }
}

function renderCard(duck) {
  const card = el("article", "card duck-card");
  const thumb = el("div", "duck-thumb");
  thumbnailHandles.push(mountDuckThumbnail(thumb, duck));

  const title = el("h3", "", duck.name);
  const status = el(
    "span",
    `badge ${duck.approved ? "approved" : "pending"}`,
    duck.approved ? "Approved" : "Pending",
  );

  const meta = el(
    "p",
    "statline",
    `Added ${formatDate(duck.date)} | ${(duck.adjectives || []).join(", ")}`,
  );

  const stats = duck.stats || {};
  const statLine = el(
    "p",
    "statline",
    `S: ${stats.strength ?? "-"} | H: ${stats.health ?? "-"} | I: ${stats.intelligence ?? "-"} | F: ${stats.focus ?? "-"} | K: ${stats.kindness ?? "-"}`,
  );

  const skinSource = Array.isArray(duck.skins)
    ? duck.skins
    : Array.isArray(duck.notes?.skins)
      ? duck.notes.skins
      : [];

  const selected = new Set(
    skinSource
      .map((skin) =>
        typeof skin === "string" ? skin : skin._id || skin.skinId,
      )
      .filter(Boolean)
      .map(String),
  );

  const skinsFieldset = el("fieldset");
  skinsFieldset.append(el("legend", "", "Skins"));

  if (availableSkins.length === 0) {
    skinsFieldset.append(
      el("p", "muted", "No skins are available to you yet."),
    );
  } else {
    const list = el("div", "skins-list");
    for (const skin of availableSkins) {
      const row = el("label", "skin-row");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = String(skin._id);
      input.checked = selected.has(String(skin._id));
      input.dataset.skinId = String(skin._id);
      row.append(input, el("span", "", skin.name || skin.slug));
      list.append(row);
    }
    skinsFieldset.append(list);
  }

  const saveButton = el("button", "", "Save skins");
  saveButton.type = "button";
  saveButton.disabled = availableSkins.length === 0;

  const statusLine = el("small", "muted");

  saveButton.addEventListener("click", async () => {
    const skinIds = Array.from(
      skinsFieldset.querySelectorAll("input[data-skin-id]:checked"),
    ).map((input) => input.value);

    saveButton.disabled = true;
    statusLine.className = "muted";
    statusLine.textContent = "Saving...";

    try {
      const response = await fetch(`/api/me/ducks/${duck._id}/skins`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skins: skinIds }),
      });

      if (!response.ok) {
        throw new Error("Could not save skins.");
      }

      statusLine.className = "ok";
      statusLine.textContent = "Saved.";
      await loadDucks();
    } catch (error) {
      statusLine.className = "error";
      statusLine.textContent = "Could not save skins.";
      saveButton.disabled = false;
    }
  });

  card.append(thumb, title, status, meta, statLine, skinsFieldset, saveButton, statusLine);
  return card;
}

function renderDucks() {
  disposeThumbnails();
  grid.replaceChildren();
  renderAssignedSkins();

  if (currentDucks.length === 0) {
    grid.append(
      el("div", "card empty-card", "You have not submitted any ducks yet."),
    );
    return;
  }

  for (const duck of currentDucks) {
    grid.append(renderCard(duck));
  }
}

async function loadDucks() {
  setStatus("Loading your ducks...");

  try {
    const response = await fetch("/api/me/ducks");
    if (!response.ok) {
      throw new Error("Could not load ducks.");
    }

    const ducks = await response.json();
    currentDucks = Array.isArray(ducks) ? ducks : [];
    renderDucks();
    setStatus(`${currentDucks.length} duck(s).`, "ok");
  } catch (error) {
    currentDucks = [];
    disposeThumbnails();
    grid.replaceChildren();
    setStatus("Could not load your ducks.", "error");
  }
}

async function boot() {
  try {
    const [meResponse, skinsResponse] = await Promise.all([
      fetch("/api/me"),
      fetch("/api/me/skins"),
    ]);

    if (!meResponse.ok || !skinsResponse.ok) {
      throw new Error("Not signed in.");
    }

    const me = await meResponse.json();
    const skins = await skinsResponse.json();
    availableSkins = Array.isArray(skins) ? skins : [];

    if (!me.dbUser) {
      setStatus("Your user record is not available yet.", "error");
    }

    await loadDucks();
  } catch (error) {
    setStatus("Could not load your dashboard.", "error");
  }
}

void boot();
