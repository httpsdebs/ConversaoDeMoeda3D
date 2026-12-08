import {clean,day} from './data.js';
import {marketDay} from './conversion-math.js';

export const priceBRL = Object.fromEntries([2,4].map(digits => [digits,new Intl.NumberFormat('pt-BR',{
  style:'currency',currency:'BRL',minimumFractionDigits:digits,maximumFractionDigits:digits,
})]));
export const quotePrice = (code,value) => Number.isFinite(value) ? priceBRL[code === 'BTC' ? 2 : 4].format(value) : '—';

export function withQuote(rows,quote,{daily = false} = {}) {
  if (!quote || (rows.length && quote.time < rows.at(-1).time)) return rows;
  const last = rows.at(-1);
  if (last === quote) return rows;
  const replace = last && (last.time === quote.time || (daily && marketDay(last.time) === marketDay(quote.time)));
  return clean([...(replace ? rows.slice(0,-1) : rows),quote]);
}

export function hasIntraday(rows,code,now = Date.now()) {
  return rows.length >= 4 && (code === 'BTC' || marketDay(rows.at(-1).time) === marketDay(now));
}

export function nearestIndex(rows,time) {
  let low=0, high=rows.length-1;
  while (low < high) {
    const mid=(low+high)>>1;
    if (rows[mid].time < time) low=mid+1;
    else high=mid;
  }
  if (low && Math.abs(rows[low-1].time-time) <= Math.abs(rows[low].time-time)) low--;
  return low;
}

function observations(rows,daily) {
  const size = day/96;
  const points = new Map();
  for (const row of rows) points.set(daily ? marketDay(row.time) : Math.floor(row.time/size),row.bid);
  return points;
}

export function compareSeries(left,right,daily) {
  const a = observations(left,daily), b = observations(right,daily);
  const pairs = [...a].flatMap(([key,bid]) => b.has(key) ? [[bid,b.get(key)]] : []);
  const first = pairs[0], last = pairs.at(-1);
  const performance = pairs.length >= 2 ? 100*(last[0]/first[0]-last[1]/first[1]) : NaN;
  let correlation = NaN;
  if (pairs.length >= 3) {
    const [x,y] = pairs.reduce(([sx,sy],[u,v]) => [sx+u,sy+v],[0,0]).map(sum => sum/pairs.length);
    let covariance=0, xVariance=0, yVariance=0;
    let xMin=Infinity, xMax=-Infinity, yMin=Infinity, yMax=-Infinity;
    for (const [u,v] of pairs) {
      covariance+=(u-x)*(v-y);
      xVariance+=(u-x)**2;
      yVariance+=(v-y)**2;
      xMin=Math.min(xMin,u); xMax=Math.max(xMax,u);
      yMin=Math.min(yMin,v); yMax=Math.max(yMax,v);
    }
    if (xMax>xMin && yMax>yMin) correlation = Math.max(-1,Math.min(1,covariance/Math.sqrt(xVariance*yVariance)));
  }
  return {count:pairs.length,performance,correlation};
}
