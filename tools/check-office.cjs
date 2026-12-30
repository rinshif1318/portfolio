// Run with Node 22+ and Chromium. Screenshots stay in a temporary directory.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { tmpdir } = require('node:os');
const assert = require('node:assert/strict');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const dir = fs.mkdtempSync(path.join(tmpdir(), 'office-check-'));
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(chrome, ['--headless=new','--no-first-run','--no-default-browser-check',
  '--user-data-dir='+path.join(dir,'profile'),'--remote-debugging-port=0','--enable-unsafe-swiftshader',
  pathToFileURL(path.resolve(__dirname,'../index.html')).href+'#about'], {windowsHide:true});
const timeout = setTimeout(()=>{proc.kill(); process.exit(1)},90000);
let started = false;
proc.stderr.on('data', async data => {
  const addr = String(data).match(/DevTools listening on ws:\/\/([^/]+)/);
  if (!addr || started) return;
  started = true;
  try {
    await sleep(600);
    const tabs = await (await fetch('http://'+addr[1]+'/json/list')).json();
    const ws = new WebSocket(tabs.find(t=>t.url.includes('index.html')).webSocketDebuggerUrl);
    await new Promise(resolve=>ws.onopen=resolve);
    const pending = new Map(), errors = [];
    let id = 0;
    ws.onmessage = ({data})=>{
      const m=JSON.parse(data);
      if (m.id) {
        pending.get(m.id)(m);
        pending.delete(m.id);
      }
      if (m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
      if (m.method==='Runtime.consoleAPICalled' && m.params.type==='error')
        errors.push(m.params.args.map(a=>a.value||a.description).join(' '));
    };
    async function call(method,params={}) {
      const m = await new Promise(resolve=>{
        pending.set(++id,resolve);
        ws.send(JSON.stringify({id,method,params}));
      });
      if (m.error) throw Error(m.error.message);
      return m.result;
    }
    async function evaluate(expression) {
      const res=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
      if (res.exceptionDetails) throw Error(res.result.description);
      return res.result.value;
    }
    async function capture(name) {
      const {data}=await call('Page.captureScreenshot',{format:'jpeg',quality:92});
      fs.writeFileSync(path.join(dir,name+'.jpg'),Buffer.from(data,'base64'));
    }
    const size = (width,height,mobile)=>call('Emulation.setDeviceMetricsOverride',{width,height,mobile,deviceScaleFactor:1});
    await call('Runtime.enable');
    console.log('Screenshots',dir);
    await size(920,560,false);
    await evaluate(`(async()=>{
      await Promise.all(['developer-scene.js','vendor/three.js','developer-renderer.js'].map(loadScript));
      intro.showModal();
      window.c=document.querySelector('.desk-frame');
      window.passes=new Map();
      // Inspect actual draw passes without changing the production renderer.
      const add=THREE.Scene.prototype.add;
      THREE.Scene.prototype.add=function(mesh){
        mesh.onAfterRender=(renderer,scene,camera,geometry,material)=>{
          const id=material.uniforms.pass.value;
          const target=renderer.getRenderTarget();
          if(!target || !window.inspectPasses) return;
          const pixels=target.texture.type===1016 ? new Uint16Array(16384) : new Uint8Array(16384);
          renderer.readRenderTargetPixels(target,Math.floor(target.width/2)-32,Math.floor(target.height/2)-32,64,64,pixels);
          const stats=passes.get(id) || {levels:0,previous:null,changed:false};
          stats.levels=Math.max(stats.levels,new Set(pixels).size);
          if(stats.previous && pixels.some((v,i)=>v!==stats.previous[i])) stats.changed=true;
          stats.previous=pixels;
          passes.set(id,stats);
        };
        return add.call(this,mesh);
      };
      window.r=await createDeveloperRenderer(c,developerScene);
      window.inspectPasses=true;
      r.render(32,.18);
      r.render(54,-.15);
      window.inspectPasses=false;
    })()`);
    for (const [frame,angle] of [[0,-.32],[36,0],[45,1.57],[48,Math.PI],[55,-1.57],[60,.4],[72,.62],[90,0],[121,0],[30,.12],[64,.8]]) {
      if(frame===30) await size(390,844,true);
      await evaluate(`(()=>{
        r.render(${frame},${angle});
        if(c.getContext('webgl2').getError()) throw Error('WebGL failure');
        if(document.querySelector('.office-role')) throw Error('Unexpected role tag');
      })()`);
      await capture('view'+frame);
    }
    await size(1100,760,false);
    // Sample a continuous orbit, including the seam at 360 degrees.
    await evaluate(`(()=>{
      for(let i=0;i<=24;i++){
        r.render(38,2*Math.PI*i/24);
        if(document.querySelector('.office-role')) throw Error('Unexpected orbit tag');
      }
    })()`);
    const stats=await evaluate('Object.fromEntries([...passes].map(([i,s])=>[i,s.changed?s.levels:0]))');
    console.log('Distinct samples for glass, floor and shadow',stats);
    for(const id of [1,2,3]) assert(stats[id]>3);
    await evaluate('r.dispose();intro.close();void 0');
    await sleep(100);
    await call('Emulation.setTouchEmulationEnabled',{enabled:true});
    await evaluate('playIntro.click()');
    await sleep(800);
    assert(await evaluate('intro.open && !intro.querySelector("button, .office-role")'));
    const touch=(type,x,y)=>call('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
    for(const [dx,dy] of [[22,0],[0,-26]]) {
      await touch('touchStart',85,500);
      for(let n=1;n<=10;n++) await touch('touchMove',85+dx*n,500+dy*n);
      await touch('touchEnd');
      await sleep(120);
      if(dx) assert.equal(await evaluate('intro.scrollTop'),0);
      else assert(await evaluate('intro.scrollTop>0'));
    }
    await evaluate('intro.scrollTop=intro.scrollHeight');
    for (let i=0;i<85 && await evaluate('intro.open');i++) await sleep(200);
    assert(await evaluate('!intro.open && !document.querySelector(".office-role")'));
    await call('Emulation.setTouchEmulationEnabled',{enabled:false});
    for(const [w,h] of [[390,844],[768,1024],[1440,900]]) {
      await size(w,h,w<800);
      assert(await evaluate('document.documentElement.scrollWidth<=innerWidth'));
    }
    await evaluate('playIntro.click()');
    await sleep(800);
    const mouse=(type,x)=>call('Input.dispatchMouseEvent',{type,x,y:300,button:'left',buttons:type==='mouseReleased'?0:1});
    await mouse('mousePressed',60);
    for(let x=160;x<=1260;x+=100) await mouse('mouseMoved',x);
    await mouse('mouseReleased',1260);
    await sleep(300);
    await capture('drag');
    await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:400,y:300,deltaY:460,deltaX:0});
    await sleep(300);
    assert(await evaluate('intro.scrollTop>0'));
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await sleep(200);
    assert(await evaluate('!intro.open'));
    await evaluate('location.hash=""; void 0');
    await sleep(150);
    await evaluate('openIntro(true)');
    await sleep(350);
    assert(await evaluate('intro.open'));
    for (let i=0;i<85 && await evaluate('intro.open');i++) await sleep(200);
    assert(await evaluate('!intro.open && !document.querySelector(".office-role")'));
    assert.deepEqual(errors,[]);
    console.log('Overlay-free rendering, touch, drag, wheel, replay, scroll completion, Escape and page widths passed.');
    await call('Browser.close');
    ws.close();
  } catch(e) {
    console.error(e);
    process.exitCode=1;
    proc.kill();
  } finally { clearTimeout(timeout); }
});
