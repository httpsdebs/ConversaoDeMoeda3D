import {coins,day,cached,save,clean,latest,marketHistory,officialHistory,windowed,volatility} from './data.js';
import {createStage} from './shader.js';
import {createChart} from './chart.js';
import {currencyButton} from './controls.js';
import {palettes} from './palette.js';
import {createConverter} from './converter.js';
import {isWeekend,marketDay,previousClose} from './conversion-math.js';
import {quotePrice,withQuote,hasIntraday,compareSeries} from './market-view.js';

const $ = id => document.getElementById(id);
const money = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:4});
const percent = new Intl.NumberFormat('pt-BR',{style:'percent',minimumFractionDigits:2,signDisplay:'exceptZero'});
const cross = new Intl.NumberFormat('pt-BR',{minimumFractionDigits:4,maximumFractionDigits:4});
const pearson = new Intl.NumberFormat('pt-BR',{minimumFractionDigits:3,maximumFractionDigits:3});
const points = new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2,signDisplay:'exceptZero'});
const date = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
const labels = {24:'24 horas',7:'7 dias',30:'30 dias'};
const format = (formatter,value) => Number.isFinite(value) ? formatter.format(value) : '—';
const tone = change => change < 0 ? 'down' : change > 0 ? 'up' : '';
const assets = Object.keys(coins);
const quotes = {};
for (const code of assets) {
  const saved = cached('quote:'+code);
  const closed = isWeekend(Date.now()) && code !== 'BTC';
  const candidates = ['market','ptax'].includes(saved?.source) && clean([saved.row]).length ? [saved] : [];
  for (const key of ['series:'+code+':daily','series:'+code+':24','daily-close:'+code+':15','daily-close:'+code]) {
    const record = cached(key);
    const found = Array.isArray(record) ? {source:'market',rows:record,fallback:true} : record;
    if (!['market','ptax'].includes(found?.source)) continue;
    const rows = clean(found.rows ?? []);
    const row = closed ? rows.findLast(item => !isWeekend(item.time)) ?? rows.at(-1) : rows.at(-1);
    if (row) candidates.push({source:found.source,row,daily:!key.endsWith(':24') || Boolean(found.fallback)});
  }
  const eligible = closed ? candidates.filter(entry => !isWeekend(entry.row.time)) : candidates;
  const best = (eligible.length ? eligible : candidates).reduce((a,b) => !a || b.row.time > a.row.time ? b : a,null);
  if (best) quotes[code] = {...best,stale:true};
}
const intraday = new Map(), official = new Map(), series = new Map(), requests = new Map(), dailyRequests = new Map();
const resolvedViews = new Map();
const workspace = $('workspace'), dialog = $('history'), architecture = $('architecture');
const terminal = workspace.closest('.terminal');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const periodButtons = [...document.querySelectorAll('[data-period]')];
const cameraButtons = [...document.querySelectorAll('[data-camera]')];
const stageRoot = $('market-stage'), stage = createStage(stageRoot,$('reset-stage'),$('mesh-tooltip'),$('pin-readout'));
let mode = 'market', camera = 'perspective', period = 30, historyPane, comparison, inspectorTrigger, chart;
let shortcutPane;

function tag(name,text,className = '') {
  const el = document.createElement(name);
  el.className = className;
  el.textContent = text;
  return el;
}

function createPane(code,label) {
  const root = $('pane-template').content.firstElementChild.cloneNode(true);
  const el = Object.fromEntries([...root.querySelectorAll('[data-part]')].map(node => [node.dataset.part,node]));
  root.setAttribute('aria-label',label);
  const pane = {root,el,code,buttons:new Map()};
  for (const [index,symbol] of assets.entries()) {
    const button = currencyButton(symbol,{shortcut:String(index+1),click:() => selectCurrency(pane,symbol)});
    pane.buttons.set(symbol,button);
    el.currencies.append(button);
  }
  root.addEventListener('focusin',() => { shortcutPane=pane; });
  root.addEventListener('pointerdown',() => { shortcutPane=pane; });
  el.history.addEventListener('click',() => openInspector(pane,el.history));
  workspace.append(root);
  return pane;
}

