// LongTail Guard core — pure, testable. No funds, no mainnet signing.
export const MINT_RE=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export function validMint(m){return typeof m==='string'&&MINT_RE.test(m.trim())}
// Every external fetch gets a timeout so a hung upstream cannot hang the check.
export function timeoutSignal(ms=8000){try{return AbortSignal.timeout(ms)}catch{const c=new AbortController();setTimeout(()=>c.abort(),ms);return c.signal}}
export function withTimeout(opts={},ms=8000){return{...opts,signal:opts.signal||timeoutSignal(ms)}}
// Public Solana RPC endpoints tried in order. A 429/5xx/timeout/network or
// JSON-RPC error on one endpoint falls through to the next, so a single
// rate-limited public RPC does not false-BLOCK a healthy token. All are
// read-only public endpoints; no key. Fail-closed only if ALL fail.
export const SOLANA_RPC_ENDPOINTS=['https://api.mainnet-beta.solana.com','https://solana-rpc.publicnode.com','https://api.mainnet.solana.com'];
export async function rpcCall(fetchFn,method,params,endpoints=SOLANA_RPC_ENDPOINTS){
  let lastErr;
  for(const url of endpoints){
    try{
      const res=await fetchFn(url,withTimeout({method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})},5000));
      if(!res.ok){lastErr=new Error('RPC '+res.status+' @ '+url);continue}
      const d=await res.json();
      if(d.error){lastErr=new Error('RPC error @ '+url);continue}
      return{result:d.result,endpoint:url};
    }catch(e){lastErr=e;continue}
  }
  throw lastErr||new Error('all Solana RPC endpoints failed');
}

