const contentItems = { staff: [], news: [], gallery: [] };

document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll("[data-content-form]").forEach((form) => {
    form.addEventListener("submit", saveContent);
    form.querySelector("[data-cancel-edit]")?.addEventListener("click", () => resetContentForm(form));
  });
  document.addEventListener("click", handleContentAction);
  loadContent();
});

async function loadContent() {
  try {
    await FibaAdmin.initialize();
    const result = await FibaAdmin.request("api.php?action=content");
    contentItems.staff = result.staff;
    contentItems.news = result.news;
    contentItems.gallery = result.gallery;
    renderStaff();
    renderNews();
    renderGallery();
  } catch (error) {
    FibaAdmin.showError(error.message);
  }
}

async function saveContent(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;

  const type = form.dataset.contentForm;
  const id = form.elements.id.value;
  const button = form.querySelector("button[type='submit']");
  button.disabled = true;
  try {
    const result = await FibaAdmin.request(
      `api.php?action=save-content&type=${encodeURIComponent(type)}`,
      { method: "POST", body: new FormData(form) },
    );
    resetContentForm(form);
    FibaAdmin.showSuccess(id ? "Content updated." : "Content added.");
    await refreshContent();
    if (result.id) document.querySelector(`#${type}-rows`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (error) {
    FibaAdmin.showError(error.message);
  } finally {
    button.disabled = false;
  }
}

async function refreshContent() {
  const result = await FibaAdmin.request("api.php?action=content");
  contentItems.staff = result.staff;
  contentItems.news = result.news;
  contentItems.gallery = result.gallery;
  renderStaff();
  renderNews();
  renderGallery();
}

function resetContentForm(form) {
  form.reset();
  form.elements.id.value = "";
  const submit = form.querySelector("button[type='submit']");
  const cancel = form.querySelector("[data-cancel-edit]");
  submit.textContent = form.dataset.contentForm === "staff"
    ? "Add staff member"
    : form.dataset.contentForm === "news"
      ? "Save news story"
      : "Add gallery image";
  cancel?.classList.add("d-none");
}

function makeActionButton(label, action, type, id, className) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.dataset.contentAction = action;
  button.dataset.contentType = type;
  button.dataset.contentId = String(id);
  return button;
}

function actionCell(type, id) {
  const cell = document.createElement("td");
  cell.className = "text-nowrap";
  cell.append(
    makeActionButton("Edit", "edit", type, id, "btn btn-outline-primary btn-sm me-2"),
    makeActionButton("Delete", "delete", type, id, "btn btn-outline-danger btn-sm"),
  );
  return cell;
}

function renderStaff() {
  const rows = document.querySelector("#staff-rows");
  rows.replaceChildren();
  contentItems.staff.forEach((item) => {
    const row = document.createElement("tr");
    const name = document.createElement("td");
    name.textContent = `${item.first_name} ${item.last_name}`;
    const position = document.createElement("td");
    position.textContent = item.position || "";
    const qualification = document.createElement("td");
    qualification.textContent = item.qualification || "";
    row.append(name, position, qualification, actionCell("staff", item.id));
    rows.append(row);
  });
}

function renderNews() {
  const rows = document.querySelector("#news-rows");
  rows.replaceChildren();
  contentItems.news.forEach((item) => {
    const row = document.createElement("tr");
    const title = document.createElement("td");
    title.textContent = item.title;
    const status = document.createElement("td");
    status.textContent = item.status;
    const date = document.createElement("td");
    date.textContent = item.published_at ? new Date(item.published_at).toLocaleString() : "—";
    row.append(title, status, date, actionCell("news", item.id));
    rows.append(row);
  });
}

function renderGallery() {
  const rows = document.querySelector("#gallery-rows");
  rows.replaceChildren();
  contentItems.gallery.forEach((item) => {
    const row = document.createElement("tr");
    const previewCell = document.createElement("td");
    const image = document.createElement("img");
    image.className = "content-thumbnail";
    image.src = `../${item.image_path}`;
    image.alt = item.title;
    previewCell.append(image);
    const title = document.createElement("td");
    title.textContent = item.title;
    const category = document.createElement("td");
    category.textContent = item.category || "";
    row.append(previewCell, title, category, actionCell("gallery", item.id));
    rows.append(row);
  });
}

function handleContentAction(event) {
  const button = event.target.closest("[data-content-action]");
  if (!button) return;
  const { contentAction: action, contentType: type, contentId: id } = button.dataset;
  if (action === "edit") editContent(type, id);
  if (action === "delete") deleteContent(type, id, button);
}

function editContent(type, id) {
  const item = contentItems[type].find((candidate) => String(candidate.id) === id);
  const form = document.querySelector(`[data-content-form="${type}"]`);
  if (!item || !form) return;

  form.elements.id.value = item.id;
  if (type === "staff") {
    form.elements.first_name.value = item.first_name;
    form.elements.last_name.value = item.last_name;
    form.elements.position.value = item.position || "";
    form.elements.qualification.value = item.qualification || "";
  } else if (type === "news") {
    form.elements.title.value = item.title;
    form.elements.body.value = item.body;
    form.elements.status.value = item.status;
  } else {
    form.elements.title.value = item.title;
    form.elements.category.value = item.category || "";
  }

  form.querySelector("button[type='submit']").textContent = "Save changes";
  form.querySelector("[data-cancel-edit]")?.classList.remove("d-none");
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

async function deleteContent(type, id, button) {
  if (!window.confirm("Delete this content item? This cannot be undone.")) return;
  button.disabled = true;
  try {
    await FibaAdmin.request(
      `api.php?action=delete-content&type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`,
      { method: "POST" },
    );
    FibaAdmin.showSuccess("Content deleted.");
    await refreshContent();
  } catch (error) {
    FibaAdmin.showError(error.message);
  } finally {
    button.disabled = false;
  }
}
