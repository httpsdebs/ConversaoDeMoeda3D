import {coins} from './data.js';
import {palettes} from './palette.js';

const ns = 'http://www.w3.org/2000/svg';
const glyphs = {
  BRL:'M12 3 21 12 12 21 3 12Z M8 12h8',
  USD:'M16 7h-6a2.5 2.5 0 0 0 0 5h4a2.5 2.5 0 0 1 0 5H8m4-13v16',
  EUR:'M18 6a6.5 6.5 0 1 0 0 12M5 10h10M5 14h9',
  GBP:'M17 6c-1-2-6-2-6 2v8l-2 3h9M7 12h8',
  JPY:'m6 5 6 7 6-7m-6 7v7m-5-6h10M7 16h10',
  BTC:'M8 5v14m0-13h6a3 3 0 0 1 0 6H8m6 0a3 3 0 0 1 0 6H8m3-15v3m4-3v3m-4 12v3m4-3v3',
};

export function currencyButton(code,{shortcut,click} = {}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'coin-pill';
  button.style.setProperty('--coin',palettes[code].primary);
  const name = coins[code]?.[0] ?? 'Real brasileiro';
  button.title = name+(shortcut ? ' · '+shortcut : '');
  button.setAttribute('aria-label',name+' ('+code+')');
  if (shortcut) button.setAttribute('aria-keyshortcuts',shortcut);
  const svg = document.createElementNS(ns,'svg'), path = document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  path.setAttribute('d',glyphs[code]);
  svg.append(path);
  button.append(svg,code);
  if (click) button.addEventListener('click',click);
  return button;
}
