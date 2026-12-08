import {day} from './data.js';

const saoPaulo = new Intl.DateTimeFormat('en-CA',{
  year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/Sao_Paulo',
});

export function marketDay(time) {
  const parts = Object.fromEntries(saoPaulo.formatToParts(time).map(part => [part.type,part.value]));
  return Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day));
}

export const isWeekend = time => [0,6].includes(new Date(marketDay(time)).getUTCDay());

export function parseAmount(input) {
  const compact = input.trim().replace(/[\s\u00a0\u202f]/g,'');
  if (compact.includes(',') && !/^(?:\d+|\d{1,3}(?:\.\d{3})+|),\d*$/.test(compact)) return NaN;
  const decimal = compact.includes(',') ? compact.replaceAll('.','').replace(',','.') : compact;
  if (!/^\d+(?:\.\d*)?$|^\.\d+$/.test(decimal)) return NaN;
  const amount = Number(decimal);
  return Number.isFinite(amount) && amount <= 1e15 ? amount : NaN;
}

export function conversion(amount,fromBid,toBid,operation,customFee,same = false) {
  if (!(fromBid > 0 && toBid > 0)) return null;
  const rate = fromBid/toBid;
  const factor = same ? 1 : operation === 'travel' ? 1.04*1.0438 : (operation === 'crypto' || operation === 'custom') ? 1+customFee/100 : 1;
  return {rate,vet:factor/rate,received:amount*rate/factor};
}

export function previousClose(rows,days,now = Date.now(),weekdayOnly = false) {
  const target = marketDay(now)-days*day;
  for (let index = rows.length-1; index >= 0; index--) {
    const row = rows[index];
    const date = marketDay(row.time);
    if (date < target-7*day) return;
    if (date <= target && (!weekdayOnly || !isWeekend(row.time))) return row;
  }
}
