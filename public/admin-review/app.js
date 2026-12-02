import { createDuckPreview } from "/shared/duckPreview.js";
import { mountDuckThumbnail } from "/shared/duckGallery.js";
import { renderPager } from "/shared/pager.js";

const COLORS = ["red", "yellow", "green", "blue", "brown", "purple", "pink"];
const COLOR_FIELDS = [
  ["head", "Head"],
  ["frontLeft", "Front Left"],
  ["frontRight", "Front Right"],
  ["rearLeft", "Rear Left"],
  ["rearRight", "Rear Right"],
];

const searchInput = document.getElementById("search");
const approvedFilter = document.getElementById("approved-filter");
const pageSizeSelect = document.getElementById("page-size");
const refreshButton = document.getElementById("refresh");
const grid = document.getElementById("duck-grid");
const pager = document.getElementById("pager");
const statusEl = document.getElementById("admin-status");

const editOverlay = document.getElementById("edit-overlay");
const editTitle = document.getElementById("edit-title");
const editBody = document.getElementById("edit-body");
const editClose = document.getElementById("edit-close");

const deleteOverlay = document.getElementById("delete-overlay");
const deleteName = document.getElementById("delete-name");
const deleteYes = document.getElementById("delete-yes");
const deleteNo = document.getElementById("delete-no");

const state = {
  page: 1,
  limit: 20,
  q: "",
  approved: "true",
};

let catalogue = [
  { id: "luffy_hat", label: "Luffy Hat" },
  { id: "darth_vader", label: "Darth Vader" },
  { id: "santa_hat", label: "Santa Hat" },
];
let thumbnailHandles = [];
let previewHandle = null;
let editorToken = 0;
let pendingDelete = null;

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

function labelled(text, control) {
  const label = el("label");
  label.append(document.createTextNode(text), control);
  return label;
}

function debounce(fn, delay) {
  let timer = 0;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), delay);
  };
}

function labelFor(id) {
  const known = catalogue.find((skin) => skin.id === id);
  if (known) {
    return known.label;
  }
  return id
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatDate(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toISOString().slice(0, 10);
}

function setStatus(text, kind = "muted") {
  statusEl.className = kind;
  statusEl.textContent = text;
}

function setEditorStatus(form, text, kind = "muted") {
  const node = form.querySelector("#form-status");
  if (!node) {
    return;
  }
  node.className = kind;
  node.textContent = text;
}

async function loadCatalogue() {
  try {
    const response = await fetch("/api/skins");
    if (!response.ok) {
      return;
    }
    const skins = await response.json();
    if (Array.isArray(skins) && skins.length > 0) {
      catalogue = skins;
    }
  } catch (error) {
    // Keep the built-in fallback list.
  }
}

function disposeThumbnails() {
  for (const handle of thumbnailHandles) {
    handle.dispose();
  }
  thumbnailHandles = [];
}

function activeSkinIds(duck) {
  return Object.entries(duck.notes?.skins || {})
    .filter(([, enabled]) => enabled)
    .map(([id]) => id);
}

function renderCard(duck) {
  const card = el("article", "card duck-card");
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", `Edit ${duck.name}`);

  const thumb = el("div", "duck-thumb");
  thumbnailHandles.push(mountDuckThumbnail(thumb, duck));

  const title = el("h3", "", duck.name);
  const assembler = el("p", "muted", `by ${duck.assembler}`);

  const badge = el(
    "span",
    `badge ${duck.approved ? "approved" : "pending"}`,
    duck.approved ? "Approved" : "Pending",
  );

  const date = el(
    "p",
    "statline",
    `Added ${formatDate(duck.date) || "unknown"}`,
  );

  const skins = activeSkinIds(duck);
  const chips = el("div", "chips");
  if (skins.length === 0) {
    chips.append(el("span", "muted", "No skins"));
  } else {
    for (const id of skins) {
      chips.append(el("span", "chip", labelFor(id)));
    }
  }

  const actions = el("div", "actions");
  const editButton = el("button", "secondary", "Edit");
  editButton.type = "button";
  actions.append(editButton);

  const open = () => openEditor(duck);
  card.addEventListener("click", open);
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open();
    }
  });
  editButton.addEventListener("click", (event) => {
    event.stopPropagation();
    open();
  });

  card.append(thumb, title, assembler, badge, date, chips, actions);
  return card;
}

