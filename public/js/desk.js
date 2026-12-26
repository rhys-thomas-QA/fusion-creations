(() => {
  const photos = [...document.querySelectorAll('#desk-photos img')];
  const buttons = [...document.querySelectorAll('#client-picker button')];
  const colourInput = document.getElementById('holder-colour');
  const colours = { clearscore: '#e8502a', amex: '#254a72', drivescore: '#7f3fae' };
  let latest = 'clearscore';

  function load(photo) {
    if (!photo.dataset.srcset || photo.naturalWidth) return;
    if (photo.srcset && !photo.complete) return; // Still downloading.
    photo.srcset = photo.dataset.srcset; // Also retries a download that failed.
  }

  async function choose(client) {
    latest = client;
    buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.client === client)));
    colourInput.value = colours[client];
    colourInput.dispatchEvent(new Event('input', { bubbles: true }));

    const next = photos.find((photo) => photo.dataset.client === client);
    load(next);
    try {
      await next.decode();
    } catch (error) {
      return; // Keep the photo that is already showing.
    }
    if (latest !== client) return;
    photos.forEach((photo) => {
      photo.classList.toggle('is-on', photo === next);
      photo.toggleAttribute('aria-hidden', photo !== next);
      if (photo !== next) photo.setAttribute('aria-hidden', 'true');
    });
  }

  buttons.forEach((button) => button.addEventListener('click', () => choose(button.dataset.client)));
  // The other photos wait until the page itself has finished loading.
  if (document.readyState === 'complete') photos.forEach(load);
  else window.addEventListener('load', () => photos.forEach(load), { once: true });

  // The 3D designer is large, so it loads when someone gets near it.
  const designer = document.getElementById('designer');
  let loading = null;

  window.fcShowDesignerFallback = () => {
    document.getElementById('designer-fallback').hidden = false;
    document.getElementById('designer-hint').hidden = true;
    document.getElementById('three-container').hidden = true;
    document.getElementById('download-preview').hidden = true;
  };

  const loadScript = (src) => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    setTimeout(reject, 8000); // Stops a stuck download leaving an empty space.
    document.body.appendChild(script);
  });

  function loadDesigner() {
    loading = loading || loadScript('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js')
      .then(() => loadScript('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js'))
      .then(() => loadScript('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js'))
      .catch(() => {}) // designer.js shows the fallback when three.js is missing.
      .then(() => loadScript('js/designer.js?v=20261226-1'))
      .catch(() => window.fcShowDesignerFallback());
    return loading;
  }

  new IntersectionObserver((entries, observer) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    loadDesigner();
  }, { rootMargin: '600px 0px' }).observe(designer);
  document.querySelectorAll('a[href="#designer"]').forEach((link) => link.addEventListener('click', loadDesigner));
})();
