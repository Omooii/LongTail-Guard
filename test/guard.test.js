import test from 'node:test';import assert from 'node:assert';
import {validMint,scoreToken,receiptPayload,signReceipt,verifyReceipt,PRESETS,fetchCoinGecko} from '../guard.js';

const fullStub=(trendingCoins=[])=>async(url,opts={})=>{
 const now=new Date().toISOString();
 if(url.includes('trending'))return{ok:true,json:async()=>({coins:trendingCoins,categories:[{name:'Meme'}]})};
 if(url.includes('/coins/categories'))return{ok:true,json:async()=>[{id:'solana-meme-coins',market_cap:1.65e9,market_cap_change_24h:-0.5,volume_24h:2e8,updated_at:now},{id:'meme-token',market_cap:1.76e10,market_cap_change_24h:-0.64,volume_24h:1e9,updated_at:now},{id:'solana-ecosystem',market_cap:null,market_cap_change_24h:null,volume_24h:null,updated_at:null}]};
 if(url.includes('geckoterminal'))return{ok:true,json:async()=>({data:[{attributes:{name:'SOL / USDC',address:'Pool111',pool_created_at:'2024-01-01T00:00:00Z',reserve_in_usd:'15000000',volume_usd:{h24:'70000000'},transactions:{h24:{buys:1000,sells:900}}}}]})};
 if(url.includes('jup.ag'))return{ok:true,json:async()=>({outAmount:'16518050',priceImpactPct:'0',contextSlot:123})};
 if(url.includes('rdap.org'))return{ok:true,json:async()=>({events:[{eventAction:'registration',eventDate:'1999-04-09T04:00:00Z'}]})};
 if(url.includes('mainnet-beta')){const body=JSON.parse(opts.body||'{}');
   if(body.method==='getTokenLargestAccounts')return{ok:true,json:async()=>({result:{context:{slot:1},value:[{uiAmount:100},{uiAmount:50}]}})};
   if(body.method==='getTokenSupply')return{ok:true,json:async()=>({result:{value:{uiAmount:10000}}})};
   return{ok:true,json:async()=>({result:{value:{owner:'Tokenkeg',data:{parsed:{info:{mintAuthority:'Auth',freezeAuthority:'Freeze',decimals:6,extensions:[]}}}}}})};}
 return{ok:true,json:async()=>({id:'usd-coin',symbol:'usdc',name:'USDC',last_updated:now,categories:['Stablecoins','Solana Ecosystem','USD Stablecoin'],watchlist_portfolio_users:263426,sentiment_votes_up_percentage:25,market_cap_rank:4,links:{homepage:['https://example.com'],chat_url:['https://discord.example'],repos_url:{github:['https://github.com/example']},whitepaper:'https://example.com/wp'},market_data:{current_price:{usd:1},market_cap:{usd:6e10},total_volume:{usd:2e8},price_change_percentage_24h:0.01}})};
};

test('mint validation',()=>{assert.ok(validMint(PRESETS.healthy.mint));assert.ok(!validMint('not a mint!!'));assert.ok(!validMint(''))});
test('healthy token signs with cap',()=>{const s=scoreToken({known:true,liquidityUsd:5e8,volume24h:2e8,marketCap:6e10,priceChange24h:0.1,poolCount:5,ageDays:900,media:{watchlistUsers:263426,sentimentUpPct:25,categories:['Stablecoins','Solana Ecosystem','USD Stablecoin'],marketCapRank:4,links:{homepage:'https://example.com',chat:'https://discord.example',github:'https://github.com/example',whitepaper:'https://example.com/wp'}}});assert.equal(s.decision,'SIGN');assert.ok(s.capSol>0)});
test('thin pool blocked, cap zero',()=>{const s=scoreToken(PRESETS.risky.demo);assert.equal(s.decision,'BLOCK');assert.equal(s.capSol,0)});
test('unknown token fail-closed block',()=>{assert.equal(scoreToken({known:false}).decision,'BLOCK');assert.equal(scoreToken(null).risk,100)});
test('extreme move raises risk',()=>{const a=scoreToken({known:true,liquidityUsd:2e6,volume24h:2e5,marketCap:1e8,priceChange24h:2,poolCount:3,ageDays:300});
const b=scoreToken({known:true,liquidityUsd:2e6,volume24h:2e5,marketCap:1e8,priceChange24h:-80,poolCount:3,ageDays:300});assert.ok(b.risk>a.risk)});
test('signed receipt verifies, tamper fails',async()=>{const r=await signReceipt(receiptPayload({mint:PRESETS.healthy.mint,symbol:'USDC',decision:'SIGN',risk:5,capSol:2,source:'test'}));
assert.ok(await verifyReceipt(r));const t=structuredClone(r);t.payload.capSol=999;assert.ok(!(await verifyReceipt(t)))});
test('coingecko mapping with stub fetch',async()=>{const stub=fullStub();
const t=await fetchCoinGecko(PRESETS.healthy.mint,stub);assert.equal(t.symbol,'USDC');assert.equal(t.liquidityIsProxy,false);assert.equal(t.liquidityUsd,15000000);assert.equal(scoreToken(t).decision,'SIGN')});
test('coingecko error throws for fail-closed handling',async()=>{await assert.rejects(()=>fetchCoinGecko('x',async()=>({ok:false,status:404})))});
import {scoreMedia,MEDIA_WEIGHTS,MEDIA_RISK_WEIGHT} from '../guard.js';
import {readFileSync} from 'node:fs';
const strongMedia={watchlistUsers:263426,sentimentUpPct:25,categories:['Stablecoins','Solana Ecosystem','USD Stablecoin'],marketCapRank:4,trendingRank:null,
 links:{homepage:'https://example.com',chat:'https://discord.example',github:'https://github.com/example',whitepaper:'https://example.com/wp'}};
