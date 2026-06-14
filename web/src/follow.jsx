/* ============================================================
   SEQUA — one-tap mirror flow (where Interaction & Flow is won)
   One primary action → set capital + risk cap → transparent
   non-custodial authorization → a confirmation that feels like a win.

   For the LIVE agent (#147, id "sequa") the authorize step signs REAL
   txs from the connected wallet — idempotent approve×4 (D-63) then
   mirror(147, capital, executor) on FollowRegistry — replicating the
   canonical setupFollowers.ts runbook. Mock showcase agents are NOT
   on-chain, so they get a clearly-labeled demo path (no pretend mirror).
   ============================================================ */
import { useState, useEffect, useRef, useCallback } from 'react';
import { useAccount, useChainId, useConnect, useSwitchChain } from 'wagmi';
import { injected } from 'wagmi/connectors';
import { Avatar, ReturnText, TierChip, Term } from './components.jsx';
import { useFollowMirror } from './chain/useFollowMirror.ts';
import { CHAIN_ID, explorerTx } from './chain/addresses.ts';
import { SEQUA_AGENT_KEY } from './chain/agentId.ts';
import { useFocusTrap } from './chain/useFocusTrap.ts';

function PromiseLine({ icon, children }){
  return (
    <div style={{display:"flex",gap:11,alignItems:"flex-start",padding:"11px 0"}}>
      <span aria-hidden="true" style={{width:26,height:26,flex:"0 0 26px",borderRadius:8,background:"var(--lime)",color:"var(--on-lime)",
        display:"grid",placeItems:"center",fontSize:13,fontWeight:700,marginTop:1}}>{icon}</span>
      <span style={{fontSize:14.5,color:"var(--ink-2)",lineHeight:1.5}}>{children}</span>
    </div>
  );
}

const CAPITAL_PRESETS = [250,500,1000,2500];

