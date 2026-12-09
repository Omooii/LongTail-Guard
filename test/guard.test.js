import test from 'node:test';import assert from 'node:assert';
import {validMint,scoreToken,receiptPayload,signReceipt,verifyReceipt,PRESETS,fetchCoinGecko} from '../guard.js';
test('mint validation',()=>{assert.ok(validMint(PRESETS.healthy.mint));assert.ok(!validMint('not a mint!!'));assert.ok(!validMint(''))});
test('healthy token signs with cap',()=>{const s=scoreToken({known:true,liquidityUsd:5e8,volume24h:2e8,marketCap:6e10,priceChange24h:0.1,poolCount:5,ageDays:900,media:{watchlistUsers:263426,sentimentUpPct:25,categories:['Stablecoins','Solana Ecosystem','USD Stablecoin'],marketCapRank:4,links:{homepage:'https://example.com',chat:'https://discord.example',github:'https://github.com/example',whitepaper:'https://example.com/wp'}}});assert.equal(s.decision,'SIGN');assert.ok(s.capSol>0)});
test('thin pool blocked, cap zero',()=>{const s=scoreToken(PRESETS.risky.demo);assert.equal(s.decision,'BLOCK');assert.equal(s.capSol,0)});
test('unknown token fail-closed block',()=>{assert.equal(scoreToken({known:false}).decision,'BLOCK');assert.equal(scoreToken(null).risk,100)});
test('extreme move raises risk',()=>{const a=scoreToken({known:true,liquidityUsd:2e6,volume24h:2e5,marketCap:1e8,priceChange24h:2,poolCount:3,ageDays:300});
const b=scoreToken({known:true,liquidityUsd:2e6,volume24h:2e5,marketCap:1e8,priceChange24h:-80,poolCount:3,ageDays:300});assert.ok(b.risk>a.risk)});
test('signed receipt verifies, tamper fails',async()=>{const r=await signReceipt(receiptPayload({mint:PRESETS.healthy.mint,symbol:'USDC',decision:'SIGN',risk:5,capSol:2,source:'test'}));
assert.ok(await verifyReceipt(r));const t=structuredClone(r);t.payload.capSol=999;assert.ok(!(await verifyReceipt(t)))});
test('coingecko mapping with stub fetch',async()=>{const stub=async(url)=>url.includes('trending')?{ok:true,json:async()=>({coins:[]})}:{ok:true,json:async()=>({id:'usd-coin',symbol:'usdc',name:'USDC',categories:['Stablecoins','Solana Ecosystem','USD Stablecoin'],watchlist_portfolio_users:263426,sentiment_votes_up_percentage:25,market_cap_rank:4,links:{homepage:['https://example.com'],chat_url:['https://discord.example'],repos_url:{github:['https://github.com/example']},whitepaper:'https://example.com/wp'},market_data:{current_price:{usd:1},market_cap:{usd:6e10},total_volume:{usd:2e8},price_change_percentage_24h:0.01}})};
const t=await fetchCoinGecko(PRESETS.healthy.mint,stub);assert.equal(t.symbol,'USDC');assert.ok(t.liquidityIsProxy);assert.equal(scoreToken(t).decision,'SIGN')});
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
test('coingecko mapping includes media + trending',async()=>{const stub=async(url)=>url.includes('trending')
 ?{ok:true,json:async()=>({coins:[{item:{id:'usd-coin',score:2}}]})}
 :{ok:true,json:async()=>({id:'usd-coin',symbol:'usdc',name:'USDC',categories:['Stablecoins','Solana Ecosystem','USD Stablecoin'],
   watchlist_portfolio_users:263426,sentiment_votes_up_percentage:25,market_cap_rank:4,
   links:{homepage:['https://example.com'],chat_url:['https://discord.example'],repos_url:{github:['https://github.com/example']},whitepaper:'https://example.com/wp'},
   market_data:{current_price:{usd:1},market_cap:{usd:6e10},total_volume:{usd:2e8},price_change_percentage_24h:0.01}})};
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
