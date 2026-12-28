const intro = document.querySelector('.desk-intro');
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');

if (typeof intro.showModal === 'function' && !motionPreference.matches && !location.hash) {
  const canvas = intro.querySelector('.desk-frame');
  const context = canvas.getContext('2d', { alpha: false });
  if (context) startIntro(context);
}

function startIntro(context) {
  const framesPerSheet = 9;
  const lastFrame = 94;
  const timelineFrames = lastFrame + 6;
  const sheets = new Map();
  let displayed = -1;
  let progress = 0;
  let mouseTravel = 0;
  let travel = 1;
  let paintRequest = 0;
  let previousTime = 0;
  let ended = false;

  function finish() {
    ended = true;
    cancelAnimationFrame(paintRequest);
    sheets.clear();
    if (!intro.open) return;
    intro.close();
    const heading = document.getElementById('hero-title');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }

  function schedulePaint() {
    if (!ended && !paintRequest) paintRequest = requestAnimationFrame(paint);
  }

  function loadSheet(index) {
    if (sheets.has(index)) return sheets.get(index);
    const sheet = { image: new Image(), ready: false };
    sheets.set(index, sheet);
    sheet.image.src = 'intro-sheets/desk-' + index + '.jpg';
    sheet.image.decode().then(() => {
      if (ended || sheets.get(index) !== sheet) return;
      sheet.ready = true;
      if (!intro.open) {
        if (motionPreference.matches || location.hash) return finish();
        intro.showModal();
        measure();
      }
      schedulePaint();
    }).catch(() => { if (sheets.get(index) === sheet) finish(); });
    return sheet;
  }

  function paint(time) {
    paintRequest = 0;
    if (!intro.open) return;
    if (mouseTravel) {
      intro.scrollTop += mouseTravel * travel / Math.max(1, innerWidth);
      mouseTravel = 0;
    }
    const target = Math.min(1, Math.max(0, intro.scrollTop / travel));
    const elapsed = Math.min(32, previousTime ? time - previousTime : 16);
    previousTime = time;
    const distance = target - progress;
    // Limit fast gestures to a brisk walk until the character reaches the desk.
    const maxFramesPerSecond = displayed < 36 ? 25 : 35;
    const maxStep = elapsed * maxFramesPerSecond / (1000 * timelineFrames);
    const step = Math.min(Math.abs(distance) * (1 - Math.exp(-elapsed / 55)), maxStep);
    const next = Math.abs(distance) < .001 ? target : progress + Math.sign(distance) * step;
    const frame = Math.min(lastFrame, Math.round(next * timelineFrames));
    const index = Math.floor(frame / framesPerSheet);
    const sheet = loadSheet(index);
    if (!sheet.ready) return; // The decoder schedules the next paint.
    if (frame !== displayed) {
      const tile = frame % framesPerSheet;
      const { width, height } = context.canvas;
      context.drawImage(sheet.image, tile % 3 * width, Math.floor(tile / 3) * height,
        width, height, 0, 0, width, height);
      displayed = frame;
    }
    progress = next;
    intro.style.opacity = Math.min(1, (1 - progress) / .085);
    if (progress >= 1 - 1 / travel && target >= 1 - 1 / travel) return finish();
    for (const key of sheets.keys()) {
      if (Math.abs(key - index) > 1) sheets.delete(key);
    }
    if (index < Math.floor(lastFrame / framesPerSheet)) loadSheet(index + 1);
    if (progress !== target) schedulePaint();
    else previousTime = 0;
  }

  function measure() {
    if (!intro.open) return;
    travel = Math.max(1, intro.scrollHeight - intro.clientHeight);
    schedulePaint();
  }

  intro.addEventListener('scroll', schedulePaint, { passive: true });
  window.addEventListener('resize', measure);
  intro.querySelector('.desk-stage').addEventListener('pointermove', event => {
    if (event.pointerType === 'mouse' && event.movementX > 0 && !event.target.closest('button')) {
      mouseTravel += event.movementX;
      schedulePaint();
    }
  });
  intro.querySelector('.desk-skip').addEventListener('click', finish);
  intro.addEventListener('cancel', event => { event.preventDefault(); finish(); });
  motionPreference.addEventListener('change', event => { if (event.matches) finish(); });
  loadSheet(0);
}