const single = createPane('USD','Mercado');
const activePanes = () => mode === 'compare' ? comparison : mode === 'converter' ? [] : [single];
const converter = createConverter({
  main:$('converter-fields'),quick:single.el['quick-fields'],popover:single.el['quick-converter'],
  stage:$('conversion-stage'),quotes,sourceName,daily:getDaily,
  openSpread:trigger => openInspector(activePanes()[0],trigger,$('fee-control')),
});
function selectCurrency(pane,symbol) {
  shortcutPane=pane;
  if (pane.code === symbol) return;
  pane.code=symbol;
  render();
  refreshSeries(symbol,period);
}
function openInspector(pane,trigger,focusTarget) {
  historyPane=pane;
  inspectorTrigger=trigger;
  renderInspector();
  if (!dialog.open) dialog.showModal();
  focusTarget?.focus();
}
const architectureTrigger = $('open-architecture');
architectureTrigger.addEventListener('click',() => architecture.showModal());
architecture.addEventListener('close',() => architectureTrigger.focus());

for (const help of dialog.querySelectorAll('.term-help')) {
  const button=help.querySelector('button');
  button.addEventListener('click',() => { help.removeAttribute('data-dismissed'); button.focus(); });
  help.addEventListener('focusout',() => help.removeAttribute('data-dismissed'));
  help.addEventListener('pointerleave',() => help.removeAttribute('data-dismissed'));
}
dialog.addEventListener('keydown',event => {
  if (event.key !== 'Escape') return;
  const visibleHelp='.term-help:not([data-dismissed])';
  const help=dialog.querySelector(visibleHelp+':focus-within') ?? dialog.querySelector(visibleHelp+':hover');
  if (!help) return;
  event.preventDefault();
  help.setAttribute('data-dismissed','');
});

$('open-inspector').addEventListener('click',event => openInspector(activePanes()[0],event.currentTarget));
dialog.addEventListener('close',() => {
  inspectorTrigger?.focus();
  historyPane=undefined;
  inspectorTrigger=undefined;
});
for (const button of document.querySelectorAll('[data-side]')) {
  button.addEventListener('click',() => {
    historyPane=comparison[Number(button.dataset.side)];
    renderInspector();
  });
}
function setMode(next) {
  if (mode === next) return;
  mode=next;
  shortcutPane=undefined;
  if (mode === 'compare' && !comparison) {
    comparison=[createPane('USD','Comparação à esquerda'),createPane('EUR','Comparação à direita')];
  }
  single.el['quick-converter'].open=false;
  render();
  refreshVisible();
}
for (const button of modeButtons) button.addEventListener('click',() => setMode(button.dataset.mode));
single.el['open-converter'].addEventListener('click',() => {
  setMode('converter');
  $('converter-title').focus();
});
for (const button of periodButtons) {
  button.addEventListener('click',() => {
    period=Number(button.dataset.period);
    stage.clearPin?.();
    render();
    refreshVisible();
  });
}
for (const button of cameraButtons) {
  button.addEventListener('click',() => {
    camera=button.dataset.camera;
    render();
  });
}
document.addEventListener('keydown',event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat || dialog.open || architecture.open) return;
  if (event.target?.isContentEditable || ['INPUT','TEXTAREA','SELECT'].includes(event.target?.tagName)) return;
  const symbol = /^[1-5]$/.test(event.key) ? assets[Number(event.key)-1] : undefined;
  if (!symbol) return;
  event.preventDefault();
  if (mode === 'converter' || single.el['quick-converter'].open && single.el['quick-converter'].contains(event.target)) converter.selectShortcut(symbol);
  else {
    const panes=activePanes();
    selectCurrency(panes.includes(shortcutPane) ? shortcutPane : panes[0],symbol);
  }
});

