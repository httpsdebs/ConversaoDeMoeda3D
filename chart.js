import {nearestIndex,quotePrice} from './market-view.js';

const money = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:12});
const date = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
const hour = new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'});
const calendar = new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',timeZone:'America/Sao_Paulo'});

export function createChart(container,input,tooltip,announcement) {
  const canvas = container.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  let rows, palette, daily, code, plot, selected = -1, minimum, maximum, average;

  function draw() {
    if (!ctx || !rows || container.hidden || !canvas.clientWidth || !canvas.clientHeight) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio,2);
    canvas.width = Math.round(width*ratio);
    canvas.height = Math.round(height*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    if (!rows.length) { plot=undefined; return; }
    const left = code === 'BTC' ? 100 : 76, right = width - 14, top = 36, bottom = height - 31;
    if (bottom <= top || right <= left) { plot=undefined; return; }
    const span = maximum.bid - minimum.bid;
    const pad = span ? span*.16 : Math.max(minimum.bid*.012,0.000001);
    const yMin = minimum.bid-pad, yMax = maximum.bid+pad;
    const start = rows[0].time, duration = rows.at(-1).time-start;
    const x = time => duration ? left+(right-left)*(time-start)/duration : (left+right)/2;
    const y = bid => bottom-(bottom-top)*(bid-yMin)/(yMax-yMin);
    plot = {left,right,top,bottom,x,y,start,duration};
    ctx.font = '10px "JetBrains Mono", monospace';

    for (let i = 0; i <= 4; i++) {
      const py = top+(bottom-top)*i/4;
      line(left,py,right,py,'#c5c2eb26');
      ctx.textAlign = 'right';
      ctx.fillStyle = '#bdbbd2';
      ctx.fillText(quotePrice(code,yMax-(yMax-yMin)*i/4),left-6,py+3,left-8);
    }
    const step = width < 420 ? 2 : 4;
    for (let i = 0; i <= step; i++) {
      const px = left+(right-left)*i/step;
      line(px,top,px,bottom,'#c5c2eb19');
      ctx.textAlign = i === step ? 'right' : i === 0 ? 'left' : 'center';
      ctx.fillStyle = '#bdbbd2';
      ctx.fillText((daily ? calendar : hour).format(start+duration*i/step),px,bottom+17);
    }

    const trace = () => rows.forEach((row,i) => {
      if (i) ctx.lineTo(x(row.time),y(row.bid));
      else ctx.moveTo(x(row.time),y(row.bid));
    });
    const gradient = ctx.createLinearGradient(0,top,0,bottom);
    gradient.addColorStop(0,palette.primary+'55');
    gradient.addColorStop(1,palette.secondary+'06');
    ctx.beginPath();
    trace();
    ctx.lineTo(x(rows.at(-1).time),bottom);
    ctx.lineTo(x(rows[0].time),bottom);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.setLineDash([4,4]);
    line(left,y(average),right,y(average),'#d4cde1a0');
    ctx.setLineDash([]);
    const meanLabel = 'Média · '+quotePrice(code,average);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#161228';
    ctx.fillRect(left,7,Math.min(right-left,ctx.measureText(meanLabel).width+14),18);
    ctx.fillStyle = '#e2dced';
    ctx.fillText(meanLabel,left+7,19,right-left-14);
    ctx.beginPath();
    trace();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = palette.primary;
    ctx.stroke();
    ctx.lineWidth = 1;

    marker(maximum,'Máx.',-8);
    if (maximum !== minimum) marker(minimum,'Mín.',13);
    if (selected >= 0) {
      const row = rows[selected];
      ctx.setLineDash([3,3]);
      line(x(row.time),top,x(row.time),bottom,'#efe9ffb3');
      line(left,y(row.bid),right,y(row.bid),'#efe9ff8b');
      ctx.setLineDash([]);
      dot(row,5,'#f4f0ff');
    }
  }

  function line(x,y,x2,y2,color) {
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.lineTo(x2,y2);
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  function dot(row,radius,color) {
    ctx.beginPath();
    ctx.arc(plot.x(row.time),plot.y(row.bid),radius,0,Math.PI*2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#0a0715';
    ctx.stroke();
  }

  function marker(row,label,offset) {
    dot(row,4,palette.primary);
    ctx.fillStyle = '#f2edff';
    ctx.textAlign = plot.x(row.time) > plot.right-28 ? 'right' : 'left';
    ctx.fillText(label,plot.x(row.time),plot.y(row.bid)+offset);
  }

  function reveal(index, speak = false) {
    if (!plot || !rows.length) return;
    selected = index;
    const row = rows[index];
    const label = date.format(row.time)+' · '+money.format(row.bid);
    tooltip.textContent = label;
    tooltip.hidden = false;
    const maxX = Math.max(4,container.clientWidth-tooltip.offsetWidth-4);
    tooltip.style.left = Math.min(maxX,Math.max(4,plot.x(row.time)+10))+'px';
    tooltip.style.top = Math.max(2,plot.y(row.bid)-tooltip.offsetHeight-10)+'px';
    if (speak) announcement.textContent = label;
    draw();
  }

  function clear() {
    selected = -1;
    tooltip.hidden = true;
    draw();
  }

  function inspect(event) {
    if (!plot || !rows.length) return;
    const x = event.clientX - input.getBoundingClientRect().left;
    const target = plot.start+plot.duration*(x-plot.left)/(plot.right-plot.left);
    const index = nearestIndex(rows,target);
    if (index !== selected) reveal(index);
  }

  input.addEventListener('pointermove',inspect);
  input.addEventListener('pointerdown',inspect);
  input.addEventListener('pointerleave',clear);
  input.addEventListener('blur',clear);
  input.addEventListener('keydown',event => {
    if (!['ArrowLeft','ArrowRight','Home','End','Escape'].includes(event.key) || !rows?.length) return;
    if (event.key === 'Escape') { clear(); return; }
    event.preventDefault();
    const direction = event.key === 'ArrowLeft' ? -1 : 1;
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length-1
      : selected < 0 ? (direction < 0 ? rows.length-1 : 0) : selected+direction;
    reveal(Math.max(0,Math.min(rows.length-1,index)),true);
  });
  new ResizeObserver(() => {
    draw();
    if (selected >= 0) reveal(selected);
  }).observe(container);

  return {
    update(nextRows,nextPalette,nextDaily,nextCode) {
      if (rows === nextRows && palette === nextPalette && daily === nextDaily && code === nextCode) { draw(); return; }
      rows = nextRows;
      palette = nextPalette;
      daily = nextDaily;
      code = nextCode;
      if (rows.length) {
        minimum = rows.reduce((a,b) => b.bid < a.bid ? b : a);
        maximum = rows.reduce((a,b) => b.bid > a.bid ? b : a);
        average = rows.reduce((sum,row) => sum+row.bid,0)/rows.length;
      }
      clear();
    },
  };
}