async function loadDucks() {
  disposeThumbnails();
  grid.replaceChildren();
  setStatus("Loading...");

  const params = new URLSearchParams({
    q: state.q,
    page: String(state.page),
    limit: String(state.limit),
    approved: state.approved,
  });

  try {
    const response = await fetch(`/ducks/search?${params.toString()}`);
    if (!response.ok) {
      throw new Error("Could not load ducks.");
    }

    const result = await response.json();
    state.page = result.page;

    if (!Array.isArray(result.data) || result.data.length === 0) {
      grid.append(
        el("div", "card empty-card", "No ducks match the current filters."),
      );
    } else {
      for (const duck of result.data) {
        grid.append(renderCard(duck));
      }
    }

    renderPager(pager, result, (page) => {
      state.page = page;
      loadDucks();
    });

    setStatus(`${result.total} duck(s) found.`, "ok");
  } catch (error) {
    grid.replaceChildren();
    pager.replaceChildren();
    setStatus(
      "Could not load ducks. Sign in as an admin and try again.",
      "error",
    );
  }
}

function buildColorSelect(name, value) {
  const select = el("select");
  select.name = name;
  select.required = true;

  const current = String(value || "").toLowerCase();

  for (const color of COLORS) {
    const option = document.createElement("option");
    option.value = color;
    option.textContent = color.charAt(0).toUpperCase() + color.slice(1);
    if (color === current) {
      option.selected = true;
    }
    select.append(option);
  }

  return select;
}

function buildNumberInput(name, value) {
  const input = document.createElement("input");
  input.type = "number";
  input.name = name;
  input.min = "1";
  input.required = true;
  input.value = String(value ?? 1);
  return input;
}

function addSkinRow(list, id, checked) {
  const row = el("label", "skin-row");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.dataset.skinId = id;
  input.checked = Boolean(checked);

  row.append(input, el("span", "", labelFor(id)));
  list.append(row);

  return input;
}

function readColors(form) {
  const colors = {};
  for (const [name] of COLOR_FIELDS) {
    const field = form.elements.namedItem(name);
    colors[name] = field && "value" in field ? field.value : "";
  }
  return colors;
}

function readSkins(form) {
  const skins = {};
  for (const input of form.querySelectorAll("input[data-skin-id]")) {
    skins[input.dataset.skinId] = input.checked;
  }
  return skins;
}

function readDerpy(form) {
  const input = form.querySelector('input[name="derpy"]');
  return Boolean(input?.checked);
}