const tickerControl = $('ticker-toggle');
tickerControl.addEventListener('click',() => {
  const paused = tickerControl.getAttribute('aria-pressed') !== 'true';
  tickerControl.setAttribute('aria-pressed',String(paused));
  tickerControl.textContent = paused ? '▶' : 'Ⅱ';
  tickerControl.closest('.ticker').dataset.paused = String(paused);
});

function sourceName(entry) {
  if (!entry?.source) return 'Sem cotação disponível';
  const label = entry.source === 'ptax' ? 'PTAX · Banco Central' : entry.daily ? 'AwesomeAPI · fechamento' : 'AwesomeAPI';
  return entry.stale ? 'Cache · '+label : label;
}

function renderTicker() {
  const track = $('ticker-track');
  for (let copy = 0; copy < 2; copy++) {
    const group = tag('div','','ticker-group');
    if (copy) group.setAttribute('aria-hidden','true');
    for (const code of assets) {
      const entry = quotes[code], item = tag('span','','item'), name = tag('b',code);
      name.style.color = palettes[code].primary;
      const suffix = !entry ? ''
        : entry.source === 'ptax' ? (entry.stale ? ' · PTAX em cache' : ' · PTAX')
        : entry.stale ? ' · cache' : entry.daily ? ' · fechamento' : '';
      item.append(name,document.createTextNode(quotePrice(code,entry?.row.bid)),
        tag('em',format(percent,entry?.row.change),tone(entry?.row.change)),tag('small',suffix));
      group.append(item);
    }
    if (track.children[copy]) track.children[copy].replaceChildren(...group.children);
    else track.append(group);
  }
}

const cacheKey = (code,selected) => 'series:'+code+':'+(selected === 24 ? 24 : 'daily');
const viewKey = (code,selected) => code+':'+selected;

function getSeries(code,selected) {
  const key = viewKey(code,selected);
  if (!series.has(key)) {
    const saved = cached(cacheKey(code,selected));
    const valid = ['market','ptax'].includes(saved?.source) ? clean(saved.rows ?? []) : [];
    const closed = selected === 24 && code !== 'BTC' && isWeekend(Date.now());
    const rows = saved?.fallback ? valid : closed ? [] : windowed(valid,selected);
    let entry = rows.length ? {...saved,rows,stale:true} : {rows:[]};
    if (!rows.length && selected === 24) {
      const savedDaily = cached(cacheKey(code,30));
      const cachedRows = cached('daily-close:'+code+':15') ?? cached('daily-close:'+code)
        ?? (['market','ptax'].includes(savedDaily?.source) ? savedDaily.rows : []);
      const fallback = clean(cachedRows).filter(row => code === 'BTC' || !isWeekend(row.time)).slice(-15);
      if (fallback.length) entry = {source:savedDaily?.rows === cachedRows ? savedDaily.source : 'market',
        rows:fallback,fallback:true,stale:true};
    }
    series.set(key,entry);
  }
  return series.get(key);
}

function viewSeries(code,selected) {
  const key = viewKey(code,selected);
  const series = getSeries(code,selected), quote = quotes[code];
  const saved = resolvedViews.get(key);
  if (saved?.series === series && saved.quote === quote) return saved.view;
  const daily = selected !== 24 || Boolean(series.fallback);
  const linked = withQuote(series.rows,quote?.row,{daily});
  const rows = series.fallback && linked.length > 15 ? linked.slice(-15) : linked;
  const view = {...series,rows,daily,crossSource:series.source && quote && series.source !== quote.source};
  resolvedViews.set(key,{series,quote,view});
  return view;
}

function seriesNote(entry) {
  if (!entry.source) return entry.rows.length ? 'Última cotação disponível' : 'Sem histórico disponível';
  if (entry.fallback) {
    const dates = new Set(entry.rows.map(row => marketDay(row.time))).size;
    return '24h · '+dates+' '+(entry.source === 'ptax' ? 'fechamentos PTAX' : 'sessões disponíveis')+
      (entry.stale ? ' · cache' : '')+(entry.crossSource ? ' · inclui última cotação de outra fonte' : '');
  }
  return sourceName(entry)+' · '+labels[period]+(entry.crossSource ? ' · inclui última cotação de outra fonte' : '');
}

