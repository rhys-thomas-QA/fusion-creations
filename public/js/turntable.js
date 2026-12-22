(() => {
  const TOTAL_FRAMES = 144;
  const PRELOAD_RADIUS = 3;
  // Phones use every third frame to save data.
  const PHONE_FRAME_STEP = 3;
  const OFFSETS = [0, 12, -12];

  const section = document.getElementById('portfolio');
  const images = document.querySelectorAll('.turntable-img');
  if (!section || !images.length) return;

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phoneLayout = window.matchMedia('(max-width: 768px)');
  if (prefersReducedMotion) return;

  const turntables = Array.from(images).map((img, index) => ({
    img,
    folder: img.dataset.folder,
    frames: new Map(),
    currentFrame: -1,
    targetFrame: -1,
    offset: OFFSETS[index] || 0,
  }));

  function normaliseIndex(index) {
    return ((index % TOTAL_FRAMES) + TOTAL_FRAMES) % TOTAL_FRAMES;
  }

  function getFrame(t, index) {
    const frameIndex = normaliseIndex(index);
    if (!t.frames.has(frameIndex)) {
      const frame = new Image();
      frame.src = `img/${t.folder}/frame_${String(frameIndex + 1).padStart(3, '0')}.webp`;
      t.frames.set(frameIndex, frame);
    }
    return t.frames.get(frameIndex);
  }

  function preloadNearbyFrames(t, index) {
    for (let offset = -PRELOAD_RADIUS; offset <= PRELOAD_RADIUS; offset++) {
      getFrame(t, index + offset);
    }
  }

  function showFrame(t, index) {
    const frameIndex = normaliseIndex(index);
    const frame = getFrame(t, frameIndex);
    t.targetFrame = frameIndex;
    if (!phoneLayout.matches) preloadNearbyFrames(t, frameIndex);

    if (frameIndex === t.currentFrame) return;

    if (frame.complete) {
      t.currentFrame = frameIndex;
      t.img.src = frame.src;
      return;
    }

    frame.onload = () => {
      if (frameIndex !== t.targetFrame || frameIndex === t.currentFrame) return;
      t.currentFrame = frameIndex;
      t.img.src = frame.src;
    };
  }

  // On phones the holders are stacked, so each one turns as it crosses the
  // screen and faces forward when it reaches the middle.
  function showPhoneFrames() {
    const windowH = window.innerHeight;

    turntables.forEach((t) => {
      const rect = t.img.getBoundingClientRect();
      if (rect.top > windowH * 1.25 || rect.bottom < 0) return;

      if (!t.phoneFramesRequested) {
        t.phoneFramesRequested = true;
        for (let i = 0; i < TOTAL_FRAMES; i += PHONE_FRAME_STEP) getFrame(t, i);
      }

      const progress = (windowH - rect.top) / (windowH + rect.height);
      const clamped = Math.max(0, Math.min(1, progress));
      const lastStep = TOTAL_FRAMES / PHONE_FRAME_STEP - 1;
      showFrame(t, Math.min(lastStep, Math.round(clamped * TOTAL_FRAMES / PHONE_FRAME_STEP)) * PHONE_FRAME_STEP);
    });
  }

  function onScroll() {
    if (phoneLayout.matches) {
      showPhoneFrames();
      return;
    }

    const rect = section.getBoundingClientRect();
    const windowH = window.innerHeight;
    const progress = 1 - (rect.bottom / (windowH + rect.height));
    const clamped = Math.max(0, Math.min(1, progress));
    const frameIndex = Math.floor(clamped * (TOTAL_FRAMES - 1));

    turntables.forEach((t) => showFrame(t, frameIndex + t.offset));
  }

  function start() {
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some(entry => entry.isIntersecting)) {
        start();
        observer.disconnect();
      }
    }, { rootMargin: '500px 0px' });
    observer.observe(section);
  } else {
    start();
  }
})();
