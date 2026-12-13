document.addEventListener("DOMContentLoaded", () => {
  const modalImage = document.querySelector("#modalImage");
  document.querySelectorAll(".gallery-image").forEach((button) => {
    button.addEventListener("click", () => {
      if (modalImage) modalImage.src = button.dataset.image;
    });
  });

  loadGallery();
});

async function loadGallery() {
  try {
    const response = await fetch("../public-content.php?type=gallery", { headers: { Accept: "application/json" } });
    const result = await response.json();
    if (!response.ok || !result.ok) return;
    const grid = document.querySelector(".gallery-grid");
    if (!grid) return;
    grid.replaceChildren();
    result.items.forEach((item, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `gallery-image ${["image-one", "image-two", "image-three", "image-four"][index] || ""}`;
      button.dataset.image = `../${item.image}`;
      button.style.backgroundImage = `url("../${item.image}")`;
      button.dataset.bsToggle = "modal";
      button.dataset.bsTarget = "#imageModal";
      button.addEventListener("click", () => {
        document.querySelector("#modalImage").src = button.dataset.image;
      });
      grid.append(button);
    });
  } catch {
    // Keep the static gallery visible when the backend is unavailable.
  }
}