function periodChange(rows) {
  return rows.length >= 2 ? rows.at(-1).bid/rows[0].bid-1 : NaN;
}

function renderTable(pane) {
  const entry = viewSeries(pane.code,period), {rows} = entry;
  const note = seriesNote(entry);
  $('history-meta').textContent = pane.code+' / BRL · '+labels[period]+' · '+note+' · '+rows.length+' registros';
  $('caption').textContent = 'Histórico de '+pane.code+' em reais · '+note;
  if (!rows.length) {
    const cell = tag('td','Sem observações neste recorte');
    cell.colSpan=7;
    const row = document.createElement('tr');
    row.append(cell);
    $('rows').replaceChildren(row);
    return;
  }
  $('rows').replaceChildren(...rows.slice().reverse().map(row => {
    const tr = document.createElement('tr'), head = tag('th',date.format(row.time));
    head.scope = 'row';
    tr.append(head);
    [row.bid,row.ask,row.high,row.low,row.change,row.spread].forEach((value,i) =>
      tr.append(tag('td',format(i === 4 ? percent : money,value),i === 4 ? tone(value) : '')));
    return tr;
  }));
}

function renderPane(pane,visible) {
  const {root,el,code}=pane;
  root.hidden=!visible;
  if (!visible) return;
  const {rows,...entry}=viewSeries(code,period);
  const quoteEntry=quotes[code], quote=quoteEntry?.row;
  const compare=mode === 'compare';
  const change=compare ? periodChange(rows) : quote?.change;
  root.style.setProperty('--accent',palettes[code].primary);
  root.style.setProperty('--secondary',palettes[code].secondary);
  root.dataset.side=compare && pane === comparison[1] ? 'right' : 'left';
  el.context.textContent=compare ? (pane === comparison[0] ? 'Série esquerda' : 'Série direita') : 'Cotação em reais';
  for (const [symbol,button] of pane.buttons) button.setAttribute('aria-pressed',String(code === symbol));
  el.pair.replaceChildren(code,tag('span',' / BRL'));
  el.symbol.textContent=palettes[code].symbol;
  el.price.textContent=quotePrice(code,quote?.bid);
  el.change.textContent=format(percent,change);
  el.change.className='change '+tone(change);
  el.change.title=compare ? 'Variação no recorte' : 'Variação informada pela fonte';
  el['quote-source'].textContent=quote ? sourceName(quoteEntry)+' · '+date.format(quote.time)
    : entry.checked ? 'Cotação indisponível' : 'Consultando cotação…';
  el['series-source'].textContent=seriesNote({...entry,rows});
}

function renderInspector() {
  const comparing=mode === 'compare', converting=mode === 'converter';
  $('comparison').hidden=!comparing;
  const costs=converting || inspectorTrigger?.dataset.conv === 'spread';
  $('inspector-market').hidden=costs;
  $('inspector-converter').hidden=!costs;
  $('conversion-history').hidden=!converting;
  $('inspector-side').hidden=!comparing;
  if (costs) return;
  const pane=historyPane ?? activePanes()[0];
  for (const button of document.querySelectorAll('[data-side]')) {
    button.setAttribute('aria-pressed',String(comparing && comparison[Number(button.dataset.side)] === pane));
  }
  const {rows}=viewSeries(pane.code,period);
  $('history-high').textContent=quotePrice(pane.code,Math.max(...rows.map(row => row.bid)));
  $('history-low').textContent=quotePrice(pane.code,Math.min(...rows.map(row => row.bid)));
  $('history-volatility').textContent=format(percent,volatility(rows)).replace(/^\+/,'');
  $('history-spread').textContent=quotePrice(pane.code,quotes[pane.code]?.row.spread);
  renderTable(pane);
}

