// Tail Gate visual state: a pure mapping from the real guard result
// (decision + warnings from guard.js) to the gate scene in index.html.
// No risk logic lives here — the gate only shows what scoreToken decided.

export const GATE_CHECKPOINTS=[
  {id:'authority',label:'Authority',codes:['mint-authority','freeze-authority','mint-authority-none','freeze-authority-none','authority-unverified','token2022-extension','transfer-fee','mint-not-found']},
  {id:'holders',label:'Holders',codes:['holder-concentration','holder-unverified']},
  {id:'liquidity',label:'Liquidity',codes:['thin-liquidity','sudden-liquidity']},
  {id:'exit',label:'Exit route',codes:['sell-simulation','sell-unverified','honeypot-indicators','honeypot-none','honeypot-unverified']},
  {id:'age',label:'Pool / domain age',codes:['young-pool','pool-age','pool-unverified','young-domain','domain-age','domain-age-unverified','no-website','suspicious-domain','website-not-https','domain-unverified']},
  {id:'media',label:'Media / data',codes:['fake-media','data-manipulation','data-conflict','data-confidence','ecosystem-heat','ecosystem-heat-unverified','unknown-token','stale-critical']},
];

const RANK={info:0,medium:1,high:2,critical:3};

// Worst warning level per checkpoint: clear < caution < blocked.
// A checkpoint with no matching warning is 'unknown', never assumed clear.
export function checkpointStates(warnings=[]){
  return GATE_CHECKPOINTS.map(cp=>{
    const hits=(warnings||[]).filter(w=>cp.codes.includes(w.code));
    if(!hits.length)return{id:cp.id,label:cp.label,status:'unknown',detail:'not checked'};
    const worst=hits.reduce((a,w)=>(RANK[w.level]??1)>(RANK[a.level]??1)?w:a);
    const status=worst.level==='info'?'clear':worst.level==='medium'?'caution':'blocked';
    return{id:cp.id,label:cp.label,status,detail:worst.title};
  });
}

// decision -> gate scene. SIGN opens fully, CAUTION half-opens with the
// small cap, BLOCK stays shut at cap 0. Anything unexpected fails closed.
export function gateState(score={}){
  const decision=['SIGN','CAUTION','BLOCK'].includes(score.decision)?score.decision:'BLOCK';
  const capSol=decision==='BLOCK'?0:(score.capSol??0);
  return{
    decision,
    door:decision==='SIGN'?'open':decision==='CAUTION'?'half':'shut',
    orb:decision==='SIGN'?'through':decision==='CAUTION'?'slow':'stopped',
    capSol,
    risk:score.risk??null,
    checkpoints:checkpointStates(score.warnings),
    caption:decision==='SIGN'
      ?`Gate open — risk ${score.risk}/100, cap ${capSol} SOL. Demo receipt below.`
      :decision==='CAUTION'
        ?`Gate half-open — risk ${score.risk}/100, small cap only: ${capSol} SOL.`
        :`Gate shut — blocked before signing. Cap 0 SOL, no receipt signed.`,
  };
}
