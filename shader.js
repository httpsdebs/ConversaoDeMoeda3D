import {palettes,rgb} from './palette.js';
import {nearestIndex,quotePrice} from './market-view.js';

const date = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});

const camera = `
uniform vec3 uEye;
uniform vec2 uScreen;
uniform float uOrtho;
vec4 project(vec3 p) {
  vec3 forward = normalize(vec3(0.,.1,0.) - uEye);
  vec3 right = normalize(cross(forward,vec3(0.,1.,0.)));
  vec3 up = cross(right,forward);
  vec3 relative = p - uEye;
  float depth = dot(relative,forward);
  float aspect = uScreen.x/uScreen.y;
  vec4 perspective=vec4(dot(relative,right)*1.72/aspect + depth*min(.17,max(0.,aspect-1.)*.23)*(1.-uOrtho),
      dot(relative,up)*1.72-depth*.13,depth*1.002-.3,depth);
  vec4 overhead=vec4(p.x*.078,-p.z*.129-.12,clamp(.32-p.y*.1,-.8,.8),1.);
  float w=mix(perspective.w,1.,uOrtho);
  return vec4(mix(perspective.xyz/max(perspective.w,.01),overhead.xyz,uOrtho)*w,w);
}
`;

const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec2 aUV;
uniform sampler2D uProfile;
uniform float uTime;
uniform float uVolatility;
uniform float uLayer;
out vec2 vUV;
out vec3 vPoint;
out float vNoise;
out float vPrice;
${camera}