function renderComparison() {
  const [left,right] = comparison;
  const a = viewSeries(left.code,period), b = viewSeries(right.code,period);
  const daily = a.daily || b.daily;
  const {count,performance,correlation} = compareSeries(a.rows,b.rows,daily);
  const leftBid = quotes[left.code]?.row.bid, rightBid = quotes[right.code]?.row.bid;
  const ratio = rightBid/leftBid;
  const values = {
    'cross-rate': Number.isFinite(ratio) ? '1 '+right.code+' = '+cross.format(ratio)+' '+left.code : '—',
    difference: Number.isFinite(performance) ? points.format(performance)+' p.p.' : '—',
    correlation: format(pearson,correlation),
  };
  for (const [id,value] of Object.entries(values)) if ($(id).textContent !== value) $(id).textContent = value;
  $('summary-cross').textContent=values['cross-rate'];
  $('summary-difference').textContent=values.difference;
  $('comparison-detail').textContent = left.code+' − '+right.code+' · '+count+' compras pareadas · '+(daily ? 'por data' : 'janelas de 15 min');

}

function render() {
  const comparing=mode === 'compare', converting=mode === 'converter';
  terminal.dataset.layout=comparing ? 'compare' : converting ? 'converter' : 'single';
  terminal.dataset.camera=camera;
  $('compare-summary').hidden=!comparing;
  $('converter').hidden=!converting;
  $('market-controls').hidden=converting;
  $('camera-control').hidden=comparing;
  $('stage-tools').hidden=converting;
  single.el['quick-converter'].hidden=mode !== 'market';
  for (const button of modeButtons) button.setAttribute('aria-pressed',String(button.dataset.mode === mode));
  for (const button of periodButtons) button.setAttribute('aria-pressed',String(Number(button.dataset.period) === period));
  for (const button of cameraButtons) button.setAttribute('aria-pressed',String(button.dataset.camera === camera));
  const panes=activePanes();
  const primary=panes[0]?.code ?? 'BRL';
  const palette=palettes[primary];
  terminal.style.setProperty('--accent',palette.primary);
  terminal.style.setProperty('--secondary',palette.secondary);
  renderPane(single,mode === 'market');
  for (const pane of comparison ?? []) renderPane(pane,comparing);
  $('analytical-scale').hidden=true;
  const analytical=!stage.interactive && !comparing && !converting && camera === 'top';
  const top=!comparing && camera === 'top';
  $('stage-guide').hidden=converting;
  $('stage-reading').textContent=top || !stage.interactive
    ? 'Tempo → · A linha mostra como a cotação mudou'
    : 'Tempo → · Altura da linha = cotação · Mais relevo = mais volatilidade';
  $('stage-gesture').textContent=analytical ? 'Use as setas para consultar cotações.'
    : !stage.interactive ? '' : comparing ? 'Arraste ou use as setas para orbitar.'
      : top ? 'Toque na linha ou use as setas para fixar uma cotação.'
        : 'Arraste para orbitar ou toque na superfície para fixar uma cotação.';
  stageRoot.hidden=converting || analytical;
  $('reset-stage').hidden=analytical || !stage.interactive;
  $('market-chart').hidden=!analytical;
  stage.setActive(!converting && !analytical);
  if (!converting) {
    const entry=viewSeries(primary,period);
    stage.setView?.(comparing ? 'compare' : camera);
    stage.update(entry.rows,palette,volatility(entry.rows),primary);
    const other=comparing ? viewSeries(panes[1].code,period) : null;
    stage.updateComparison?.(other?.rows ?? [],comparing ? palettes[panes[1].code] : palette,other ? volatility(other.rows) : 0);
    const scale=$('analytical-scale');
    if (!analytical && !comparing && camera === 'top' && entry.rows.length) {
      const values=entry.rows.map(row => row.bid);
      const min=Math.min(...values), max=Math.max(...values);
      const formatScale=[max,(max+min)/2,min];
      const mean=values.reduce((sum,value) => sum+value,0)/values.length;
      const ticks=formatScale.map(value => tag('span',quotePrice(primary,value),'axis-tick'));
      const line=tag('span','','axis-average-line');
      line.style.top=(100*(1-(max === min ? .5 : (mean-min)/(max-min))))+'%';
      const badge=tag('span','Média · '+quotePrice(primary,mean),'axis-average');
      scale.replaceChildren(...ticks,line,badge);
      scale.hidden=false;
    }
    if (analytical) {
      chart ??= createChart($('market-chart'),$('chart-input'),$('chart-tooltip'),$('chart-announcement'));
      chart.update(entry.rows,palette,entry.daily,primary);
    }
    stageRoot.setAttribute('aria-label',comparing ? 'Duas superfícies de câmbio no mesmo espaço' :
      camera === 'top' ? 'Vista superior analítica de '+primary : 'Superfície topográfica de '+primary+'; use as setas para orbitar');
  }
  converter.setVisible(converting);
  if (comparing) renderComparison();
  if (dialog.open) renderInspector();
  const entry=quotes[primary];
  const status=$('market-status');
  status.dataset.online=String(Boolean(entry && !entry.stale));
  status.lastElementChild.textContent=converting ? 'Conversão estimada' : !entry
    ? (getSeries(primary,period).checked ? 'Fonte indisponível' : 'Consultando mercado')
    : entry.stale ? 'Última cotação em cache' : entry.source === 'ptax' ? 'Referência PTAX' : entry.daily ? 'Último fechamento' : 'Mercado conectado';
}