test('media weights sum to 100 and contribute 20% of risk',()=>{assert.equal(Object.values(MEDIA_WEIGHTS).reduce((a,b)=>a+b,0),100);assert.equal(MEDIA_RISK_WEIGHT,0.2)});
test('strong media footprint scores high',()=>{const m=scoreMedia({media:strongMedia});assert.ok(m.score>=70,m.score);assert.equal(m.unknownFields.length,0)});
test('weak/hype media scores low despite high sentiment',()=>{const m=scoreMedia(PRESETS.risky.demo);assert.ok(m.score<40,m.score)});
test('missing media fields unknown, scored 0, never invented',()=>{const m=scoreMedia({known:true});assert.equal(m.score,0);assert.ok(m.unknownFields.length>=4);
 const s=scoreToken({known:true,liquidityUsd:5e8,volume24h:2e8,marketCap:6e10,priceChange24h:0.1,poolCount:5,ageDays:900});assert.equal(s.media.score,0);assert.equal(s.risk,32);assert.equal(s.decision,'CAUTION')}); // unknown media = caution, not sign
test('media can push borderline token to caution/block',()=>{const base={known:true,liquidityUsd:50000,volume24h:20000,marketCap:5e6,priceChange24h:25,poolCount:2,ageDays:60};
 const weak=scoreToken({...base,media:{}});const strong=scoreToken({...base,media:strongMedia});assert.ok(weak.risk>strong.risk)});
test('trending rank adds media attention points',()=>{const a=scoreMedia({media:{...strongMedia,marketCapRank:null,trendingRank:null}});
 const b=scoreMedia({media:{...strongMedia,marketCapRank:null,trendingRank:0}});assert.ok(b.score>a.score)});
test('risk warning appears before mint input in UI',()=>{const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.ok(html.indexOf('TOKEN RISK WARNING')>-1&&html.indexOf('TOKEN RISK WARNING')<html.indexOf('id="mint"'));
 assert.ok(html.includes('Weighted media analysis'))});
test('coingecko mapping includes media + trending',async()=>{const stub=fullStub([{item:{id:'usd-coin',score:2}}]);
 const t=await fetchCoinGecko(PRESETS.healthy.mint,stub);assert.equal(t.media.watchlistUsers,263426);assert.equal(t.media.trendingRank,2);
 assert.ok(scoreMedia(t).score>=70);assert.equal(scoreToken(t).decision,'SIGN')});
import {buildWarnings,fetchMintAuthorities} from '../guard.js';
test('unknown token warnings: unknown + unverified honeypot/authority',()=>{const w=buildWarnings({known:false});
 assert.ok(w.some(x=>x.code==='unknown-token'&&x.level==='critical'));
 assert.ok(w.some(x=>x.code==='honeypot-unverified'&&x.evidenceStatus==='unverified'))});
test('risky preset: thin liquidity, no website, honeypot indicators not confirmed',()=>{const w=buildWarnings(PRESETS.risky.demo);
 assert.ok(w.some(x=>x.code==='thin-liquidity'));
 assert.ok(w.some(x=>x.code==='no-website'));
 const h=w.find(x=>x.code==='honeypot-indicators');assert.ok(h);assert.match(h.title,/NOT a confirmed honeypot/);assert.equal(h.evidenceStatus,'indicator');
 assert.ok(w.some(x=>x.code==='freeze-authority'&&x.evidenceStatus==='verified'));
 assert.ok(w.some(x=>x.code==='mint-authority'&&x.evidenceStatus==='verified'))});