// Weighted media / public-interest analysis (CoinGecko public fields, no key).
// Weights sum to 100. Missing fields score 0 and are flagged unknown — never invented.
export const MEDIA_WEIGHTS={watchlist:30,sentiment:20,officialLinks:20,categories:15,rankTrending:15};
export const MEDIA_RISK_WEIGHT=0.20; // media 20%; market 70%; ecosystem heat 10% (renormalised if heat unverified)
export const MARKET_RISK_WEIGHT=0.70;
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
    if(a.transferFeePct!==null&&a.transferFeePct!==undefined&&a.transferFeePct>=10)
      add(a.transferFeePct>=50?'critical':'high','transfer-fee',`Token-2022 transfer fee ${a.transferFeePct}%`,'A very high transfer tax can make selling economically impossible (honeypot-like). Verified on-chain.','verified');
    for(const ext of (a.extensions||[])){
      if(/permanentDelegate|transferHook|defaultAccountState|transferFee/i.test(ext))
        add('high','token2022-extension',`Token-2022 extension: ${ext}`,'This extension can affect transfers/fees/control. Verified on-chain; review before signing.','verified');
    }
  } else add('medium','authority-unverified','Mint/freeze authority unverified','Solana RPC check unavailable or not run — authority status is unknown, not safe.','unverified');

  // Holder concentration
  const h=t.holders;
  if(h?.verified){
    if(h.top10Pct>50)add('high','holder-concentration','High holder concentration',`Top 10 accounts hold ${h.top10Pct}% of supply (top 1: ${h.top1Pct}%). ${h.caveat||''}`,'verified');
    else if(h.top10Pct>30)add('medium','holder-concentration','Moderate holder concentration',`Top 10 accounts hold ${h.top10Pct}% of supply (top 1: ${h.top1Pct}%). ${h.caveat||''}`,'verified');
    else add('info','holder-concentration','Holder concentration checked',`Top 10 accounts hold ${h.top10Pct}% of supply. ${h.caveat||''}`,'verified');
  } else if(h)add('medium','holder-unverified','Holder concentration unverified','Largest-holder data unavailable — concentration unknown, not safe.','unverified');
  // Pool age / sudden liquidity change
  const pool=t.pool;
  if(pool?.verified){
    if(pool.poolAgeDays!==null&&pool.poolAgeDays<7)add('high','young-pool','Very young main pool',`Main pool ${pool.mainPool||''} created ${pool.poolCreatedAt} (${pool.poolAgeDays} days old, among returned top pools).`,'verified');
    else if(pool.poolAgeDays!==null)add('info','pool-age','Pool age checked',`Main pool age ${pool.poolAgeDays} days (created ${pool.poolCreatedAt}); coverage: returned top pools only.`,'verified');
    if(pool.buys24h!==null&&pool.sells24h!==null&&pool.sells24h>Math.max(20,pool.buys24h*3))
      add('high','sudden-liquidity','Sudden sell pressure / liquidity warning',`24h sells ${pool.sells24h} vs buys ${pool.buys24h} on main pool — possible liquidity exit. Indicator only.`,'indicator');
  } else if(pool)add('medium','pool-unverified','Pool age/liquidity unverified','GeckoTerminal pool data unavailable — pool age and real reserve unknown.','unverified');
  if(t.liquidityChangePct24h!==null&&t.liquidityChangePct24h!==undefined&&t.liquidityChangePct24h<=-30)
    add('critical','sudden-liquidity','Sudden liquidity drop',`Liquidity changed ${t.liquidityChangePct24h}% in 24h.`,'indicator');
  // Sell simulation (Jupiter quote)
  const sell=t.sellSim;
  if(sell?.verified&&sell.routeFound===false)add('critical','sell-simulation','Sell simulation: no route quoted','Jupiter quoted no sell route for 1 token. Strong honeypot/illiquidity indicator — still not a confirmed honeypot.','indicator');
  else if(sell?.verified&&sell.routeFound){
    if(sell.priceImpactPct>10)add('high','sell-simulation','Sell simulation: high price impact',`Jupiter quote price impact ${sell.priceImpactPct}% selling 1 token. Quote only, not an executed sell.`,'indicator');
    else add('info','sell-simulation','Sell simulation: route quoted',`Jupiter quoted a sell route for 1 token (price impact ${sell.priceImpactPct}%). Quote only — not proof a real sell will succeed.`,'indicator');
  } else if(sell)add('medium','sell-unverified','Sell simulation unverified','Jupiter quote unavailable — sellability unknown, not safe.','unverified');
  // Website age
  const dom=t.domain;
  if(dom?.verified){
    if(dom.ageDays<30)add('high','young-domain','Very young website domain',`${dom.domain} registered ${dom.registeredAt} (${dom.ageDays} days ago, RDAP). New domains are a scam indicator.`,'verified');
    else if(dom.ageDays<180)add('medium','young-domain','Young website domain',`${dom.domain} registered ${dom.registeredAt} (${dom.ageDays} days ago, RDAP).`,'verified');
    else add('info','domain-age','Website domain age checked',`${dom.domain} registered ${dom.registeredAt} (${dom.ageDays} days ago, RDAP). Age alone does not prove legitimacy.`,'verified');
  } else if(dom&&home)add('medium','domain-age-unverified','Website age unverified',`RDAP age unavailable for ${dom.domain||'listed domain'} — age unknown, not safe.`,'unverified');
  // Fake media account indicators (derived, low confidence)
  const med=t.media||{}; const fake=[];
  if((med.sentimentUpPct??0)>=85&&(med.watchlistUsers??1e9)<1000)fake.push('very high sentiment with tiny watchlist');
  if((med.watchlistUsers??1e9)<100&&med.trendingRank!==null&&med.trendingRank!==undefined)fake.push('trending despite tiny watchlist');
  if(!home&&(med.sentimentUpPct??0)>=70)fake.push('hype sentiment with no official website');
  if(fake.length)add('medium','fake-media','Fake/bot media indicators',`Indicators: ${fake.join(', ')}. Derived from public CoinGecko fields only — not proof accounts are fake.`,'indicator');
  // Freshness / coverage
  for(const sig of (t.signals||[])){
    if(sig.critical&&(sig.freshness!=='live'))
      add('critical','stale-critical',`Stale/missing critical data: ${sig.label}`,`Source ${sig.source}; observed ${sig.observedAt||'unknown'}; freshness ${sig.freshness}; confidence ${sig.confidence}; coverage ${sig.coverage}. Fail-closed.`,'unverified');
  }
  // Ecosystem heat / memecoin trend — hype context, not safety proof
  const heat=scoreEcosystemHeat(t.ecosystemHeat);
  if(heat.verified&&heat.score>=70)add('high','ecosystem-heat','Solana/memecoin market overheated — FOMO risk',`Ecosystem heat ${heat.score}/100 (${heat.label}). Source ${heat.source}; observed ${heat.observedAt||'unknown'}. Heat is hype context, NOT safety proof.`,'indicator');
  else if(heat.verified&&heat.score>=40)add('medium','ecosystem-heat','Solana/memecoin market hot — hype caution',`Ecosystem heat ${heat.score}/100 (${heat.label}). Source ${heat.source}; observed ${heat.observedAt||'unknown'}. Not safety proof.`,'indicator');
  else if(heat.verified)add('info','ecosystem-heat','Ecosystem heat checked',`Solana/memecoin heat ${heat.score}/100 (${heat.label}). Source ${heat.source}; observed ${heat.observedAt||'unknown'}. Cold market does not prove this token safe.`,'indicator');
  else if(t.ecosystemHeat)add('info','ecosystem-heat-unverified','Ecosystem heat unverified','CoinGecko category/trending data unavailable — heat unknown, not assumed cold or safe.','unverified');
  const integ=assessDataIntegrity(t);
  if(integ.conflicts.length)add('high','data-conflict','Cross-source data conflicts — confidence downgraded',integ.conflicts.join('; ')+'. Do not treat conflicting numbers as clean data.','indicator');
  if(integ.manipulationIndicators.length)add('high','data-manipulation','Manipulation indicators — hype is not safety',`Indicators: ${integ.manipulationIndicators.join(', ')}. Media score capped at ${integ.mediaScoreCap}; social hype does not count as safety.`,'indicator');
  add(integ.confidence==='low'?'high':integ.confidence==='medium'?'medium':'info','data-confidence',`Data confidence: ${integ.confidence}`,
    (integ.downgrades.length?('Downgrades: '+integ.downgrades.join('; ')+'. '):'No conflicts/manipulation/stale downgrades in checked sources. ')+'Provenance/freshness per signal shown below.','indicator');
  // Honeypot indicators — never claim confirmed honeypot without a sell test
  const ind=[];
  if(a?.verified&&a.freezeAuthority)ind.push('active freeze authority');
  if(liq<100000)ind.push('thin liquidity');
  if((t.volume24h??0)<50000)ind.push('low 24h volume');
  if((t.poolCount??1)<2)ind.push('single known pool');
  if((t.ageDays??999)<7)ind.push('token/pool under 7 days old');
  if(!home)ind.push('no official website');
  if(Math.abs(t.priceChange24h??0)>50)ind.push('extreme 24h price move');
  if(t.sellSim?.verified&&t.sellSim.routeFound===false)ind.push('no Jupiter sell route quoted');
  if(t.holders?.verified&&t.holders.top10Pct>50)ind.push('top-10 holders >50%');
  if(t.pool?.verified&&t.pool.poolAgeDays!==null&&t.pool.poolAgeDays<7)ind.push('main pool under 7 days');
  if(ind.length>=2)add('high','honeypot-indicators','Honeypot indicators present — NOT a confirmed honeypot',
    `Indicators: ${ind.join(', ')}. Sellability was NOT tested, so this is not proof of a honeypot — but do not sign until you can verify you can sell.`,'indicator');
  else add('info','honeypot-none','No strong honeypot indicators in available data',
    'This is not proof the token is sellable; sellability was not tested.','unverified');
  return w;
}
export async function fetchMintAuthorities(mint,fetchFn=fetch){
  try{
    const {result,endpoint}=await rpcCall(fetchFn,'getAccountInfo',[mint,{encoding:'jsonParsed',commitment:'confirmed'}]);
    const v=result?.value;
    if(!v)return{verified:true,exists:false,mintAuthority:null,freezeAuthority:null,extensions:[]};
    const info=v.data?.parsed?.info;
    if(!info||!('mintAuthority' in info))return{verified:false};
    const exts=info.extensions||[];
    const feeExt=exts.find(e=>/transferFee/i.test(e.extension||''));
    const feeState=feeExt?.state||{};
    const bps=v=>{const n=Number(v?.transferFeeBasisPoints??v);return Number.isFinite(n)?n:null};
    const transferFeeBps=Math.max(bps(feeState.newerTransferFee)??-1,bps(feeState.olderTransferFee)??-1);
    return{verified:true,exists:true,owner:v.owner,mintAuthority:info.mintAuthority??null,
      freezeAuthority:info.freezeAuthority??null,decimals:info.decimals??null,
      extensions:exts.map(e=>e.extension).filter(Boolean),
      transferFeeBps:transferFeeBps>=0?transferFeeBps:null,
      transferFeePct:transferFeeBps>=0?transferFeeBps/100:null,
      source:'Solana public RPC getAccountInfo (jsonParsed) via '+endpoint,rpcEndpoint:endpoint};
  }catch{return{verified:false}}
}