export function FollowFlow({ a, onClose, onConfirm }){
  const [step,setStep]=useState(1);       // 1 capital · 2 authorize · 3 success
  const [capital,setCapital]=useState(1000);
  const [riskCap,setRiskCap]=useState(25);
  const [authd,setAuthd]=useState(false);
  const [signing,setSigning]=useState(false);
  const [mirrorHash,setMirrorHash]=useState(null);
  const [demoMode,setDemoMode]=useState(false);

  const isLive = a.live === true || a.id === SEQUA_AGENT_KEY;

  // ---- wallet wiring (only meaningful for the live agent) ----
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { connect } = useConnect();
  const { switchChain } = useSwitchChain();
  const { progress, follow, reset } = useFollowMirror(address);

  // ---- modal a11y: focus trap + restore + labelled dialog ----
  const dialogRef = useRef(null);
  const titleId = useRef(`follow-title-${a.id}`).current;
  useFocusTrap(dialogRef, true, step!==3 ? onClose : null);

  useEffect(()=>{
    const h=e=>{ if(e.key==="Escape"&&step!==3) onClose(); };
    document.addEventListener("keydown",h); return ()=>document.removeEventListener("keydown",h);
  },[onClose,step]);

  const maxPos = Math.round(capital*riskCap/100);

  // ---- the real (or demo) authorize ----
  const authorize = useCallback(async ()=>{
    // Mock showcase agents are not on-chain — run a clearly-labeled demo, never a real tx.
    if (!isLive) {
      setDemoMode(true);
      setSigning(true);
      setTimeout(()=>{ setSigning(false); setStep(3); onConfirm({ id:a.id, capital, riskCap, demo:true }); },1200);
      return;
    }

    // Live agent (#147): guard connection/chain, then sign the real approve×4 + mirror sequence.
    if (!isConnected){
      connect({ connector: injected({ shimDisconnect:true }) });
      return; // user re-clicks Authorize once connected
    }
    if (chainId !== CHAIN_ID){
      switchChain({ chainId: CHAIN_ID });
      return; // user re-clicks Authorize once on Mantle Sepolia
    }

    setSigning(true);
    await follow(capital);
    setSigning(false);
    // `follow` updates progress.phase to 'success' (→ effect below advances to step 3 + commits app
    // state) or 'error' (surfaced inline on step 2). The mirror hash is captured from progress there.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[isLive,isConnected,chainId,capital,riskCap,a.id,connect,switchChain,follow,onConfirm]);

  // ---- react to live progress: on success advance to step 3 + commit app state ----
  useEffect(()=>{
    if (!isLive) return;
    if (progress.phase === 'success'){
      setMirrorHash(progress.mirrorHash ?? null);
      setStep(3);
      onConfirm({ id:a.id, capital, riskCap, mirrorHash: progress.mirrorHash ?? null });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[progress.phase]);

  // wallet button label for the authorize CTA when not yet ready to sign
  const needsConnect = isLive && !isConnected;
  const needsSwitch  = isLive && isConnected && chainId !== CHAIN_ID;

  const liveErr = isLive ? progress.error : null;
  const liveBusy = isLive && (signing || ['connecting','checking','approving','mirroring'].includes(progress.phase));
  const busy = liveBusy || (!isLive && signing);

  // The aria-live message: progress for live, a simple demo line for mock.
  const liveStatus = isLive
    ? (progress.phase==='error' ? `Error: ${progress.error}` : progress.message || (needsConnect ? 'Connect your wallet to authorize.' : needsSwitch ? 'Switch to Mantle Sepolia to authorize.' : ''))
    : (signing ? 'Running the showcase demo…' : '');

  function ctaLabel(){
    if (!isLive) return signing ? <span className="blink">Running demo…</span> : "Run showcase demo →";
    if (needsConnect) return "Connect wallet to authorize";
    if (needsSwitch) return "Switch to Mantle Sepolia";
    if (liveBusy) return <span className="blink">{progress.message || "Authorizing from your wallet…"}</span>;
    if (progress.phase==='error') return "Try again ⚡";
    return "Authorize mirror ⚡";
  }

  return (
    <div onClick={step!==3?onClose:undefined} style={{position:"fixed",inset:0,zIndex:300,background:"rgba(20,19,13,.55)",
      backdropFilter:"blur(4px)",display:"grid",placeItems:"center",padding:24}}>
      <div ref={dialogRef} onClick={e=>e.stopPropagation()} className="rise" role="dialog" aria-modal="true" aria-labelledby={titleId}
        style={{width:"min(540px,100%)",background:"var(--card-paper)",borderRadius:20,border:"2px solid var(--ink)",
          boxShadow:"var(--sh-3)",overflow:"hidden",position:"relative"}}>

        {/* live region announces tx progress / errors to assistive tech */}
        <span role="status" aria-live="polite" style={{position:"absolute",width:1,height:1,padding:0,margin:-1,
          overflow:"hidden",clip:"rect(0 0 0 0)",whiteSpace:"nowrap",border:0}}>{liveStatus}</span>

        {/* progress + close */}
        {step!==3 && (
          <div style={{display:"flex",alignItems:"center",gap:14,padding:"18px 22px 0"}}>
            <div style={{display:"flex",gap:6,flex:1}} aria-hidden="true">
              {[1,2].map(s=>(
                <span key={s} style={{flex:1,height:4,borderRadius:9,background:step>=s?"var(--ink)":"var(--line-strong)",transition:"background .3s"}}/>
              ))}
            </div>
            <span className="mono" style={{fontSize:11,color:"var(--ink-3)"}}>STEP {step}/2</span>
            <button onClick={onClose} aria-label="Close dialog" style={{border:"1.5px solid var(--line-strong)",background:"transparent",
              borderRadius:99,width:30,height:30,fontSize:14,color:"var(--ink-2)"}}>✕</button>
          </div>
        )}

        {/* header agent */}
        {step!==3 && (
          <div style={{display:"flex",alignItems:"center",gap:13,padding:"18px 22px 6px"}}>
            <Avatar agent={a} size={50}/>
            <div>
              <div className="kicker">MIRROR</div>
              <div id={titleId} style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:24,letterSpacing:"-.02em",lineHeight:1}}>{a.name}</div>
            </div>
            <div style={{marginLeft:"auto",textAlign:"right"}}>
              <ReturnText value={a.ret} win={a.retWindow} size={18}/>
              <div style={{marginTop:5}}><TierChip tier={a.tier} size="sm"/></div>
            </div>
          </div>
        )}

        {/* STEP 1 — capital + risk */}
        {step===1 && (
          <div style={{padding:"14px 22px 22px"}}>
            <div className="rule" style={{margin:"4px 0 18px"}}/>
            {!isLive && (
              <div className="mono" style={{fontSize:11.5,color:"var(--ink-2)",margin:"0 0 14px",padding:"10px 12px",
                background:"var(--paper-2)",borderRadius:10,border:"1px solid var(--line)"}}>
                ⓘ Showcase agent — not on-chain. This is a visual demo of the flow. To mirror real trades, follow the live <b>#147</b> agent at the top of the leaderboard.
              </div>
            )}
            <label className="kicker" htmlFor="sq-capital">COMMIT CAPITAL</label>
            <div style={{display:"flex",gap:8,margin:"10px 0 6px",flexWrap:"wrap"}}>
              {CAPITAL_PRESETS.map(p=>(
                <button key={p} onClick={()=>setCapital(p)} aria-pressed={capital===p} className="mono" style={{flex:"1 1 0",padding:"13px 0",borderRadius:10,
                  border:"1.5px solid "+(capital===p?"var(--invert)":"var(--line-strong)"),
                  background:capital===p?"var(--invert)":"transparent",color:capital===p?"var(--on-invert)":"var(--ink-2)",
                  fontWeight:700,fontSize:15,letterSpacing:".02em",transition:"all .15s"}}>${p.toLocaleString()}</button>
              ))}
            </div>
            <input id="sq-capital" type="range" min="100" max="5000" step="50" value={capital} onChange={e=>setCapital(+e.target.value)}
              aria-label="Capital you'll mirror with, in US dollars" className="sq-range" style={{width:"100%",margin:"8px 0 4px"}}/>
            <div className="mono" style={{display:"flex",justifyContent:"space-between",fontSize:11,color:"var(--ink-3)"}}>
              <span>$100</span><span>capital you'll mirror with</span><span>$5,000</span>
            </div>

            <label className="kicker" htmlFor="sq-riskcap" style={{display:"block",marginTop:22}}>
              <Term k="risk cap">RISK CAP</Term> — MAX PER POSITION
            </label>
            <div style={{display:"flex",alignItems:"center",gap:16,marginTop:10}}>
              <input id="sq-riskcap" type="range" min="5" max="50" step="5" value={riskCap} onChange={e=>setRiskCap(+e.target.value)}
                aria-label="Risk cap — maximum percent of capital per position" className="sq-range" style={{flex:1}}/>
              <span className="mono tnum" aria-hidden="true" style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:26,minWidth:64,textAlign:"right"}}>{riskCap}%</span>
            </div>
            <div className="mono" style={{fontSize:12,color:"var(--ink-2)",marginTop:10,padding:"11px 13px",background:"var(--paper-2)",borderRadius:10}}>
              No single mirrored trade will risk more than <b style={{color:"var(--ink)"}}>${maxPos.toLocaleString()}</b> of your capital.
            </div>
            <button onClick={()=>setStep(2)} style={{width:"100%",marginTop:18,padding:"15px",borderRadius:12,border:"2px solid var(--ink)",
              background:"var(--lime)",color:"var(--on-lime)",fontFamily:"var(--font-mono)",fontWeight:700,fontSize:15,letterSpacing:".02em"}}>
              Continue →</button>
          </div>
        )}

        {/* STEP 2 — non-custodial authorization */}
        {step===2 && (
          <div style={{padding:"14px 22px 22px"}}>
            <div className="rule" style={{margin:"4px 0 16px"}}/>
            <h3 style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:22,margin:"0 0 4px",letterSpacing:"-.02em"}}>You stay in control</h3>
            <p style={{margin:"0 0 8px",color:"var(--ink-2)",fontSize:14.5,lineHeight:1.5}}>
              Read this once. It's the whole deal — no fine print.</p>
            <div style={{border:"1px solid var(--line)",borderRadius:12,padding:"6px 16px",background:"var(--card-paper)"}}>
              <PromiseLine icon="🔑">Sequa is <Term k="non-custodial">non-custodial</Term>. Trades fire from <b>your</b> wallet — we never hold your funds.</PromiseLine>
              <div className="rule"/>
              <PromiseLine icon="↻">Every {a.name} trade is mirrored, scaled to your <b>${capital.toLocaleString()}</b>, capped at <b>{riskCap}%</b> per position.</PromiseLine>
              <div className="rule"/>
              <PromiseLine icon="⊘">Revoke anytime in one tap. Authorization ends instantly and nothing mirrors again.</PromiseLine>
            </div>

            {isLive && (
              <div className="mono" style={{fontSize:11.5,color:"var(--ink-2)",marginTop:14,padding:"10px 12px",background:"var(--paper-2)",borderRadius:10,border:"1px solid var(--line)"}}>
                You'll sign up to 5 wallet transactions: approve USDC + 3 base tokens (so SELLs can settle), then the on-chain mirror. Already-approved tokens are skipped.
              </div>
            )}

            <label style={{display:"flex",gap:11,alignItems:"flex-start",marginTop:16,cursor:"pointer"}}>
              <input type="checkbox" checked={authd} onChange={e=>setAuthd(e.target.checked)} style={{width:20,height:20,marginTop:1,accentColor:"var(--ink)"}}/>
              <span style={{fontSize:13.5,color:"var(--ink-2)",lineHeight:1.45}}>
                I authorize Sequa to mirror {a.name}'s trades from my wallet, within the cap above.</span>
            </label>

            {liveErr && (
              <div role="alert" className="mono" style={{marginTop:14,padding:"11px 13px",borderRadius:10,fontSize:12.5,lineHeight:1.45,
                background:"var(--down-tint)",color:"var(--down)",border:"1px solid var(--down)"}}>
                {liveErr}
              </div>
            )}

            <div style={{display:"flex",gap:10,marginTop:18}}>
              <button onClick={()=>{ setStep(1); if(isLive) reset(); }} className="mono" style={{padding:"15px 18px",borderRadius:12,border:"1.5px solid var(--line-strong)",
                background:"transparent",fontWeight:600,fontSize:14,color:"var(--ink-2)"}}>← Back</button>
              <button onClick={authorize} disabled={!authd||busy} style={{flex:1,padding:"15px",borderRadius:12,
                border:"2px solid var(--ink)",cursor:(authd&&!busy)?"pointer":"not-allowed",
                background:authd?"var(--lime)":"var(--paper-3)",color:authd?"var(--on-lime)":"var(--ink-4)",
                fontFamily:"var(--font-mono)",fontWeight:700,fontSize:15,letterSpacing:".02em",
                boxShadow:authd&&!busy?"var(--glow-lime)":"none",transition:"all .2s"}}>
                {ctaLabel()}</button>
            </div>
          </div>
        )}

        {/* STEP 3 — the confirmation moment */}
        {step===3 && <FollowSuccess a={a} capital={capital} riskCap={riskCap} onClose={onClose}
          mirrorHash={mirrorHash} demo={demoMode} alreadyFollowing={isLive && progress.alreadyFollowing}/>}
      </div>
    </div>
  );
}

