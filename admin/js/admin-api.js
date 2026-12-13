window.FibaAdmin = (() => {
  let csrfToken = "";

  async function request(url, options = {}) {
    const headers = new Headers(options.headers || {});
    const method = (options.method || "GET").toUpperCase();
    if (csrfToken && !["GET", "HEAD", "OPTIONS"].includes(method)) {
      headers.set("X-CSRF-Token", csrfToken);
    }

    let response;
    try {
      response = await fetch(url, { ...options, headers, credentials: "same-origin" });
    } catch {
      throw new Error("Cannot reach the PHP backend. Make sure XAMPP Apache and MySQL are running.");
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      throw new Error("The PHP API did not return JSON. Check that Apache is serving the FIBA project.");
    }

    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error("The PHP backend returned an invalid response. Check the Apache error log and try again.");
    }
    if (response.status === 401) {
      window.location.replace("login.html");
      throw new Error(result.message || "Please sign in again.");
    }
    if (!response.ok) {
      throw new Error(result.message || "The request could not be completed.");
    }
    return result;
  }

  async function initialize() {
    const result = await request("api.php?action=me");
    csrfToken = result.csrfToken;
    document.querySelectorAll("[data-admin-name]").forEach((element) => {
      element.textContent = result.user.username;
    });
    document.querySelectorAll("[data-admin-avatar]").forEach((element) => {
      element.textContent = result.user.username.charAt(0).toUpperCase();
    });
    return result;
  }

  function showError(message) {
    const status = document.querySelector("[data-api-status]");
    if (status) {
      status.textContent = message;
      status.classList.remove("alert-success");
      status.classList.add("alert-danger");
      status.classList.remove("d-none");
      status.setAttribute("role", "alert");
    }
  }

  function showSuccess(message) {
    const status = document.querySelector("[data-api-status]");
    if (status) {
      status.textContent = message;
      status.classList.remove("d-none", "alert-danger");
      status.classList.add("alert-success");
      status.setAttribute("role", "status");
    }
  }

  return { request, initialize, showError, showSuccess };
})();