// ---- Latest-data signals: source, timestamp/freshness, confidence/coverage ----
// Stale/missing risk-critical signals warn and fail closed (see scoreToken).
export function freshnessOf(observedAt,now=Date.now()){
  if(!observedAt)return'stale/missing';
  const ageH=(now-new Date(observedAt).getTime())/36e5;
  if(!Number.isFinite(ageH)||ageH<0)return'stale/missing';
  return ageH<=24?'live':ageH<=24*7?'stale':'very stale';
}
export function signal(key,label,source,observedAt,confidence,coverage,valueSummary,critical=false){
  const freshness=freshnessOf(observedAt);
  return{key,label,source,observedAt:observedAt||null,fetchedAt:new Date().toISOString(),freshness,confidence,coverage,valueSummary,critical};
}
async function rpc(fetchFn,method,params){return (await rpcCall(fetchFn,method,params)).result}
export async function fetchHolderConcentration(mint,fetchFn=fetch){
  try{
    const [largest,supply]=await Promise.all([
      rpc(fetchFn,'getTokenLargestAccounts',[mint,{commitment:'confirmed'}]),
      rpc(fetchFn,'getTokenSupply',[mint,{commitment:'confirmed'}])]);
    const total=Number(supply?.value?.uiAmount); const rows=largest?.value||[];
    if(!total||!rows.length)return{verified:false};
    const pct=n=>Math.round(rows.slice(0,n).reduce((a,r)=>a+Number(r.uiAmount||0),0)/total*1000)/10;
    return{verified:true,top1Pct:pct(1),top10Pct:pct(10),accountsReturned:rows.length,slot:largest.context?.slot??null,
      source:'Solana RPC getTokenLargestAccounts + getTokenSupply',caveat:'Largest accounts may include pools/CEX wallets'};
  }catch{return{verified:false}}
}
export async function fetchPoolData(mint,fetchFn=fetch){
  try{
    const res=await fetchFn(`https://api.geckoterminal.com/api/v2/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`,
      withTimeout({headers:{accept:'application/json'}}));
    if(!res.ok)return{verified:false};
    const d=await res.json(); const pools=(d.data||[]).map(x=>({...x.attributes,_baseId:x.relationships?.base_token?.data?.id||null})).filter(Boolean);
    if(!pools.length)return{verified:false,poolCount:0};
    const main=[...pools].sort((a,b)=>Number(b.volume_usd?.h24||0)-Number(a.volume_usd?.h24||0))[0];
    const oldest=pools.map(x=>x.pool_created_at).filter(Boolean).sort()[0]||null;
    const ageDays=main.pool_created_at?Math.floor((Date.now()-new Date(main.pool_created_at))/864e5):null;
    const tx=main.transactions?.h24||{};
    return{verified:true,poolCount:pools.length,mainPool:main.name,mainPoolAddress:main.address,
      reserveUsd:Number(main.reserve_in_usd)||null,volume24h:Number(main.volume_usd?.h24)||null,
      poolCreatedAt:main.pool_created_at||null,poolAgeDays:ageDays,oldestReturnedPoolAt:oldest,
      buys24h:tx.buys??null,sells24h:tx.sells??null,baseTokenPriceUsd:Number(main.base_token_price_usd)||null,baseMint:(main._baseId||'').replace(/^solana_/,'')||null,
      source:'GeckoTerminal public API (top pools page 1)',coverage:'oldest/main among returned top pools only'};
  }catch{return{verified:false}}
}
export async function fetchSellSimulation(mint,decimals,fetchFn=fetch){
  // Jupiter quote only — a quote is NOT an executed sell and does NOT confirm/deny a honeypot.
  try{
    if(decimals===null||decimals===undefined)return{verified:false,reason:'decimals unknown'};
    const amount=String(10**Number(decimals)); // sell 1 token
    const WSOL='So11111111111111111111111111111111111111112',USDC='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const outputMint=mint===WSOL?USDC:WSOL; // WSOL->WSOL has no route; quote WSOL->USDC instead
    const qs=new URLSearchParams({inputMint:mint,outputMint,amount,slippageBps:'100'});
    const res=await fetchFn(`https://lite-api.jup.ag/swap/v1/quote?${qs}`,withTimeout({headers:{accept:'application/json'}}));
    const d=await res.json().catch(()=>null);
    if(!res.ok||!d||!d.outAmount)return{verified:true,routeFound:false,source:'Jupiter lite quote API',detail:'No sell route quoted for 1 token'};
    return{verified:true,routeFound:true,outAmount:d.outAmount,priceImpactPct:Number(d.priceImpactPct??0),
      contextSlot:d.contextSlot??null,source:'Jupiter lite quote API (quote only, not executed)'};
  }catch{return{verified:false}}
}
export function registrableDomain(host){
  const parts=String(host||'').toLowerCase().split('.').filter(Boolean);
  if(parts.length<=2)return parts.join('.');
  const twoLevel=['co.uk','com.au','co.id','com.br','co.jp','com.sg'];
  return twoLevel.includes(parts.slice(-2).join('.'))?parts.slice(-3).join('.'):parts.slice(-2).join('.');
}
export async function fetchDomainAge(homepage,fetchFn=fetch){
  try{
    if(!homepage)return{verified:false,reason:'no homepage'};
    const domain=registrableDomain(new URL(homepage).hostname);
    if(!domain||!domain.includes('.'))return{verified:false};
    const res=await fetchFn(`https://rdap.org/domain/${encodeURIComponent(domain)}`,withTimeout({headers:{accept:'application/rdap+json'}}));
    if(!res.ok)return{verified:false,domain,reason:'RDAP unavailable for this TLD/domain'};
    const d=await res.json();
    const reg=(d.events||[]).find(e=>e.eventAction==='registration')?.eventDate||null;
    if(!reg)return{verified:false,domain};
    return{verified:true,domain,registeredAt:reg,ageDays:Math.floor((Date.now()-new Date(reg))/864e5),
      source:'RDAP via rdap.org (registry data)'};
  }catch{return{verified:false}}
}

