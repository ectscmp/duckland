export function renderPager(container, meta, onSelect) {
  container.replaceChildren();

  const { page, totalPages, total } = meta;

  const previous = document.createElement("button");
  previous.type = "button";
  previous.className = "secondary";
  previous.textContent = "Previous";
  previous.disabled = totalPages === 0 || page <= 1;
  previous.addEventListener("click", () => onSelect(page - 1));

  const label = document.createElement("span");
  label.className = "pager-label";
  label.textContent =
    total === 0
      ? "No ducks"
      : `Page ${page} of ${totalPages} · ${total} duck(s)`;

  const next = document.createElement("button");
  next.type = "button";
  next.className = "secondary";
  next.textContent = "Next";
  next.disabled = totalPages === 0 || page >= totalPages;
  next.addEventListener("click", () => onSelect(page + 1));

  container.append(previous, label, next);
}
