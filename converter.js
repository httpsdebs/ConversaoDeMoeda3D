import {palettes} from './palette.js';
import {conversion,parseAmount,previousClose} from './conversion-math.js';
import {createExchangeScene} from './exchange-scene.js';
import {currencyButton} from './controls.js';

const dates = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeZone:'America/Sao_Paulo'});
const time = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
const feeFormat = new Intl.NumberFormat('pt-BR',{style:'percent',minimumFractionDigits:2});
const precision = {BRL:2,USD:2,EUR:2,GBP:2,JPY:0,BTC:8};
const symbols = Object.keys(precision);

function amountLabel(code,value,unit = false) {
  if (!Number.isFinite(value)) return '—';
  const digits = precision[code];
  const format = new Intl.NumberFormat('pt-BR',{
    minimumFractionDigits:unit ? 0 : digits,maximumFractionDigits:unit ? 4 : digits,
  });
  return palettes[code].symbol+' '+format.format(value);
}

export function createConverter({main,quick,popover,stage,quotes,sourceName,daily,openSpread}) {
  const template = document.getElementById('conversion-form');
  const state = {amount:'100',from:'BRL',to:'USD',operation:'commercial',fee:'2'};
  const histories = new Map();
  let visible=false, scene, shortcutSide='from';
  const $ = id => document.getElementById(id);
  const typed=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:8,useGrouping:false});
  const limit=1_000_000;
  const setText=(node,value) => { if (node.textContent !== value) node.textContent=value; };
  const base=code => code === 'BRL' ? 1 : quotes[code]?.row.bid ?? NaN;

  function choose(side,code) {
    state[side]=code;
    shortcutSide=side;
    render();
    refreshHistory();
  }

  function picker(host,side) {
    const details=document.createElement('details');
    details.className='coin-picker';
    const summary=document.createElement('summary');
    summary.className='hardware';
    const label=document.createElement('span');
    label.className='picker-label';
    label.textContent=side === 'from' ? 'Origem' : 'Destino';
    const badge=document.createElement('span');
    badge.className='picker-badge';
    summary.append(label,badge);
    const options=document.createElement('div');
    options.className='picker-options';
    options.setAttribute('role','group');
    options.setAttribute('aria-label',label.textContent);
    const buttons=new Map();
    for (const [index,code] of symbols.entries()) {
      const button=currencyButton(code,{shortcut:index ? String(index) : undefined,click:() => {
        details.open=false;
        summary.focus();
        choose(side,code);
      }});
      buttons.set(code,button);
      options.append(button);
    }
    details.addEventListener('focusin',() => { shortcutSide=side; });
    details.addEventListener('keydown',event => {
      if (event.key === 'Escape' && details.open) { details.open=false; summary.focus(); event.stopPropagation(); }
    });
    details.append(summary,options);
    host.append(details);
    let last;
    return code => {
      if (last === code) return;
      last=code;
      for (const [symbol,button] of buttons) button.setAttribute('aria-pressed',String(symbol === code));
      const icon=buttons.get(code).firstElementChild.cloneNode(true);
      badge.replaceChildren(icon,code);
      badge.style.color=palettes[code].primary;
    };
  }

  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let flips=[];
  function stopFlips(){
    flips.forEach(animation=>animation.cancel());
    flips=[];
  }
  function flip(host){
    stopFlips();
    if(reduced.matches || document.hidden) return;
    for(const [i,face] of host.querySelectorAll('.conversion-origin,.conversion-result').entries()){
      const sign=i ? 1 : -1;
      flips.push(face.animate([
        {transform:'perspective(800px) rotateY(0deg)'},
        {transform:'perspective(800px) rotateY('+sign*90+'deg)',opacity:.18,offset:.45},
        {transform:'perspective(800px) rotateY('+sign*270+'deg)',opacity:.18,offset:.46},
        {transform:'perspective(800px) rotateY('+sign*360+'deg)'}
      ],{duration:580,delay:i*55,easing:'ease-in-out'}));
    }
  }
  stage.addEventListener('spin',()=>flip(main));
  reduced.addEventListener('change',stopFlips);
  document.addEventListener('visibilitychange',stopFlips);
  function mount(element,compact) {
    const form=template.content.firstElementChild.cloneNode(true);
    const fields=Object.fromEntries([...form.querySelectorAll('[data-conv]')].map(node => [node.dataset.conv,node]));
    form.classList.toggle('compact',compact);
    const fromPicker=picker(fields.from,'from'), toPicker=picker(fields.to,'to');
    const increments=[...form.querySelectorAll('[data-increment]')];
    const regimes=[...form.querySelectorAll('[data-regime]')];
    fields.amount.addEventListener('beforeinput',event => {
      if (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak') event.preventDefault();
    });
    fields.amount.addEventListener('keydown',event => {
      if (event.key === 'Enter') { event.preventDefault(); fields.amount.blur(); }
    });
    fields.amount.addEventListener('input',() => {
      state.amount=fields.amount.textContent.slice(0,30);
      render();
    });
    fields.amount.addEventListener('blur',() => {
      const amount=parseAmount(state.amount);
      if (Number.isFinite(amount)) { state.amount=typed.format(amount); render(); }
    });
    for (const button of increments) {
      button.addEventListener('click',() => {
        const increment=button.dataset.increment;
        const amount=increment === 'max' ? limit/base(state.from) : (parseAmount(state.amount)||0)+Number(increment);
        if (!Number.isFinite(amount)) return;
        state.amount=typed.format(Math.min(1e15,amount));
        render();
      });
    }
    for (const button of regimes) {
      button.addEventListener('click',() => { state.operation=button.dataset.regime; render(); });
    }
    fields.spread.addEventListener('click',event => openSpread(event.currentTarget));
    fields.swap.addEventListener('click',() => {
      flip(element);
      scene?.impulse(-22);
      const changed=state.from !== state.to;
      [state.from,state.to]=[state.to,state.from];
      if (changed) {
        scene?.swap(palettes[state.from],palettes[state.to]);
        if (typeof fields.swap.animate === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          fields.swap.animate([{transform:'rotate(0deg)'},{transform:'rotate(180deg)'}],{duration:390,easing:'cubic-bezier(.2,.7,.2,1)'});
        }
      }
      render();
      refreshHistory();
    });
    element.append(form);
    return {form,fields,fromPicker,toPicker,regimes,incMax:increments.find(button => button.dataset.increment === 'max')};
  }

  const forms = [mount(main,false),mount(quick,true)];
  popover.addEventListener('toggle',() => { if (popover.open) render(); });
  document.addEventListener('pointerdown',event => {
    for (const {form} of forms) {
      for (const details of form.querySelectorAll('details[open]')) {
        if (!details.contains(event.target)) details.open=false;
      }
    }
    if (popover.open && !event.target.closest('dialog') && !popover.contains(event.target)) popover.open=false;
  });
  for (const [id,step] of [['fee-down',-.5],['fee-up',.5]]) {
    $(id).addEventListener('click',() => {
      state.fee=String(Math.max(0,Math.min(30,Number(state.fee)+step)));
      render();
    });
  }

  function refreshHistory() {
    if (!visible) return;
    for (const code of new Set([state.from,state.to])) {
      if (code === 'BRL' || state.from === state.to) continue;
      const previous = histories.get(code);
      if (previous && Date.now()-previous.at < 300000) continue;
      const entry = {at:Date.now(),rows:previous?.rows ?? [],cached:previous?.cached,pending:true};
      histories.set(code,entry);
      daily(code).then(({rows,stale}) => {
        entry.rows = rows;
        entry.cached = stale;
        entry.pending = false;
        if (visible) render();
      });
    }
    render();
  }

  function historical(days,value) {
    const {from,to,operation,fee} = state;
    if (from === to) return {estimate:conversion(value,1,1,operation,Number(fee),true),detail:'Mesma moeda · custo zero'};
    const codes = [from,to].filter(code => code !== 'BRL');
    const now = Date.now();
    const records = Object.fromEntries(codes.map(code => [
      code,previousClose(histories.get(code)?.rows ?? [],days,now,code !== 'BTC'),
    ]));
    const pending = codes.some(code => histories.get(code)?.pending);
    const estimate = conversion(value,records[from]?.bid ?? (from === 'BRL' ? 1 : NaN),
      records[to]?.bid ?? (to === 'BRL' ? 1 : NaN),operation,Number(fee),from === to);
    const observations = codes.filter(code => records[code]).map(code => [code,dates.format(records[code].time)]);
    const distinct = new Set(observations.map(([,date]) => date));
    const dateLabel = distinct.size > 1 ? observations.map(([code,date]) => code+' '+date).join(' · ') : observations[0]?.[1];
    const source = codes.some(code => histories.get(code)?.cached) ? 'AwesomeAPI · cache' : 'AwesomeAPI';
    return {estimate,detail:estimate ? (dateLabel ? source+' · '+dateLabel : source)
      : pending ? 'Consultando AwesomeAPI…' : 'Histórico real indisponível'};
  }

  function render() {
    const {from,to,operation,fee} = state;
    const value = parseAmount(state.amount), valid = Number.isFinite(value);
    const estimate = from === to ? conversion(value,1,1,operation,Number(fee),true)
      : conversion(value,base(from),base(to),operation,Number(fee));
    const required = [...new Set([from,to].filter(code => code !== 'BRL'))];
    const provenance = from === to ? 'Mesma moeda · custo zero' : estimate
      ? required.map(code => code+' · '+sourceName(quotes[code])+' · '+time.format(quotes[code].row.time)).join(' / ')
      : 'Aguardando cotação real para '+required.filter(code => !Number.isFinite(base(code))).join(' e ');
    const weeks = visible ? historical(7,value) : null;
    const month = visible ? historical(30,value) : null;

    const rate=estimate ? '1 '+from+' = '+amountLabel(to,estimate.rate,true) : '—';
    const feeLabel=feeFormat.format(Number(fee)/100);
    const result=amountLabel(to,estimate?.received);
    for (const {form,fields,fromPicker,toPicker,regimes,incMax} of forms) {
      setText(fields.amount,state.amount);
      setText(fields['amount-symbol'],palettes[from].symbol);
      form.style.setProperty('--from-color',palettes[from].primary);
      form.style.setProperty('--to-color',palettes[to].primary);
      fields.amount.setAttribute('aria-invalid',String(!valid && state.amount.trim() !== ''));
      fromPicker(from);
      toPicker(to);
      incMax.disabled=!Number.isFinite(base(from));
      for (const button of regimes) button.setAttribute('aria-pressed',String(button.dataset.regime === operation));
      setText(fields.result,result);
      fields.source.textContent=!valid ? 'Digite um valor válido.' : provenance;
      fields.rate.textContent=rate;
      fields.spread.hidden=operation !== 'crypto';
      setText(fields.spread,'Spread simulado: '+feeLabel+' · Ajustar ↗');
    }
    const spread=from === to ? 0 : operation === 'travel' ? .04 : operation === 'crypto' ? Number(fee)/100 : 0;
    const iof=from !== to && operation === 'travel' ? .0438 : 0;
    $('detail-rate').textContent=rate;
    $('detail-vet').textContent=estimate ? amountLabel(from,estimate.vet,true)+' / '+to : '—';
    $('detail-spread').textContent=feeFormat.format(spread);
    $('detail-iof').textContent=feeFormat.format(iof);
    $('fee-control').hidden=operation !== 'crypto';
    setText($('fee-value'),feeLabel);
    $('fee-down').disabled=Number(fee) <= 0;
    $('fee-up').disabled=Number(fee) >= 30;
    $('operation-note').textContent=operation === 'travel'
      ? 'Simulação: o IOF incide sobre o valor após o spread.'
      : operation === 'crypto' ? 'Simulação com spread ajustável. Inclui somente o custo configurado acima.'
      : 'Taxa de compra de referência, sem custo adicional.';
    if (weeks && month) {
      for (const [key,record] of [['week',weeks],['month',month]]) {
        $('detail-'+key).textContent=amountLabel(to,record.estimate?.received);
        $('detail-'+key+'-date').textContent=record.detail;
        const cost=estimate?.received*record.estimate?.vet;
        $('detail-'+key+'-cost').textContent=Number.isFinite(cost) ? 'Custo para receber o mesmo valor de hoje: '+amountLabel(from,cost) : '';
      }
    }

    if (visible) {
      for (const [side,code] of [['from',from],['to',to]]) {
        document.getElementById('scene-'+side+'-symbol').textContent = palettes[code].symbol;
        document.getElementById('scene-'+side+'-code').textContent = code;
        stage.style.setProperty('--'+side+'-color',palettes[code].primary);
      }
      const moves = required.map(code => Math.abs(quotes[code]?.row.change ?? 0)).filter(Number.isFinite);
      const brl = Number.isFinite(base(from)) ? value*base(from) : value;
      scene.update(palettes[from],palettes[to],valid ? brl : 0,Math.max(0,...moves));
    }
  }

  return {
    setVisible(next) {
      if (visible === next) { if (visible) render(); return; }
      visible = next;
      if (visible) {
        scene ??= createExchangeScene(stage);
        scene.setActive(true);
        scene.impulse(21);
        flip(main);
        refreshHistory();
      } else {stopFlips();scene?.setActive(false);}
    },
    selectShortcut(code) { choose(shortcutSide,code); },
    update() { render(); },
    refreshHistory,
  };
}