// 2D simplex noise evaluated on a skewed triangular lattice.
vec2 gradient(vec2 point) {
  vec2 h = vec2(dot(point,vec2(127.1,311.7)),dot(point,vec2(269.5,183.3)));
  return -1.+2.*fract(sin(h)*43758.5453);
}
float corner(vec2 lattice,vec2 delta) {
  float t = max(.5-dot(delta,delta),0.);
  return t*t*t*t*dot(gradient(lattice),delta);
}
float simplex(vec2 v) {
  const float skew=.366025404,unskew=.211324865;
  vec2 cell=floor(v+(v.x+v.y)*skew);
  vec2 a=v-cell+(cell.x+cell.y)*unskew;
  vec2 stepCell=a.x>a.y ? vec2(1.,0.) : vec2(0.,1.);
  vec2 b=a-stepCell+unskew;
  vec2 c=a-1.+2.*unskew;
  return 70.*(corner(cell,a)+corner(cell+stepCell,b)+corner(cell+1.,c));
}
void main() {
  float x = aUV.x, z = aUV.y;
  float sampleX = (x*255.+.5)/256.;
  float price = texture(uProfile,vec2(sampleX,.5)).r;
  float ridgeDistance = (z-.48)*5.1;
  float ridge = exp(-ridgeDistance*ridgeDistance);
  vec2 domain = vec2(x*7.2,z*5.8);
  float noise = simplex(domain + vec2(uTime*.15,-uTime*.09));
  noise += .37*simplex(domain*2.15+vec2(-uTime*.11,uTime*.15));
  float wave = sin(z*13.5+x*6.+uTime*.42)*.26;
  float y = -.95 + price*3.35*(.23+.77*ridge);
  y += noise*(1.45+uVolatility)*(.98-.57*ridge) + wave;
  vUV=aUV;
  vNoise=noise;
  vPrice=price;
  vec2 field=vec2((x-.5)*21.,(z-.5)*14.);
  float rotation=uLayer*.33;
  mat2 bend=mat2(cos(rotation),sin(rotation),-sin(rotation),cos(rotation));
  field=bend*field+vec2(uLayer*.7,-uLayer*.48);
  field.y=mix(field.y,(z-.48)*3.5+(.5-price)*8.,uOrtho);
  vPoint=vec3(field.x,y+uLayer*.09,field.y);
  gl_Position=project(vPoint);
}`;

const fragment = `#version 300 es
precision highp float;
uniform vec3 uEye;
uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform bool uPick;
uniform vec2 uMarker;
uniform float uOrtho;
in vec2 vUV;
in vec3 vPoint;
in float vNoise;
in float vPrice;
out vec4 outputColor;
void main() {
  if (uPick) {
    uint encoded=uint(clamp(vUV.x,0.,1.)*65535.+.5);
    outputColor=vec4(float(encoded >> 8u)/255.,float(encoded & 255u)/255.,vUV.y,1.);
    return;
  }
  vec3 eye=normalize(uEye-vPoint);
  vec3 normal=normalize(cross(dFdx(vPoint),dFdy(vPoint)));
  if (normal.y<0.) normal=-normal;
  vec3 key=normalize(vec3(-.57,.72,.46));
  float diffuse=max(dot(normal,key),0.);
  float spec=pow(max(dot(normal,normalize(key+eye)),0.),32.);
  float softSpec=pow(max(dot(normal,normalize(key+eye)),0.),5.);
  float fresnel=pow(1.-max(dot(eye,normal),0.),3.7);
  vec3 carbon=vec3(.029,.034,.044);
  vec3 alloy=mix(vec3(.31,.33,.37),uPrimary,.26+vPrice*.28);
  vec3 undercoat=mix(carbon,uSecondary,.12);
  float c=(vPoint.y+vNoise*.035)*3.8;
  float etch=1.-smoothstep(.028,.11+min(fwidth(c),.17),abs(fract(c-.5)-.5));
  float edge=smoothstep(0.,.065,min(min(vUV.x,1.-vUV.x),min(vUV.y,1.-vUV.y)));
  float traceDistance=(vUV.y-.48)*155.;
  float trace=exp(-traceDistance*traceDistance);
  vec3 color=undercoat*(.38+.82*diffuse)+alloy*(.22*diffuse+.19*softSpec+.22*fresnel+.105*etch);
  color+=mix(vec3(.91,.88,.82),uPrimary,.24)*spec*.68;
  color+=uPrimary*trace*(.22+uOrtho*.72);
  float markerDistance=length((vUV-uMarker)*vec2(1.45,1.));
  float pin=(1.-smoothstep(.008,.016,markerDistance))*.75+exp(-markerDistance*markerDistance*1600.)*.31;
  color+=mix(vec3(.96,.94,.9),uPrimary,.28)*pin;
  float opacity=mix(.97,.49,uOrtho)+trace*uOrtho*.48;
  outputColor=vec4(color,edge*min(1.,opacity));
}`;

const pointVertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 aPoint;
uniform float uTime;
out float vGlow;
out float vPhase;
${camera}
void main() {
  vPhase=aPoint.w;
  vec3 p=aPoint.xyz;
  p.x+=sin(uTime*.37+vPhase*32.)*.53;
  p.y+=cos(uTime*.48+vPhase*17.)*.29;
  gl_Position=project(p);
  gl_PointSize=clamp(uScreen.y*.078/gl_Position.w*(.4+vPhase),1.,10.);
  vGlow=(.48+.47*sin(vPhase*41.+uTime*.73))*(.55+vPhase*.45);
}`;

const pointFragment = `#version 300 es
precision highp float;
uniform vec3 uPrimary;
uniform vec3 uSecondary;
in float vGlow;
in float vPhase;
out vec4 outputColor;
void main() {
  float r=length(gl_PointCoord-.5);
  float halo=exp(-r*r*15.)*(1.-smoothstep(.31,.5,r));
  float core=exp(-r*r*130.);
  vec3 hue=mix(vec3(.59,.62,.67),mix(uSecondary,uPrimary,vPhase),.34);
  outputColor=vec4(hue+core*.38,(core*.46+halo*.23)*vGlow);
}`;

function profile(rows) {
  const values = rows.map(row => row.bid);
  const min = Math.min(...values), range = Math.max(...values) - min;
  const start = rows[0].time, duration = rows.at(-1).time - start;
  const pixels = new Uint8Array(256);
  let interval = 0;
  for (let i = 0; i < pixels.length; i++) {
    const time = start + i * duration / 255;
    while (interval < rows.length-2 && rows[interval+1].time < time) interval++;
    const a = rows[interval], b = rows[interval+1] ?? a;
    const value = duration ? a.bid + (b.bid-a.bid)*(time-a.time)/(b.time-a.time) : a.bid;
    pixels[i] = range ? Math.round(255*(value-min)/range) : 128;
  }
  return pixels;
}

export function shaderProgram(gl,vs,fs) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return program;
}

