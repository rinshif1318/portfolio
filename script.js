const themeButton = document.querySelector('.theme-toggle');
const root = document.documentElement;
function setTheme(theme) {
  root.dataset.theme = theme;
  themeButton.textContent = theme === 'light' ? '☾' : '☀';
  themeButton.setAttribute('aria-label', theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
  try { localStorage.setItem('portfolio-theme', theme); } catch {}
}
let savedTheme;
try { savedTheme = localStorage.getItem('portfolio-theme'); } catch {}
setTheme(savedTheme === 'light' ? 'light' : 'dark');
themeButton.addEventListener('click', () => setTheme(root.dataset.theme === 'light' ? 'dark' : 'light'));
const menuButton = document.querySelector('.menu-toggle');
const menu = document.querySelector('#menu');
function closeMenu() {
  menu.classList.remove('open');
  menuButton.setAttribute('aria-expanded', 'false');
  menuButton.setAttribute('aria-label', 'Open navigation');
}
menuButton.addEventListener('click', () => {
  if (menu.classList.contains('open')) closeMenu();
  else {
    menu.classList.add('open');
    menuButton.setAttribute('aria-expanded', 'true');
    menuButton.setAttribute('aria-label', 'Close navigation');
  }
});
menu.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu(); });
document.getElementById('year').textContent = new Date().getFullYear();

const glow = document.querySelector('.mouse-glow');
const glowEnabled = matchMedia('screen and (any-hover: hover) and (prefers-reduced-motion: no-preference)');
let glowPaint = 0;
let glowX = 0;
let glowY = 0;

function hideGlow() {
  cancelAnimationFrame(glowPaint);
  glowPaint = 0;
  glow.hidden = true;
}

document.addEventListener('pointermove', event => {
  if (event.target.closest('.desk-intro')) return;
  if (event.pointerType !== 'mouse' || !glowEnabled.matches) {
    hideGlow();
    return;
  }
  glowX = event.clientX;
  glowY = event.clientY;
  if (!glowPaint) glowPaint = requestAnimationFrame(() => {
    glowPaint = 0;
    glow.style.transform = `translate(${glowX}px, ${glowY}px) translate(-50%, -50%)`;
    glow.hidden = false;
  });
});
document.documentElement.addEventListener('pointerleave', hideGlow);
window.addEventListener('blur', hideGlow);
glowEnabled.addEventListener('change', hideGlow);