// Solana ecosystem heat / memecoin trend context (CoinGecko public, no key).
// Hype/FOMO risk context only — NOT safety proof. Hotter market adds risk (10% weight);
// it can never unblock an unknown/risky token. Missing data = unverified, no invented heat.
export const HEAT_WEIGHTS={solanaMemeChange:35,memeChange:20,turnover:20,trendingContext:25};
export const HEAT_RISK_WEIGHT=0.10;
const clamp01=v=>Math.min(1,Math.max(0,v));
export function scoreEcosystemHeat(h){
  if(!h||!h.verified)return{verified:false,score:null,label:'unverified',weight:HEAT_RISK_WEIGHT,weights:{...HEAT_WEIGHTS},components:[],unknownFields:['ecosystemHeat']};
  const components=[];const unknown=[];
  const add=(key,label,score,detail)=>components.push({key,label,weight:HEAT_WEIGHTS[key],score:Math.round(score*10)/10,detail});
  const changeScore=(pct,max)=>clamp01((Number(pct)+5)/25)*max; // -5%=>0, 0%=>20% of max, +20%=>full
  if(has(h.solanaMemeChange24h))add('solanaMemeChange','Solana Meme category 24h market-cap change',changeScore(h.solanaMemeChange24h,35),`${Number(h.solanaMemeChange24h).toFixed(2)}% (mcap $${fmt(h.solanaMemeMarketCap)})`);
  else{unknown.push('solanaMemeChange24h');add('solanaMemeChange','Solana Meme category 24h change',0,'unknown — scored 0');}
  if(has(h.memeChange24h))add('memeChange','Meme category 24h market-cap change',changeScore(h.memeChange24h,20),`${Number(h.memeChange24h).toFixed(2)}% (mcap $${fmt(h.memeMarketCap)})`);
  else{unknown.push('memeChange24h');add('memeChange','Meme category 24h change',0,'unknown — scored 0');}
  if(has(h.solanaMemeVolume24h)&&h.solanaMemeMarketCap>0){const ratio=h.solanaMemeVolume24h/h.solanaMemeMarketCap;
    add('turnover','Solana Meme turnover (volume/market cap)',clamp01(ratio/0.2)*20,`${(ratio*100).toFixed(1)}% turnover 24h`);}
  else{unknown.push('solanaMemeTurnover');add('turnover','Solana Meme turnover',0,'unknown — scored 0');}
  const trendNames=(h.trendingCategories||[]).map(x=>String(x).toLowerCase());
  const tokenCats=(h.tokenCategories||[]).map(x=>String(x).toLowerCase());
  const intersect=tokenCats.filter(c=>trendNames.includes(c));
  const solMemeTrending=trendNames.some(c=>/solana|meme/.test(c));
  add('trendingContext','Trending category context',(intersect.length?15:0)+(solMemeTrending?10:0),
    intersect.length?`token category trending: ${intersect.join(', ')}`:(solMemeTrending?'Solana/meme category in CoinGecko trending categories':'no Solana/meme category in trending categories'));
  const score=Math.round(components.reduce((a,c)=>a+c.score,0));
  return{verified:true,score,weight:HEAT_RISK_WEIGHT,weights:{...HEAT_WEIGHTS},components,unknownFields:unknown,
    label:score>=70?'overheated — high FOMO risk':score>=40?'hot — elevated hype':score>=20?'warm':'cold / quiet',
    source:h.source,observedAt:h.observedAt||null};
}
export async function fetchEcosystemHeat(tokenCategories,fetchFn=fetch,trendingCategories=null,prefetchedRows=null,sourceLabel=null){
  try{
    let rows=prefetchedRows;
    if(!Array.isArray(rows)){
      const res=await fetchFn('https://api.coingecko.com/api/v3/coins/categories?order=market_cap_change_24h_desc',withTimeout({headers:{accept:'application/json'}}));
      if(!res.ok)return{verified:false};
      rows=await res.json();
    }
    if(!Array.isArray(rows))return{verified:false};
    const solMeme=rows.find(r=>r.id==='solana-meme-coins'); const meme=rows.find(r=>r.id==='meme-token');
    const solEco=rows.find(r=>r.id==='solana-ecosystem');
    if(!solMeme&&!meme)return{verified:false};
    return{verified:true,tokenCategories:tokenCategories||[],
      solanaMemeChange24h:solMeme?.market_cap_change_24h??null,solanaMemeMarketCap:solMeme?.market_cap??null,solanaMemeVolume24h:solMeme?.volume_24h??null,
      memeChange24h:meme?.market_cap_change_24h??null,memeMarketCap:meme?.market_cap??null,
      solanaEcosystemChange24h:solEco?.market_cap_change_24h??null, // may be null on CoinGecko — labelled, never invented
      trendingCategories:trendingCategories||[],
      observedAt:solMeme?.updated_at||meme?.updated_at||null,
      source:sourceLabel||'CoinGecko public /coins/categories + /search/trending (no key)'};
  }catch{return{verified:false}}
}

