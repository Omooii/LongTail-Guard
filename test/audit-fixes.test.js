import test from 'node:test'; import assert from 'node:assert';
import { scoreToken, signReceipt, verifyReceipt, receiptPayload, canonicalJson, fetchMintAuthorities, withTimeout, PRESETS } from '../guard.js';
import { handleGuard, clientIp } from '../api/guard.js';
import { handleCoinGeckoProxy, _resetStateForTests, _stateSizesForTests } from '../api/coingecko.js';
import { readFileSync } from 'node:fs';

const healthy = { known:true, liquidityUsd:5e8, volume24h:2e8, marketCap:6e10, priceChange24h:0.1, poolCount:5, ageDays:900,
  media:{watchlistUsers:263426,sentimentUpPct:25,categories:['Stablecoins','Solana Ecosystem','USD'],marketCapRank:4,
  links:{homepage:'https://example.com',chat:'x',github:'y',whitepaper:'z'}},
  authorities:{verified:true,exists:true,mintAuthority:null,freezeAuthority:null,extensions:[]},
  holders:{verified:true,top1Pct:5,top10Pct:20}, sellSim:{verified:true,routeFound:true,priceImpactPct:0},
  domain:{verified:true,domain:'example.com',ageDays:9000} };

test('critical: no sell route forces BLOCK despite deep liquidity',()=>{
  const s=scoreToken({...healthy,sellSim:{verified:true,routeFound:false}});
  assert.equal(s.decision,'BLOCK'); assert.equal(s.capSol,0); assert.ok(s.criticalSignals.length);});
test('critical: permanentDelegate and high transfer fee force BLOCK',()=>{
  assert.equal(scoreToken({...healthy,authorities:{...healthy.authorities,extensions:['permanentDelegate']}}).decision,'BLOCK');
  assert.equal(scoreToken({...healthy,authorities:{...healthy.authorities,extensions:['transferFeeConfig'],transferFeePct:90}}).decision,'BLOCK');});
test('critical: freeze/mint authority, holder concentration, young domain at least CAUTION',()=>{
  assert.notEqual(scoreToken({...healthy,authorities:{...healthy.authorities,freezeAuthority:'F'}}).decision,'SIGN');
  assert.notEqual(scoreToken({...healthy,authorities:{...healthy.authorities,mintAuthority:'M'}}).decision,'SIGN');
  assert.notEqual(scoreToken({...healthy,holders:{verified:true,top1Pct:40,top10Pct:70}}).decision,'SIGN');
  assert.notEqual(scoreToken({...healthy,domain:{verified:true,domain:'new.example',ageDays:5}}).decision,'SIGN');});
test('weights consistent 70/20/10 with heat, renormalised without',()=>{
  const withHeat=scoreToken({...healthy,ecosystemHeat:PRESETS.risky.demo.ecosystemHeat});
  assert.ok(Math.abs(withHeat.weights.market+withHeat.weights.media+withHeat.weights.heat-1)<1e-9);
  assert.equal(withHeat.weights.market,0.7);
  const noHeat=scoreToken(healthy);
  assert.ok(Math.abs(noHeat.weights.market+noHeat.weights.media-1)<1e-9); assert.equal(noHeat.weights.heat,0);});
test('receipt expiry + canonical json + trust note',async()=>{
  const r=await signReceipt(receiptPayload({mint:PRESETS.healthy.mint,symbol:'USDC',decision:'SIGN',risk:5,capSol:2,source:'test'}));
  assert.ok(r.payload.expiresAt); assert.match(r.payload.trust,/NOT issuer identity/);
  assert.ok(await verifyReceipt(r));
  assert.ok(!(await verifyReceipt(r,Date.now()+16*60*1000)));
  assert.equal(canonicalJson({b:1,a:{d:4,c:3}}),'{"a":{"c":3,"d":4},"b":1}');});
test('transfer fee bps parsed from Token-2022 extension state',async()=>{
  const stub=async()=>({ok:true,json:async()=>({result:{value:{owner:'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
    data:{parsed:{info:{mintAuthority:null,freezeAuthority:null,decimals:6,
    extensions:[{extension:'transferFeeConfig',state:{newerTransferFee:{transferFeeBasisPoints:9000},olderTransferFee:{transferFeeBasisPoints:100}}}]}}}}}})});
  const a=await fetchMintAuthorities('mint',stub); assert.equal(a.transferFeePct,90);});
test('fetch timeout signal attached',()=>{ const o=withTimeout({headers:{}}); assert.ok(o.signal); });
test('proxy cache eviction prunes expired entries',async()=>{
  _resetStateForTests();
  const stub=async(url)=>({ok:true,json:async()=>url.includes('/coins/solana/')?{id:'usd-coin'}:url.includes('trending')?{coins:[],categories:[]}:[]});
  await handleCoinGeckoProxy({mint:PRESETS.healthy.mint,apiKey:'k',fetchFn:stub,clientId:'x',now:1000});
  assert.ok(_stateSizesForTests().cache>=1);
  await handleCoinGeckoProxy({mint:PRESETS.sol.mint,apiKey:'k',fetchFn:stub,clientId:'y',now:1000+10*60*1000});
  assert.equal(_stateSizesForTests().cache,1);});
test('clientIp prefers Vercel header over spoofable x-forwarded-for',()=>{
  assert.equal(clientIp({headers:{'x-vercel-forwarded-for':'1.2.3.4','x-forwarded-for':'9.9.9.9'}}),'1.2.3.4');});
test('agent endpoint: invalid mint BLOCK, unknown fail-closed JSON',async()=>{
  const bad=await handleGuard({mint:'nope'}); assert.equal(bad.status,400); assert.equal(bad.body.decision,'BLOCK');
  const unk=await handleGuard({mint:PRESETS.unknown.mint,fetchFn:async()=>({ok:false,status:404,json:async()=>({})})});
  assert.equal(unk.status,200); assert.equal(unk.body.decision,'BLOCK'); assert.equal(unk.body.capSol,0);});
test('UI: ?mint=, copy/export receipt, multi-source status',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.ok(html.includes("get('mint')")); assert.ok(html.includes('copyReceipt'));
  assert.ok(html.includes('exportReceipt')); assert.ok(html.includes('5 sources'));});
