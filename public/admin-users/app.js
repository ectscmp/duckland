import { renderPager } from "/shared/pager.js";

const searchInput = document.getElementById("search");
const pageSizeSelect = document.getElementById("page-size");
const refreshButton = document.getElementById("refresh");
const tableEl = document.getElementById("users-table");
const pager = document.getElementById("pager");
const statusEl = document.getElementById("users-status");

const editOverlay = document.getElementById("user-edit-overlay");
const editTitle = document.getElementById("user-edit-title");
const editBody = document.getElementById("user-edit-body");
const editClose = document.getElementById("user-edit-close");

const deleteOverlay = document.getElementById("user-delete-overlay");
const deleteName = document.getElementById("user-delete-name");
const deleteOptions = document.getElementById("user-delete-options");
const deleteYes = document.getElementById("user-delete-yes");
const deleteNo = document.getElementById("user-delete-no");

const state = {
  page: 1,
  limit: 20,
  q: "",
};

let allSkins = [];
let allUsers = [];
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

function debounce(fn, delay) {
  let timer = 0;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), delay);
  };
}

function setStatus(text, kind = "muted") {
  statusEl.className = kind;
  statusEl.textContent = text;
}

async function loadCatalogue() {
  try {
    const response = await fetch("/api/skins");
    if (!response.ok) {
      return;
    }
    const skins = await response.json();
    allSkins = Array.isArray(skins) ? skins : [];
  } catch (error) {
    allSkins = [];
  }
}

async function loadUserOptions() {
  try {
    const response = await fetch("/api/users/options");
    if (!response.ok) {
      return;
    }
    const users = await response.json();
    allUsers = Array.isArray(users) ? users : [];
  } catch (error) {
    allUsers = [];
  }
}

function renderTable(users) {
  tableEl.replaceChildren();

  if (!users.length) {
    tableEl.append(el("div", "card empty-card", "No users found."));
    return;
  }

  const wrap = el("div", "table-wrap");
  const table = el("table", "data-table");
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const label of [
    "Name",
    "Email",
    "Active",
    "Pending",
    "Skins",
    "Actions",
  ]) {
    headRow.append(el("th", "", label));
  }
  thead.append(headRow);

  const tbody = document.createElement("tbody");
  for (const user of users) {
    const row = document.createElement("tr");
    const name = el("td", "", user.displayName || "");
    const email = el("td", "muted", user.email || "");
    const active = el("td", "", String((user.active_ducks || []).length));
    const pending = el("td", "", String((user.pending_ducks || []).length));

    const skinsCell = document.createElement("td");
    const chips = el("div", "chips");
    const skins = Array.isArray(user.skins) ? user.skins : [];
    if (skins.length === 0) {
      chips.append(el("span", "muted", "None"));
    } else {
      for (const skin of skins) {
        const quantity = Number(skin.quantity) || 1;
        chips.append(
          el(
            "span",
            "chip",
            `${skin.name || skin.slug || "Skin"} \u00d7${quantity}`,
          ),
        );
      }
    }
    skinsCell.append(chips);

    const actions = document.createElement("td");
    const actionsWrap = el("div", "actions");
    const editButton = el("button", "secondary", "Edit");
    editButton.type = "button";
    const deleteButton = el("button", "danger", "Delete");
    deleteButton.type = "button";
    editButton.addEventListener("click", () => openEditor(user._id));
    deleteButton.addEventListener("click", () => openDelete(user));
    actionsWrap.append(editButton, deleteButton);
    actions.append(actionsWrap);

    row.append(name, email, active, pending, skinsCell, actions);
    tbody.append(row);
  }

  table.append(thead, tbody);
  wrap.append(table);
  tableEl.append(wrap);
}

