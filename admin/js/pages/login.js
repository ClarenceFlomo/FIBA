document.addEventListener("DOMContentLoaded", () => {
  const checkbox = document.querySelector("#showPassword");
  checkbox?.addEventListener("change", () => {
    const input = document.querySelector("#password");
    if (input) input.type = checkbox.checked ? "text" : "password";
  });

  const form = document.querySelector("#admin-login-form");
  const status = document.querySelector("[data-login-status]");
  const button = form?.querySelector("button[type='submit']");

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    button.disabled = true;
    status.classList.add("d-none");
    try {
      const csrfResponse = await fetch("api.php?action=csrf", {
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      });
      const csrfResult = await readApiResponse(csrfResponse);
      if (!csrfResponse.ok) throw new Error(csrfResult.message || "Could not prepare sign-in.");
      const response = await fetch("api.php?action=login", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          username: form.elements.username.value,
          password: form.elements.password.value,
          csrf_token: csrfResult.csrfToken,
        }),
      });
      const result = await readApiResponse(response);
      if (!response.ok) throw new Error(result.message || "Sign-in failed.");
      window.location.assign("dashboard.html");
    } catch (error) {
      status.textContent = error.message || "Could not connect to the server.";
      status.classList.remove("d-none");
    } finally {
      button.disabled = false;
    }
  });
});

async function readApiResponse(response) {
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new Error("The PHP API did not return JSON. Check that XAMPP Apache and MySQL are running.");
  }

  try {
    return await response.json();
  } catch {
    throw new Error("The PHP backend returned an invalid response. Check the Apache error log and try again.");
  }
}
