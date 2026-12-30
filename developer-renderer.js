async function createDeveloperRenderer(canvas, scene) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: true });
  renderer.setClearColor(0xe2e9ec, 1);

  // Hair, glasses, skin and clothes must follow the same pose.
  const actors = [];
  const layersToActors = scene.officeMotion.map(([x, y, yaw, kind]) => {
    let index = actors.findIndex(actor => actor.x === x && actor.y === y);
    if (index < 0) {
      index = actors.length;
      actors.push({ x, y, seated: kind === 1, nextBlink: .65 + index * .59 });
    }
    return [x, y, yaw, index];
  });
  const posture = new Float32Array(actors.length * 4);
  const gestures = new Float32Array(actors.length * 4);
  const blinks = new Float32Array(actors.length);
  const actions = new Float32Array(actors.length * 4);

  const vertex = `
    precision highp float;
    in vec3 position, normal, color;
    in vec3 uv;
    out vec3 materialUV;
    in vec4 joints, weights;
    uniform vec4 motionByLayer[${scene.officeMotion.length}];
    uniform vec4 posture[${actors.length}], gestures[${actors.length}];
    uniform float blinks[${actors.length}];
    uniform vec4 actions[${actors.length}];
    uniform highp int pass;
    uniform highp sampler2D skeleton;
    uniform vec3 camera;
    uniform vec4 rotation;
    uniform vec2 projection;
    uniform float orbit;
    uniform vec2 pivot;
    out vec3 tint, surface, worldPosition;
    void main() {
      vec3 point = vec3(0.), direction = vec3(0.);
      if (joints.x == 0. && weights.x == 1.) {
        point = position;
        direction = normal;
      } else for (int k = 0; k < 4; k++) {
        if (weights[k] == 0.) continue;
        int j = int(joints[k]);
        vec4 a = texelFetch(skeleton, ivec2(0,j), 0);
        vec4 b = texelFetch(skeleton, ivec2(1,j), 0);
        vec4 c = texelFetch(skeleton, ivec2(2,j), 0);
        vec4 p = vec4(position, 1.);
        point += weights[k] * vec3(dot(a,p), dot(b,p), dot(c,p));
        direction += weights[k] * vec3(dot(a.xyz,normal), dot(b.xyz,normal), dot(c.xyz,normal));
      }
      // Blend motion in each coworker's local axes, anchoring feet and seated hips.
      if (uv.z >= 2.) {
        vec4 origin = motionByLayer[int(uv.z) - 2];
        vec4 action = actions[int(origin.w)];
        point.z += (joints.y - 128.) * blinks[int(origin.w)] / 12000.;
        point.z += (joints.z - 128.) * action.x / 120.;
        vec4 pose = posture[int(origin.w)], gesture = gestures[int(origin.w)];
        vec2 front = vec2(cos(origin.z), sin(origin.z));
        vec2 side = vec2(-front.y, front.x);
        vec2 offset = point.xy - origin.xy;
        float x = dot(offset, front), y = dot(offset, side);
        float seated = gesture.w;
        float z = point.z + seated * .40;
        float support = smoothstep(mix(.16, .96, seated), mix(1.02, 1.36, seated), z);
        float head = smoothstep(1.39, 1.53, z);
        float shoulders = smoothstep(1.15, 1.39, z) * (1. - head);
        float hand = smoothstep(.10, .32, x) * smoothstep(1.00, 1.13, z)
                   * (1. - smoothstep(1.32, 1.43, z));
        float lift = mix(gesture.x, gesture.y, smoothstep(-.06, .06, y));
        float sway = pose.x * support + pose.y * head;
        float turn = gesture.z * head + action.y * shoulders;
        float tilt = pose.z * shoulders;
        float ct = cos(turn), st = sin(turn);
        point.xy += side * (mix(sway, (.65 - .55 * seated) * pose.x + lift * .38, hand) + st*x + (ct-1.)*y)
                  + front * (tilt*y - st*y + (ct-1.)*x + hand*lift*.52 + action.z*support*(1.-hand));
        point.z += mix(pose.w * support + tilt * y, lift, hand) - action.z*x*head;
        if (joints.w > 0.) {
          float finger = joints.w/45.;
          float tap = sin(action.w + finger*2.2 + sign(y));
          point.z += min(finger,1.) * (.0036*tap + .002);
          point.xy -= front * (.003*(1.-tap));
        }
        direction.xy = ct*direction.xy + st*vec2(-direction.y,direction.x);
      }
      tint = color; materialUV = uv;
      // The screen and keycaps share a single atlas in laptop rest coordinates.
      if (uv.z == -12.) {
        materialUV.xy = vec2(.5-(position.y-.001)/.394, .625-(position.x+1.0165)*(.75/.283));
      } else if (uv.z == -13.) {
        materialUV.xy = vec2(.5-(position.y-.001)/.352, .125+(position.x+.993)*(.25/.12));
      }
      // Rotate the view around the desk, using the animated Blender camera as its base.
      worldPosition = point;
      surface = direction;
      if (pass == 3) {
        // Project along the window light. One texel covers roughly 8 mm.
        gl_Position = vec4((point.x-.48*point.y)/6., (point.z-.46*point.y)/3.5, -point.y/8., 1.);
        if (uv.z == -3. || uv.z == -4. || uv.z == -2. || uv.z == -17.) gl_Position.x = 2.;
        return;
      }
      if (pass == 1) point.y = 10.955 - point.y;
      if (pass == 2) point.z = -.02 - point.z;
      if ((pass == 1 && (uv.z == -3. || uv.z == -4.)) ||
          (pass == 2 && uv.z == -2.)) {
        gl_Position = vec4(2.,2.,2.,1.);
        return;
      }
      point.xy = mat2(cos(orbit),sin(orbit),-sin(orbit),cos(orbit))*(point.xy-pivot)+pivot;
      vec3 v = point-camera;
      vec3 q = -rotation.yzw;
      v += 2.*cross(q,cross(q,v)+rotation.x*v);
      gl_Position = vec4(v.xy*projection, -1.00015*v.z-.030002, -v.z);
    }`;
  const fragment = `
    precision highp float;
    in vec3 tint, surface, worldPosition;
    in vec3 materialUV;
    uniform sampler2D clothing, complexion, skyline, oak, ground, electronics;
    uniform highp sampler2DArray coworkers;
    uniform vec3 eye;
    uniform vec4 feet;
    uniform vec3 laptop;
    uniform highp int pass;
    uniform vec2 viewport;
    uniform sampler2D windowView, floorView, sunlight;
    out vec4 pixel;

    float noise(vec2 p) {
      vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
      q += dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    vec3 city(vec3 ray) {
      vec2 st = vec2(.5 + atan(ray.x,ray.y)*.415, .397 + ray.z*1.38);
      vec3 sky = texture(skyline,st).rgb;
      return mix(sky,vec3(.89,.94,1.),.21) * 1.09;
    }
    float shadow(vec2 d, vec2 scale) {
      vec2 v = d / scale;
      return exp(-dot(v,v));
    }
    float windowLight(vec3 p) {
      // Project the same frame and mullion spacing used by the Blender scene.
      vec2 atGlass = p.xz + vec2(.48,.46)*(5.4-p.y);
      float pane = abs(mod(atGlass.x+1.5,3.)-1.5);
      return smoothstep(.0,.11,pane) * (1.-smoothstep(1.26,1.44,pane))
        * (1.-smoothstep(1.24,1.43,abs(atGlass.y-2.35)))
        * smoothstep(.0,.11,abs(atGlass.y-2.35));
    }
    // Linear radiance in both planar buffers. Compress only the final display.
    vec3 displayColor(vec3 radiance) {
      if (pass != 0) return radiance;
      vec3 x = max(vec3(0.),radiance)*.84;
      vec3 mapped = x * (1.54*x+.083) / (x*(1.54*x+.64)+.14);
      return pow(clamp(mapped,0.,1.),vec3(1./2.2));
    }
    // Unpolarized Fresnel, including internal bounces across double glazing.
    float glassReflectance(float cosine) {
      float ior = 1.52;
      float transmitted = sqrt(1.-(1.-cosine*cosine)/(ior*ior));
      float rs = (cosine-ior*transmitted)/(cosine+ior*transmitted);
      float rp = (ior*cosine-transmitted)/(ior*cosine+transmitted);
      float f = .5*(rs*rs+rp*rp);
      return 4.*f/(1.+3.*f);
    }
    vec3 reflectedLight(sampler2D buffer, float radius) {
      vec2 uv = gl_FragCoord.xy/viewport;
      vec2 d = vec2(radius)/vec2(textureSize(buffer,0));
      return .40*texture(buffer,uv).rgb + .15*(
        texture(buffer,uv+d).rgb + texture(buffer,uv-d).rgb +
        texture(buffer,uv+vec2(d.x,-d.y)).rgb + texture(buffer,uv+vec2(-d.x,d.y)).rgb);
    }
    vec3 fresnel(vec3 f0, float cosine) {
      return f0+(1.-f0)*pow(1.-clamp(cosine,0.,1.),5.);
    }
    float visibility(vec3 p, vec3 normal) {
      vec3 q = p + normal*.009;
      vec2 st = vec2((q.x-.48*q.y)/12.,(q.z-.46*q.y)/7.)+.5;
      if (any(greaterThan(abs(st-.5),vec2(.499)))) return 1.;
      vec2 stepUV = 1./vec2(textureSize(sunlight,0));
      float d = .5-q.y/16.-.0008;
      float sum = 0.;
      for (int i=-1; i<=1; i++) for (int j=-1; j<=1; j++) {
        vec2 packedDepth = texture(sunlight,st+vec2(i,j)*stepUV).rg;
        sum += smoothstep(-.00065,.0004,dot(packedDepth,vec2(1.,1./255.))-d);
      }
      return sum/9.;
    }
    // GGX distribution and Smith visibility, with roughness in perceptual space.
    vec3 direct(vec3 n, vec3 v, vec3 l, vec3 color, vec3 albedo, vec3 f0, float roughness) {
      vec3 h = normalize(l+v);
      float nv = max(.001,dot(n,v)), nl = max(0.,dot(n,l));
      float nh = clamp(dot(n,h),0.,1.);
      float a = roughness*roughness;
      float denom = nh*nh*(a*a-1.)+1.;
      float distribution = (a*a)/(3.14159*denom*denom);
      float visibility = .5/max(.001,nl*length(vec2(nv*sqrt(1.-a*a),a))+
                                        nv*length(vec2(nl*sqrt(1.-a*a),a)));
      vec3 f = fresnel(f0,dot(v,h));
      return color*nl*((1.-f)*albedo*.31831+distribution*visibility*f);
    }
    void main() {
      float id = materialUV.z;
      vec3 p = worldPosition, observer = eye;
      if (pass == 3) {
        if (id>1.5 && texture(coworkers,vec3(materialUV.xy,id-2.)).a < .45) discard;
        float depth = gl_FragCoord.z;
        float fraction = fract(depth*255.);
        pixel = vec4(depth-fraction/255.,fraction,0.,1.);
        return;
      }
      if (pass == 1) {
        if (p.y >= 5.4775) discard;
        observer.y = 10.955-eye.y;
      }
      if (pass == 2) {
        if (p.z < -.01) discard;
        observer.z = -.02-eye.z;
      }
      vec3 ray = normalize(p-observer), viewDir = -ray;
      if (id == -3.) {
        vec3 exterior = pow(city(ray),vec3(2.2))*vec3(1.18,1.35,1.46);
        if (pass == 0) {
          float f = glassReflectance(abs(ray.y));
          exterior = mix(exterior,reflectedLight(windowView,.65),f);
          float border = max(abs(mod(p.x+1.5,3.)-1.5),abs(p.z-2.35));
          exterior *= 1.-.16*smoothstep(1.295,1.35,border);
        }
        pixel = vec4(displayColor(exterior),1.);
        return;
      }
      if (id == -15.) {
        pixel = vec4(displayColor(vec3(7.8,7.3,6.45)),1.);
        return;
      }
      if (id == -12. || id == -18.) {
        vec2 st = id == -12. ? materialUV.xy : vec2(fract(p.x*2.7),clamp((p.z-.82)*2.9+.25,.25,1.));
        vec3 screen = texture(electronics,st).rgb;
        float grazing = pow(1.-abs(dot(viewDir,normalize(surface))),3.);
        pixel = vec4(displayColor(pow(screen,vec3(2.2)) + vec3(.03,.06,.09)*grazing),1.);
        return;
      }
      vec3 n = normalize(surface);
      if (dot(n,viewDir)<0.) n = -n;
      vec3 base = tint;
      float ao = 1., sun = windowLight(p), gloss = .035;
      float skin = 0., hair = 0., eyeMask = 0.;
      if (id >= 0.) {
        if (id > 1.5) {
          vec4 texel = texture(coworkers,vec3(materialUV.xy,id-2.),-.35);
          if (texel.a < .45) discard;
          base = texel.rgb;
        } else if (id > .5) {
          base = texture(complexion,materialUV.xy,-.32).rgb;
        } else {
          base = texture(clothing,materialUV.xy,-.32).rgb;
        }
        eyeMask = tint.r;
        hair = max(tint.b,tint.g*(1.-smoothstep(.12,.30,base.r)))*(1.-eyeMask);
        skin = tint.g*(1.-eyeMask)*(1.-hair);
        base *= mix(vec3(.97,.985,1.),vec3(1.01,.965,.93),skin);
        // Fade the fine weave before it becomes smaller than a pixel.
        float detail = 1.-smoothstep(.0005,.003,length(fwidth(p)));
        float weave = sin(materialUV.x*3800.)*sin(materialUV.y*3700.);
        base *= 1.+detail*(1.-max(tint.g,tint.b))*.036*weave;
        gloss = mix(.048,.092,skin);
        ao *= .76+.24*smoothstep(.0,.24,p.z);
      } else if (id == -2.) {
        vec2 tile = fract(p.xy*.5);
        vec2 edge = min(tile,1.-tile);
        float seam = smoothstep(0.,max(.002,max(fwidth(p.x),fwidth(p.y))*.45),min(edge.x,edge.y));
        float grain = texture(oak,p.xy*1.7).r-.74;
        base = vec3(.655,.65,.625) * (.97+.05*noise(floor(p.xy*.5))+.11*grain);
        base *= .84+.16*seam;
        vec2 baked = texture(ground,p.xy/12.+.5).rg;
        ao = baked.r*baked.r;
        sun *= baked.g;
        vec2 center = (feet.xy+feet.zw)*.5;
        ao *= 1.-.36*shadow(p.xy-center,vec2(.46,.34));
        ao *= 1.-.64*max(shadow(p.xy-feet.xy,vec2(.15,.067)),shadow(p.xy-feet.zw,vec2(.15,.067)));
        ao *= 1.-.32*shadow(p.xy-center+vec2(.43,.89),vec2(.36,1.06));
        gloss = .095;
      } else if (id == -16. || id == -5. || id == -6. || id == -7.) {
        vec2 grainUV = id == -16. ? p.zx : id == -5. ? vec2(p.z,p.y*2.) : (id == -7. ? p.yx : p.xy);
        if (id != -16. && id != -5.) grainUV.y += p.z*.62;
        vec3 wood = texture(oak,grainUV*vec2(.62,1.28)).rgb;
        base = mix(wood,vec3(dot(wood,vec3(.3,.6,.1))),.21)*.88;
        if (id == -5.) base *= .77+.13*noise(vec2(floor(p.y*5.+.5),0.));
        if (id == -7.) {
          vec2 d = max(abs(p.xy-laptop.xy)-vec2(.148,.20),0.);
          ao *= 1.-.48*shadow(d,vec2(.034))*smoothstep(.98,1.04,p.z)*laptop.z;
        }
        if (id == -6.) {
          float x = p.x < -2.7 ? -3.65 : p.x < -.7 ? -1.8 : p.x < 1.75 ? .4 : 3.1;
          vec2 d = p.xy-vec2(x,(x<0.?3.15:4.)-.50);
          ao *= 1.-.48*shadow(max(abs(d)-vec2(.19,.14),0.),vec2(.033));
          ao *= 1.-.38*shadow(d+vec2(.48,.01),vec2(.059));
          ao *= 1.-.32*shadow(max(abs(d-vec2(.46,.02))-vec2(.09,.12),0.),vec2(.018));
        }
        gloss = .105;
      } else if (id == -8.) {
        float vein = .5+.5*sin(p.z*188.+p.x*46.+p.y*30.);
        base *= vec3(.81,1.07,.76)*(.87+.13*vein);
        ao *= .58+.42*smoothstep(.44,1.54,p.z);
        gloss = .18;
      } else if (id == -9. || id == -11.) {
        vec2 weaveUV = abs(n.x)>.65 ? p.yz : p.xz;
        base *= .90+.10*noise(floor(weaveUV*220.))*(1.-smoothstep(.001,.008,length(fwidth(p))));
      } else if (id == -10.) {
        gloss = .23;
        base *= .8 + .36*abs(n.z);
      } else if (id == -13.) {
        base = texture(electronics, materialUV.xy).rgb;
        gloss = .09;
      } else {
        ao *= .78+.22*smoothstep(0.,.20,p.z);
      }

      // Analytic HDR sky, warm floor bounce and the nearest suspended strip.
      float metal = id == -14. ? .82 : id == -10. ? .63 : 0.;
      float rough = clamp(.77-2.35*gloss,.23,.85);
      rough = mix(rough,.23,eyeMask);
      if (metal > 0.) rough = .32;
      if (id == -14.) base = vec3(.30,.325,.34);
      vec3 pigment = pow(max(base,vec3(.0)),vec3(2.2));
      vec3 albedo = pigment*(1.-metal);
      vec3 f0 = mix(vec3(.036),pigment,metal);
      vec3 sunDir = normalize(vec3(.48,1.,.46));
      vec3 bounce = mix(vec3(.215,.181,.152),vec3(.50,.555,.63),n.z*.5+.5);
      vec3 env = bounce + vec3(.26,.335,.43)*max(0.,n.y);
      vec3 reflected = reflect(ray,n);
      float sky = smoothstep(.1,.87,reflected.y);
      vec3 specular = mix(vec3(.18,.17,.16),vec3(.74,.86,1.02),sky);
      vec3 lit = albedo*env + specular*mix(f0,fresnel(f0,dot(n,viewDir)),1.-rough)*(1.-rough*.87);
      if (id == -16. || id == -11.) {
        float seam = abs(fract((id == -16. ? p.x/.92 : p.y/1.3))-.5);
        lit *= .85+.15*smoothstep(0.,.032,.5-seam);
        lit *= .62+.38*smoothstep(-.01,.4,p.z);
      }
      if (dot(n,sunDir)>0. && sun>.001) {
        sun *= visibility(p,n);
        lit += direct(n,viewDir,sunDir,vec3(3.85,3.23,2.6)*sun,albedo,f0,max(.39,rough));
      }
      vec2 strip = clamp(round((p.xy+vec2(0.,.6))/vec2(3.6,3.2)),vec2(-1.),vec2(1.))*vec2(3.6,3.2);
      strip.y -= .6;
      strip.x += clamp(p.x-strip.x,-1.12,1.12);
      vec3 toLight = vec3(strip,3.58)-p;
      float falloff = 6.2/(2.+dot(toLight,toLight));
      lit += direct(n,viewDir,normalize(toLight),vec3(1.,.93,.83)*falloff,albedo,f0,max(.42,rough));
      lit += direct(n,viewDir,normalize(vec3(.52,-.85,.42)),vec3(1.,.98,.95),albedo,f0,.65);
      if (id >= 0.) {
        // Soft diffuse wrap on skin, broad strand highlights and small corneal glints.
        float wrap = max(0.,(dot(n,sunDir)+.38)/1.38);
        lit += skin*albedo*vec3(.26,.14,.085)*wrap;
        float sheen = pow(max(0.,1.-abs(dot(n,viewDir))),2.)*max(0.,n.z+.2);
        lit += hair*vec3(.047,.041,.036)*sheen;
        lit += eyeMask*vec3(.38,.43,.48)*pow(max(0.,dot(reflected,normalize(vec3(.27,.8,.54)))),90.);
      }
      if (id == -2. && pass == 0) {
        float grazing = pow(1.-abs(ray.z),4.);
        lit = mix(lit,reflectedLight(floorView,1.65),.034+.108*grazing);
      }
      pixel = vec4(displayColor(lit*ao),1.);
    }`;
  async function unpack(type, encoded) {
    const raw = atob(encoded);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new type(await new Response(stream).arrayBuffer());
  }
  const geometry = new THREE.BufferGeometry();
  const attributes = [
    ['position', Float32Array, 3], ['normal', Float32Array, 3], ['color', Uint8Array, 3],
    ['joints', Uint8Array, 4], ['weights', Float32Array, 4], ['uv', Float32Array, 3]
  ];
  const [poses, cameras, indices, floorMap] = await Promise.all([
    unpack(Float32Array, scene.poses), unpack(Float32Array, scene.camera), unpack(Uint32Array, scene.indices),
    unpack(Uint8Array, scene.ground),
    ...attributes.map(async ([name, type, size]) => {
      const values = await unpack(type, scene[name]);
      geometry.setAttribute(name, new THREE.BufferAttribute(values, size, name === 'color'));
    })
  ]);
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  const bones = new Float32Array(scene.jointCount * 12);
  const view = new Float32Array(8);
  const [cityImage, woodImage, shirt, face, ...layers] = await Promise.all([scene.skyline, scene.oak, ...scene.textures].map(async (encoded, i) => {
    const image = new Image();
    image.src = (i === 1 ? 'data:image/jpeg;base64,' : 'data:image/webp;base64,') + encoded;
    await image.decode();
    return image;
  }));
  const clothing = new THREE.Texture(shirt);
  const complexion = new THREE.Texture(face);
  const skyline = new THREE.Texture(cityImage);
  const oak = new THREE.Texture(woodImage);
  // Draw once at startup so editor text and key legends remain sharp close up.
  const atlas = document.createElement('canvas');
  atlas.width = atlas.height = 1024;
  const pen = atlas.getContext('2d');
  pen.fillStyle = '#17202c';
  pen.fillRect(0,0,1024,768);
  pen.fillStyle = '#101722';
  pen.fillRect(0,0,1024,58);
  pen.fillRect(0,58,176,710);
  pen.font = '18px monospace';
  pen.fillStyle = '#b7c8da';
  pen.fillText('EXPLORER',22,36);
  pen.fillText('analysis.py',205,36);
  ['DATA', '  weather.csv', '  cities.csv', '  analysis.py'].forEach((file,i) => pen.fillText(file,18,105+i*32));
  const lines = [
    'import pandas as pd', 'import matplotlib.pyplot as plt', '',
    'def daily_weather(path):', '    data = pd.read_csv(path, parse_dates=["date"])',
    '    data = data.dropna(subset=["temperature"])', '    return (data.set_index("date")',
    '                .resample("D")["temperature"]', '                .mean())', '',
    'daily = daily_weather("weather.csv")', 'trend = daily.rolling(7).mean()', '',
    'fig, ax = plt.subplots(figsize=(10, 5))', 'daily.plot(ax=ax, alpha=0.35)',
    'trend.plot(ax=ax, color="teal")', 'ax.set_title("Daily temperature")',
    'ax.set_ylabel("Temperature (°C)")', 'fig.tight_layout()', 'plt.show()'
  ];
  pen.font = '21px monospace';
  lines.forEach((line, i) => {
    const y = 103 + i*31;
    pen.fillStyle = '#78889a';
    pen.fillText(String(i+1).padStart(2),204,y);
    pen.fillStyle = i < 2 ? '#c9a9fb' : i < 9 ? '#95ddd2' : '#d8e3ef';
    pen.fillText(line,258,y);
  });
  pen.fillStyle = '#36738b';
  pen.fillRect(0,740,1024,28);
  pen.fillStyle = '#343843';
  pen.fillRect(0,768,1024,256);
  pen.fillStyle = '#f2f4ff';
  pen.textAlign = 'center';
  pen.font = '25px sans-serif';
  ['1234567890−','QWERTYUIOP[','ASDFGHJKL;↵','⇧ZXCVBNM,./'].forEach((row,y) => {
    [...row].forEach((key,x) => pen.fillText(key,(x+.5)*1024/11,809+y*64));
  });
  const electronics = new THREE.Texture(atlas);
  electronics.anisotropy = 4;
  electronics.needsUpdate = true;
  oak.wrapS = oak.wrapT = 1002; // MirroredRepeatWrapping in the local Three.js build
  oak.anisotropy = clothing.anisotropy = complexion.anisotropy = 4;
  const ground = new THREE.DataTexture(floorMap, scene.groundSize, scene.groundSize, 1030); // RGFormat
  ground.magFilter = ground.minFilter = THREE.LinearFilter;
  for (const texture of [clothing, complexion, skyline, oak, ground]) texture.needsUpdate = true;

  // A texture array keeps all six coworkers in one draw call on mobile GPUs.
  const { width, height } = layers[0];
  const scratch = document.createElement('canvas');
  scratch.width = width;
  scratch.height = height;
  const ctx = scratch.getContext('2d', { willReadFrequently: true });
  ctx.setTransform(1, 0, 0, -1, 0, height);
  ctx.globalCompositeOperation = 'copy';
  const stride = width * height * 4;
  const pixels = new Uint8Array(stride * layers.length);
  layers.forEach((image, i) => {
    ctx.drawImage(image, 0, 0, width, height);
    pixels.set(ctx.getImageData(0, 0, width, height).data, i * stride);
  });
  const coworkers = new THREE.DataArrayTexture(pixels, width, height, layers.length);
  coworkers.generateMipmaps = true;
  coworkers.minFilter = THREE.LinearMipmapLinearFilter;
  coworkers.magFilter = THREE.LinearFilter;
  coworkers.needsUpdate = true;
  // Each joint uses three RGBA texels containing its exported Blender matrix.
  const skeleton = new THREE.DataTexture(bones, 3, scene.jointCount, THREE.RGBAFormat, THREE.FloatType);
  const uniforms = {
    skeleton: { value: skeleton },
    clothing: { value: clothing },
    complexion: { value: complexion },
    coworkers: { value: coworkers },
    skyline: { value: skyline },
    oak: { value: oak },
    electronics: { value: electronics },
    ground: { value: ground },
    pass: { value: 0 },
    actions: { value: actions },
    pivot: { value: new THREE.Vector2() },
    viewport: { value: new THREE.Vector2() },
    windowView: { value: null },
    floorView: { value: null },
    sunlight: { value: null },
    eye: { value: new THREE.Vector3() },
    laptop: { value: new THREE.Vector3() },
    blinks: { value: blinks },
    motionByLayer: { value: new Float32Array(layersToActors.flat()) },
    posture: { value: posture },
    gestures: { value: gestures },
    feet: { value: new THREE.Vector4() },
    camera: { value: new THREE.Vector3() },
    rotation: { value: new THREE.Vector4() },
    projection: { value: new THREE.Vector2() },
    orbit: { value: 0 }
  };
  const material = new THREE.RawShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms,
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const world = new THREE.Scene();
  const mesh = new THREE.Mesh(geometry, material);
  // The shader applies the animated camera and skinning before projection.
  mesh.frustumCulled = false;
  world.add(mesh);
  const camera = new THREE.Camera();
  // Both virtual views use the same pose, projection and materials as the main view.
  const hdr = renderer.extensions.has('EXT_color_buffer_float');
  const makeTarget = () => new THREE.WebGLRenderTarget(1, 1, hdr ? { type: 1016 } : {}); // HalfFloatType
  const glassTarget = makeTarget(), floorTarget = makeTarget();
  const sunTarget = new THREE.WebGLRenderTarget(1536,896);
  let quality = 1, frameTime = 16.7, sampled = 0, lastSample = 0;
  function resize() {
    const now = performance.now(), dt = now-lastSample;
    lastSample = now;
    if (dt > 0 && dt < 150) {
      frameTime += (dt-frameTime)*.09;
      if (++sampled >= 40) {
        if (frameTime > 21) quality = Math.max(.64,quality-.12);
        else if (frameTime < 17.6) quality = Math.min(1,quality+.06);
        sampled = 0;
      }
    }
    const width = Math.max(1,canvas.clientWidth), height = Math.max(1,canvas.clientHeight);
    const scale = quality*Math.min(devicePixelRatio || 1,1.6,Math.sqrt(2300000/(width*height)));
    const w = Math.max(1,Math.round(width*scale)), h = Math.max(1,Math.round(height*scale));
    if (canvas.width !== w || canvas.height !== h) renderer.setSize(w,h,false);
    uniforms.viewport.value.set(w,h);
    const ratio = quality > .8 ? .52 : .36;
    sunTarget.setSize(quality > .8 ? 1536 : 960,quality > .8 ? 896 : 560);
    glassTarget.setSize(Math.ceil(w*ratio),Math.ceil(h*ratio));
    floorTarget.setSize(Math.ceil(w*ratio*.53),Math.ceil(h*ratio*.53));
    return width/height;
  }
  function drawViews(frame) {
    uniforms.windowView.value = uniforms.floorView.value = null;
    uniforms.sunlight.value = null;
    uniforms.pass.value = 3;
    renderer.setRenderTarget(sunTarget);
    renderer.render(world,camera);
    uniforms.sunlight.value = sunTarget.texture;
    const q = uniforms.rotation.value;
    const forwardX = -2*(q.y*q.w+q.x*q.z);
    const forwardY = 2*(q.x*q.y-q.z*q.w);
    const facing = forwardY*Math.cos(uniforms.orbit.value)-forwardX*Math.sin(uniforms.orbit.value);
    // Skip only if the whole camera frustum points away from the window wall.
    const cone = Math.hypot(1/uniforms.projection.value.x,1/uniforms.projection.value.y);
    const seeGlass = facing > -cone/Math.hypot(1,cone);
    if (seeGlass) {
      uniforms.pass.value = 1;
      renderer.setRenderTarget(glassTarget);
      renderer.render(world,camera);
    }
    if (frame < 124) {
      uniforms.pass.value = 2;
      renderer.setRenderTarget(floorTarget);
      renderer.render(world,camera);
    }
    uniforms.windowView.value = seeGlass ? glassTarget.texture : null;
    uniforms.floorView.value = floorTarget.texture;
    uniforms.pass.value = 0;
    renderer.setRenderTarget(null);
    renderer.render(world,camera);
  }
  // Ease onto each supporting leg and linger there before changing sides.
  function weightShift(phase) {
    const s = Math.sin(phase);
    return s * (1.35 - .35 * s * s);
  }
  function shiftBone(index, lateral, vertical, forward = 0) {
    const base = (scene.rigStart + index) * 12;
    bones[base + 3] += forward;
    bones[base + 7] += lateral;
    bones[base + 11] += vertical;
  }
  function turnHead(yaw, lateral, vertical) {
    // Transform the bind-pose neck pivot through the animated head matrix.
    const first = (scene.rigStart + 5) * 12;
    const px = -1.33 * bones[first] + 1.54 * bones[first+2] + bones[first+3];
    const py = -1.33 * bones[first+4] + 1.54 * bones[first+6] + bones[first+7];
    const c = Math.cos(yaw), s = Math.sin(yaw);
    // Apply one rigid rotation to the head, eyes, lids and other facial joints.
    for (let i = first; i < (scene.rigStart + 34) * 12; i += 12) {
      for (let j = i; j < i + 4; j++) {
        const x = bones[j], y = bones[j+4];
        bones[j] = c*x - s*y;
        bones[j+4] = s*x + c*y;
      }
      bones[i+3] += (1-c)*px + s*py;
      bones[i+7] += (1-c)*py - s*px + lateral;
      bones[i+11] += vertical;
    }
  }
  // Evaluate rhythms once per person, independent of vertex count and scroll speed.
  let seconds = 0, previous = performance.now();
  function animatePeople(frame) {
    const now = performance.now();
    seconds += Math.min(.05, (now - previous) / 1000);
    previous = now;
    for (let i = 0; i < actors.length; i++) {
      const { seated } = actors[i];
      const age = seconds - actors[i].nextBlink;
      blinks[i] = smoothStep(0,.08,age) * (1-smoothStep(.08,.215,age));
      if (age > .22) actors[i].nextBlink = seconds + 2.5 + Math.random()*3;
      const k = i * 4;
      const t = seconds * (.93 + .037 * i) + i * 2.4;
      const shift = 1.32 * t + .38 * Math.sin(t * .73);
      posture[k] = (seated ? .021 : .043) * weightShift(shift);
      posture[k+1] = .009 * Math.sin(shift - .65) + .004 * Math.sin(t * 2.1);
      posture[k+2] = .032 * Math.sin(shift - .36);
      posture[k+3] = .003 * Math.sin(t * 1.65) - (seated ? 0 : .004 * Math.cos(2 * shift));
      const beat = (seated ? t * 8.5 : t * 2.6) + .42 * Math.sin(t * 1.7);
      const activity = smoothStep(-.85, .35, Math.sin(t * 1.32 + i));
      const talk = seated ? 0 : smoothStep(-.2,.4,Math.sin(seconds*1.38)*(i%2 ? 1 : -1));
      const glance = smoothStep(.62,.995, Math.sin(t*.87));
      actions[k] = .0012*Math.sin(t*2.1) + talk*.005*(.5+.5*Math.sin(t*14.3));
      actions[k+1] = .043*Math.sin(t*.97) + .075*glance;
      actions[k+2] = (seated ? .033 : .014)*Math.sin(t*1.08)+.016*talk;
      actions[k+3] = beat*(seated ? 1.6 : .7);
      const reach = (seated ? .005 : .026) * (.18 + .82 * activity);
      gestures[k] = reach * Math.sin(beat) * (.65 + .35 * Math.cos(t));
      gestures[k+1] = reach * Math.sin(beat * 1.17 + 2) * (.65 - .35 * Math.cos(t));
      gestures[k+2] = .065 * Math.sin(t * 1.15) + .026 * Math.sin(t * 2.3)
        + (i%2 ? -.29 : .29)*glance;
      gestures[k+3] = seated ? 1 : 0;
    }

    // Allow more weight transfer after the last step, then ease into typing.
    const settle = smoothStep(29, 45, frame);
    const typing = smoothStep(68, 78, frame);
    const release = smoothStep(37, 43, frame);
    const reach = smoothStep(44, 51, frame);
    const phase = 1.55 * seconds + .28 * Math.sin(seconds * .8);
    const stride = Math.sin(frame * Math.PI / 6);
    const hips = .029 * settle * weightShift(phase) + .011 * stride * (1-settle);
    const chest = .68 * hips + .010 * Math.sin(phase - .48);
    const breath = .0035 * Math.sin(seconds * 1.8);
    const roll = .005 * Math.sin(phase - .32);
    const head = chest + .006 * Math.sin(phase - .92);
    // Joint indices below are relative to the Rocketbox pelvis.
    shiftBone(0, hips, 0);
    shiftBone(1, hips, breath * .3);
    shiftBone(2, (hips + chest) * .5, breath * .7);
    shiftBone(3, chest, breath);
    shiftBone(4, (chest + head) * .5, breath);
    const glance = .048 * Math.sin(phase - .85) + .017 * Math.sin(seconds * 2.35);
    turnHead(glance, head, breath);
    shiftBone(8, 0, -.0012*(1+Math.sin(seconds*1.8)));
    for (let j=28;j<=32;j++) shiftBone(j,0,.0015*Math.sin(seconds*2.35));
    for (let side = 0; side < 2; side++) {
      const shoulder = 34 + side * 19;
      const lift = breath + (side ? -roll : roll);
      const twist = (side ? 1 : -1) * .008 * Math.sin(phase - .6);
      const wrist = typing * .004 * Math.sin(seconds * (side ? 3.2 : 2.7) + side * 2);
      // Clear the base before set-down, then follow the outer edge of the lid.
      const open = side ? smoothStep(63,69,frame) : smoothStep(56,65,frame);
      const edge = side ? .115 + .025*smoothStep(60,63,frame) : .181;
      const spread = (side ? -1 : 1) * ((.044 + .080 * release) * (1-reach) + edge*reach) * (1-open);
      const raise = .104 * smoothStep(40,46,frame)
        - (side ? .104 * smoothStep(47,54,frame)
                : .047 * smoothStep(46,51,frame) + .057 * smoothStep(59,66,frame));
      shiftBone(shoulder, chest, lift, twist);
      shiftBone(shoulder + 1, chest * .72 + spread*.18, lift * .78 + raise*.18, twist * .65);
      shiftBone(shoulder + 2, chest * .24 + wrist * .5 + spread*.64, lift * .3 + raise*.64, twist * .25);
      const grip = 1-smoothStep(40,44,frame);
      const lower = .008*smoothStep(35,41,frame)*(1-smoothStep(41,45,frame));
      for (let j = 3; j < 19; j++) {
        const curl = j < 7 ? 0 : j < 10 ? -.0266 : j < 13 ? -.005 : j < 16 ? .016 : .031;
        shiftBone(shoulder + j, wrist + spread, raise + curl*grip - lower);
      }
      // Each planted foot stays anchored while the opposite shoe swings through.
      const thigh = 72 + side * 4;
      const swing = frame < 36 ? Math.max(0, side ? stride : -stride) ** 2 : 0;
      shiftBone(thigh, hips * .58, 0);
      shiftBone(thigh+1, 0, -.004-.009*swing);
      shiftBone(thigh+2, 0, -.009-.022*swing);
      shiftBone(thigh+3, 0, -.009-.022*swing);
    }
  }
  function render(frame, angle, blink = 0) {
    const first = Math.floor(frame), second = Math.min(first + 1, scene.frameCount - 1);
    const t = frame - first;
    for (let i = 0; i < bones.length; i++) {
      bones[i] = poses[first*bones.length+i]*(1-t) + poses[second*bones.length+i]*t;
    }
    animatePeople(frame);
    // The lower lids rise a little as the upper lids close.
    scene.lids.forEach((joint, i) => {
      bones[joint * 12 + 11] += blink * (i < 2 ? .003 : -.009);
    });
    const left = (scene.rigStart + 74)*12, right = left + 48;
    function sole(row, y) {
      return -1.324*bones[row]+y*bones[row+1]+.008*bones[row+2]+bones[row+3];
    }
    uniforms.feet.value.set(sole(left,.122),sole(left+4,.122),sole(right,-.122),sole(right+4,-.122));
    const carry = bones.length-12;
    uniforms.laptop.value.set(bones[carry+3]-1.018,bones[carry+7],smoothStep(38,45,frame));
    for (let i = 0; i < 8; i++) view[i] = cameras[first*8+i]*(1-t)+cameras[second*8+i]*t;
    const aspect = resize(), focal = view[7]/18*(.91+.09*smoothStep(80,113,frame));
    uniforms.projection.value.set(focal*Math.min(1,1.7/aspect), focal*Math.min(aspect,1.7));
    const c = Math.cos(angle), s = Math.sin(angle);
    const pivot = uniforms.pivot.value;
    pivot.set(.15 - 1.34*(1-smoothStep(0,35,frame)),0);
    const eye = uniforms.eye.value;
    eye.set(pivot.x+c*(view[0]-pivot.x)+s*view[1],c*view[1]-s*(view[0]-pivot.x),view[2]);
    // Lift over the seated row and conversation pair on reverse angles.
    const lift = smoothStep(.72,1.86,eye.y)*Math.max(0,2.26-eye.z);
    eye.z += lift;
    uniforms.camera.value.set(view[0],view[1],eye.z);
    const pitch = -.5*Math.atan2(lift,Math.hypot(view[0]-pivot.x,view[1]));
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    uniforms.rotation.value.set(view[3]*cp-view[4]*sp,view[3]*sp+view[4]*cp,
      view[5]*cp+view[6]*sp,view[6]*cp-view[5]*sp).normalize();
    uniforms.orbit.value = angle;
    skeleton.needsUpdate = true;
    drawViews(frame);
  }
  function dispose() {
    for (const resource of [sunTarget, glassTarget, floorTarget, geometry, material, clothing, complexion, coworkers, skeleton, skyline, oak, ground, electronics, renderer]) {
      resource.dispose();
    }
  }
  return { render, dispose };
}
