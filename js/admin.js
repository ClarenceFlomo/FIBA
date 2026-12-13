document.addEventListener('DOMContentLoaded', () => {
  const sidebar = document.querySelector('.admin-sidebar');
  const overlay = document.querySelector('.admin-overlay');
  const toggle = document.querySelector('.admin-toggle');
  const setMenuOpen = (open) => {
    sidebar?.classList.toggle('is-open', open);
    overlay?.classList.toggle('is-visible', open);
    toggle?.setAttribute('aria-expanded', String(open));
  };
  toggle?.addEventListener('click', () => setMenuOpen(!sidebar?.classList.contains('is-open')));
  overlay?.addEventListener('click', () => setMenuOpen(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setMenuOpen(false);
  });

  document.querySelectorAll('[data-image-preview]').forEach((input) => {
    input.addEventListener('change', () => {
      const preview = document.querySelector(input.dataset.imagePreview);
      const file = input.files?.[0];
      if (!preview) return;
      if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
      if (!file || !file.type.startsWith('image/')) {
        preview.removeAttribute('src');
        preview.dataset.objectUrl = '';
        preview.classList.remove('is-visible');
        return;
      }
      const url = URL.createObjectURL(file);
      preview.src = url;
      preview.dataset.objectUrl = url;
      preview.classList.add('is-visible');
    });
  });

  document.querySelectorAll('[data-confirm]').forEach((form) => {
    form.addEventListener('submit', (event) => {
      if (!window.confirm(form.dataset.confirm || 'Are you sure?')) event.preventDefault();
    });
  });

  document.querySelectorAll('[data-table-search]').forEach((input) => {
    input.addEventListener('input', () => {
      const table = document.querySelector(input.dataset.tableSearch);
      const query = input.value.trim().toLowerCase();
      table?.querySelectorAll('tbody tr').forEach((row) => {
        row.hidden = !row.textContent.toLowerCase().includes(query);
      });
    });
  });

  document.querySelectorAll('[data-password-toggle]').forEach((checkbox) => {
    checkbox.addEventListener('change', () => {
      const input = document.querySelector(checkbox.dataset.passwordToggle);
      if (input) input.type = checkbox.checked ? 'text' : 'password';
    });
  });
});
