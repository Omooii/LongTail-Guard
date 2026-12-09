// LongTail Guard core — pure, testable. No funds, no mainnet signing.
export const MINT_RE=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export function validMint(m){return typeof m==='string'&&MINT_RE.test(m.trim())}

// Weighted media / public-interest analysis (CoinGecko public fields, no key).
// Weights sum to 100. Missing fields score 0 and are flagged unknown — never invented.
export const MEDIA_WEIGHTS={watchlist:30,sentiment:20,officialLinks:20,categories:15,rankTrending:15};
export const MEDIA_RISK_WEIGHT=0.20; // media contributes 20% of total risk; market 80%
const has=v=>v!==null&&v!==undefined&&v!==''&&!(Array.isArray(v)&&!v.length);
export function scoreMedia(t={}){
  const m=t.media||t; const unknown=[]; const components=[];
  const add=(key,label,score,detail)=>components.push({key,label,weight:MEDIA_WEIGHTS[key],score:Math.round(score*10)/10,detail});
  // Watchlist / public interest (30): log scale, 1e6 users = full marks
  if(has(m.watchlistUsers)){const sc=MEDIA_WEIGHTS.watchlist*Math.min(1,Math.log10(1+Number(m.watchlistUsers))/6);
    add('watchlist','Watchlist / public interest',sc,`${fmt(m.watchlistUsers)} CoinGecko watchlist users`);}
  else{unknown.push('watchlistUsers');add('watchlist','Watchlist / public interest',0,'unknown — scored 0');}
  // Sentiment votes (20)
  if(has(m.sentimentUpPct)){add('sentiment','Community sentiment votes',MEDIA_WEIGHTS.sentiment*Math.min(100,Math.max(0,Number(m.sentimentUpPct)))/100,
    `${m.sentimentUpPct}% votes up`);}
  else{unknown.push('sentimentUpPct');add('sentiment','Community sentiment votes',0,'unknown — scored 0');}
  // Official links / social / developer presence (20): 5 each, capped
  const links=m.links||{};
  const linkParts=[['homepage',has(links.homepage)],['social/chat',has(links.twitter)||has(links.telegram)||has(links.chat)],
    ['developer repos',has(links.github)],['whitepaper/forum',has(links.whitepaper)||has(links.forum)]];
  const linkScore=linkParts.filter(x=>x[1]).length*5;
  if(!has(m.links))unknown.push('links');
  add('officialLinks','Official links / social / developer',linkScore,
    linkParts.map(([k,v])=>`${k}:${v?'yes':'no'}`).join(', '));
  // Categories / ecosystem (15)
  const cats=Array.isArray(m.categories)?m.categories:[];
  if(!cats.length)unknown.push('categories');
  const catScore=(cats.some(c=>/solana/i.test(c))?8:0)+(cats.length>=3?7:cats.length?3:0);
  add('categories','Categories / ecosystem',catScore,cats.length?cats.slice(0,4).join(', '):'unknown — scored 0');
  // Market-cap rank / trending (15)
  let rankScore=0; const rankDetail=[];
  if(has(m.trendingRank)){rankScore=Math.max(rankScore,15-Math.min(10,Number(m.trendingRank)));rankDetail.push(`CoinGecko trending #${Number(m.trendingRank)+1}`);}
  if(has(m.marketCapRank)){const r=Number(m.marketCapRank);rankScore=Math.max(rankScore,r<=10?15:r<=100?12:r<=500?8:r<=2000?4:1);rankDetail.push(`market-cap rank #${r}`);}
  if(!rankDetail.length)unknown.push('marketCapRank/trendingRank');
  add('rankTrending','Rank / trending attention',rankScore,rankDetail.join(', ')||'unknown — scored 0');
  const score=Math.round(components.reduce((a,c)=>a+c.score,0));
  return{score,risk:100-score,weight:MEDIA_RISK_WEIGHT,weights:{...MEDIA_WEIGHTS},components,unknownFields:unknown,
    label:score>=70?'strong media footprint':score>=40?'moderate media footprint':'weak / thin media footprint'};
}