// Data integrity: accurate, clean, unmanipulated data only.
// Cross-check independent sources; show provenance/freshness/conflicts;
// downgrade confidence on manipulated/stale/inconsistent data.
// Social hype NEVER counts as safety: manipulation indicators cap media score.
export function assessDataIntegrity(t={}){
  const conflicts=[],manipulation=[],downgrades=[];
  if(!t||!t.known)return{confidence:'low',conflicts:['token unknown — no provenance'],manipulationIndicators:[],downgrades:['unknown token'],mediaScoreCap:0,forceCaution:true};
  const med=t.media||{};const home=med.links?.homepage||t.links?.homepage||null;
  if((med.sentimentUpPct??0)>=85&&(med.watchlistUsers??1e9)<1000)manipulation.push('very high sentiment with tiny watchlist');
  if((med.watchlistUsers??1e9)<100&&med.trendingRank!==null&&med.trendingRank!==undefined)manipulation.push('trending despite tiny watchlist');
  if(!home&&(med.sentimentUpPct??0)>=70)manipulation.push('hype sentiment with no official website');
  if(t.marketCap>0&&t.volume24h/t.marketCap>2)manipulation.push(`24h volume ${(t.volume24h/t.marketCap).toFixed(1)}x market cap — wash-trading indicator`);
  if(t.pool?.verified&&t.volume24h>0&&t.pool.volume24h>t.volume24h*1.5)
    conflicts.push(`GeckoTerminal main-pool 24h volume $${fmt(t.pool.volume24h)} exceeds CoinGecko total volume $${fmt(t.volume24h)} by >50% (coverage differs; treat volume as inconsistent)`);
  if(t.pool?.verified&&t.marketCap>0&&t.pool.reserveUsd>t.marketCap)
    conflicts.push(`pool reserve $${fmt(t.pool.reserveUsd)} exceeds CoinGecko market cap $${fmt(t.marketCap)} — inconsistent`);
  if(t.pool?.verified&&t.mint&&t.pool.baseMint===t.mint&&t.priceUsd>0&&t.pool.baseTokenPriceUsd>0){
    const diff=Math.abs(t.pool.baseTokenPriceUsd-t.priceUsd)/t.priceUsd*100;
    if(diff>20)conflicts.push(`price conflict: CoinGecko $${t.priceUsd} vs GeckoTerminal pool $${t.pool.baseTokenPriceUsd} (${diff.toFixed(0)}% apart)`);}
  if(t.holders?.verified&&(t.holders.top10Pct>100||t.holders.top1Pct>t.holders.top10Pct))
    conflicts.push(`holder data inconsistent (top1 ${t.holders.top1Pct}%, top10 ${t.holders.top10Pct}%)`);
  if(t.sellSim?.verified&&t.sellSim.routeFound===false&&(t.volume24h??0)>1000000)
    conflicts.push('high reported CoinGecko volume but Jupiter quotes no sell route — volume may be manipulated or off-chain only');
  const stale=(t.signals||[]).filter(x=>x.freshness!=='live');
  if(stale.length)downgrades.push(`stale/missing signals: ${stale.map(x=>x.label).join(', ')}`);
  if(t.liquidityIsProxy)downgrades.push('liquidity is a market-cap depth proxy, not verified pool reserve');
  if(manipulation.length)downgrades.push('manipulation indicators present — media/hype capped, not counted as safety');
  if(conflicts.length)downgrades.push('cross-source conflicts present');
  const points=manipulation.length*2+conflicts.length*2+stale.length+(t.liquidityIsProxy?1:0);
  const confidence=points>=4?'low':points>=1?'medium':'high';
  return{confidence,conflicts,manipulationIndicators:manipulation,downgrades,
    mediaScoreCap:manipulation.length?40:100,forceCaution:manipulation.length>=2||conflicts.length>=2,
    provenance:(t.signals||[]).map(x=>({label:x.label,source:x.source,observedAt:x.observedAt,freshness:x.freshness,confidence:x.confidence,coverage:x.coverage}))};
}

