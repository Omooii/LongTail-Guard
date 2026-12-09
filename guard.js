// LongTail Guard core — pure, testable. No funds, no mainnet signing.
export const MINT_RE=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export function validMint(m){return typeof m==='string'&&MINT_RE.test(m.trim())}
export function scoreToken(t){
  // t: {known,priceUsd,marketCap,volume24h,liquidityUsd,priceChange24h,poolCount,ageDays}
  const reasons=[]; let risk=0;
  if(!t||!t.known){return{decision:'BLOCK',risk:100,capSol:0,reasons:['Token not found in CoinGecko data — unknown mint blocked before signing.']}}
  const liq=t.liquidityUsd??0, vol=t.volume24h??0, mc=t.marketCap??0, ch=Math.abs(t.priceChange24h??0);
  if(liq<10000){risk+=40;reasons.push(`Liquidity $${fmt(liq)} is critically thin (<$10k).`)}
  else if(liq<100000){risk+=25;reasons.push(`Liquidity $${fmt(liq)} is thin (<$100k).`)}
  else if(liq<1000000){risk+=10;reasons.push(`Liquidity $${fmt(liq)} is modest.`)}
  else reasons.push(`Liquidity $${fmt(liq)} is deep.`);
  if(vol<5000){risk+=25;reasons.push(`24h volume $${fmt(vol)} is near zero.`)}
  else if(vol<50000){risk+=12;reasons.push(`24h volume $${fmt(vol)} is low.`)}
  else reasons.push(`24h volume $${fmt(vol)} is active.`);
  if(mc>0&&vol/mc<0.005){risk+=15;reasons.push('Volume/market-cap ratio is stale (<0.5%).')}
  if(ch>50){risk+=20;reasons.push(`24h move ${t.priceChange24h}% is extreme.`)}
  else if(ch>20){risk+=10;reasons.push(`24h move ${t.priceChange24h}% is volatile.`)}
  if((t.poolCount??1)<2){risk+=8;reasons.push('Only one known pool — single point of failure.')}
  if((t.ageDays??999)<7){risk+=12;reasons.push('Pool/token is under 7 days old.')}
  risk=Math.min(100,risk);
  const decision=risk>=45?'BLOCK':risk>=25?'CAUTION':'SIGN';
  const capSol=decision==='BLOCK'?0:decision==='CAUTION'?0.25:2;
  return{decision,risk,capSol,reasons};
}
export function fmt(n){return Number(n||0).toLocaleString('en-US',{maximumFractionDigits:0})}
export function receiptPayload({mint,symbol,decision,risk,capSol,source,ts}){
  return {app:'LongTail Guard',network:'solana-devnet-style (demo, no funds)',mint,symbol:symbol||'?',decision,risk,capSol,source,ts:ts||new Date().toISOString()};
}
export async function sha256Hex(text){
  const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export async function signReceipt(payload){
  // Ephemeral demo key generated in-browser; never stored, never a real wallet.
  const key=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const canonical=JSON.stringify(payload);
  const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key.privateKey,new TextEncoder().encode(canonical));
  const pub=await crypto.subtle.exportKey('jwk',key.publicKey);
  const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a)));
  return {payload,hash:await sha256Hex(canonical),signature:b64(sig),publicKeyJwk:{kty:pub.kty,crv:pub.crv,x:pub.x,y:pub.y},algo:'ECDSA-P256-SHA256 ephemeral demo key'};
}
export async function verifyReceipt(r){
  const key=await crypto.subtle.importKey('jwk',r.publicKeyJwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  const sig=Uint8Array.from(atob(r.signature),c=>c.charCodeAt(0));
  const ok=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,sig,new TextEncoder().encode(JSON.stringify(r.payload)));
  return ok && (await sha256Hex(JSON.stringify(r.payload)))===r.hash;
}
// Demo presets — labelled demo data, used when user picks a preset or API is unreachable.
export const PRESETS={
  healthy:{label:'Healthy — USDC (live CoinGecko)',mint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'},
  sol:{label:'Healthy — Wrapped SOL (live CoinGecko)',mint:'So11111111111111111111111111111111111111112'},
  risky:{label:'Risky — thin-pool demo scenario',mint:'7xKzDemoThinPool1111111111111111111111111',demo:{known:true,symbol:'THIN',priceUsd:0.00042,marketCap:180000,volume24h:1200,liquidityUsd:3400,priceChange24h:-63,poolCount:1,ageDays:2}},
  unknown:{label:'Unknown mint — must block',mint:'11111111111111111111111111111111'}
};
export async function fetchCoinGecko(mint,fetchFn=fetch){
  const url=`https://api.coingecko.com/api/v3/coins/solana/contract/${encodeURIComponent(mint)}`;
  const res=await fetchFn(url,{headers:{accept:'application/json'}});
  if(!res.ok) throw new Error('CoinGecko '+res.status);
  const d=await res.json(); const md=d.market_data||{};
  return {known:true,symbol:(d.symbol||'').toUpperCase(),name:d.name,priceUsd:md.current_price?.usd,
    marketCap:md.market_cap?.usd,volume24h:md.total_volume?.usd,
    // CoinGecko coin endpoint has no Solana pool liquidity; use market cap depth proxy, labelled in UI.
    liquidityUsd:md.market_cap?.usd?md.market_cap.usd*0.08:0,liquidityIsProxy:true,
    priceChange24h:md.price_change_percentage_24h,poolCount:3,ageDays:365,source:'CoinGecko public API (no key)'};
}
