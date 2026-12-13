document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".staff-card").forEach((card) => {
    card.tabIndex = 0;
  });
  loadStaff();
});

async function loadStaff() {
  try {
    const response = await fetch("../public-content.php?type=staff", { headers: { Accept: "application/json" } });
    const result = await response.json();
    if (!response.ok || !result.ok) return;
    const row = document.querySelector(".staff-card")?.closest(".row");
    if (!row) return;
    row.replaceChildren();
    result.items.forEach((item) => {
      const column = document.createElement("div");
      column.className = "col-md-4";
      const card = document.createElement("article");
      card.className = "staff-card";
      if (item.image) {
        const image = document.createElement("img");
        image.src = `../${item.image}`;
        image.alt = item.name;
        card.append(image);
      }
      const body = document.createElement("div");
      const position = document.createElement("p");
      position.className = "eyebrow blue";
      position.textContent = item.position || "";
      const name = document.createElement("h3");
      name.textContent = item.name || "";
      const qualification = document.createElement("p");
      qualification.textContent = item.qualification || "";
      body.append(position, name, qualification);
      card.append(body);
      column.append(card);
      row.append(column);
    });
  } catch {
    // Keep the static staff profiles visible when the backend is unavailable.
  }
}