async function loadUsers() {
  tableEl.replaceChildren();
  setStatus("Loading users...");

  const params = new URLSearchParams({
    q: state.q,
    page: String(state.page),
    limit: String(state.limit),
  });

  try {
    const response = await fetch(`/api/users?${params.toString()}`);
    if (!response.ok) {
      throw new Error("Could not load users.");
    }

    const result = await response.json();
    state.page = result.page;
    renderTable(Array.isArray(result.data) ? result.data : []);

    renderPager(pager, result, (page) => {
      state.page = page;
      loadUsers();
    });

    setStatus(`${result.total} user(s).`, "ok");
  } catch (error) {
    pager.replaceChildren();
    tableEl.replaceChildren();
    setStatus("Could not load users.", "error");
  }
}

async function openEditor(userId) {
  editTitle.textContent = "Loading user...";
  editBody.replaceChildren();
  editOverlay.classList.remove("hidden");

  try {
    const [userResponse] = await Promise.all([
      fetch(`/api/users/${userId}`),
      loadCatalogue(),
    ]);

    if (!userResponse.ok) {
      throw new Error("Could not load user.");
    }

    const result = await userResponse.json();
    const user = result.user;
    const ducks = Array.isArray(result.ducks) ? result.ducks : [];

    editTitle.textContent = `Edit ${user.displayName || user.email}`;
    editBody.replaceChildren();

    const identity = el("div", "grid-2");
    identity.append(
      el("p", "", `Name: ${user.displayName || "-"}`),
      el("p", "", `Email: ${user.email || "-"}`),
    );

    const fieldset = el("fieldset");
    fieldset.append(el("legend", "", "Assigned skins"));
    fieldset.append(
      el(
        "p",
        "muted",
        "Enter how many copies of each skin this user owns. A user cannot equip more copies than this across their ducks.",
      ),
    );

    const assigned = new Map();
    for (const skin of user.skins || []) {
      if (typeof skin === "string") {
        assigned.set(String(skin), 1);
        continue;
      }

      const skinId = String(skin.skin_id ?? skin._id ?? skin.skinId ?? "");
      if (skinId) {
        assigned.set(skinId, Number(skin.quantity) || 1);
      }
    }

    const list = el("div", "skins-list");
    if (allSkins.length === 0) {
      list.append(el("p", "muted", "No skins exist yet."));
    } else {
      for (const skin of allSkins) {
        const skinId = String(skin._id);
        const row = el("label", "skin-row skin-quantity-row");
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.step = "1";
        input.value = String(assigned.get(skinId) || 0);
        input.dataset.skinId = skinId;
        input.setAttribute("aria-label", `${skin.name || skin.slug} copies`);
        row.append(input, el("span", "", skin.name || skin.slug));
        list.append(row);
      }
    }
    fieldset.append(list);

    const ducksFieldset = el("fieldset");
    ducksFieldset.append(el("legend", "", "Owned ducks"));
    if (ducks.length === 0) {
      ducksFieldset.append(el("p", "muted", "No ducks."));
    } else {
      const ducksList = el("div", "chips");
      for (const duck of ducks) {
        ducksList.append(
          el(
            "span",
            "chip",
            `${duck.name} (${duck.approved ? "approved" : "pending"})`,
          ),
        );
      }
      ducksFieldset.append(ducksList);
    }

    const saveButton = el("button", "", "Save skins");
    saveButton.type = "button";
    const formStatus = el("small", "muted");

    saveButton.addEventListener("click", async () => {
      const skins = [];
      let invalid = false;

      for (const input of fieldset.querySelectorAll(
        "input[data-skin-id]",
      )) {
        const quantity = Number(input.value);
        if (!Number.isFinite(quantity) || quantity < 0 || !Number.isInteger(quantity)) {
          invalid = true;
          break;
        }

        if (quantity > 0) {
          skins.push({
            skin_id: input.dataset.skinId,
            quantity,
          });
        }
      }

      if (invalid) {
        formStatus.className = "error";
        formStatus.textContent = "Quantities must be whole numbers of zero or more.";
        return;
      }

      saveButton.disabled = true;
      formStatus.className = "muted";
      formStatus.textContent = "Saving...";

      try {
        const response = await fetch(`/api/users/${userId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ skins }),
        });

        if (!response.ok) {
          throw new Error("Could not save.");
        }

        formStatus.className = "ok";
        formStatus.textContent = "Saved.";
        await loadUsers();
      } catch (error) {
        formStatus.className = "error";
        formStatus.textContent = "Could not save skins.";
      } finally {
        saveButton.disabled = false;
      }
    });

    editBody.append(identity, fieldset, ducksFieldset, saveButton, formStatus);
  } catch (error) {
    editTitle.textContent = "Edit user";
    editBody.replaceChildren(
      el("p", "error", "Could not load that user."),
    );
  }
}

function openDelete(user) {
  pendingDelete = user;
  deleteName.textContent = `${user.displayName} (${user.email})`;
  deleteOptions.replaceChildren();

  const hasDucks =
    (user.active_ducks || []).length + (user.pending_ducks || []).length > 0;

  if (hasDucks) {
    const modeLabel = el("label");
    const modeSelect = document.createElement("select");
    modeSelect.id = "delete-mode";
    for (const [value, label] of [
      ["cascade", "Delete their ducks too"],
      ["reassign", "Reassign their ducks"],
    ]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      modeSelect.append(option);
    }
    modeLabel.append(document.createTextNode("Duck handling"), modeSelect);

    const targetLabel = el("label");
    const targetSelect = document.createElement("select");
    targetSelect.id = "delete-target";
    for (const target of allUsers) {
      if (String(target._id) === String(user._id)) {
        continue;
      }
      const option = document.createElement("option");
      option.value = target._id;
      option.textContent = target.email
        ? `${target.displayName} (${target.email})`
        : target.displayName;
      targetSelect.append(option);
    }
    targetLabel.append(document.createTextNode("Reassign to"), targetSelect);
    targetLabel.classList.add("hidden");

    modeSelect.addEventListener("change", () => {
      targetLabel.classList.toggle("hidden", modeSelect.value !== "reassign");
    });

    deleteOptions.append(modeLabel, targetLabel);
  }

  deleteOverlay.classList.remove("hidden");
}

deleteYes.addEventListener("click", async () => {
  if (!pendingDelete) {
    return;
  }

  const modeSelect = document.getElementById("delete-mode");
  const targetSelect = document.getElementById("delete-target");
  const params = new URLSearchParams();

  if (modeSelect) {
    params.set("mode", modeSelect.value);
    if (modeSelect.value === "reassign") {
      if (!targetSelect?.value) {
        setStatus("Choose a user to reassign ducks to.", "error");
        return;
      }
      params.set("reassignTo", targetSelect.value);
    }
  }

  deleteYes.disabled = true;

  try {
    const response = await fetch(
      `/api/users/${pendingDelete._id}?${params.toString()}`,
      { method: "DELETE" },
    );

    if (!response.ok) {
      throw new Error("Could not delete user.");
    }

    deleteOverlay.classList.add("hidden");
    pendingDelete = null;
    await loadUsers();
    await loadUserOptions();
  } catch (error) {
    setStatus("Could not delete that user.", "error");
  } finally {
    deleteYes.disabled = false;
  }
});

deleteNo.addEventListener("click", () => {
  pendingDelete = null;
  deleteOverlay.classList.add("hidden");
});

editClose.addEventListener("click", () => {
  editOverlay.classList.add("hidden");
  editBody.replaceChildren();
});

searchInput.addEventListener(
  "input",
  debounce(() => {
    state.q = searchInput.value.trim();
    state.page = 1;
    loadUsers();
  }, 300),
);

pageSizeSelect.addEventListener("change", () => {
  state.limit = Number(pageSizeSelect.value) || 20;
  state.page = 1;
  loadUsers();
});

refreshButton.addEventListener("click", loadUsers);

void loadUserOptions();
loadUsers();