test('renounced authorities verified info, domain unverified note',()=>{const w=buildWarnings({known:true,liquidityUsd:5e8,volume24h:2e8,poolCount:5,ageDays:900,priceChange24h:0.1,
 media:{links:{homepage:'https://example.com'}},authorities:{verified:true,exists:true,mintAuthority:null,freezeAuthority:null,extensions:[]}});
 assert.ok(w.some(x=>x.code==='mint-authority-none'));assert.ok(w.some(x=>x.code==='freeze-authority-none'));
 assert.ok(w.some(x=>x.code==='domain-unverified'&&x.evidenceStatus==='unverified'));
 assert.ok(!w.some(x=>x.code==='honeypot-indicators'))});
test('suspicious domain + unverified authority labelled',()=>{const w=buildWarnings({known:true,liquidityUsd:5e8,volume24h:2e8,poolCount:5,ageDays:900,
 media:{links:{homepage:'http://xn--exmple-cua.com'}}});
 assert.ok(w.some(x=>x.code==='suspicious-domain'));assert.ok(w.some(x=>x.code==='authority-unverified'))});
test('fetchMintAuthorities parses RPC jsonParsed',async()=>{const stub=async()=>({ok:true,json:async()=>({result:{value:{owner:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
 data:{parsed:{info:{mintAuthority:'Auth111',freezeAuthority:null,decimals:6,extensions:[{extension:'transferFeeConfig'}]}}}}}})});
 const a=await fetchMintAuthorities('mint',stub);assert.equal(a.verified,true);assert.equal(a.mintAuthority,'Auth111');assert.equal(a.freezeAuthority,null);
 assert.deepEqual(a.extensions,['transferFeeConfig'])});
test('fetchMintAuthorities failure is unverified, not safe',async()=>{const a=await fetchMintAuthorities('mint',async()=>{throw new Error('down')});assert.equal(a.verified,false)});
import {fetchHolderConcentration,fetchPoolData,fetchSellSimulation,fetchDomainAge,freshnessOf,signal} from '../guard.js';
test('holder concentration top10 pct',async()=>{const a=await fetchHolderConcentration('m',fullStub());assert.equal(a.verified,true);assert.equal(a.top10Pct,1.5)});
test('pool age/reserve from GeckoTerminal stub',async()=>{const a=await fetchPoolData('m',fullStub());assert.equal(a.verified,true);assert.ok(a.poolAgeDays>365);assert.equal(a.reserveUsd,15000000)});
test('sell simulation route quoted, not executed',async()=>{const a=await fetchSellSimulation('m',6,fullStub());assert.equal(a.routeFound,true)});
test('domain age RDAP',async()=>{const a=await fetchDomainAge('https://www.example.com/x',fullStub());assert.equal(a.verified,true);assert.ok(a.ageDays>9000)});
test('freshness stale/missing',()=>{assert.equal(freshnessOf(new Date().toISOString()),'live');assert.equal(freshnessOf('2020-01-01T00:00:00Z'),'very stale');assert.equal(freshnessOf(null),'stale/missing')});
test('stale critical signal fails closed BLOCK',()=>{const s=scoreToken({known:true,liquidityUsd:5e8,volume24h:2e8,marketCap:6e10,priceChange24h:0.1,poolCount:5,ageDays:900,
 media:{watchlistUsers:263426,sentimentUpPct:25,categories:['Stablecoins','Solana Ecosystem','USD'],marketCapRank:4,links:{homepage:'https://example.com',chat:'x',github:'y',whitepaper:'z'}},
 signals:[signal('market','Market','CoinGecko','2020-01-01T00:00:00Z','medium','agg','x',true)]});
 assert.equal(s.decision,'BLOCK');assert.equal(s.capSol,0);assert.ok(s.warnings.some(w=>w.code==='stale-critical'))});
test('risky preset warnings: holders, young pool, sell sim, liquidity drop, fake media',()=>{const w=buildWarnings(PRESETS.risky.demo);
 for(const code of ['holder-concentration','young-pool','sell-simulation','sudden-liquidity','fake-media'])assert.ok(w.some(x=>x.code===code),code)});
test('signals carry source/timestamp/confidence/coverage',async()=>{const t=await fetchCoinGecko(PRESETS.healthy.mint,fullStub());
 assert.ok(t.signals.length>=7);for(const x of t.signals){assert.ok(x.source&&x.fetchedAt&&x.freshness&&x.confidence&&x.coverage,x.key)}
 assert.equal(scoreToken(t).decision,'SIGN')});

