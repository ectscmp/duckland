import { mountDuckThumbnail } from "/shared/duckGallery.js";
import { renderPager } from "/shared/pager.js";

const listEl = document.getElementById("pending-list");
const statusEl = document.getElementById("admin-status");
const refreshBtn = document.getElementById("refresh");
const searchInput = document.getElementById("search");
const pageSizeSelect = document.getElementById("page-size");
const pager = document.getElementById("pager");

const state = {
  page: 1,
  limit: 20,
  q: "",
};

let thumbnailHandles = [];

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

function disposeThumbnails() {
  for (const handle of thumbnailHandles) {
    handle.dispose();
  }
  thumbnailHandles = [];
}

function renderCard(duck) {
  const card = el("article", "card duck-card");

  const thumb = el("div", "duck-thumb");
  thumbnailHandles.push(mountDuckThumbnail(thumb, duck));

  const title = el("h3", "", `${duck.name} by ${duck.assembler}`);

  const bio = el("p", "muted", duck.bio);

  const meta = el(
    "p",
    "statline",
    `Date: ${new Date(duck.date).toLocaleDateString()} | Adjectives: ${(duck.adjectives || []).join(", ")}`,
  );

  const owner = el(
    "p",
    "muted",
    `Owner: ${duck.owner?.displayName || duck.owner?.email || "Unclaimed"}`,
  );

  const skins = duck.skin_equiped ? [duck.skin_equiped] : [];
  const chips = el("div", "chips");
  if (skins.length === 0) {
    chips.append(el("span", "muted", "No skins"));
  } else {
    for (const skin of skins) {
      chips.append(el("span", "chip", skin.name || skin.slug || "Skin"));
    }
  }

  const stats = duck.stats || {};
  const statLine = el(
    "p",
    "statline",
    `STR ${stats.strength ?? "-"} | HP ${stats.health ?? "-"} | FOC ${stats.focus ?? "-"} | INT ${stats.intelligence ?? "-"} | KND ${stats.kindness ?? "-"}`,
  );

  const derpy = el(
    "p",
    "statline",
    `Derpy: ${duck.derpy ? "Yes" : "No"}`,
  );

  const actions = el("div", "actions");

  const approveBtn = el("button", "", "Approve");
  approveBtn.type = "button";

  const denyBtn = el("button", "danger", "Deny");
  denyBtn.type = "button";

  const setBusy = (busy) => {
    approveBtn.disabled = busy;
    denyBtn.disabled = busy;
  };

  denyBtn.addEventListener("click", async () => {
    setBusy(true);
    denyBtn.textContent = "Denying...";

    try {
      const response = await fetch(`/ducks/${duck._id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
      });

      if (!response.ok) {
        throw new Error("Could not deny.");
      }

      await loadPending();
    } catch (error) {
      setBusy(false);
      denyBtn.textContent = "Deny";
      setStatus("Failed to deny a request.", "error");
    }
  });

  approveBtn.addEventListener("click", async () => {
    setBusy(true);
    approveBtn.textContent = "Approving...";

    try {
      const response = await fetch(`/ducks/${duck._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approved: true }),
      });

      if (!response.ok) {
        throw new Error("Could not approve.");
      }

      await loadPending();
    } catch (error) {
      setBusy(false);
      approveBtn.textContent = "Approve";
      setStatus("Failed to approve a request.", "error");
    }
  });

  actions.append(approveBtn, denyBtn);
  card.append(thumb, title, meta, owner, bio, statLine, derpy, chips, actions);
  return card;
}

async function loadPending() {
  disposeThumbnails();
  listEl.replaceChildren();
  setStatus("Loading...");

  const params = new URLSearchParams({
    q: state.q,
    page: String(state.page),
    limit: String(state.limit),
    approved: "false",
  });

  try {
    const response = await fetch(`/ducks/search?${params.toString()}`);
    if (!response.ok) {
      throw new Error("Could not load requests.");
    }

    const result = await response.json();
    state.page = result.page;

    if (!Array.isArray(result.data) || result.data.length === 0) {
      listEl.append(
        el("div", "card empty-card", "No pending requests."),
      );
    } else {
      for (const duck of result.data) {
        listEl.append(renderCard(duck));
      }
    }

    renderPager(pager, result, (page) => {
      state.page = page;
      loadPending();
    });

    setStatus(`${result.total} pending request(s).`, "ok");
  } catch (error) {
    pager.replaceChildren();
    setStatus("Could not load duck requests.", "error");
    listEl.replaceChildren();
  }
}

searchInput.addEventListener(
  "input",
  debounce(() => {
    state.q = searchInput.value.trim();
    state.page = 1;
    loadPending();
  }, 300),
);

pageSizeSelect.addEventListener("change", () => {
  state.limit = Number(pageSizeSelect.value) || 20;
  state.page = 1;
  loadPending();
});

refreshBtn.addEventListener("click", loadPending);

loadPending();