export function scoreToken(t){
  // t: {known,priceUsd,marketCap,volume24h,liquidityUsd,priceChange24h,poolCount,ageDays}
  const reasons=[]; let risk=0;
  if(!t||!t.known){return{decision:'BLOCK',risk:100,marketRisk:100,media:{score:0,risk:100,weight:MEDIA_RISK_WEIGHT,weights:{...MEDIA_WEIGHTS},components:[],unknownFields:['all'],label:'unknown media footprint'},ecosystemHeat:scoreEcosystemHeat(null),integrity:assessDataIntegrity(t),capSol:0,warnings:buildWarnings(t),reasons:['Token not found in CoinGecko data — unknown mint blocked before signing.']}}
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
  // Critical on-chain / sellability signals MUST affect score + decision,
  // not just warnings. A deep-liquidity token with no sell route is BLOCK.
  let forceBlock=false, forceCaution=false; const criticalSignals=[];
  const crit=(pts,msg,level)=>{risk+=pts;criticalSignals.push(msg);reasons.push(msg);
    if(level==='block')forceBlock=true; if(level==='caution')forceCaution=true;};
  const a=t.authorities;
  if(a?.verified&&a.exists===false)crit(60,'Mint account not found on-chain — BLOCK.','block');
  if(a?.verified&&a.freezeAuthority)crit(25,'Freeze authority active — accounts can be frozen; at least CAUTION.','caution');
  if(a?.verified&&a.mintAuthority)crit(15,'Mint authority active — supply can be inflated; at least CAUTION.','caution');
  const exts=(a?.extensions||[]).join(' ');
  if(/permanentDelegate/i.test(exts))crit(50,'Token-2022 permanentDelegate can seize/burn tokens — BLOCK.','block');
  if(/transferHook/i.test(exts))crit(30,'Token-2022 transferHook can block transfers — at least CAUTION.','caution');
  if(/defaultAccountState/i.test(exts))crit(20,'Token-2022 defaultAccountState may start accounts frozen — at least CAUTION.','caution');
  const feePct=a?.transferFeePct;
  if(feePct!==null&&feePct!==undefined&&feePct>=50)crit(50,`Transfer fee ${feePct}% — selling is economically trapped; BLOCK.`,'block');
  else if(feePct!==null&&feePct!==undefined&&feePct>=10)crit(30,`Transfer fee ${feePct}% is very high; at least CAUTION.`,'caution');
  else if(feePct!==null&&feePct!==undefined&&feePct>=2)crit(10,`Transfer fee ${feePct}% noted.`,null);
  if(t.sellSim?.verified&&t.sellSim.routeFound===false)crit(50,'No Jupiter sell route quoted — BLOCK (honeypot/illiquidity indicator, not confirmed honeypot).','block');
  else if(t.sellSim?.verified&&t.sellSim.priceImpactPct>25)crit(40,`Sell quote price impact ${t.sellSim.priceImpactPct}% — BLOCK.`,'block');
  else if(t.sellSim?.verified&&t.sellSim.priceImpactPct>10)crit(20,`Sell quote price impact ${t.sellSim.priceImpactPct}% — at least CAUTION.`,'caution');
  if(t.holders?.verified&&t.holders.top10Pct>80)crit(35,`Top-10 holders ${t.holders.top10Pct}% — extreme concentration; at least CAUTION.`,'caution');
  else if(t.holders?.verified&&t.holders.top10Pct>50)crit(20,`Top-10 holders ${t.holders.top10Pct}% — high concentration; at least CAUTION.`,'caution');
  else if(t.holders?.verified&&t.holders.top10Pct>30)crit(10,`Top-10 holders ${t.holders.top10Pct}% — moderate concentration.`,null);
  if(t.domain?.verified&&t.domain.ageDays<30)crit(20,`Website domain only ${t.domain.ageDays} days old — at least CAUTION.`,'caution');
  else if(t.domain?.verified&&t.domain.ageDays<180)crit(8,`Website domain ${t.domain.ageDays} days old.`,null);
  if(t.pool?.verified&&t.pool.poolAgeDays!==null&&t.pool.poolAgeDays<7)crit(15,'Main pool under 7 days old — at least CAUTION.','caution');
  const marketRisk=Math.min(100,risk);
  const integrity=assessDataIntegrity(t);
  const mediaRaw=scoreMedia(t);
  const media=integrity.mediaScoreCap<mediaRaw.score?{...mediaRaw,score:integrity.mediaScoreCap,risk:100-integrity.mediaScoreCap,label:mediaRaw.label+' (capped: manipulation indicators)'}:mediaRaw;
  const ecosystemHeat=scoreEcosystemHeat(t.ecosystemHeat);
  // Consistent weights: market 70 + media 20 + heat 10 = 100 when heat verified.
  // Heat unverified: renormalise market/media (77.8/22.2) and say so — never invent heat.
  let weights;
  if(ecosystemHeat.verified){weights={market:MARKET_RISK_WEIGHT,media:MEDIA_RISK_WEIGHT,heat:HEAT_RISK_WEIGHT};
    risk=Math.round(weights.market*marketRisk+weights.media*media.risk+weights.heat*ecosystemHeat.score);
    reasons.push(`Ecosystem heat ${ecosystemHeat.score}/100 (${ecosystemHeat.label}, 10% hype/FOMO context, not safety proof; source ${ecosystemHeat.source}, observed ${ecosystemHeat.observedAt||'unknown'}).`);}
  else{const tot=MARKET_RISK_WEIGHT+MEDIA_RISK_WEIGHT;
    weights={market:MARKET_RISK_WEIGHT/tot,media:MEDIA_RISK_WEIGHT/tot,heat:0};
    risk=Math.round(weights.market*marketRisk+weights.media*media.risk);
    reasons.push('Ecosystem heat unverified — weights renormalised market 77.8% / media 22.2%, heat not invented.');}
  reasons.push(`Media analysis ${media.score}/100 (${media.label}, ${(weights.media*100).toFixed(1)}% of total risk)${media.unknownFields.length?'; unknown fields scored 0: '+media.unknownFields.join(', '):''}.`);
  if(media.unknownFields.length>=4)forceCaution=true;
  let decision=risk>=45?'BLOCK':risk>=25?'CAUTION':'SIGN';
  if(forceBlock)decision='BLOCK';
  else if(forceCaution&&decision==='SIGN')decision='CAUTION';
  if(integrity.forceCaution&&decision==='SIGN'){decision='CAUTION';reasons.push('Data integrity: manipulation/conflicts force at least CAUTION — hype is not safety.');}
  reasons.push(`Data confidence ${integrity.confidence}${integrity.downgrades.length?' (downgrades: '+integrity.downgrades.join('; ')+')':''}.`);
  const staleCritical=(t.signals||[]).filter(x=>x.critical&&x.freshness!=='live');
  if(staleCritical.length){decision='BLOCK';reasons.push('Fail-closed: stale/missing risk-critical data ('+staleCritical.map(x=>x.label).join(', ')+').');}
  const capSol=decision==='BLOCK'?0:decision==='CAUTION'?0.25:2;
  return{decision,risk,marketRisk,weights,criticalSignals,media,ecosystemHeat,integrity,capSol,warnings:buildWarnings(t),reasons};
}
export function fmt(n){return Number(n||0).toLocaleString('en-US',{maximumFractionDigits:0})}
export const RECEIPT_TTL_MS=15*60*1000;
export function receiptPayload({mint,symbol,decision,risk,capSol,source,ts,mediaScore}){
  const issued=ts?new Date(ts):new Date();
  return {app:'LongTail Guard',network:'solana-devnet-style (demo, no funds)',mint,symbol:symbol||'?',decision,risk,mediaScore:mediaScore??null,capSol,source,
    ts:issued.toISOString(),expiresAt:new Date(issued.getTime()+RECEIPT_TTL_MS).toISOString(),
    trust:'ephemeral self-signed demo receipt — proves payload integrity/expiry only, NOT issuer identity; do not trust without a pinned issuer key'};
}
export function canonicalJson(v){
  if(v===null||typeof v!=='object')return JSON.stringify(v);
  if(Array.isArray(v))return '['+v.map(canonicalJson).join(',')+']';
  return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonicalJson(v[k])).join(',')+'}';
}
async function webCrypto(){
  if(globalThis.crypto?.subtle)return globalThis.crypto;
  try{const m=await import('node:crypto');return m.webcrypto}catch{throw new Error('WebCrypto unavailable')}
}
export async function sha256Hex(text){
  const buf=await (await webCrypto()).subtle.digest('SHA-256',new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export async function signReceipt(payload){
  // Ephemeral demo key generated in-browser; never stored, never a real wallet.
  const subtle=(await webCrypto()).subtle; const key=await subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const canonical=canonicalJson(payload);
  const sig=await subtle.sign({name:'ECDSA',hash:'SHA-256'},key.privateKey,new TextEncoder().encode(canonical));
  const pub=await subtle.exportKey('jwk',key.publicKey);
  const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a)));
  return {payload,hash:await sha256Hex(canonical),signature:b64(sig),publicKeyJwk:{kty:pub.kty,crv:pub.crv,x:pub.x,y:pub.y},algo:'ECDSA-P256-SHA256 ephemeral demo key'};
}
export async function verifyReceipt(r,now=Date.now()){
  try{
    if(!r?.payload||!r.signature||!r.publicKeyJwk)return false;
    const exp=r.payload.expiresAt?new Date(r.payload.expiresAt).getTime():null;
    if(!exp||!Number.isFinite(exp)||now>exp)return false; // expired / no expiry = invalid
    const subtle=(await webCrypto()).subtle;
    const key=await subtle.importKey('jwk',r.publicKeyJwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    const sig=Uint8Array.from(atob(r.signature),c=>c.charCodeAt(0));
    const canonical=canonicalJson(r.payload);
    const ok=await subtle.verify({name:'ECDSA',hash:'SHA-256'},key,sig,new TextEncoder().encode(canonical));
    return ok && (await sha256Hex(canonical))===r.hash;
  }catch{return false}
}
// Demo presets — labelled demo data, used when user picks a preset or API is unreachable.
export const PRESETS={
  sol:{label:'Healthy — Wrapped SOL (live CoinGecko)',mint:'So11111111111111111111111111111111111111112'},
  usdc:{label:'USDC — regulated / active authority (expected CAUTION)',mint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'},
  healthy:{label:'USDC — regulated / active authority (expected CAUTION)',mint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'},
  risky:{label:'Risky — thin-pool demo scenario',mint:'7xKzDemoThinPoo11111111111111111111111111111',demo:{known:true,symbol:'THIN',priceUsd:0.00042,marketCap:180000,volume24h:1200,liquidityUsd:3400,priceChange24h:-63,poolCount:1,ageDays:2,media:{watchlistUsers:12,sentimentUpPct:88,categories:['Meme'],links:{},marketCapRank:null,trendingRank:null},authorities:{verified:true,exists:true,mintAuthority:'DemoMintAuthority1111111111111111111111',freezeAuthority:'DemoFreezeAuthority11111111111111111111',extensions:[]},holders:{verified:true,top1Pct:42,top10Pct:78,caveat:'Labelled demo scenario'},pool:{verified:true,poolCount:1,mainPool:'THIN/SOL demo',reserveUsd:3400,poolCreatedAt:new Date(Date.now()-2*864e5).toISOString(),poolAgeDays:2,buys24h:5,sells24h:80},sellSim:{verified:true,routeFound:false,source:'Labelled demo scenario'},domain:{verified:false},liquidityChangePct24h:-72,ecosystemHeat:{verified:true,tokenCategories:['Meme'],solanaMemeChange24h:18,solanaMemeMarketCap:2e9,solanaMemeVolume24h:6e8,memeChange24h:12,memeMarketCap:2e10,trendingCategories:['Meme','Solana Meme'],observedAt:new Date().toISOString(),source:'Labelled demo scenario'}}},
  unknown:{label:'Unknown mint — must block',mint:'11111111111111111111111111111111'}
};
// Optional secure backend: opts.backendUrl points at the Vercel deployment
// serving /api/coingecko (key stays server-side in COINGECKO_API_KEY env).
// Any backend failure falls back to the public no-key API, labelled as such.
export async function fetchCoinGecko(mint,fetchFn=fetch,opts={}){
  let d=null, prefetchedTrending=null, prefetchedCategories=null, viaBackend=false;
  if(opts.backendUrl){
    try{
      const br=await fetchFn(`${String(opts.backendUrl).replace(/\/$/,'')}/api/coingecko?mint=${encodeURIComponent(mint)}`,withTimeout({headers:{accept:'application/json'}}));
      if(br.ok){const bundle=await br.json();
        if(bundle&&bundle.ok&&bundle.coin&&bundle.coin.id){d=bundle.coin;prefetchedTrending=bundle.trending||null;prefetchedCategories=bundle.categories||null;viaBackend=true;}}
    }catch{/* fall through to public fallback */}
  }
  if(!d){
    const url=`https://api.coingecko.com/api/v3/coins/solana/contract/${encodeURIComponent(mint)}`;
    const res=await fetchFn(url,withTimeout({headers:{accept:'application/json'}}));
    if(!res.ok) throw new Error('CoinGecko '+res.status);
    d=await res.json();
  }
  const md=d.market_data||{}; const L=d.links||{};
  const first=v=>Array.isArray(v)?(v.find(x=>x)||null):(v||null);
  // Trending is best-effort data; failure leaves trendingRank unknown (null), never invented.
  let trendingRank=null; let trendingCategories=[];
  const applyTrending=td=>{const hit=(td?.coins||[]).find(c=>c.item&&c.item.id===d.id);
    if(hit)trendingRank=hit.item.score??null; trendingCategories=(td?.categories||[]).map(c=>c.name).filter(Boolean);};
  if(prefetchedTrending)applyTrending(prefetchedTrending);
  else try{const tr=await fetchFn('https://api.coingecko.com/api/v3/search/trending',withTimeout({headers:{accept:'application/json'}}));
    if(tr.ok)applyTrending(await tr.json());}catch{/* unknown */}
  const token={known:true,mint,symbol:(d.symbol||'').toUpperCase(),name:d.name,priceUsd:md.current_price?.usd,
    marketCap:md.market_cap?.usd,volume24h:md.total_volume?.usd,
    // CoinGecko coin endpoint has no Solana pool liquidity; use market cap depth proxy, labelled in UI.
    liquidityUsd:md.market_cap?.usd?md.market_cap.usd*0.08:0,liquidityIsProxy:true,
    priceChange24h:md.price_change_percentage_24h,poolCount:3,ageDays:365,source:viaBackend?'CoinGecko Analyst API via secure backend proxy':'CoinGecko public API (no key)',
    media:{watchlistUsers:d.watchlist_portfolio_users??null,sentimentUpPct:d.sentiment_votes_up_percentage??null,
      categories:d.categories||[],marketCapRank:d.market_cap_rank??null,trendingRank,
      links:{homepage:first(L.homepage),whitepaper:first(L.whitepaper),chat:first(L.chat_url),forum:first(L.official_forum_url),
        twitter:L.twitter_screen_name||null,telegram:L.telegram_channel_identifier||null,
        github:first(L.repos_url?.github)}}};
  token.authorities=await fetchMintAuthorities(mint,fetchFn);
  const [holders,pool,sellSim,domain]=await Promise.all([
    fetchHolderConcentration(mint,fetchFn),fetchPoolData(mint,fetchFn),
    fetchSellSimulation(mint,token.authorities?.decimals,fetchFn),
    fetchDomainAge(token.media.links.homepage,fetchFn)]);
  token.holders=holders;token.pool=pool;token.sellSim=sellSim;token.domain=domain;
  token.ecosystemHeat=await fetchEcosystemHeat(token.media.categories,fetchFn,trendingCategories,prefetchedCategories,viaBackend?'CoinGecko Analyst API via secure backend proxy (/coins/categories + /search/trending)':null);
  if(pool?.verified&&pool.reserveUsd){token.liquidityUsd=pool.reserveUsd;token.liquidityIsProxy=false;token.poolCount=pool.poolCount;
    if(pool.poolAgeDays!==null)token.ageDays=pool.poolAgeDays;}
  const nowIso=new Date().toISOString();
  token.signals=[
    signal('market','Market price/volume',viaBackend?'CoinGecko Analyst API (backend proxy)':'CoinGecko public API',d.last_updated||null,'medium','listed coin aggregate',`$${token.priceUsd??'?'}, vol $${fmt(token.volume24h)}`,true),
    signal('media','Media footprint',viaBackend?'CoinGecko Analyst API (backend proxy) + trending':'CoinGecko public API + trending',d.last_updated||null,'medium','watchlist/sentiment/links/categories/rank',`watchlist ${token.media.watchlistUsers??'unknown'}`,false),
    signal('authority','Mint/freeze authority','Solana public RPC',token.authorities?.verified?nowIso:null,token.authorities?.verified?'high':'low','mint account only',token.authorities?.verified?'checked':'unverified',true),
    signal('holders','Holder concentration','Solana public RPC',holders?.verified?nowIso:null,holders?.verified?'medium':'low','largest accounts (may include pools/CEX)',holders?.verified?`top10 ${holders.top10Pct}%`:'unverified',false),
    signal('pool','Pool age/reserve','GeckoTerminal public API',pool?.verified?nowIso:null,pool?.verified?'medium':'low',pool?.coverage||'unavailable',pool?.verified?`${pool.mainPool} reserve $${fmt(pool.reserveUsd)}`:'unverified',true),
    signal('sell','Sell simulation (quote)','Jupiter lite quote API',sellSim?.verified?nowIso:null,sellSim?.verified?'medium':'low','1-token quote, not executed',sellSim?.verified?(sellSim.routeFound?'route quoted':'no route'):'unverified',true),
    signal('ecosystem-heat','Solana ecosystem / memecoin heat',viaBackend?'CoinGecko Analyst categories + trending (backend proxy)':'CoinGecko public categories + trending',token.ecosystemHeat?.verified?token.ecosystemHeat.observedAt:null,token.ecosystemHeat?.verified?'medium':'low','Solana Meme + Meme categories, trending categories; Solana Ecosystem category may be null on CoinGecko',token.ecosystemHeat?.verified?`heat ${scoreEcosystemHeat(token.ecosystemHeat).score}/100`:'unverified',false),
    signal('domain','Website domain age','RDAP via rdap.org',domain?.verified?nowIso:null,domain?.verified?'high':'low','registrable domain only',domain?.verified?`${domain.domain} ${domain.ageDays}d`:'unverified',false),
  ];
  return token;
}
