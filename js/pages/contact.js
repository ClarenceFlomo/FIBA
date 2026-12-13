document.addEventListener("DOMContentLoaded", () => {
  let formLoadedAt = Math.floor(Date.now() / 1000);
  document.querySelectorAll("[data-demo-form]").forEach((form) => {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const status = form.querySelector(".form-status");
      const data = new FormData(form);
      data.set("type", "contact");
      data.set("name", form.querySelector("#name")?.value || "");
      data.set("email", form.querySelector("#email")?.value || "");
      data.set("message", form.querySelector("#message")?.value || "");
      data.set("website", "");
      data.set("form_started", String(formLoadedAt));
      const button = form.querySelector("button");
      if (button) button.disabled = true;
      try {
        const tokenResponse = await fetch("../submit.php", { headers: { Accept: "application/json" } });
        const tokenResult = await FibaPublicApi.readJson(tokenResponse);
        if (!tokenResponse.ok) throw new Error(tokenResult.message || "Could not prepare the form.");
        data.set("csrf_token", tokenResult.csrf_token);
        const response = await fetch("../submit.php", {
          method: "POST",
          body: data,
          headers: { Accept: "application/json" },
        });
        const result = await FibaPublicApi.readJson(response);
        if (!response.ok) throw new Error(result.message || "Your message could not be sent.");
        status.textContent = result.message;
        if (response.ok) {
          form.reset();
          formLoadedAt = Math.floor(Date.now() / 1000);
        }
      } catch (error) {
        status.textContent = error.message || "We could not reach the server. Please try again later.";
      } finally {
        if (button) button.disabled = false;
      }
    });
  });

});
