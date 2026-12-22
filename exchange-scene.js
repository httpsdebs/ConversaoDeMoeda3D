import {rgb} from './palette.js';
import {buffer,shaderProgram} from './shader.js';

const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 position;
uniform vec2 uScreen;
uniform float uTime;
uniform float uFlow;
uniform float uAngle;
uniform float uAmount;
uniform float uMove;
uniform float uSwap;
uniform float uIntro;
uniform vec3 uFrom;
uniform vec3 uTo;
out vec3 vColor;
out float vGlow;
const float TAU=6.2831853;

mat2 turn(float angle) {
  float c=cos(angle), s=sin(angle);
  return mat2(c,s,-s,c);
}
void main() {
  vec3 p;
  float swapping=step(0.,uSwap);
  float swapT=clamp(uSwap,0.,1.);
  float arc=sin(3.14159265*swapT)*swapping;
  float aspect = clamp(uScreen.y/uScreen.x,.25,1.35);
  if (position.w<1.5) {
    float side = position.w;
    float sideSign = side*2.-1.;
    float a = position.x*TAU, b = position.y*TAU;
    float pulse = sin(a*8.+uTime*.9+side)*.026 + cos(a*13.-b*3.)*.013;
    float major = .43 + uAmount * (.09 + side*.12) + uMove*.055;
    float tube = .123 + uAmount*.032 + pulse;
    p = vec3((major+tube*cos(b))*cos(a),(major+tube*cos(b))*sin(a),tube*sin(b));
    vec3 normal = vec3(cos(b)*cos(a),cos(b)*sin(a),sin(b));
    mat2 tilt = turn(sideSign*(.64 + uAngle) + sin(uTime*.47+side)*.12);
    mat2 pitch = turn(.29 + sin(uTime*.36+side*2.)*.10);
    p.xz=tilt*p.xz;
    p.yz=pitch*p.yz;
    normal.xz=tilt*normal.xz;
    normal.yz=pitch*normal.yz;
    float fresnel = pow(1.-abs(normal.z),2.8);
    float stripe = pow(.5+.5*cos(a*12.+b*2.-uTime),6.);
    vGlow = .22+fresnel*(.37+uAmount*.28+uMove*.34)+stripe*.31;
    vColor = mix(mix(uFrom,uTo,side),vec3(1.),fresnel*.29);
    float depth = 1.-p.z*.43;
    p.xy *= vec2(aspect,1.)*.93/depth;
    p.x += sideSign*.53*(1.-2.*swapT);
    p.y += sideSign*arc*.24;
    if (swapping>.5) vColor=mix(mix(uTo,uFrom,side),vec3(1.),fresnel*.29);
    gl_PointSize=clamp(uScreen.y*.007*(1.+fresnel*.85+uAmount*.46)/depth,1.1,7.);
  } else {
    float progress=fract(position.x+uFlow*(.68+position.y*.37));
    float wave=sin(progress*17.+position.z*TAU-uTime*.6);
    float envelope=sin(progress*3.14159);
    p=vec3(mix(-.53,.53,progress),wave*envelope*(.027+position.y*(.08+uAmount*.11)),position.z-.5);
    vColor=mix(uFrom,uTo,smoothstep(.08,.91,progress));
    vGlow=(.21+envelope*.44+uMove*.19)*(.64+position.y*.43)*(1.-arc*.74);
    gl_PointSize=clamp(uScreen.y*.011*(.58+position.y+uAmount*.26),1.4,8.);
  }
  p.xy=turn(uIntro*.11)*p.xy*(1.-uIntro*.32);
  p.y-=.09+uIntro*.12;
  gl_Position=vec4(p.x,p.y,p.z*.1,1.);
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 vColor;
in float vGlow;
out vec4 outputColor;
void main() {
  float radius=length(gl_PointCoord-.5);
  float halo=exp(-radius*radius*17.)*(1.-smoothstep(.32,.5,radius));
  float core=exp(-radius*radius*130.);
  outputColor=vec4(vColor+core*.26,clamp(vGlow*(halo*.69+core*.52),0.,1.));
}`;

const uniforms = ['uScreen','uTime','uFlow','uAngle','uAmount','uMove','uSwap','uIntro','uFrom','uTo'];

function geometry() {
  const values = [];
  // Keep point spacing close to the pixel grid on small displays.
  const compact=matchMedia('(max-width: 600px)').matches;
  const rings=compact ? 96 : 120, segments=compact ? 23 : 31;
  for (let side=0; side<2; side++) {
    for (let i=0; i<rings; i++) {
      for (let j=0; j<segments; j++) values.push(i/rings,j/segments,0,side);
    }
  }
  let seed = 3691;
  const random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  for (let i=0; i<390; i++) values.push(random(),random(),random(),2);
  return new Float32Array(values);
}

function native(canvas,points) {
  const gl = canvas.getContext('webgl2',{alpha:true,antialias:false,premultipliedAlpha:false});
  if (!gl) return null;
  const program = shaderProgram(gl,vertex,fragment);
  const vao = buffer(gl,points,4);
  const ids = Object.fromEntries(uniforms.map(name => [name,gl.getUniformLocation(program,name)]));
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0,0,0,0);
  return {
    draw(data) {
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.uniform2fv(ids.uScreen,data.uScreen);
      gl.uniform3fv(ids.uFrom,data.uFrom);
      gl.uniform3fv(ids.uTo,data.uTo);
      for (const name of ['uTime','uFlow','uAngle','uAmount','uMove','uSwap','uIntro']) gl.uniform1f(ids[name],data[name]);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.POINTS,0,points.length/4);
    },
    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

function flat(canvas) {
  const ctx = canvas.getContext('2d');
  return {
    draw(data) {
      if (!ctx) return;
      const [w,h] = data.uScreen;
      ctx.clearRect(0,0,w,h);
      const color = (rgb,opacity) => 'rgba('+rgb.map(value => Math.round(value*255)).join(',')+','+opacity+')';
      const radius = Math.min(w*.19,h*.29)*(1+data.uAmount*.22);
      for (const side of [0,1]) {
        const swapping=data.uSwap >= 0;
        const t=swapping ? data.uSwap : 0;
        const x=w*(.5+(side-.5)*.53*(1-2*t));
        const y=h*(.545+(side-.5)*Math.sin(Math.PI*t)*.27);
        const hue = side !== Number(swapping) ? data.uTo : data.uFrom;
        for (let i=0; i<15; i++) {
          ctx.beginPath();
          const r=radius*(.54+i/33);
          ctx.ellipse(x,y,r,r*.62,(side-.5)*(.75+data.uAngle)+Math.sin(data.uTime*.7)*.1,0,Math.PI*2);
          ctx.lineWidth = 1+data.uMove*2;
          ctx.strokeStyle = color(hue,.15+i*.045);
          ctx.stroke();
        }
      }
      for (let i=0; i<46; i++) {
        const t = (i/46+data.uFlow*.8)%1;
        const hue = data.uFrom.map((f,j) => f+(data.uTo[j]-f)*t);
        ctx.beginPath();
        ctx.arc(w*(.235+t*.53),h*.545+Math.sin(i*13.7)*h*.09*Math.sin(Math.PI*t),1.5+data.uAmount*1.8,0,Math.PI*2);
        ctx.fillStyle=color(hue,.68);
        ctx.fill();
      }
    },
  };
}

function three(T,canvas,points,data) {
  const renderer = new T.WebGLRenderer({canvas,antialias:false,alpha:true});
  try {
    let failed = false;
    renderer.debug.onShaderError = () => { failed = true; };
    const scene = new T.Scene();
    const camera = new T.Camera();
    const geo = new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(points,4));
    const bindings = Object.fromEntries(uniforms.map(name => [name,{value:data[name]}]));
    const material = new T.RawShaderMaterial({
      uniforms:bindings,glslVersion:T.GLSL3,
      vertexShader:vertex.split('\n').slice(1).join('\n'),fragmentShader:fragment.split('\n').slice(1).join('\n'),
      transparent:true,blending:T.AdditiveBlending,depthTest:false,depthWrite:false,
    });
    const cloud = new T.Points(geo,material);
    cloud.frustumCulled = false;
    scene.add(cloud);
    renderer.compile(scene,camera);
    if (failed) throw new Error('Shader da cena de conversão indisponível');
    let width,height;
    return {
      draw(values) {
        if (width !== values.uScreen[0] || height !== values.uScreen[1]) {
          [width,height] = values.uScreen;
          renderer.setSize(width,height,false);
        }
        for (const name of uniforms) bindings[name].value = values[name];
        renderer.render(scene,camera);
      },
    };
  } catch (error) {
    renderer.dispose();
    throw error;
  }
}

export function createExchangeScene(root) {
  const make = () => {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden','true');
    return canvas;
  };
  let canvas = make(), renderer;
  const points = geometry();
  try { renderer = native(canvas,points); } catch { canvas = make(); }
  if (!renderer) renderer = flat(canvas);
  root.prepend(canvas);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const data = {uScreen:[1,1],uTime:0,uFlow:0,uAngle:0,uAmount:0,uMove:0,uSwap:-1,uIntro:0,uFrom:[.75,.95,.36],uTo:[0,.95,1]};
  let active=false, frame, previous, previousFrom, previousTo, swapTime=0;

  function resize() {
    if (!active) return;
    // Particle edges are softened by the fragment shader, not multisampling.
    const pixels=Math.max(1,root.clientWidth*root.clientHeight);
    const ratio=Math.min(devicePixelRatio,1.5,Math.sqrt((root.clientWidth<600 ? 245000 : 520000)/pixels));
    const width = Math.max(1,Math.round(root.clientWidth*ratio)), height = Math.max(1,Math.round(root.clientHeight*ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width=width;
      canvas.height=height;
    }
    data.uScreen=[width,height];
    renderer.draw(data);
  }

  let velocity=0, drag;
  function impulse(speed) {
    if(active && !motion.matches && !document.hidden) {
      velocity=Math.max(-28,Math.min(28,velocity+speed));
    }
  }
  root.addEventListener('pointerdown',event=>{
    if (!event.isPrimary || event.button!==0 || motion.matches) return;
    root.setPointerCapture(event.pointerId);
    drag={id:event.pointerId,x:event.clientX,time:event.timeStamp};
    velocity=0;
  });
  root.addEventListener('pointermove',event=>{
    if (event.pointerId!==drag?.id) return;
    const delta=(event.clientX-drag.x)*8/root.clientWidth;
    velocity=Math.max(-26,Math.min(26,delta*1000/Math.max(8,event.timeStamp-drag.time)));
    data.uAngle+=delta;
    drag.x=event.clientX;
    drag.time=event.timeStamp;
  });
  root.addEventListener('pointerup',event=>{
    if (event.pointerId!==drag?.id) return;
    if (event.timeStamp-drag.time>140) velocity=0;
    drag=undefined;
    if(Math.abs(velocity)<2) impulse(13);
    root.dispatchEvent(new Event('spin'));
  });
  root.addEventListener('lostpointercapture',()=>{drag=undefined;});
  function loop(now) {
    const delta = previous === undefined ? 0 : Math.min(.05,(now-previous)/1000);
    previous = now;
    data.uTime += delta;
    if (!drag) {
      const decay=Math.exp(-3.6*delta);
      data.uAngle=(data.uAngle+velocity*(1-decay)/3.6)%(2*Math.PI);
      velocity*=decay;
    }
    data.uIntro*=Math.exp(-delta*8.5);
    if (data.uSwap >= 0) {
      swapTime += delta/.52;
      data.uSwap=swapTime >= 1 ? -1 : swapTime*swapTime*(3-2*swapTime);
    }
    data.uFlow += delta*(.34+data.uAmount*.78+data.uMove*.63);
    renderer.draw(data);
    frame = requestAnimationFrame(loop);
  }

  function sync() {
    cancelAnimationFrame(frame);
    previous=undefined;
    if(!active || motion.matches || document.hidden){
      velocity=0;
      drag=undefined;
      if(motion.matches) data.uAngle=0;
    }
    if (active && !document.hidden && !motion.matches) frame=requestAnimationFrame(loop);
    else if (active) { data.uSwap=-1; data.uIntro=0; renderer.draw(data); }
  }

  import('https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js').then(T => {
    const upgraded = make();
    const next = three(T,upgraded,points,data);
    next.draw(data);
    renderer.dispose?.();
    canvas.replaceWith(upgraded);
    canvas=upgraded;
    renderer=next;
    root.dataset.renderer='three';
    resize();
  }).catch(() => {});
  root.dataset.renderer='local';
  new ResizeObserver(resize).observe(root);
  motion.addEventListener('change',sync);
  document.addEventListener('visibilitychange',sync);

  return {
    impulse,
    setActive(value) {
      if (active === value) return;
      active=value;
      if (active) data.uIntro=motion.matches ? 0 : 1;
      resize();
      sync();
    },
    swap(from,to) {
      data.uFrom=rgb(from.primary); data.uTo=rgb(to.primary);
      previousFrom=from; previousTo=to;
      if (active && !motion.matches && !document.hidden) {
        swapTime=0; data.uSwap=0;
      }
    },
    update(from,to,brl,daily) {
      data.uAmount = Math.min(1,Math.log10(1+Math.max(0,brl))/7);
      data.uMove = Math.min(1,Math.abs(daily)*20);
      if (previousFrom !== from) { data.uFrom = rgb(from.primary); previousFrom=from; }
      if (previousTo !== to) { data.uTo = rgb(to.primary); previousTo=to; }
      if (active) renderer.draw(data);
    },
  };
}