function getDaily(code,count = 45) {
  const requestKey = code+':'+count;
  const existing = dailyRequests.get(requestKey);
  if (existing && Date.now()-existing.at < 300000) return existing.promise;
  const key = 'daily-close:'+code+(count === 45 ? '' : ':'+count);
  const promise = marketHistory(code,30,count).then(rows => {
    if (!rows.length) throw new Error('Série vazia');
    save(key,rows);
    return {rows,stale:false};
  }).catch(() => {
    const oldSeries = cached(cacheKey(code,30));
    return {rows:clean(cached(key) ?? cached('daily-close:'+code) ?? (oldSeries?.source === 'market' ? oldSeries.rows : [])).slice(-count),stale:true};
  });
  dailyRequests.set(requestKey,{at:Date.now(),promise});
  return promise;
}

function getOfficial(code) {
  const existing = official.get(code);
  if (existing && Date.now()-existing.at < 300000) return existing.promise;
  const promise = officialHistory(code).catch(() => []);
  official.set(code,{at:Date.now(),promise});
  return promise;
}

function updateQuote(code,entry,{closed = false} = {}) {
  const previous = quotes[code];
  const normalizeWeekend = closed && entry.daily && !isWeekend(entry.row.time) && previous && isWeekend(previous.row.time);
  if (previous && !normalizeWeekend && (entry.row.time < previous.row.time || (entry.row.time === previous.row.time &&
    (entry.stale && !previous.stale || entry.daily && !previous.daily && !previous.stale && !closed)))) return false;
  quotes[code] = entry;
  save('quote:'+code,entry);
  return true;
}

async function retrieve(code,selected) {
  const key = cacheKey(code,selected), now = Date.now(), current = getSeries(code,selected);
  const closed = selected === 24 && code !== 'BTC' && isWeekend(now);
  const history = closed ? [] : await marketHistory(code,selected).catch(() => []);
  const combined = selected === 24 ? clean([...history,...(intraday.get(code) ?? [])]) : history;
  const rows = windowed(combined,selected,now);
  if (selected === 24 ? !closed && hasIntraday(rows,code,now) : rows.length >= 2) {
    save(key,{source:'market',rows:combined});
    return {source:'market',rows,checked:true};
  }
  if (selected === 24) {
    const closing = await getDaily(code,15);
    const sessions = closing.rows.filter(row => code === 'BTC' || !isWeekend(row.time));
    if (sessions.length) {
      const record = {source:'market',rows:sessions,fallback:true,stale:closing.stale,checked:true};
      save(key,record);
      return record;
    }
    if (rows.length) return {source:'market',rows,checked:true};
  }
  const officialRows = await getOfficial(code);
  const fallback = selected === 24 ? officialRows.slice(-15) : windowed(officialRows,selected);
  if (fallback.length && (!current.rows.length || fallback.at(-1).time > current.rows.at(-1).time)) {
    const record = {source:'ptax',rows:fallback,fallback:selected === 24,checked:true};
    save(key,selected === 24 ? record : {...record,rows:officialRows});
    return record;
  }
  if (rows.length) return {source:'market',rows,checked:true};
  return {...current,stale:true,checked:true};
}

