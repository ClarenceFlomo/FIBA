const enquiryStatuses = {
  admission: ["applied", "admitted", "rejected", "accepted", "withdrawn"],
  contact: ["new", "reviewing", "resolved"],
};

const admissionStatusLabels = {
  applied: "Applied",
  admitted: "Admitted",
  rejected: "Rejected",
  accepted: "Accepted",
  withdrawn: "Withdrawn",
};

document.addEventListener("DOMContentLoaded", () => {
  document.querySelector("#enquiry-search").addEventListener("input", filterEnquiries);
  document.querySelector("#admission-import-form").addEventListener("submit", importApplicants);
  document.querySelector("[data-close-applicant]").addEventListener("click", () => {
    document.querySelector("#applicant-dialog").close();
  });
  document.querySelector("#applicant-dialog").addEventListener("click", (event) => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  });
  loadEnquiries();
});

async function loadEnquiries() {
  try {
    await FibaAdmin.initialize();
    await refreshEnquiries();
  } catch (error) {
    FibaAdmin.showError(error.message);
  }
}

async function refreshEnquiries() {
  const result = await FibaAdmin.request("api.php?action=enquiries");
  renderAdmissionCounts(result.admission_counts, result.admission_total);
  renderEnquiries("admission", result.admissions, document.querySelector("#admission-rows"));
  renderEnquiries("contact", result.contacts, document.querySelector("#contact-rows"));
  document.querySelector("#admission-result-count").textContent = `(${result.admissions.length} shown)`;
  filterEnquiries({ currentTarget: document.querySelector("#enquiry-search") });
}

function renderAdmissionCounts(counts, total) {
  const container = document.querySelector("#admission-counts");
  container.replaceChildren();
  const values = [["Total applicants", total], ...Object.entries(admissionStatusLabels).map(([status, label]) => [label, counts[status] || 0])];
  values.forEach(([label, count]) => {
    const column = document.createElement("div");
    column.className = "col-6 col-md-4 col-xl-2";
    const card = document.createElement("div");
    card.className = "admission-count-card h-100";
    const number = document.createElement("strong");
    number.textContent = String(count);
    const caption = document.createElement("span");
    caption.textContent = label;
    card.append(number, caption);
    column.append(card);
    container.append(column);
  });
}

function cell(value) {
  const element = document.createElement("td");
  element.textContent = value == null ? "" : String(value);
  return element;
}

function renderEnquiries(type, enquiries, tbody) {
  tbody.replaceChildren();
  enquiries.forEach((enquiry) => {
    const row = document.createElement("tr");
    row.append(cell(new Date(enquiry.created_at).toLocaleString()));
    if (type === "admission") {
      row.append(
        cell(enquiry.student_name),
        cell(enquiry.date_of_birth || ""),
        cell(enquiry.gender ? enquiry.gender.replaceAll("_", " ") : ""),
        cell(enquiry.class_applied),
        cell(enquiry.guardian_name),
      );
    } else {
      row.append(cell(enquiry.name));
    }

    const contact = document.createElement("td");
    const email = document.createElement("a");
    email.href = `mailto:${encodeURIComponent(enquiry.email)}`;
    email.textContent = enquiry.email;
    contact.append(email);
    if (enquiry.phone) {
      const phone = document.createElement("div");
      phone.textContent = enquiry.phone;
      contact.append(phone);
    }
    if (type === "contact") row.append(contact, cell(enquiry.message));
    else row.append(contact);

    const statusCell = document.createElement("td");
    const select = document.createElement("select");
    select.className = "form-select form-select-sm mb-2";
    select.setAttribute("aria-label", `Status for ${type === "admission" ? enquiry.student_name : enquiry.name}`);
    enquiryStatuses[type].forEach((status) => {
      const option = document.createElement("option");
      option.value = status;
      option.textContent = type === "admission" ? admissionStatusLabels[status] : status.charAt(0).toUpperCase() + status.slice(1);
      select.append(option);
    });
    select.value = enquiry.status;

    const save = document.createElement("button");
    save.type = "button";
    save.className = "btn btn-primary btn-sm";
    save.textContent = "Save";
    save.addEventListener("click", () => updateEnquiryStatus(type, enquiry.id, select, save));
    statusCell.append(select, save);
    row.append(statusCell);

    if (type === "admission") {
      const viewCell = document.createElement("td");
      const view = document.createElement("button");
      view.type = "button";
      view.className = "btn btn-outline-primary btn-sm";
      view.textContent = "View";
      view.addEventListener("click", () => showApplicant(enquiry));
      viewCell.append(view);
      row.append(viewCell);
    }
    tbody.append(row);
  });
}

function showApplicant(applicant) {
  const details = document.querySelector("#applicant-details");
  details.replaceChildren();
  const fields = [
    ["Student", applicant.student_name],
    ["Date of birth", applicant.date_of_birth || "Not provided"],
    ["Gender", applicant.gender ? applicant.gender.replaceAll("_", " ") : "Not provided"],
    ["Class applied for", applicant.class_applied],
    ["Parent or guardian", applicant.guardian_name],
    ["Email", applicant.email],
    ["Phone", applicant.phone || "Not provided"],
    ["Application status", admissionStatusLabels[applicant.status] || applicant.status],
    ["Received", new Date(applicant.created_at).toLocaleString()],
    ["Message", applicant.message || "Not provided"],
  ];
  fields.forEach(([label, value]) => {
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = value == null ? "" : String(value);
    details.append(term, description);
  });
  document.querySelector("#applicant-dialog").showModal();
}

async function updateEnquiryStatus(type, id, select, button) {
  button.disabled = true;
  try {
    await FibaAdmin.request(`api.php?action=enquiry-status&type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: select.value }),
    });
    await refreshEnquiries();
    FibaAdmin.showSuccess("Application status updated.");
  } catch (error) {
    FibaAdmin.showError(error.message);
  } finally {
    button.disabled = false;
  }
}

async function importApplicants(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const file = form.querySelector('input[type="file"]');
  const button = form.querySelector('button[type="submit"]');
  if (!file.files.length) {
    FibaAdmin.showError("Choose a CSV or Excel (.xlsx) file to import.");
    return;
  }
  button.disabled = true;
  try {
    const result = await FibaAdmin.request("api.php?action=import-admissions", {
      method: "POST",
      body: new FormData(form),
    });
    form.reset();
    await refreshEnquiries();
    FibaAdmin.showSuccess(`Imported ${result.imported} applicant${result.imported === 1 ? "" : "s"}.`);
  } catch (error) {
    FibaAdmin.showError(error.message);
  } finally {
    button.disabled = false;
  }
}

function filterEnquiries(event) {
  const query = event.currentTarget.value.trim().toLowerCase();
  document.querySelectorAll("#admission-rows tr, #contact-rows tr").forEach((row) => {
    row.hidden = !row.textContent.toLowerCase().includes(query);
  });
}
