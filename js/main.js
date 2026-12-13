document.addEventListener('DOMContentLoaded', () => {
  const isPageDirectory = window.location.pathname.includes('/pages/');
  const contentEndpoint = isPageDirectory ? '../public-content.php' : 'public-content.php';
  const imagePath = (path) => `${isPageDirectory ? '../' : ''}${path}`;
  const textElement = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = text || '';
    return element;
  };

  const modalImage = document.querySelector('#modalImage');
  document.querySelectorAll('.gallery-image').forEach((button) => {
    button.addEventListener('click', () => {
      if (modalImage) modalImage.src = button.dataset.image.replace('hero8.jpeg', 'hero8.jpg');
    });
  });

  const loadContent = async (type) => {
    try {
      const response = await fetch(`${contentEndpoint}?type=${encodeURIComponent(type)}`, { headers: { Accept: 'application/json' } });
      if (!response.ok) return;
      const result = await response.json();
      if (!result.ok || !Array.isArray(result.items)) return;

      if (type === 'staff') {
        const firstCard = document.querySelector('.staff-card');
        const row = firstCard?.closest('.row');
        if (!row) return;
        row.replaceChildren();
        if (result.items.length === 0) {
          row.append(textElement('p', 'text-muted', 'Staff profiles will be added soon.'));
          return;
        }
        result.items.forEach((item) => {
          const column = textElement('div', 'col-md-4');
          const card = textElement('article', 'staff-card');
          if (item.image) {
            const image = document.createElement('img');
            image.src = imagePath(item.image);
            image.alt = item.name ? `Photo of ${item.name}` : 'Staff photo';
            image.loading = 'lazy';
            card.append(image);
          }
          const body = document.createElement('div');
          body.append(textElement('p', 'eyebrow blue', item.position), textElement('h3', '', item.name), textElement('p', '', item.qualification));
          card.append(body);
          column.append(card);
          row.append(column);
        });
      }

      if (type === 'news') {
        const firstCard = document.querySelector('.news-feature');
        const row = firstCard?.closest('.row');
        if (!row) return;
        row.replaceChildren();
        if (result.items.length === 0) {
          row.append(textElement('p', 'text-muted', 'News and events will be posted here.'));
          return;
        }
        result.items.forEach((item) => {
          const column = textElement('div', 'col-lg-6');
          const card = textElement('article', 'news-feature');
          if (item.image) {
            const image = document.createElement('img');
            image.src = imagePath(item.image);
            image.alt = '';
            image.loading = 'lazy';
            image.className = 'img-fluid mb-3';
            card.append(image);
          }
          if (item.published_at) {
            const date = new Date(`${item.published_at.replace(' ', 'T')}Z`);
            if (!Number.isNaN(date.getTime())) card.append(textElement('p', 'eyebrow blue', date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })));
          }
          card.append(textElement('h3', '', item.title), textElement('p', '', item.body));
          column.append(card);
          row.append(column);
        });
      }

      if (type === 'gallery') {
        const grid = document.querySelector('.gallery-grid');
        if (!grid) return;
        grid.replaceChildren();
        if (result.items.length === 0) {
          grid.append(textElement('p', 'text-muted', 'Gallery photos will be added soon.'));
          return;
        }
        result.items.forEach((item, index) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = `gallery-image${index === 0 ? ' image-one' : index === 1 ? ' image-two' : index === 2 ? ' image-three' : index === 3 ? ' image-four' : ''}`;
          button.dataset.image = imagePath(item.image);
          button.setAttribute('aria-label', `Open gallery image: ${item.title || 'School photo'}`);
          button.style.backgroundImage = `url("${imagePath(item.image)}")`;
          button.dataset.bsToggle = 'modal';
          button.dataset.bsTarget = '#imageModal';
          button.addEventListener('click', () => {
            if (modalImage) modalImage.src = button.dataset.image;
          });
          grid.append(button);
        });
      }
    } catch (error) {
      // Keep the static page content visible when the backend is unavailable.
    }
  };

  ['staff', 'news', 'gallery'].forEach(loadContent);

  document.querySelectorAll('[data-demo-form]').forEach((form) => {
    const honeypot = document.createElement('input');
    honeypot.type = 'text';
    honeypot.name = 'website';
    honeypot.tabIndex = -1;
    honeypot.autocomplete = 'off';
    honeypot.setAttribute('aria-hidden', 'true');
    honeypot.style.cssText = 'position:absolute;left:-10000px;width:1px;height:1px;';
    form.append(honeypot);

    const startedAt = document.createElement('input');
    startedAt.type = 'hidden';
    startedAt.name = 'form_started';
    startedAt.value = String(Math.floor(Date.now() / 1000));
    form.append(startedAt);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const status = form.querySelector('.form-status');
      const button = form.querySelector('button[type="submit"], button:not([type])');
      const data = new FormData();
      const admission = Boolean(form.querySelector('#student'));
      data.set('type', admission ? 'admission' : 'contact');
      data.set('name', form.querySelector('#name')?.value ?? '');
      data.set('student', form.querySelector('#student')?.value ?? '');
      data.set('guardian', form.querySelector('#guardian')?.value ?? '');
      data.set('class', form.querySelector('#class')?.value ?? '');
      data.set('email', form.querySelector('#email')?.value ?? '');
      data.set('phone', form.querySelector('#phone')?.value ?? '');
      data.set('message', form.querySelector('#message')?.value ?? '');
      data.set('website', honeypot.value);
      data.set('form_started', startedAt.value);

      if (button) button.disabled = true;
      status.textContent = 'Sending your enquiry…';
      try {
        const endpoint = isPageDirectory ? '../submit.php' : 'submit.php';
        const tokenResponse = await fetch(endpoint, { headers: { Accept: 'application/json' } });
        const tokenResult = await readPublicApiResponse(tokenResponse);
        if (!tokenResponse.ok || !tokenResult.csrf_token) throw new Error('Unable to initialize secure form.');
        data.set('csrf_token', tokenResult.csrf_token);
        const response = await fetch(endpoint, {
          method: 'POST',
          body: data,
          headers: { Accept: 'application/json' },
        });
        const result = await readPublicApiResponse(response);
        status.textContent = result.message || (response.ok ? 'Your enquiry has been received.' : 'We could not send your enquiry. Please try again.');
        status.setAttribute('role', response.ok ? 'status' : 'alert');
        if (response.ok && result.ok) {
          form.reset();
          startedAt.value = String(Math.floor(Date.now() / 1000));
        }
      } catch (error) {
        status.textContent = 'We could not reach the server. Please try again later or contact the school directly.';
        status.setAttribute('role', 'alert');
      } finally {
        if (button) button.disabled = false;
      }
    });
  });

  async function readPublicApiResponse(response) {
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      throw new Error('The PHP form endpoint did not return JSON. Check that XAMPP is serving the FIBA project.');
    }
    try {
      return await response.json();
    } catch {
      throw new Error('The PHP form endpoint returned an invalid response. Check the Apache error log and try again.');
    }
  }

  const menu = document.querySelector('#siteMenu');
  document.querySelectorAll('#siteMenu .nav-link').forEach((link) => {
    link.addEventListener('click', () => {
      if (menu.classList.contains('show')) bootstrap.Collapse.getOrCreateInstance(menu).hide();
    });
  });
});