function refreshSeries(code,selected) {
  const key = viewKey(code,selected);
  if (requests.has(key)) return;
  requests.set(key,retrieve(code,selected).then(entry => {
    series.set(key,entry);
    const row = entry.rows.at(-1);
    const changed = row && updateQuote(code,{source:entry.source,row,stale:entry.stale,
      daily:selected !== 24 || entry.fallback},{closed:code !== 'BTC' && isWeekend(Date.now())});
    if (changed) { renderTicker(); converter.update(); }
    if (changed || period === selected && activePanes().some(pane => pane.code === code)) render();
  }).finally(() => requests.delete(key)));
}

function refreshVisible() {
  for (const pane of activePanes()) refreshSeries(pane.code,period);
}

let cycles = 0, pollTimer, polling=false;
document.addEventListener('visibilitychange',()=>{
  clearTimeout(pollTimer);
  if (!document.hidden && !polling) poll();
});
async function poll(){
  if(document.hidden || polling) return;
  polling=true;
  const start=Date.now();
  try { await pollOnce(); }
  finally {
    polling=false;
    if(!document.hidden) pollTimer=setTimeout(poll,Math.max(0,30000-(Date.now()-start)));
  }
}
async function pollOnce() {
  const started = Date.now();
  const market = await latest().catch(() => ({}));
  const missing = [];
  const weekend = isWeekend(started);
  for (const code of assets) {
    const row = market[code];
    const closedMarket = weekend && code !== 'BTC';
    if (row && (!closedMarket || !isWeekend(row.time))) {
      const prior = quotes[code];
      if (!prior?.daily || row.time > prior.row.time) updateQuote(code,{source:'market',row});
      intraday.set(code,windowed(clean([...(intraday.get(code) ?? []),row]),24));
    } else {
      if (quotes[code]) quotes[code].stale = true;
    }
    if (!row || closedMarket) missing.push(code);
  }
  renderTicker();
  converter.update();
  render();
  await Promise.all(missing.map(async code => {
    const closing = await getDaily(code,15);
    const row = previousClose(closing.rows,0,started,code !== 'BTC');
    const previous = quotes[code];
    const replace = row && (!previous || row.time > previous.row.time ||
      (row.time === previous.row.time && (previous.stale || weekend)) ||
      (weekend && code !== 'BTC' && isWeekend(previous.row.time)));
    if (replace) {
      updateQuote(code,{source:'market',row,daily:true,stale:closing.stale},{closed:weekend && code !== 'BTC'});
    } else if ((!market[code] || (weekend && code !== 'BTC' && isWeekend(market[code].time))) && (!row || previous?.source === 'ptax')) {
      const fallback = (await getOfficial(code)).at(-1);
      if (fallback) updateQuote(code,{source:'ptax',row:fallback,daily:true},{closed:weekend && code !== 'BTC'});
    }
  }));
  if (missing.length) { renderTicker(); converter.update(); render(); }
  converter.refreshHistory();
  if (++cycles > 1) {
    for (const pane of activePanes()) {
      const entry = viewSeries(pane.code,period);
      if (period === 24 || cycles%10 === 0 || entry.source !== 'market' || entry.stale) refreshSeries(pane.code,period);
    }
  }

}

renderTicker();
converter.update();
render();
refreshVisible();
poll();

const fonts = document.createElement('link');
fonts.rel = 'stylesheet';
fonts.media = 'print';
fonts.href = 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Space+Grotesk:wght@400;500;600;700&display=swap';
fonts.addEventListener('load',() => { fonts.media = 'all'; },{once:true});
document.head.append(fonts);