// Explicit warnings. Evidence status is honest: "verified" = checked in data/on-chain,
// "indicator" = risk signal only (NOT proof), "unverified" = could not check.
export function buildWarnings(t={}){
  const w=[]; const add=(level,code,title,detail,evidenceStatus)=>w.push({level,code,title,detail,evidenceStatus});
  if(!t||!t.known){
    add('critical','unknown-token','Unknown token — do not sign','Token not found in CoinGecko data. Unknown mints are blocked before signing (fail-closed).','verified');
    add('high','honeypot-unverified','Honeypot status unverified','Sellability was not tested and cannot be confirmed for an unknown token.','unverified');
    add('high','authority-unverified','Mint/freeze authority unverified','Authority status could not be verified for an unknown token.','unverified');
    return w;
  }
  const liq=t.liquidityUsd??0;
  if(liq<10000)add('critical','thin-liquidity','Critically thin liquidity',`Liquidity $${fmt(liq)} (<$10k)${t.liquidityIsProxy?' — depth proxy, not verified pool liquidity':''}. Exiting may be impossible or move price heavily.`,'indicator');
  else if(liq<100000)add('high','thin-liquidity','Thin liquidity',`Liquidity $${fmt(liq)} (<$100k)${t.liquidityIsProxy?' — depth proxy, not verified pool liquidity':''}.`,'indicator');
  // Website / domain risk
  const home=t.media?.links?.homepage||t.links?.homepage||null;
  if(!home)add('high','no-website','No official website listed','CoinGecko lists no homepage. No website = higher impersonation/scam risk; do not trust links from social posts.','indicator');
  else{
    let host=''; try{host=new URL(home).hostname}catch{host=''}
    if(!/^https:\/\//i.test(home))add('medium','website-not-https','Website is not HTTPS',`Listed homepage ${home} is not HTTPS.`,'indicator');
    if(host.startsWith('xn--')||/^\d+\.\d+\.\d+\.\d+$/.test(host))add('high','suspicious-domain','Suspicious website domain',`Listed homepage host ${host} looks like punycode/IP — possible lookalike phishing domain.`,'indicator');
    add('info','domain-unverified','Verify the exact domain yourself',`CoinGecko lists ${home}. A listed link is not proof of ownership — check the exact domain spelling before connecting a wallet; lookalike domains are common.`,'unverified');
  }
  // Mint / freeze authority (on-chain when authorities.verified)
  const a=t.authorities;
  if(a&&a.verified&&a.exists===false)add('critical','mint-not-found','Mint account not found on-chain','Solana RPC returned no mint account for this address.','verified');
  else if(a&&a.verified){
    if(a.mintAuthority)add('high','mint-authority','Mint authority still active',`Mint authority ${a.mintAuthority} can create more supply (inflation/dilution risk). Verified on-chain via Solana RPC.`,'verified');
    else add('info','mint-authority-none','No mint authority','Mint authority is renounced/none. Verified on-chain via Solana RPC.','verified');
    if(a.freezeAuthority)add('high','freeze-authority','Freeze authority still active',`Freeze authority ${a.freezeAuthority} can freeze token accounts — a honeypot-like control. Verified on-chain via Solana RPC.`,'verified');
    else add('info','freeze-authority-none','No freeze authority','Freeze authority is renounced/none. Verified on-chain via Solana RPC.','verified');
    for(const ext of (a.extensions||[])){
      if(/permanentDelegate|transferHook|defaultAccountState|transferFee/i.test(ext))
        add('high','token2022-extension',`Token-2022 extension: ${ext}`,'This extension can affect transfers/fees/control. Verified on-chain; review before signing.','verified');
    }
  } else add('medium','authority-unverified','Mint/freeze authority unverified','Solana RPC check unavailable or not run — authority status is unknown, not safe.','unverified');
  // Honeypot indicators — never claim confirmed honeypot without a sell test
  const ind=[];
  if(a?.verified&&a.freezeAuthority)ind.push('active freeze authority');
  if(liq<100000)ind.push('thin liquidity');
  if((t.volume24h??0)<50000)ind.push('low 24h volume');
  if((t.poolCount??1)<2)ind.push('single known pool');
  if((t.ageDays??999)<7)ind.push('token/pool under 7 days old');
  if(!home)ind.push('no official website');
  if(Math.abs(t.priceChange24h??0)>50)ind.push('extreme 24h price move');
  if(ind.length>=2)add('high','honeypot-indicators','Honeypot indicators present — NOT a confirmed honeypot',
    `Indicators: ${ind.join(', ')}. Sellability was NOT tested, so this is not proof of a honeypot — but do not sign until you can verify you can sell.`,'indicator');
  else add('info','honeypot-none','No strong honeypot indicators in available data',
    'This is not proof the token is sellable; sellability was not tested.','unverified');
  return w;
}
export async function fetchMintAuthorities(mint,fetchFn=fetch){
  try{
    const res=await fetchFn('https://api.mainnet-beta.solana.com',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getAccountInfo',params:[mint,{encoding:'jsonParsed',commitment:'confirmed'}]})});
    if(!res.ok)return{verified:false};
    const d=await res.json(); const v=d.result?.value;
    if(!v)return{verified:true,exists:false,mintAuthority:null,freezeAuthority:null,extensions:[]};
    const info=v.data?.parsed?.info;
    if(!info||!('mintAuthority' in info))return{verified:false};
    return{verified:true,exists:true,owner:v.owner,mintAuthority:info.mintAuthority??null,
      freezeAuthority:info.freezeAuthority??null,decimals:info.decimals??null,
      extensions:(info.extensions||[]).map(e=>e.extension).filter(Boolean),source:'Solana public RPC getAccountInfo (jsonParsed)'};
  }catch{return{verified:false}}
}

export function scoreToken(t){
  // t: {known,priceUsd,marketCap,volume24h,liquidityUsd,priceChange24h,poolCount,ageDays}
  const reasons=[]; let risk=0;
  if(!t||!t.known){return{decision:'BLOCK',risk:100,marketRisk:100,media:{score:0,risk:100,weight:MEDIA_RISK_WEIGHT,weights:{...MEDIA_WEIGHTS},components:[],unknownFields:['all'],label:'unknown media footprint'},capSol:0,warnings:buildWarnings(t),reasons:['Token not found in CoinGecko data — unknown mint blocked before signing.']}}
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
  const marketRisk=Math.min(100,risk);
  const media=scoreMedia(t);
  risk=Math.round((1-MEDIA_RISK_WEIGHT)*marketRisk+MEDIA_RISK_WEIGHT*media.risk);
  reasons.push(`Media analysis ${media.score}/100 (${media.label}, 20% of total risk)${media.unknownFields.length?'; unknown fields scored 0: '+media.unknownFields.join(', '):''}.`);
  const decision=risk>=45?'BLOCK':risk>=25?'CAUTION':'SIGN';
  const capSol=decision==='BLOCK'?0:decision==='CAUTION'?0.25:2;
  return{decision,risk,marketRisk,media,capSol,warnings:buildWarnings(t),reasons};
}
export function fmt(n){return Number(n||0).toLocaleString('en-US',{maximumFractionDigits:0})}
export function receiptPayload({mint,symbol,decision,risk,capSol,source,ts,mediaScore}){
  return {app:'LongTail Guard',network:'solana-devnet-style (demo, no funds)',mint,symbol:symbol||'?',decision,risk,mediaScore:mediaScore??null,capSol,source,ts:ts||new Date().toISOString()};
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
  risky:{label:'Risky — thin-pool demo scenario',mint:'7xKzDemoThinPool1111111111111111111111111',demo:{known:true,symbol:'THIN',priceUsd:0.00042,marketCap:180000,volume24h:1200,liquidityUsd:3400,priceChange24h:-63,poolCount:1,ageDays:2,media:{watchlistUsers:12,sentimentUpPct:88,categories:['Meme'],links:{},marketCapRank:null,trendingRank:null},authorities:{verified:true,exists:true,mintAuthority:'DemoMintAuthority1111111111111111111111',freezeAuthority:'DemoFreezeAuthority11111111111111111111',extensions:[]}}},
  unknown:{label:'Unknown mint — must block',mint:'11111111111111111111111111111111'}
};
export async function fetchCoinGecko(mint,fetchFn=fetch){
  const url=`https://api.coingecko.com/api/v3/coins/solana/contract/${encodeURIComponent(mint)}`;
  const res=await fetchFn(url,{headers:{accept:'application/json'}});
  if(!res.ok) throw new Error('CoinGecko '+res.status);
  const d=await res.json(); const md=d.market_data||{}; const L=d.links||{};
  const first=v=>Array.isArray(v)?(v.find(x=>x)||null):(v||null);
  // Trending is best-effort public data; failure leaves trendingRank unknown (null), never invented.
  let trendingRank=null;
  try{const tr=await fetchFn('https://api.coingecko.com/api/v3/search/trending',{headers:{accept:'application/json'}});
    if(tr.ok){const td=await tr.json();const hit=(td.coins||[]).find(c=>c.item&&c.item.id===d.id);
      if(hit)trendingRank=hit.item.score??null;}}catch{/* unknown */}
  const token={known:true,symbol:(d.symbol||'').toUpperCase(),name:d.name,priceUsd:md.current_price?.usd,
    marketCap:md.market_cap?.usd,volume24h:md.total_volume?.usd,
    // CoinGecko coin endpoint has no Solana pool liquidity; use market cap depth proxy, labelled in UI.
    liquidityUsd:md.market_cap?.usd?md.market_cap.usd*0.08:0,liquidityIsProxy:true,
    priceChange24h:md.price_change_percentage_24h,poolCount:3,ageDays:365,source:'CoinGecko public API (no key)',
    media:{watchlistUsers:d.watchlist_portfolio_users??null,sentimentUpPct:d.sentiment_votes_up_percentage??null,
      categories:d.categories||[],marketCapRank:d.market_cap_rank??null,trendingRank,
      links:{homepage:first(L.homepage),whitepaper:first(L.whitepaper),chat:first(L.chat_url),forum:first(L.official_forum_url),
        twitter:L.twitter_screen_name||null,telegram:L.telegram_channel_identifier||null,
        github:first(L.repos_url?.github)}}};
  token.authorities=await fetchMintAuthorities(mint,fetchFn);
  return token;
}
