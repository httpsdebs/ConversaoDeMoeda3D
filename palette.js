export const palettes = {
  BRL: {symbol:'R$', primary:'#C0F45B', secondary:'#458D57'},
  USD: {symbol:'US$', primary:'#00F0FF', secondary:'#2563EB'},
  EUR: {symbol:'€', primary:'#10B981', secondary:'#0D9488'},
  GBP: {symbol:'£', primary:'#A855F7', secondary:'#EC4899'},
  JPY: {symbol:'¥', primary:'#F43F5E', secondary:'#FB7185'},
  BTC: {symbol:'₿', primary:'#F59E0B', secondary:'#D97706'},
};

export function rgb(hex) {
  return [1,3,5].map(index => parseInt(hex.slice(index,index+2),16)/255);
}