export function buffer(gl,values,size) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,values,gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0,size,gl.FLOAT,false,0,0);
  return vao;
}

function landscape(gl) {
  const nx = 255, nz = 143;
  const coords = new Float32Array((nx+1)*(nz+1)*2);
  let k = 0;
  for (let z = 0; z <= nz; z++) {
    for (let x = 0; x <= nx; x++) {
      coords[k++] = x/nx;
      coords[k++] = z/nz;
    }
  }
  const vao = buffer(gl,coords,2);
  const indices = new Uint16Array(nx*nz*6);
  k = 0;
  for (let z = 0; z < nz; z++) {
    for (let x = 0; x < nx; x++) {
      const a = z*(nx+1)+x, b = a+nx+1;
      for (const index of [a,b,a+1,a+1,b,b+1]) indices[k++] = index;
    }
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  return {vao,count:indices.length};
}

function fallback(canvas) {
  const ctx = canvas.getContext('2d');
  let pixel, second, palette=palettes.USD, other=palette;
  function draw() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const ratio = Math.min(2,devicePixelRatio);
    canvas.width = width*ratio;
    canvas.height = height*ratio;
    if (!ctx || !pixel && !second) return;
    ctx.scale(ratio,ratio);
    const aura = ctx.createRadialGradient(width*.66,height*.58,8,width*.66,height*.58,width*.65);
    aura.addColorStop(0,palette.secondary+'49');
    aura.addColorStop(1,'#08061300');
    ctx.fillStyle = aura;
    ctx.fillRect(0,0,width,height);
    for (const [profile,colors,angle] of [[pixel,palette,second ? -.12 : 0],[second,other,.17]]) {
      if (!profile) continue;
      for (let line=0; line<30; line++) {
        const depth=line/29;
        ctx.globalAlpha=.17+Math.sin(depth*Math.PI)*.46;
        ctx.strokeStyle=line%4 ? colors.secondary : colors.primary;
        ctx.beginPath();
        for (let x=0; x<profile.length; x+=2) {
          const px=width*(x/255*.94+.03+(depth-.52)*.18);
          const py=height*(.43+depth*.30+(x/255-.5)*angle)-profile[x]/255*height*.20*Math.exp(-((depth-.5)**2)*13)
            +Math.sin(x*.037+depth*14)*height*.047;
          if (x) ctx.lineTo(px,py); else ctx.moveTo(px,py);
        }
        ctx.stroke();
      }
    }
  }
  new ResizeObserver(draw).observe(canvas);
  return {
    interactive:false,
    setActive(active) { if (active) draw(); },
    update(rows,next) { pixel=rows.length ? profile(rows) : undefined; palette=next; draw(); },
    updateComparison(rows,next) { second=rows.length ? profile(rows) : undefined; other=next; draw(); },
  };
}

