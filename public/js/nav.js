(() => {
  const year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();

  const header = document.querySelector('.site-header');
  const button = document.getElementById('menu-toggle');
  const menu = document.getElementById('mobile-menu');
  if (!header || !button || !menu) return;

  function setMenu(open) {
    menu.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    header.classList.toggle('is-open', open);
  }

  button.addEventListener('click', () => setMenu(menu.hidden));
  menu.addEventListener('click', (event) => {
    if (event.target.closest('a')) setMenu(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || menu.hidden) return;
    setMenu(false);
    button.focus();
  });
  window.matchMedia('(min-width: 900px)').addEventListener('change', () => setMenu(false));

  // Over a photo the header is see-through until the page scrolls.
  const photoTop = document.querySelector('.photo-top');
  if (!header.classList.contains('site-header--photo') || !photoTop) return;
  const mark = document.createElement('span');
  mark.className = 'scroll-mark';
  photoTop.prepend(mark);
  new IntersectionObserver(([entry]) => {
    header.classList.toggle('is-top', entry.isIntersecting);
  }).observe(mark);
})();
