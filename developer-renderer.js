async function createDeveloperRenderer(canvas, scene) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true });
  if (!gl) return null;

  const vertex = `#version 300 es
    precision highp float;
    in vec3 position, normal, color;
    in vec3 uv;
    out vec3 materialUV;
    in vec4 joints, weights;
    uniform highp sampler2D skeleton;
    uniform vec3 camera;
    uniform vec4 rotation;
    uniform vec2 projection;
    uniform float orbit;
    out vec3 tint, surface, worldPosition;
    void main() {
      vec3 point = vec3(0.), direction = vec3(0.);
      for (int k = 0; k < 4; k++) {
        if (weights[k] == 0.) continue;
        int j = int(joints[k]);
        vec4 a = texelFetch(skeleton, ivec2(0,j), 0);
        vec4 b = texelFetch(skeleton, ivec2(1,j), 0);
        vec4 c = texelFetch(skeleton, ivec2(2,j), 0);
        vec4 p = vec4(position, 1.);
        point += weights[k] * vec3(dot(a,p), dot(b,p), dot(c,p));
        direction += weights[k] * vec3(dot(a.xyz,normal), dot(b.xyz,normal), dot(c.xyz,normal));
      }
      // Rotate the view around the desk, using the animated Blender camera as its base.
      worldPosition = point;
      vec2 pivot = vec2(.15, 0.);
      point.xy = mat2(cos(orbit),sin(orbit),-sin(orbit),cos(orbit))*(point.xy-pivot)+pivot;
      vec3 v = point-camera;
      vec3 q = -rotation.yzw;
      v += 2.*cross(q,cross(q,v)+rotation.x*v);
      gl_Position = vec4(v.xy*projection, -1.00015*v.z-.030002, -v.z);
      tint = color; surface = direction; materialUV = uv;
    }`;
  const fragment = `#version 300 es
    precision highp float;
    in vec3 tint, surface, worldPosition;
    in vec3 materialUV;
    uniform sampler2D clothing, complexion, hair;
    uniform vec2 feet;
    out vec4 pixel;
    void main() {
      vec3 n = normalize(surface);
      vec3 base = tint;
      float material = materialUV.z;
      if (material > 1.5) {
        vec4 strand = texture(hair,materialUV.xy);
        if (strand.a < .45) discard;
        base = strand.rgb;
      } else if (material > .5) {
        base = texture(complexion,materialUV.xy).rgb;
      } else if (material > -.5) {
        base = texture(clothing,materialUV.xy).rgb;
      }
      float key = max(0.,dot(n,normalize(vec3(.65,-.72,.95))));
      float rim = max(0.,dot(n,normalize(vec3(-.75,.65,.45))));
      vec3 light = vec3(.55,.57,.62) + .10*n.z
                 + vec3(.45,.41,.37)*key + vec3(.28,.21,.16)*rim;
      if (worldPosition.z < .001 && material < 0.) {
        vec2 offset = worldPosition.xy - feet;
        float shadow = exp(-dot(offset*vec2(2.,3.8),offset*vec2(2.,3.8)));
        vec2 desk = (worldPosition.xy-vec2(.75,.15))*vec2(1.75,1.);
        light *= (1.-.52*shadow)*(1.-.4*exp(-dot(desk,desk)));
      }
      pixel = vec4(base*light,1.);
    }`;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  function unpack(type, encoded) {
    return new type(Uint8Array.from(atob(encoded), c => c.charCodeAt(0)).buffer);
  }
  for (const [name, type, size] of [
    ['position', Float32Array, 3], ['normal', Float32Array, 3], ['color', Uint8Array, 3],
    ['joints', Uint8Array, 4], ['weights', Float32Array, 4], ['uv', Float32Array, 3]
  ]) {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, unpack(type, scene[name]), gl.STATIC_DRAW);
    const attr = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(attr);
    gl.vertexAttribPointer(attr, size, type === Uint8Array ? gl.UNSIGNED_BYTE : gl.FLOAT, name === 'color', 0, 0);
  }
  const indices = unpack(Uint16Array, scene.indices);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  const poses = unpack(Float32Array, scene.poses);
  const cameras = unpack(Float32Array, scene.camera);
  const bones = new Float32Array(scene.jointCount * 12);
  const view = new Float32Array(8);
  const maps = await Promise.all(scene.textures.map(async encoded => {
    const image = new Image();
    image.src = 'data:image/webp;base64,' + encoded;
    await image.decode();
    return image;
  }));
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  maps.forEach((image, i) => {
    gl.activeTexture(gl.TEXTURE1 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(gl.getUniformLocation(program, ['clothing','complexion','hair'][i]), i + 1);
  });
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  const feet = gl.getUniformLocation(program, 'feet');
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 3, scene.jointCount);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const location = Object.fromEntries(['camera','rotation','projection','orbit'].map(n => [n, gl.getUniformLocation(program,n)]));
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(.24,.20,.20,1);
  return function render(frame, angle, blink = 0) {

    const first = Math.floor(frame), second = Math.min(first + 1, scene.frameCount - 1);
    const t = frame - first;
    for (let i = 0; i < bones.length; i++) {
      bones[i] = poses[first*bones.length+i]*(1-t) + poses[second*bones.length+i]*t;
    }
    // The lower lids rise a little as the upper lids close.
    scene.lids.forEach((joint, i) => {
      bones[joint * 12 + 11] += blink * (i < 2 ? .003 : -.009);
    });
    gl.uniform2f(feet, bones[3 * 12 + 3] - 1.33, 0);
    for (let i = 0; i < 8; i++) view[i] = cameras[first*8+i]*(1-t)+cameras[second*8+i]*t;
    const qLength = Math.hypot(...view.subarray(3,7));
    for (let i=3;i<7;i++) view[i] /= qLength;
    const scale = Math.min(devicePixelRatio || 1, 1.5);
    const w = Math.max(1,Math.round(canvas.clientWidth*scale)), h = Math.max(1,Math.round(canvas.clientHeight*scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width=w; canvas.height=h; }
    gl.viewport(0,0,w,h);
    const aspect = w/h, focal = view[7]/18;
    gl.uniform2f(location.projection, focal*Math.min(1,1.7/aspect), focal*Math.min(aspect,1.7));
    gl.uniform3fv(location.camera,view.subarray(0,3));
    gl.uniform4fv(location.rotation,view.subarray(3,7));
    gl.uniform1f(location.orbit,angle);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,3,scene.jointCount,gl.RGBA,gl.FLOAT,bones);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
  };
}
