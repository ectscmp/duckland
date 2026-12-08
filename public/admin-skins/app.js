const grid = document.getElementById("skin-grid");
const statusEl = document.getElementById("skins-status");
const refreshButton = document.getElementById("refresh");
const newSkinButton = document.getElementById("new-skin");

const editOverlay = document.getElementById("skin-edit-overlay");
const editTitle = document.getElementById("skin-edit-title");
const editBody = document.getElementById("skin-edit-body");
const editClose = document.getElementById("skin-edit-close");

const deleteOverlay = document.getElementById("skin-delete-overlay");
const deleteName = document.getElementById("skin-delete-name");
const deleteYes = document.getElementById("skin-delete-yes");
const deleteNo = document.getElementById("skin-delete-no");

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

function setStatus(text, kind = "muted") {
  statusEl.className = kind;
  statusEl.textContent = text;
}

function imageUrl(path) {
  return path ? `/uploads/${path}` : "";
}

function renderCard(skin) {
  const card = el("article", "card");

  const preview = el("div", "skin-image");
  if (skin.imagePath) {
    const image = document.createElement("img");
    image.src = imageUrl(skin.imagePath);
    image.alt = `${skin.name} preview`;
    preview.append(image);
  } else {
    preview.append(el("span", "muted", "No image"));
  }

  const title = el("h3", "", skin.name);
  const slug = el("p", "statline", `Slug: ${skin.slug}`);
  const description = el(
    "p",
    "muted",
    skin.description || "No description.",
  );
  const assigned = el(
    "p",
    "statline",
    `Assigned users: ${skin.assignedUsers ?? 0} | Copies owned: ${skin.assignedCopies ?? 0}`,
  );

  const actions = el("div", "actions");
  const editButton = el("button", "secondary", "Edit");
  editButton.type = "button";
  const deleteButton = el("button", "danger", "Delete");
  deleteButton.type = "button";
  editButton.addEventListener("click", () => openEditor(skin));
  deleteButton.addEventListener("click", () => {
    pendingDelete = skin;
    deleteName.textContent = skin.name;
    deleteOverlay.classList.remove("hidden");
  });
  actions.append(editButton, deleteButton);

  card.append(preview, title, slug, description, assigned, actions);
  return card;
}

async function loadSkins() {
  grid.replaceChildren();
  setStatus("Loading skins...");

  try {
    const response = await fetch("/api/skins");
    if (!response.ok) {
      throw new Error("Could not load skins.");
    }

    const skins = await response.json();
    if (!Array.isArray(skins) || skins.length === 0) {
      grid.append(el("div", "card empty-card", "No skins exist yet."));
    } else {
      for (const skin of skins) {
        grid.append(renderCard(skin));
      }
    }

    setStatus(`${Array.isArray(skins) ? skins.length : 0} skin(s).`, "ok");
  } catch (error) {
    setStatus("Could not load skins.", "error");
  }
}

function openEditor(skin) {
  const isEdit = Boolean(skin);
  editTitle.textContent = isEdit ? `Edit ${skin.name}` : "New skin";
  editBody.replaceChildren();
  editOverlay.classList.remove("hidden");

  const form = document.createElement("form");

  const slugInput = document.createElement("input");
  slugInput.name = "slug";
  slugInput.required = true;
  slugInput.placeholder = "my_skin";
  slugInput.value = skin?.slug || "";
  slugInput.disabled = isEdit;

  const nameInput = document.createElement("input");
  nameInput.name = "name";
  nameInput.required = true;
  nameInput.value = skin?.name || "";

  const descriptionInput = document.createElement("textarea");
  descriptionInput.name = "description";
  descriptionInput.value = skin?.description || "";

  const imageInput = document.createElement("input");
  imageInput.type = "file";
  imageInput.name = "image";
  imageInput.accept = "image/png,image/jpeg,image/webp";

  const removeImage = document.createElement("input");
  removeImage.type = "checkbox";
  removeImage.name = "removeImage";

  const fields = [
    labelled("Slug", slugInput),
    labelled("Name", nameInput),
    labelled("Description", descriptionInput),
    labelled(isEdit ? "Replace image" : "Image", imageInput),
  ];

  if (isEdit) {
    const removeRow = el("label", "inline-check");
    removeRow.append(removeImage, document.createTextNode("Remove current image"));
    fields.push(removeRow);
  }

  const preview = el("p", "muted");
  if (skin?.imagePath) {
    const image = document.createElement("img");
    image.src = imageUrl(skin.imagePath);
    image.alt = `${skin.name} preview`;
    image.className = "skin-edit-preview";
    preview.append(image);
  } else {
    preview.textContent = "No image uploaded.";
  }

  const saveButton = el("button", "", "Save");
  saveButton.type = "submit";
  const formStatus = el("small", "muted");

  form.append(...fields, preview, saveButton, formStatus);
  editBody.append(form);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const data = new FormData();
    if (!isEdit) {
      data.set("slug", slugInput.value.trim().toLowerCase());
    }
    data.set("name", nameInput.value.trim());
    data.set("description", descriptionInput.value.trim());
    if (imageInput.files?.[0]) {
      data.set("image", imageInput.files[0]);
    }
    if (isEdit && removeImage.checked) {
      data.set("removeImage", "true");
    }

    saveButton.disabled = true;
    formStatus.className = "muted";
    formStatus.textContent = "Saving...";

    try {
      const response = await fetch(
        isEdit ? `/api/skins/${skin._id}` : "/api/skins",
        {
          method: isEdit ? "PATCH" : "POST",
          body: data,
        },
      );

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "Could not save skin.");
      }

      editOverlay.classList.add("hidden");
      editBody.replaceChildren();
      await loadSkins();
    } catch (error) {
      formStatus.className = "error";
      formStatus.textContent =
        error instanceof Error ? error.message : "Could not save skin.";
      saveButton.disabled = false;
    }
  });
}

function labelled(text, control) {
  const label = el("label");
  label.append(document.createTextNode(text), control);
  return label;
}

newSkinButton.addEventListener("click", () => openEditor(null));
refreshButton.addEventListener("click", loadSkins);

editClose.addEventListener("click", () => {
  editOverlay.classList.add("hidden");
  editBody.replaceChildren();
});

deleteYes.addEventListener("click", async () => {
  if (!pendingDelete) {
    return;
  }

  deleteYes.disabled = true;

  try {
    const response = await fetch(`/api/skins/${pendingDelete._id}`, {
      method: "DELETE",
    });

    if (!response.ok) {
      throw new Error("Could not delete skin.");
    }

    deleteOverlay.classList.add("hidden");
    pendingDelete = null;
    await loadSkins();
  } catch (error) {
    setStatus("Could not delete that skin.", "error");
  } finally {
    deleteYes.disabled = false;
  }
});

deleteNo.addEventListener("click", () => {
  pendingDelete = null;
  deleteOverlay.classList.add("hidden");
});

loadSkins();