import {scoreEcosystemHeat,fetchEcosystemHeat,HEAT_WEIGHTS,HEAT_RISK_WEIGHT} from '../guard.js';
test('heat weights sum 100, 10% risk weight, hot vs cold',()=>{assert.equal(Object.values(HEAT_WEIGHTS).reduce((a,b)=>a+b,0),100);assert.equal(HEAT_RISK_WEIGHT,0.1);
 const hot=scoreEcosystemHeat(PRESETS.risky.demo.ecosystemHeat);assert.ok(hot.score>=70,hot.score);
 const cold=scoreEcosystemHeat({verified:true,tokenCategories:['Stablecoins'],solanaMemeChange24h:-8,solanaMemeMarketCap:1e9,solanaMemeVolume24h:1e7,memeChange24h:-6,memeMarketCap:1e10,trendingCategories:[],observedAt:new Date().toISOString(),source:'test'});
 assert.ok(cold.score<20,cold.score)});
test('heat unverified labelled, never invented',()=>{const h=scoreEcosystemHeat({verified:false});assert.equal(h.score,null);assert.equal(h.label,'unverified')});
test('heat raises risk but cannot unblock unknown; risky preset heat warning',()=>{assert.equal(scoreToken({known:false}).decision,'BLOCK');
 const w=buildWarnings(PRESETS.risky.demo);assert.ok(w.some(x=>x.code==='ecosystem-heat'&&x.level==='high'));
 const base={known:true,liquidityUsd:5e8,volume24h:2e8,marketCap:6e10,priceChange24h:0.1,poolCount:5,ageDays:900,media:strongMedia};
 assert.ok(scoreToken({...base,ecosystemHeat:PRESETS.risky.demo.ecosystemHeat}).risk>scoreToken(base).risk)});
test('fetchEcosystemHeat parses categories, solana ecosystem null honest',async()=>{const h=await fetchEcosystemHeat(['Solana Ecosystem'],fullStub(),['Meme']);
 assert.equal(h.verified,true);assert.equal(h.solanaEcosystemChange24h,null);assert.ok(h.observedAt);assert.match(h.source,/CoinGecko/)});
test('coingecko fetch includes heat signal with source/time',async()=>{const t=await fetchCoinGecko(PRESETS.healthy.mint,fullStub());
 assert.equal(t.ecosystemHeat.verified,true);const sig=t.signals.find(x=>x.key==='ecosystem-heat');assert.ok(sig&&sig.observedAt&&sig.source);
 assert.equal(scoreToken(t).decision,'SIGN')});
import {assessDataIntegrity} from '../guard.js';
test('integrity: clean data high confidence',()=>{const i=assessDataIntegrity({known:true,marketCap:6e10,volume24h:2e8,media:strongMedia,signals:[signal('market','Market','CoinGecko',new Date().toISOString(),'medium','agg','x',true)]});
 assert.equal(i.confidence,'high');assert.equal(i.mediaScoreCap,100)});
test('integrity: manipulation caps media, hype not safety',()=>{const t={known:true,liquidityUsd:5e8,volume24h:3e8,marketCap:1e8,priceChange24h:5,poolCount:5,ageDays:900,
 media:{watchlistUsers:50,sentimentUpPct:95,categories:['Meme','Solana Meme','x'],marketCapRank:10,trendingRank:0,links:{}}};
 const i=assessDataIntegrity(t);assert.ok(i.manipulationIndicators.length>=2);assert.equal(i.mediaScoreCap,40);assert.equal(i.confidence,'low');
 const s=scoreToken(t);assert.ok(s.media.score<=40);assert.notEqual(s.decision,'SIGN')});
test('integrity: cross-source conflicts downgrade',()=>{const i=assessDataIntegrity({known:true,mint:'M1',priceUsd:1,marketCap:1e6,volume24h:1e5,media:strongMedia,
 pool:{verified:true,volume24h:5e5,reserveUsd:2e6,baseMint:'M1',baseTokenPriceUsd:2},holders:{verified:true,top1Pct:60,top10Pct:50}});
 assert.ok(i.conflicts.length>=3,i.conflicts.join());assert.equal(i.confidence,'low');assert.ok(i.forceCaution)});
test('integrity: stale signals downgrade, provenance shown',()=>{const i=assessDataIntegrity({known:true,marketCap:1e9,volume24h:1e6,media:strongMedia,
 signals:[signal('pool','Pool','GeckoTerminal',null,'low','top pools','unverified',true)]});
 assert.notEqual(i.confidence,'high');assert.equal(i.provenance[0].source,'GeckoTerminal')});
test('integrity warnings in buildWarnings',()=>{const w=buildWarnings(PRESETS.risky.demo);
 assert.ok(w.some(x=>x.code==='data-manipulation'));assert.ok(w.some(x=>x.code==='data-confidence'))});
