const intro = document.querySelector('.desk-intro');
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const playIntro = document.querySelector('.intro-toggle');
const scripts = new Map();

function loadScript(src) {
  if (!scripts.has(src)) {
    scripts.set(src, new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = () => {
        scripts.delete(src);
        reject(new Error('Cannot load ' + src));
      };
      document.head.append(script);
    }));
  }
  return scripts.get(src);
}

async function openIntro(autoplay) {
  if (playIntro.disabled || playIntro.hidden || intro.open) return;
  const canvas = intro.querySelector('canvas');
  playIntro.disabled = true;
  intro.style.opacity = 1;
  intro.classList.add('loading');
  intro.showModal();
  intro.scrollTop = 0;

  // Keep navigation available during slow connections and on devices without WebGL.
  const loading = new AbortController();
  const { signal } = loading;
  const bypass = () => intro.close();
  motionPreference.addEventListener('change', bypass, { signal });
  window.addEventListener('hashchange', bypass, { signal });
  const timeout = setTimeout(bypass, 8000);
  try {
    await Promise.all(['developer-scene.js', 'vendor/three.js', 'developer-renderer.js'].map(loadScript));
    if (!intro.open) return;
    const { render, dispose } = await createDeveloperRenderer(canvas, developerScene);
    if (!intro.open) return dispose();
    intro.addEventListener('close', dispose, { once: true });
    startIntro(canvas, render, autoplay);
  } catch (error) {
    bypass();
    console.error('Office animation unavailable.', error);
  } finally {
    clearTimeout(timeout);
    loading.abort();
    intro.classList.remove('loading');
    playIntro.disabled = false;
  }
}

if (typeof intro.showModal === 'function') {
  playIntro.hidden = motionPreference.matches;
  motionPreference.addEventListener('change', () => { playIntro.hidden = motionPreference.matches; });
  playIntro.addEventListener('click', () => openIntro(false));
  if (!location.hash) openIntro(true);
}

// Shared by the camera and character animations.
function smoothStep(start, end, value) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

function startIntro(canvas, render, autoplay = false) {
  const lastFrame = developerScene.frameCount - 1;
  const timelineLength = lastFrame + 7;
  let progress = 0, angle = 0, targetAngle = 0;
  let request = 0, lastTime = 0;
  let dragX = null, pointerId = null;
  let blinkStart = performance.now() + 1400;
  const controls = new AbortController();
  const { signal } = controls;
  function finish() {
    cancelAnimationFrame(request);
    controls.abort();
    intro.close();
    const destination = autoplay ? document.getElementById('hero-title') : playIntro;
    destination.focus({ preventScroll: true });
  }
  function paint(time) {
    const travel = Math.max(1,intro.scrollHeight-intro.clientHeight);
    const target = Math.min(1,Math.max(0,intro.scrollTop/travel));
    const elapsed = Math.min(100,lastTime ? time-lastTime : 16);
    lastTime = time;
    const delta = target-progress;
    const framesPerSecond = progress * timelineLength < 36 ? 25 : 30;
    const maxStep = elapsed * framesPerSecond / (1000 * timelineLength);
    if (autoplay) {
      // Play the full take on entry. Scrolling can move ahead without stalling it.
      progress = Math.min(1, progress + maxStep * (target > progress ? 2 : .82));
    } else {
      progress += Math.sign(delta)*Math.min(Math.abs(delta), maxStep);
    }
    const orbitDelta = targetAngle-angle;
    angle += Math.abs(orbitDelta)<.001 ? orbitDelta : orbitDelta*(1-Math.exp(-elapsed/55));
    const blinkTime = time - blinkStart;
    const blink = blinkTime < 0 ? 0 : Math.max(0, Math.min(1, blinkTime / 85, (230 - blinkTime) / 120));
    if (blinkTime >= 230) blinkStart = time + 2700 + Math.random()*1200;
    // Sweep across the character and desk, then align with the laptop screen.
    const cameraSweep = (-.32 + .64 * smoothStep(.05, .57, progress))
      * (1 - smoothStep(.66, .88, progress));
    // Settle via the nearest turn before the close-up, even after several revolutions.
    if (progress <= .72) {
      const turns = Math.round(angle / (2*Math.PI)) * 2*Math.PI;
      angle -= turns;
      targetAngle -= turns;
    }
    const manualOrbit = angle * (1 - smoothStep(.72, .94, progress));
    render(Math.min(lastFrame,progress*timelineLength), cameraSweep + manualOrbit, blink);
    intro.style.opacity = Math.min(1,(1-progress)/.07);
    if (progress >= 1-1/travel && (autoplay || target >= 1-1/travel)) return finish();
    // Keep the office colleagues' quiet typing and breathing alive while visible.
    request = requestAnimationFrame(paint);
  }
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    pointerId = e.pointerId;
    dragX=e.clientX; canvas.setPointerCapture(e.pointerId);
  }, { signal });
  canvas.addEventListener('pointermove', e => {
    if (dragX !== null && pointerId === e.pointerId) {
      targetAngle += (e.clientX-dragX)*Math.max(.006,Math.PI/canvas.clientWidth);
      dragX=e.clientX;
    } else if (e.pointerType === 'mouse' && !autoplay && e.movementX > 0) {
      intro.scrollTop += e.movementX*(intro.scrollHeight-intro.clientHeight)/Math.max(1,innerWidth);
    }
  }, { signal });
  canvas.addEventListener('lostpointercapture', () => { dragX = pointerId = null; }, { signal });
  canvas.addEventListener('webglcontextlost', finish, { signal });
  window.addEventListener('hashchange', finish, { signal });
  intro.addEventListener('cancel', e => { e.preventDefault(); finish(); }, { signal });
  motionPreference.addEventListener('change', e => { if (e.matches) finish(); }, { signal });
  request = requestAnimationFrame(paint);
}
