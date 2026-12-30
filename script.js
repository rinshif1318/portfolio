const root = document.documentElement;
const themeButton = document.querySelector('.theme-toggle');
const menuButton = document.querySelector('.menu-toggle');
const menu = document.querySelector('#menu');
const links = [...menu.querySelectorAll('a')];

// Draw the sampled surface once per color theme.
function drawSurface() {
  const canvas = document.querySelector('.data-art');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dark = root.dataset.theme === 'dark';
  const ink = dark ? '#91bbff' : '#175bf0';
  const blue = dark ? '#6da5ff' : '#317aff';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.scale(2, 2);
  ctx.strokeStyle = ink;
  function dot(x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
  }

  function point(u, v) {
    const peak = (x, y, w, d) => Math.exp(-(((u - x) / w) ** 2 + ((v - y) / d) ** 2));
    const height = 155 * peak(.6, .42, .172, .31) + 71 * peak(.27, .61, .16, .3)
      + 45 * peak(.88, .72, .14, .32);
    return [12 + 385 * u + 129 * v, 145 - 32 * u + 113 * v - height];
  }

  for (let row = 0; row <= 44; row++) {
    const v = row / 44;
    ctx.beginPath();
    for (let col = 0; col <= 116; col++) {
      ctx.lineTo(...point(col / 116, v));
    }
    ctx.globalAlpha = .14 + .26 * Math.sin(v * Math.PI);
    ctx.lineWidth = .62;
    ctx.stroke();
    ctx.fillStyle = row < 19 ? blue : ink;
    for (let col = 0; col <= 87; col++) {
      const u = col / 87;
      const [x, y] = point(u, v);
      const weight = Math.sin(Math.PI * u) ** .6;
      ctx.globalAlpha = (.22 + .7 * weight) * (.72 + .28 * Math.sin(v * Math.PI));
      dot(x, y, .65 + .48 * weight);
    }
  }
  ctx.setLineDash([2.5, 3.5]);
  ctx.lineWidth = 1;
  for (const [u, v, length] of [[.23, .56, 48], [.60, .42, 0], [.78, .58, 60], [.91, .77, 33]]) {
    const [x, y] = point(u, v);
    ctx.globalAlpha = .65;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - length);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = dark ? '#101722' : '#fff';
    dot(x, y - length, 5);
    ctx.fillStyle = ink;
    dot(x, y - length, 3.4);
  }
  ctx.restore();
}

function setTheme(theme) {
  root.dataset.theme = theme;
  const label = theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme';
  themeButton.title = label;
  themeButton.setAttribute('aria-label', label);
  drawSurface();
}

let savedTheme;
try { savedTheme = localStorage.getItem('portfolio-theme-choice'); } catch {}
setTheme(savedTheme === 'dark' ? 'dark' : 'light');
themeButton.addEventListener('click', () => {
  setTheme(root.dataset.theme === 'light' ? 'dark' : 'light');
  try { localStorage.setItem('portfolio-theme-choice', root.dataset.theme); } catch {}
});

function setMenu(open) {
  menu.classList.toggle('open', open);
  menuButton.setAttribute('aria-expanded', String(open));
  menuButton.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
}
menuButton.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
document.addEventListener('click', event => {
  if (menu.classList.contains('open') && !menuButton.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.classList.contains('open')) {
    setMenu(false);
    menuButton.focus();
  }
});

const sections = links.map(link => document.querySelector(link.hash));
function highlightSection() {
  const atEnd = window.scrollY + innerHeight >= root.scrollHeight - 2;
  const active = atEnd ? links.length - 1 : sections.reduce((last, section, index) =>
    section.getBoundingClientRect().top <= 110 ? index : last, 0);
  if (links[active].hasAttribute('aria-current')) return;
  menu.querySelector('[aria-current]')?.removeAttribute('aria-current');
  links[active].setAttribute('aria-current', 'location');
}
window.addEventListener('scroll', highlightSection, { passive: true });
window.addEventListener('resize', highlightSection);
highlightSection();
document.getElementById('year').textContent = new Date().getFullYear();
