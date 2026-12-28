const intro = document.querySelector('.desk-intro');
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');

if (typeof intro.showModal === 'function' && !motionPreference.matches && !location.hash) {
  const canvas = intro.querySelector('.desk-frame');
  createDeveloperRenderer(canvas, developerScene).then(render => {
    if (render && !motionPreference.matches && !location.hash) startIntro(canvas, render);
  }).catch(error => {
    if (intro.open) intro.close();
    console.error('The 3D introduction could not start.', error);
  });
}

function startIntro(canvas, render) {
  function smoothStep(start, end, value) {
    const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
    return t * t * (3 - 2 * t);
  }
  const lastFrame = developerScene.frameCount - 1;
  const timelineLength = lastFrame + 7;
  let progress = 0, angle = 0, targetAngle = 0;
  let request = 0, lastTime = 0;
  let dragX = null;
  let blinkStart = performance.now() + 1400, blinkTimer = 0;
  intro.showModal();
  function finish() {
    cancelAnimationFrame(request);
    clearTimeout(blinkTimer);
    intro.close();
    const heading = document.getElementById('hero-title');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  function schedule() {
    if (intro.open && !request) request = requestAnimationFrame(paint);
  }
  function paint(time) {
    request = 0;
    const travel = Math.max(1,intro.scrollHeight-intro.clientHeight);
    const target = Math.min(1,Math.max(0,intro.scrollTop/travel));
    const elapsed = Math.min(32,lastTime ? time-lastTime : 16);
    lastTime = time;
    const delta = target-progress;
    const framesPerSecond = progress * timelineLength < 36 ? 25 : 30;
    const maxStep = elapsed * framesPerSecond / (1000 * timelineLength);
    progress += Math.sign(delta)*Math.min(Math.abs(delta), maxStep);
    const orbitDelta = targetAngle-angle;
    angle += Math.abs(orbitDelta)<.001 ? orbitDelta : orbitDelta*(1-Math.exp(-elapsed/55));
    const blinkTime = time - blinkStart;
    const blink = blinkTime < 0 ? 0 : Math.max(0, Math.min(1, blinkTime / 85, (230 - blinkTime) / 120));
    if (blinkTime >= 230) blinkStart = time + 2700 + Math.random()*1200;
    // Sweep across the character and desk, then align with the laptop screen.
    const cameraSweep = (-.32 + .64 * smoothStep(.05, .57, progress))
      * (1 - smoothStep(.66, .88, progress));
    const manualOrbit = angle * (1 - smoothStep(.72, .94, progress));
    render(Math.min(lastFrame,progress*timelineLength), cameraSweep + manualOrbit, blink);
    intro.style.opacity = Math.min(1,(1-progress)/.07);
    if (progress >= 1-1/travel && target >= 1-1/travel) return finish();
    clearTimeout(blinkTimer);
    if (progress !== target || angle !== targetAngle || time >= blinkStart) schedule();
    else {
      lastTime = 0;
      blinkTimer = setTimeout(schedule, Math.ceil(blinkStart - time));
    }
  }
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    dragX=e.clientX; canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    if (dragX !== null) {
      targetAngle = Math.max(-.65,Math.min(.65,targetAngle+(e.clientX-dragX)*.006));
      dragX=e.clientX;
    } else if (e.movementX > 0) {
      intro.scrollTop += e.movementX*(intro.scrollHeight-intro.clientHeight)/Math.max(1,innerWidth);
    }
    schedule();
  });
  canvas.addEventListener('lostpointercapture', () => {dragX=null;});
  canvas.addEventListener('webglcontextlost', finish, {once:true});
  intro.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',schedule);
  intro.querySelector('.desk-skip').addEventListener('click',finish);
  intro.addEventListener('cancel', e => {e.preventDefault();finish();});
  motionPreference.addEventListener('change', e => {if(e.matches && intro.open)finish();});
  schedule();
}