function webgl(canvas,gl,root,reset,tooltip,readout) {
  const surface = shaderProgram(gl,vertex,fragment);
  const sparks = shaderProgram(gl,pointVertex,pointFragment);
  const mesh = landscape(gl);
  let state = 16409;
  const random = () => ((state = (Math.imul(state,1664525)+1013904223)>>>0) / 4294967296);
  const particleCount = 950;
  const samples = new Float32Array(particleCount*4);
  for (let i = 0; i < samples.length; i+=4) {
    samples[i]=(random()-.5)*36;
    samples[i+1]=random()*11-1.7;
    samples[i+2]=(random()-.5)*29;
    samples[i+3]=random();
  }
  const particles = buffer(gl,samples,4);
  function makeTexture() {
    const texture=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    for (const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,256,1,0,gl.RED,gl.UNSIGNED_BYTE,new Uint8Array(256));
    return texture;
  }
  const texture=makeTexture(), secondTexture=makeTexture();
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.clearColor(8/255,9/255,12/255,1);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let yaw=-.37, pitch=.37, time=0, vol=0, pointer, frame, lastFrame, enabled=true;
  let destination, current = [rgb(palettes.USD.primary),rgb(palettes.USD.secondary)];
  let paletteStart = current, paletteTime = 0;
  let lastRows = [], lastPalette, code, target, hoverFrame, hoverPointer;
  let pinned, downAt, secondRows=[], secondColors=current, secondVol=0;
  let view='perspective', ortho=0, layer=0, zoomIn=0, orthoTarget=0, layerTarget=0;
  const pickMode=gl.getUniformLocation(surface,'uPick');
  const layerUniform=gl.getUniformLocation(surface,'uLayer');
  const markerUniform=gl.getUniformLocation(surface,'uMarker');
  const locations = new Map([surface,sparks].map(program => [
    program,Object.fromEntries(['uEye','uScreen','uTime','uPrimary','uSecondary','uVolatility','uOrtho'].map(name => [name,gl.getUniformLocation(program,name)])),
  ]));

  function paint() {
    if (!enabled) return;
    if (destination) {
      const t = motion.matches ? 1 : Math.min(1,(performance.now()-paletteTime)/420);
      if (t === 1) {
        current = destination;
        destination = undefined;
      } else {
        const eased = t*t*(3-2*t);
        current = destination.map((color,i) => color.map((value,j) => paletteStart[i][j]+(value-paletteStart[i][j])*eased));
      }
    }
    const w = canvas.width, h = Math.max(1,canvas.height);
    gl.viewport(0,0,w,h);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const drift = motion.matches ? 0 : Math.sin(time*.16)*.11;
    const alpha = yaw+drift+layer*.17+zoomIn*.24;
    const radius = (w/h < .85 ? 22 : 17)+zoomIn*6;
    const eye = [Math.sin(alpha)*Math.cos(pitch)*radius,Math.sin(pitch)*radius,Math.cos(alpha)*Math.cos(pitch)*radius];
    for (const program of [surface,sparks]) {
      const u = locations.get(program);
      gl.useProgram(program);
      gl.uniform3f(u.uEye,...eye);
      gl.uniform2f(u.uScreen,w,h);
      gl.uniform1f(u.uTime,time);
      gl.uniform3fv(u.uPrimary,current[0]);
      gl.uniform3fv(u.uSecondary,current[1]);
      gl.uniform1f(u.uVolatility,vol);
      gl.uniform1f(u.uOrtho,ortho);
      if (program === surface) {
        gl.uniform2f(markerUniform,pinned?.u ?? -2,pinned?.v ?? -2);
        gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(mesh.vao);
        if (secondRows.length) {
          gl.bindTexture(gl.TEXTURE_2D,secondTexture);
          gl.uniform1f(layerUniform,layer);
          gl.uniform3fv(u.uPrimary,secondColors[0]);
          gl.uniform3fv(u.uSecondary,secondColors[1]);
          gl.uniform1f(u.uVolatility,secondVol);
          gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
          gl.uniform3fv(u.uPrimary,current[0]);
          gl.uniform3fv(u.uSecondary,current[1]);
          gl.uniform1f(u.uVolatility,vol);
        }
        gl.uniform1f(layerUniform,-layer);
        gl.bindTexture(gl.TEXTURE_2D,texture);
        if (lastRows.length) gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
      } else if (ortho < .98) {
        gl.depthMask(false);
        gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
        gl.bindVertexArray(particles);
        gl.drawArrays(gl.POINTS,0,particleCount);
        gl.depthMask(true);
      }
    }
  }
  function prepareTarget() {
    const framebuffer = gl.createFramebuffer();
    const pixel = gl.createRenderbuffer();
    const depth = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
    gl.bindRenderbuffer(gl.RENDERBUFFER,pixel);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA8,1,1);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,pixel);
    gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,1,1);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
    const ready = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.bindRenderbuffer(gl.RENDERBUFFER,null);
    if (ready) return framebuffer;
    gl.deleteFramebuffer(framebuffer);
    gl.deleteRenderbuffer(pixel);
    gl.deleteRenderbuffer(depth);
    return null;
  }

  const picked = new Uint8Array(4);
  function clearHover() {
    hoverPointer=undefined;
    cancelAnimationFrame(hoverFrame);
    hoverFrame=undefined;
    if (tooltip) tooltip.hidden=true;
  }
  function inspect(fix = false) {
    hoverFrame=undefined;
    if (!tooltip || !hoverPointer || !enabled || !lastRows.length || view === 'compare') return;
    if (target === undefined) target = prepareTarget();
    if (!target) return;
    const rect = canvas.getBoundingClientRect();
    const w = canvas.width, h = canvas.height;
    const x = hoverPointer.clientX-rect.left, y = hoverPointer.clientY-rect.top;
    if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) { clearHover(); return; }
    const pixelX = Math.floor(x*w/rect.width), pixelY = h-1-Math.floor(y*h/rect.height);

    // A shifted viewport projects the cursor ray into a one-pixel depth buffer.
    // The real surface shader and camera determine the nearest visible hit.
    gl.bindFramebuffer(gl.FRAMEBUFFER,target);
    gl.viewport(-pixelX,-pixelY,w,h);
    gl.disable(gl.BLEND);
    gl.disable(gl.DITHER);
    gl.clearBufferfv(gl.COLOR,0,new Float32Array([0,0,0,0]));
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(surface);
    gl.uniform1i(pickMode,1);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,picked);
    gl.uniform1i(pickMode,0);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.viewport(0,0,w,h);
    gl.enable(gl.BLEND);
    gl.enable(gl.DITHER);

    if (!picked[3]) { tooltip.hidden=true; if (fix) clearPin(); return; }
    const u = (picked[0]*256+picked[1])/65535;
    const start = lastRows[0].time, end = lastRows.at(-1).time;
    const row = lastRows[nearestIndex(lastRows,start+(end-start)*u)];
    const label=date.format(row.time)+' · '+quotePrice(code,row.bid);
    if (fix) {
      pin(row,u,picked[2]/255);
      tooltip.hidden=true;
      return;
    }
    tooltip.textContent=label;
    tooltip.hidden = false;
    tooltip.style.left = Math.max(4,Math.min(rect.width-tooltip.offsetWidth-4,x+13))+'px';
    tooltip.style.top = Math.max(4,y-tooltip.offsetHeight-10)+'px';
  }

  function clearPin() {
    pinned=undefined;
    if (readout) readout.hidden=true;
    paint();
  }
  function pin(row,u,v) {
    pinned={row,u,v};
    if (readout) {
      const label=date.format(row.time)+' · '+quotePrice(code,row.bid);
      readout.firstElementChild.textContent=label;
      readout.setAttribute('aria-label','Limpar ponto fixado: '+label);
      readout.hidden=false;
    }
    paint();
  }
  readout?.addEventListener('click',clearPin);
  function resize() {
    const width=Math.max(1,canvas.clientWidth), height=Math.max(1,canvas.clientHeight);
    const ratio=Math.min(devicePixelRatio,1.6,Math.sqrt(3_000_000/(width*height)));
    canvas.width=Math.max(1,Math.round(width*ratio));
    canvas.height=Math.max(1,Math.round(height*ratio));
    paint();
  }
  function animate(now) {
    const delta=lastFrame == null ? 0 : Math.min(.05,(now-lastFrame)/1000);
    time+=delta;
    const ease=1-Math.exp(-delta*9);
    ortho+=(orthoTarget-ortho)*ease;
    layer+=(layerTarget-layer)*ease;
    zoomIn+=(0-zoomIn)*ease;
    lastFrame=now;
    paint();
    frame = requestAnimationFrame(animate);
  }
  function syncMotion() {
    cancelAnimationFrame(frame);
    lastFrame = null;
    if (!enabled) return;
    if (motion.matches || document.hidden) {
      ortho=orthoTarget; layer=layerTarget; zoomIn=0;
      paint();
    }
    else frame = requestAnimationFrame(animate);
  }
  function orbit(dx,dy) {
    if (view === 'top') return;
    yaw -= dx*.007;
    pitch = Math.max(.14,Math.min(1.27,pitch-dy*.007));
    paint();
  }
  root.addEventListener('pointerdown',event => {
    if (event.button !== 0 || pointer) return;
    pointer=event;
    downAt=event;
    clearHover();
    root.setPointerCapture(event.pointerId);
  });
  root.addEventListener('pointermove',event => {
    if (pointer?.pointerId === event.pointerId) {
      orbit(event.clientX-pointer.clientX,event.clientY-pointer.clientY);
      pointer=event;
    } else if (view !== 'compare' && event.pointerType !== 'touch' && tooltip && enabled && lastRows.length) {
      hoverPointer=event;
      hoverFrame ??= requestAnimationFrame(() => inspect());
    }
  });
  root.addEventListener('pointerleave',clearHover);
  root.addEventListener('pointerup',event => {
    if (downAt && Math.hypot(event.clientX-downAt.clientX,event.clientY-downAt.clientY) < 6 && view !== 'compare') {
      hoverPointer=event;
      inspect(true);
    }
    downAt=undefined;
  });
  root.addEventListener('lostpointercapture',() => { pointer=undefined; downAt=undefined; });
  const keys = {ArrowLeft:[18,0],ArrowRight:[-18,0],ArrowUp:[0,18],ArrowDown:[0,-18]};
  root.addEventListener('keydown',event => {
    if (event.key === 'Escape' && pinned) { clearPin(); return; }
    if (view === 'top' && lastRows.length && ['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
      event.preventDefault();
      const start=lastRows[0].time, duration=lastRows.at(-1).time-start;
      const index=pinned ? nearestIndex(lastRows,pinned.row.time) : -1;
      const next=event.key === 'Home' ? 0 : event.key === 'End' ? lastRows.length-1 :
        Math.max(0,Math.min(lastRows.length-1,index+(event.key === 'ArrowLeft' ? -1 : 1)));
      const row=lastRows[next];
      pin(row,duration ? (row.time-start)/duration : .5,.48);
      return;
    }
    if (!keys[event.key]) return;
    event.preventDefault();
    orbit(...keys[event.key]);
  });
  reset.addEventListener('click',() => {yaw=-.37;pitch=.37;clearPin();});
  motion.addEventListener('change',syncMotion);
  document.addEventListener('visibilitychange',syncMotion);
  new ResizeObserver(resize).observe(canvas);
  resize();
  syncMotion();

  return {
    interactive:true,
    setActive(active) {
      if (enabled === active) return;
      enabled = active;
      if (active) { if (!motion.matches) zoomIn=.78; resize(); }
      else { clearHover(); clearPin(); }
      syncMotion();
    },
    clearPin,
    setView(next) {
      if (next === view) return;
      clearHover();
      if (next === 'compare' || view === 'compare') clearPin();
      view=next;
      orthoTarget=Number(next === 'top');
      layerTarget=Number(next === 'compare');
      if (motion.matches) syncMotion();
    },
    updateComparison(rows,palette,volatility) {
      secondColors=[rgb(palette.primary),rgb(palette.secondary)];
      secondVol=Math.min(1.8,(volatility || 0)*35);
      if (rows === secondRows) return;
      secondRows=rows;
      if (rows.length) {
        gl.bindTexture(gl.TEXTURE_2D,secondTexture);
        gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,256,1,gl.RED,gl.UNSIGNED_BYTE,profile(rows));
      }
      paint();
    },
    update(rows,palette,volatility,nextCode) {
      if (code !== nextCode) { clearHover(); clearPin(); }
      code=nextCode;
      if (palette !== lastPalette) {
        destination = [rgb(palette.primary),rgb(palette.secondary)];
        paletteStart = lastPalette ? current : destination;
        paletteTime = performance.now();
        lastPalette = palette;
      }
      vol = Math.min(1.8,(volatility || 0)*35);
      if (rows !== lastRows) {
        if (rows.length) {
          gl.bindTexture(gl.TEXTURE_2D,texture);
          gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,256,1,gl.RED,gl.UNSIGNED_BYTE,profile(rows));
        } else clearHover();
        lastRows=rows;
        if (pinned && rows.length) {
          const row=rows.find(item => item.time === pinned.row.time);
          if (row) {
            const start=rows[0].time, duration=rows.at(-1).time-start;
            pin(row,duration ? (row.time-start)/duration : .5,pinned.v);
          } else clearPin();
        }
      }
      paint();
    },
  };
}

export function createStage(root,reset,tooltip,readout) {
  const makeCanvas = () => {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden','true');
    root.replaceChildren(canvas);
    return canvas;
  };
  const canvas = makeCanvas();
  try {
    const gl = canvas.getContext('webgl2',{alpha:false,antialias:true});
    if (gl) {
      const stage = webgl(canvas,gl,root,reset,tooltip,readout);
      root.dataset.renderer = 'webgl2';
      return stage;
    }
  } catch (error) {
    console.warn('WebGL indisponível',error);
  }
  root.dataset.renderer = 'canvas2d';
  return fallback(makeCanvas());
}
