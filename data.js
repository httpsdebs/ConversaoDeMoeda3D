export const coins = {
  USD: ['Dólar americano'], EUR: ['Euro'], GBP: ['Libra esterlina'],
  JPY: ['Iene japonês'], BTC: ['Bitcoin'],
};
export const day = 86400000;
const market = 'https://economia.awesomeapi.com.br';
const ptax = 'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/';
const prefix = 'cambio3d:v2:';
const number = (value) => value == null || value === '' ? NaN : Number(value);
export function cached(key) {
  try { return JSON.parse(localStorage.getItem(prefix + key)); } catch { return null; }
}

export function save(key, value) {
  try { localStorage.setItem(prefix + key, JSON.stringify(value)); } catch {}
}

export function clean(rows) {
  return [...new Map(rows.filter(row => row && Number.isFinite(row.bid) && row.bid > 0 && Number.isFinite(row.time) &&
    row.time > 0 && row.time < 8.64e15).map(row => [row.time,row])).values()].sort((a,b) => a.time - b.time);
}

async function read(url) {
  const response = await fetch(url, {signal:AbortSignal.timeout(4500)});
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}

function awesome(row) {
  const bid = number(row.bid), ask = number(row.ask), delta = number(row.varBid);
  const previous = bid - delta, time = number(row.timestamp);
  return {bid, ask, time:time < 1e12 ? time * 1000 : time, high:number(row.high), low:number(row.low),
    change:previous > 0 ? delta / previous : number(row.pctChange) / 100, spread:ask - bid};
}

export async function latest() {
  const pairs = Object.keys(coins).map(code => code + '-BRL').join(',');
  const data = await read(market + '/json/last/' + pairs);
  return Object.fromEntries(Object.keys(coins).flatMap(code => {
    const item = data?.[code + 'BRL'];
    const row = item && clean([awesome(item)])[0];
    return row ? [[code, row]] : [];
  }));
}

export async function marketHistory(code, period, count = 30) {
  const pair = code + '-BRL';
  const list = await read(market + (period === 24 ? '/' + pair + '/100' : '/json/daily/' + pair + '/' + count));
  return clean(list.map(awesome));
}

const bcbDate = new Intl.DateTimeFormat('en-US', {
  month:'2-digit', day:'2-digit', year:'numeric', timeZone:'America/Sao_Paulo',
});
const formatDate = (time) => bcbDate.format(time).replaceAll('/','-');

export async function officialHistory(code) {
  if (code === 'BTC') return [];
  const now = Date.now(), isDollar = code === 'USD';
  const aliases = 'dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao';
  const endpoint = isDollar ? 'CotacaoDolarPeriodo(' + aliases + ')' : 'CotacaoMoedaPeriodo(moeda=@moeda,' + aliases + ')';
  const params = new URLSearchParams({
    '@dataInicial': "'" + formatDate(now - 37 * day) + "'",
    '@dataFinalCotacao': "'" + formatDate(now) + "'",
    '$format':'json', '$top':'300',
  });
  if (!isDollar) params.set('@moeda', "'" + code + "'");
  const {value} = await read(ptax + endpoint + '?' + params);
  const closes = new Map();
  const sorted = [...value].sort((a,b) => a.dataHoraCotacao.localeCompare(b.dataHoraCotacao));
  for (const item of sorted) {
    if (!isDollar && item.tipoBoletim !== 'Fechamento') continue;
    const localTime = item.dataHoraCotacao;
    const time = Date.parse(localTime.replace(' ', 'T') + '-03:00');
    const bid = number(item.cotacaoCompra), ask = number(item.cotacaoVenda);
    closes.set(localTime.slice(0,10),{time,bid,ask,spread:ask-bid});
  }
  return clean([...closes.values()]).map((row,i,rows) => ({
    ...row, change:i ? row.bid / rows[i-1].bid - 1 : NaN,
  }));
}

export function windowed(rows, period, now = Date.now()) {
  if (!rows.length) return [];
  const last = rows.at(-1).time;
  const width = period === 24 ? day : period * day;
  return rows.filter(row => row.time >= (period === 24 ? now : last) - width);
}

export function volatility(rows) {
  const values = rows.slice(1).map((row,i) => Math.log(row.bid / rows[i].bid));
  if (values.length < 2) return NaN;
  const average = values.reduce((a,b)=>a+b,0) / values.length;
  return Math.sqrt(values.reduce((sum,value)=>sum+(value-average)**2,0)/(values.length-1));
}
