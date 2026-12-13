document.addEventListener("DOMContentLoaded", () => {
  const sidebar = document.querySelector(".admin-sidebar");
  const overlay = document.querySelector(".admin-overlay");
  const toggle = document.querySelector(".admin-toggle");

  const setMenuOpen = (open) => {
    sidebar?.classList.toggle("is-open", open);
    overlay?.classList.toggle("is-visible", open);
    toggle?.setAttribute("aria-expanded", String(open));
  };

  toggle?.addEventListener("click", () => {
    setMenuOpen(!sidebar?.classList.contains("is-open"));
  });
  overlay?.addEventListener("click", () => setMenuOpen(false));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setMenuOpen(false);
  });

  loadDashboard();
});

async function loadDashboard() {
  try {
    await FibaAdmin.initialize();
    const { stats } = await FibaAdmin.request("api.php?action=stats");
    Object.entries(stats).forEach(([key, value]) => {
      const element = document.querySelector(`[data-stat="${key}"]`);
      if (element) element.textContent = String(value);
    });
  } catch (error) {
    FibaAdmin.showError(error.message);
  }
}