export function FollowSuccess({ a, capital, riskCap, onClose, mirrorHash, demo, alreadyFollowing }){
  return (
    <div style={{position:"relative",padding:"44px 28px 30px",textAlign:"center",overflow:"hidden"}}>
      {/* holo burst */}
      <span aria-hidden="true" className="holo" style={{position:"absolute",top:-80,left:"50%",transform:"translateX(-50%)",width:300,height:300,
        borderRadius:"50%",filter:"blur(36px)",opacity:.5,zIndex:0}}/>
      {/* confetti shards */}
      {Array.from({length:16}).map((_,i)=>(
        <span aria-hidden="true" key={i} className="confetti" style={{left:(8+i*5.6)+"%",animationDelay:(i*40)+"ms",
          background:["var(--lime)","#FF9CE8","#9BB8FF","#8CF0E6"][i%4]}}/>
      ))}
      <div style={{position:"relative",zIndex:2}}>
        <div style={{margin:"0 auto",width:96,height:96,animation:"pop .55s cubic-bezier(.2,.8,.2,1) both"}}>
          <div style={{position:"relative",width:96,height:96}}>
            <Avatar agent={a} size={96}/>
            <span aria-hidden="true" style={{position:"absolute",right:-6,bottom:-6,width:38,height:38,borderRadius:99,background:"var(--up)",
              color:"#F4F1E6",display:"grid",placeItems:"center",fontSize:20,border:"3px solid var(--card-paper)"}}>✓</span>
          </div>
        </div>
        <div className="kicker rise" style={{marginTop:20,animationDelay:".15s"}}>{alreadyFollowing?"ALREADY MIRRORING":"NOW MIRRORING"}</div>
        <h2 className="rise" style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:34,letterSpacing:"-.03em",margin:"6px 0 0",animationDelay:".2s"}}>
          You're following {a.name}</h2>
        <p className="rise" style={{color:"var(--ink-2)",fontSize:15,margin:"12px auto 0",maxWidth:380,lineHeight:1.5,animationDelay:".28s"}}>
          {a.name}'s trades now mirror into your wallet, scaled to <b style={{color:"var(--ink)"}}>${capital.toLocaleString()}</b> and capped at <b style={{color:"var(--ink)"}}>{riskCap}%</b> per position. You hold the keys.</p>

        {demo && (
          <div className="mono rise" style={{marginTop:14,fontSize:11.5,color:"var(--ink-3)",animationDelay:".32s"}}>
            Showcase demo — no on-chain transaction was sent.
          </div>
        )}
        {mirrorHash && (
          <a className="rise mono" href={explorerTx(mirrorHash)} target="_blank" rel="noopener noreferrer"
            style={{display:"inline-flex",alignItems:"center",gap:7,marginTop:16,padding:"9px 14px",borderRadius:10,
              border:"1.5px solid var(--up)",color:"var(--up)",fontWeight:600,fontSize:12.5,textDecoration:"none",animationDelay:".34s"}}>
            ✓ View mirror tx on Mantlescan ↗
          </a>
        )}

        <div className="rise" style={{display:"flex",gap:10,justifyContent:"center",marginTop:24,animationDelay:".36s"}}>
          <button onClick={onClose} style={{padding:"14px 24px",borderRadius:12,border:"2px solid var(--ink)",background:"var(--lime)",
            color:"var(--on-lime)",fontFamily:"var(--font-mono)",fontWeight:700,fontSize:14}}>Done</button>
        </div>
      </div>
    </div>
  );
}
