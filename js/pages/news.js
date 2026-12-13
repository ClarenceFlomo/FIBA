document.addEventListener("DOMContentLoaded", () => {
  loadNews();
});

async function loadNews() {
  try {
    const response = await fetch("../public-content.php?type=news", { headers: { Accept: "application/json" } });
    const result = await response.json();
    if (!response.ok || !result.ok) return;
    const row = document.querySelector(".news-feature")?.closest(".row");
    if (!row) return;
    row.replaceChildren();
    result.items.forEach((item) => {
      const column = document.createElement("div");
      column.className = "col-lg-6";
      const article = document.createElement("article");
      article.className = "news-feature";
      const date = item.published_at ? new Date(item.published_at.replace(" ", "T")).toLocaleDateString() : "";
      const dateElement = document.createElement("p");
      dateElement.className = "eyebrow blue";
      dateElement.textContent = date;
      const title = document.createElement("h3");
      title.textContent = item.title || "";
      const body = document.createElement("p");
      body.textContent = item.body || "";
      article.append(dateElement, title, body);
      column.append(article);
      row.append(column);
    });
  } catch {
    // Keep the static news visible when the backend is unavailable.
  }
}