async function openEditor(duck) {
  const token = ++editorToken;

  editTitle.textContent = `Edit ${duck.name}`;
  editBody.replaceChildren();
  editOverlay.classList.remove("hidden");

  if (previewHandle) {
    previewHandle.dispose();
    previewHandle = null;
  }

  const form = el("form");
  form.id = "duck-form";
  form.noValidate = false;

  const nameInput = document.createElement("input");
  nameInput.name = "name";
  nameInput.required = true;
  nameInput.value = duck.name ?? "";

  const assemblerInput = document.createElement("input");
  assemblerInput.name = "assembler";
  assemblerInput.required = true;
  assemblerInput.value = duck.assembler ?? "";

  const topGrid = el("div", "grid-2");
  topGrid.append(
    labelled("Duck name", nameInput),
    labelled("Assembler", assemblerInput),
  );

  const adjectivesInput = document.createElement("input");
  adjectivesInput.name = "adjectives";
  adjectivesInput.required = true;
  adjectivesInput.value = (duck.adjectives || []).join(", ");

  const bioInput = document.createElement("textarea");
  bioInput.name = "bio";
  bioInput.required = true;
  bioInput.value = duck.bio ?? "";

  const colorsFieldset = document.createElement("fieldset");
  colorsFieldset.append(el("legend", "", "Duck Parts Colors"));
  const colorsGrid = el("div", "grid-2 duck-colors");
  for (const [name, label] of COLOR_FIELDS) {
    colorsGrid.append(
      labelled(label, buildColorSelect(name, duck.body?.[name])),
    );
  }
  colorsFieldset.append(colorsGrid);

  const derpyRow = el("label", "inline-check");
  const derpyInput = document.createElement("input");
  derpyInput.type = "checkbox";
  derpyInput.name = "derpy";
  derpyInput.checked = Boolean(duck.derpy);
  derpyRow.append(derpyInput, document.createTextNode("Derpy"));

  const previewShell = el("section", "preview-shell");
  previewShell.setAttribute("aria-label", "Duck preview");
  previewShell.append(
    el("h2", "", "3D Preview"),
    el(
      "p",
      "muted",
      "Updates as you change colors, derpy mode, or skins.",
    ),
  );
  const previewEl = el("div", "duck-preview");
  previewEl.setAttribute("role", "img");
  previewEl.setAttribute("aria-label", "Spinning 3D duck preview");
  previewShell.append(previewEl);

  const dateInput = document.createElement("input");
  dateInput.type = "date";
  dateInput.name = "date";
  dateInput.required = true;
  dateInput.value = formatDate(duck.date);

  const statsGrid = el("div", "grid-2");
  statsGrid.append(
    labelled("Strength", buildNumberInput("strength", duck.stats?.strength)),
    labelled("Health", buildNumberInput("health", duck.stats?.health)),
    labelled("Focus", buildNumberInput("focus", duck.stats?.focus)),
    labelled(
      "Intelligence",
      buildNumberInput("intelligence", duck.stats?.intelligence),
    ),
  );

  const kindnessInput = buildNumberInput("kindness", duck.stats?.kindness);

  const skinsFieldset = document.createElement("fieldset");
  skinsFieldset.append(el("legend", "", "Skins"));
  skinsFieldset.append(
    el(
      "p",
      "muted",
      "Toggle existing skins, or add a new skin id for this duck.",
    ),
  );

  const skinsList = el("div", "skins-list");
  const knownIds = new Set();

  for (const skin of catalogue) {
    knownIds.add(skin.id);
    addSkinRow(skinsList, skin.id, duck.notes?.skins?.[skin.id]);
  }
  for (const id of Object.keys(duck.notes?.skins || {})) {
    if (!knownIds.has(id)) {
      addSkinRow(skinsList, id, duck.notes?.skins?.[id]);
    }
  }
  skinsFieldset.append(skinsList);

  const skinAddRow = el("div", "skin-add");
  const newSkinInput = document.createElement("input");
  newSkinInput.id = "new-skin";
  newSkinInput.placeholder = "new_skin_id";
  newSkinInput.setAttribute("aria-label", "New skin id");
  const addSkinButton = el("button", "secondary", "Add skin");
  addSkinButton.type = "button";
  skinAddRow.append(
    labelled("New skin id", newSkinInput),
    addSkinButton,
  );
  skinsFieldset.append(skinAddRow);

  const actions = el("div", "actions");
  const saveButton = el("button", "", "Save");
  saveButton.type = "submit";
  const deleteButton = el("button", "danger", "Delete");
  deleteButton.type = "button";
  actions.append(saveButton, deleteButton);

  const formStatus = el("small", "muted");
  formStatus.id = "form-status";

  form.append(
    topGrid,
    labelled("Adjectives (comma separated)", adjectivesInput),
    labelled("Bio", bioInput),
    colorsFieldset,
    derpyRow,
    previewShell,
    labelled("Date", dateInput),
    statsGrid,
    labelled("Kindness", kindnessInput),
    skinsFieldset,
    actions,
    formStatus,
  );

  editBody.append(form);

  let localPreview = null;

  const syncPreview = () => {
    localPreview?.updateColors(readColors(form));
    localPreview?.updateDerpy(readDerpy(form));
    localPreview?.updateSkins(readSkins(form));
  };

  for (const select of form.querySelectorAll(".duck-colors select")) {
    select.addEventListener("change", syncPreview);
  }
  derpyInput.addEventListener("change", syncPreview);
  skinsList.addEventListener("change", syncPreview);

  addSkinButton.addEventListener("click", () => {
    const id = newSkinInput.value.trim().toLowerCase();
    if (!/^[a-z0-9_]{1,40}$/.test(id)) {
      setEditorStatus(
        form,
        "Skin ids must be lowercase letters, numbers, or underscores (max 40).",
        "error",
      );
      return;
    }

    const existing = Array.from(
      form.querySelectorAll("input[data-skin-id]"),
    ).find((input) => input.dataset.skinId === id);

    if (existing) {
      existing.checked = true;
    } else {
      addSkinRow(skinsList, id, true);
    }

    newSkinInput.value = "";
    setEditorStatus(form, `${labelFor(id)} enabled.`, "ok");
    syncPreview();
  });

  try {
    const handle = await createDuckPreview(previewEl, {
      colors: duck.body || {},
      derpy: Boolean(duck.derpy),
      skins: duck.notes?.skins || {},
    });

    if (token !== editorToken) {
      handle?.dispose();
    } else {
      localPreview = handle;
      previewHandle = handle;
    }
  } catch (error) {
    previewEl.textContent = "3D preview unavailable.";
    previewEl.classList.add("muted");
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const dateValue = String(dateInput.value || "");
    const parsedDate = dateValue ? new Date(dateValue) : null;
    if (!parsedDate || Number.isNaN(parsedDate.getTime())) {
      setEditorStatus(form, "Choose a valid date.", "error");
      return;
    }

    const statValue = (name) => {
      const field = form.elements.namedItem(name);
      const value = field && "value" in field ? Number(field.value) : 1;
      return Number.isFinite(value) && value > 0 ? value : 1;
    };

    const payload = {
      name: nameInput.value.trim(),
      assembler: assemblerInput.value.trim(),
      adjectives: adjectivesInput.value
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean),
      body: readColors(form),
      derpy: readDerpy(form),
      bio: bioInput.value.trim(),
      date: parsedDate.toISOString(),
      stats: {
        strength: statValue("strength"),
        health: statValue("health"),
        focus: statValue("focus"),
        intelligence: statValue("intelligence"),
        kindness: statValue("kindness"),
      },
      notes: { skins: readSkins(form) },
    };

    saveButton.disabled = true;
    setEditorStatus(form, "Saving...");

    try {
      const response = await fetch(`/ducks/${duck._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error("Request failed.");
      }

      setEditorStatus(form, "Saved.", "ok");
      closeEditor();
      await loadDucks();
    } catch (error) {
      setEditorStatus(
        form,
        "Could not save. Check the fields and try again.",
        "error",
      );
      saveButton.disabled = false;
    }
  });

  deleteButton.addEventListener("click", () => {
    pendingDelete = { id: duck._id, name: duck.name };
    deleteName.textContent = duck.name;
    deleteOverlay.classList.remove("hidden");
  });
}

function closeEditor() {
  editorToken += 1;
  editOverlay.classList.add("hidden");
  editBody.replaceChildren();
  if (previewHandle) {
    previewHandle.dispose();
    previewHandle = null;
  }
}

deleteYes.addEventListener("click", async () => {
  if (!pendingDelete) {
    return;
  }

  deleteYes.disabled = true;

  try {
    const response = await fetch(`/ducks/${pendingDelete.id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
    });

    if (!response.ok) {
      throw new Error("Request failed.");
    }

    deleteOverlay.classList.add("hidden");
    pendingDelete = null;
    closeEditor();
    await loadDucks();
  } catch (error) {
    setStatus("Could not delete that duck.", "error");
  } finally {
    deleteYes.disabled = false;
  }
});

deleteNo.addEventListener("click", () => {
  pendingDelete = null;
  deleteOverlay.classList.add("hidden");
});

editClose.addEventListener("click", closeEditor);

searchInput.addEventListener(
  "input",
  debounce(() => {
    state.q = searchInput.value.trim();
    state.page = 1;
    loadDucks();
  }, 300),
);

approvedFilter.addEventListener("change", () => {
  state.approved = approvedFilter.value;
  state.page = 1;
  loadDucks();
});

pageSizeSelect.addEventListener("change", () => {
  state.limit = Number(pageSizeSelect.value) || 20;
  state.page = 1;
  loadDucks();
});

refreshButton.addEventListener("click", loadDucks);

loadCatalogue();
loadDucks();
