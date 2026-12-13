document.addEventListener("DOMContentLoaded", () => {
  const form = document.querySelector("[data-demo-form]");
  if (form) {
    const classLabel = form.querySelector('label[for="class"]');
    const dateLabel = document.createElement("label");
    dateLabel.htmlFor = "date-of-birth";
    dateLabel.textContent = "Date of birth (optional)";
    const dateInput = document.createElement("input");
    dateInput.id = "date-of-birth";
    dateInput.type = "date";
    dateInput.name = "date_of_birth";
    dateInput.max = new Date().toISOString().slice(0, 10);
    dateInput.autocomplete = "bday";

    const genderLabel = document.createElement("label");
    genderLabel.htmlFor = "gender";
    genderLabel.textContent = "Gender (optional)";
    const genderInput = document.createElement("select");
    genderInput.id = "gender";
    genderInput.name = "gender";
    const genderOptions = [
      ["", "Select gender"],
      ["female", "Female"],
      ["male", "Male"],
      ["other", "Other"],
      ["prefer_not_to_say", "Prefer not to say"],
    ];
    genderOptions.forEach(([value, text]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = text;
      genderInput.append(option);
    });

    classLabel.before(dateLabel, dateInput, genderLabel, genderInput);
  }

  let formLoadedAt = Math.floor(Date.now() / 1000);
  document.querySelectorAll("[data-demo-form]").forEach((form) => {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const status = form.querySelector(".form-status");
      const data = new FormData(form);
      data.set("type", "admission");
      data.set("student", form.querySelector("#student")?.value || "");
      data.set("guardian", form.querySelector("#guardian")?.value || "");
      data.set("class", form.querySelector("#class")?.value || "");
      data.set("email", form.querySelector("#email")?.value || "");
      data.set("date_of_birth", form.querySelector("#date-of-birth")?.value || "");
      data.set("gender", form.querySelector("#gender")?.value || "");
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
        if (!response.ok) throw new Error(result.message || "Your enquiry could not be sent.");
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
