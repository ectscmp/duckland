import { mountDuckThumbnail } from "/shared/duckGallery.js";

const grid = document.getElementById("duck-grid");
const statusEl = document.getElementById("dashboard-status");
const assignedSkinsEl = document.getElementById("assigned-skins");

let thumbnailHandles = [];
let availableSkins = [];
let currentDucks = [];
let cardRefs = [];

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

function skinIdOf(skin) {
  if (typeof skin === "string") {
    return skin;
  }

  return String(skin?.skin_id ?? skin?._id ?? skin?.skinId ?? "");
}

function skinNameOf(skin) {
  return skin?.name || skin?.slug || "Skin";
}

function inventoryById() {
  const map = new Map();
  for (const skin of availableSkins) {
    const id = skinIdOf(skin);
    if (id) {
      map.set(id, skin);
    }
  }
  return map;
}

function renderAssignedSkins() {
  assignedSkinsEl.replaceChildren();

  if (availableSkins.length === 0) {
    assignedSkinsEl.append(
      el("span", "muted", "No skins have been assigned to you by an admin."),
    );
    return;
  }

  assignedSkinsEl.append(el("span", "muted", "Available skins:"));
  for (const skin of availableSkins) {
    const quantity = Number(skin.quantity) || 1;
    assignedSkinsEl.append(
      el("span", "chip", `${skinNameOf(skin)} \u00d7${quantity}`),
    );
  }
}

function refreshAvailability() {
  const inventory = inventoryById();
  const selectedBySkin = new Map();

  for (const card of cardRefs) {
    for (const [skinId, radio] of card.radios) {
      if (radio.checked) {
        selectedBySkin.set(skinId, (selectedBySkin.get(skinId) ?? 0) + 1);
      }
    }
  }

  for (const card of cardRefs) {
    for (const [skinId, radio] of card.radios) {
      const skin = inventory.get(skinId);
      const quantity = Number(skin?.quantity) || 1;
      const selected = selectedBySkin.get(skinId) ?? 0;

      radio.disabled = !radio.checked && selected >= quantity;

      const label = card.labels.get(skinId);
      if (label) {
        label.textContent = `${skinNameOf(skin)} (${selected}/${quantity} in use)`;
      }
    }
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

  const inventory = inventoryById();
  const equippedId = duck.skin_equiped ? skinIdOf(duck.skin_equiped) : "";
  const selectedId = inventory.has(equippedId) ? equippedId : "";
  const groupName = `duck-skin-${duck._id}`;

  const skinsFieldset = el("fieldset");
  skinsFieldset.append(el("legend", "", "Skin"));

  const cardRef = {
    duckId: String(duck._id),
    radios: new Map(),
    labels: new Map(),
  };

  if (availableSkins.length === 0) {
    skinsFieldset.append(
      el("p", "muted", "No skins are available to you yet."),
    );
  } else {
    const list = el("div", "skins-list");

    const noneRow = el("label", "skin-row");
    const noneInput = document.createElement("input");
    noneInput.type = "radio";
    noneInput.name = groupName;
    noneInput.value = "";
    noneInput.checked = selectedId === "";
    noneInput.addEventListener("change", refreshAvailability);
    noneRow.append(noneInput, el("span", "", "No skin"));
    list.append(noneRow);

    for (const skin of availableSkins) {
      const skinId = skinIdOf(skin);
      if (!skinId) {
        continue;
      }

      const row = el("label", "skin-row");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = groupName;
      input.value = skinId;
      input.checked = selectedId === skinId;
      input.dataset.skinId = skinId;

      const label = el("span", "", skinNameOf(skin));
      input.addEventListener("change", refreshAvailability);

      row.append(input, label);
      list.append(row);

      cardRef.radios.set(skinId, input);
      cardRef.labels.set(skinId, label);
    }
    skinsFieldset.append(list);
  }

  const saveButton = el("button", "", "Save skin");
  saveButton.type = "button";
  saveButton.disabled = availableSkins.length === 0;

  const statusLine = el("small", "muted");

  saveButton.addEventListener("click", async () => {
    let skinId = null;
    for (const [id, radio] of cardRef.radios) {
      if (radio.checked) {
        skinId = id;
        break;
      }
    }

    saveButton.disabled = true;
    statusLine.className = "muted";
    statusLine.textContent = "Saving...";

    try {
      const response = await fetch(`/api/me/ducks/${duck._id}/skins`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skin_id: skinId }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "Could not save skin.");
      }

      statusLine.className = "ok";
      statusLine.textContent = "Saved.";
      await loadDucks();
    } catch (error) {
      statusLine.className = "error";
      statusLine.textContent =
        error instanceof Error ? error.message : "Could not save skin.";
      saveButton.disabled = false;
    }
  });

  card.append(
    thumb,
    title,
    status,
    meta,
    statLine,
    skinsFieldset,
    saveButton,
    statusLine,
  );

  cardRefs.push(cardRef);
  return card;
}

function renderDucks() {
  disposeThumbnails();
  grid.replaceChildren();
  cardRefs = [];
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

  refreshAvailability();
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
