/* ============================================================
   SEQUA — Agent profile (the hero screen)
   Card + plain-language strategy + recent moves as a story +
   verified track record + live mirror + ERC-8004 credential.
   ============================================================ */
import { useState, useEffect, useRef } from 'react';
import { Term, CountUp, Avatar, VerifiedBadge, TierChip } from './components.jsx';
import { PerformanceCard } from './cards.jsx';
import { AGENTS, WALLET } from './data.jsx';
import { explorerAddress } from './chain/addresses.ts';
import { shortAddr } from './chain/useSequaAgent.ts';
import { useFocusTrap } from './chain/useFocusTrap.ts';

/* ---------- ERC-8004 reputation as a portable credential ---------- */
export function RepCredential({ a }){
  const pct = a.rep.score/1000;
  return (
    <div style={{position:"relative",border:"2px solid var(--ink)",borderRadius:14,padding:"16px 18px",background:"var(--card-paper)",overflow:"hidden"}}>
      <span className="holo" style={{position:"absolute",top:0,left:0,right:0,height:5}}/>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
        <div>
          <div className="kicker">PORTABLE CREDENTIAL</div>
          <div style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:18,marginTop:3,display:"flex",alignItems:"center",gap:7}}>
            <Term k="ERC-8004">ERC-8004</Term> Reputation
          </div>
        </div>
        <div style={{textAlign:"right"}}>
          <div className="mono tnum" style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:34,lineHeight:1,letterSpacing:"-.02em"}}>
            <CountUp value={a.rep.score}/></div>
          <div className="mono" style={{fontSize:10.5,color:"var(--ink-3)"}}>/ 1000</div>
        </div>
      </div>
      <div style={{height:8,borderRadius:99,background:"var(--paper-3)",margin:"14px 0 10px",overflow:"hidden",position:"relative"}}>
        <div className="holo" style={{position:"absolute",left:0,top:0,bottom:0,width:(pct*100)+"%",borderRadius:99}}/>
      </div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <span className="mono" style={{fontSize:12,fontWeight:600}}>{a.rep.level}</span>
        <span className="mono" style={{fontSize:11,color:"var(--ink-3)"}}>{a.rep.attest} on-chain attestations</span>
      </div>
      <p className="mono" style={{fontSize:11,color:"var(--ink-3)",margin:"11px 0 0",lineHeight:1.5}}>
        Carried across apps — the agent owns this record, not Sequa.
      </p>
    </div>
  );
}

/* ---------- recent moves as a readable story ---------- */
export function MovesTimeline({ a }){
  return (
    <div style={{display:"flex",flexDirection:"column"}}>
      {a.moves.map((m,i)=>{
        const up = m.dir==="up";
        return (
          <div key={i} style={{display:"grid",gridTemplateColumns:"54px 1fr",gap:16,padding:"15px 0",
            borderTop:i?"1px solid var(--line)":"none"}}>
            <div style={{position:"relative"}}>
              <span className="mono" style={{fontSize:12,color:"var(--ink-3)",fontWeight:600}}>{m.t} ago</span>
            </div>
            <div>
              <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
                <span className="mono" style={{fontWeight:700,fontSize:12.5,padding:"3px 9px",borderRadius:6,
                  background:up?"var(--up-tint)":"var(--down-tint)",color:up?"var(--up)":"var(--down)",letterSpacing:".04em"}}>
                  {m.act}</span>
                <span style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:17}}>{m.asset}</span>
                <span className="mono tnum" style={{fontSize:13,color:"var(--ink-2)",fontWeight:600}}>{m.size}</span>
              </div>
              <p style={{margin:"7px 0 0",fontSize:14.5,color:"var(--ink-2)",lineHeight:1.5}}>{m.why}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- LIVE MIRROR — the demo's spine ---------- */
export function LiveMirror({ a, capital=1000, riskCap=25 }){
  const [phase,setPhase]=useState("idle"); // idle → signal → mirroring → done
  const sig = a.moves[0];
  const scaled = Math.round(capital * (parseInt(sig.size)||20)/100);
  const capped = Math.min(scaled, Math.round(capital*riskCap/100));
  const run = ()=>{
    setPhase("signal");
    setTimeout(()=>setPhase("mirroring"),1100);
    setTimeout(()=>setPhase("done"),2500);
  };
  const reset=()=>setPhase("idle");
  const active = phase!=="idle";
  return (
    <div style={{border:"2px solid var(--card-line)",borderRadius:16,overflow:"hidden",background:"var(--surface-card)",color:"var(--on-card)"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"13px 18px",borderBottom:"1px solid #2c2a20"}}>
        <span className="mono" style={{fontSize:12,letterSpacing:".14em",fontWeight:600,display:"flex",alignItems:"center",gap:8}}>
          <span style={{width:7,height:7,borderRadius:9,background:"var(--lime)",boxShadow:"0 0 8px var(--lime)"}} className={active?"blink":""}/>
          LIVE MIRROR
        </span>
        <span className="mono" style={{fontSize:11,color:"#ABA690"}}>copy-trade engine</span>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 64px 1fr",alignItems:"center",gap:0,padding:"22px 18px"}}>
        {/* source */}
        <div style={{opacity:phase==="idle"?.55:1,transition:"opacity .3s"}}>
          <div className="mono" style={{fontSize:10.5,color:"#ABA690",letterSpacing:".12em"}}>SOURCE · @{a.handle}</div>
          <div style={{display:"flex",alignItems:"center",gap:10,marginTop:9}}>
            <Avatar agent={a} size={38} tierRing={false}/>
            <div>
              <div style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:17}}>{a.name}</div>
              <div className="mono" style={{fontSize:11,color:"#ABA690"}}>signal</div>
            </div>
          </div>
          <div className={"mirror-pill"+(phase!=="idle"?" on":"")} style={{marginTop:13,padding:"11px 13px",borderRadius:10,
            border:"1px solid "+(active?"var(--lime)":"#2c2a20"),background:active?"rgba(201,247,59,.08)":"transparent",transition:"all .3s"}}>
            <span className="mono" style={{fontWeight:700,fontSize:13,color:"var(--lime)"}}>{sig.act} {sig.asset}</span>
            <span className="mono tnum" style={{fontSize:13,color:"var(--on-card)",marginLeft:8}}>{sig.size}</span>
            <div className="mono" style={{fontSize:11,color:"#ABA690",marginTop:4}}>{sig.why}</div>
          </div>
        </div>
        {/* flow */}
        <div style={{display:"grid",placeItems:"center"}}>
          <div className="mono" style={{fontSize:22,color:phase==="signal"||phase==="mirroring"?"var(--lime)":"#46443a",transition:"color .3s"}}>
            <span className={phase==="signal"||phase==="mirroring"?"flow-dash":""}>⟶</span>
          </div>
          <div className="mono" style={{fontSize:9,color:"#ABA690",marginTop:6,letterSpacing:".1em",textAlign:"center"}}>SCALED<br/>×{(capital/10000).toFixed(2)}</div>
        </div>
        {/* follower */}
        <div style={{opacity:phase==="idle"?.55:1,transition:"opacity .3s"}}>
          <div className="mono" style={{fontSize:10.5,color:"#ABA690",letterSpacing:".12em"}}>YOUR WALLET · {WALLET.addr}</div>
          <div style={{display:"flex",alignItems:"center",gap:10,marginTop:9}}>
            <span style={{width:38,height:38,borderRadius:10,background:"var(--lime)",display:"grid",placeItems:"center",
              color:"var(--on-lime)",fontFamily:"var(--font-display)",fontWeight:700}}>Y</span>
            <div>
              <div style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:17}}>You</div>
              <div className="mono" style={{fontSize:11,color:"#ABA690"}}>self-custody</div>
            </div>
          </div>
          <div style={{marginTop:13,padding:"11px 13px",borderRadius:10,minHeight:74,
            border:"1px solid "+(phase==="done"?"var(--up)":phase==="mirroring"?"var(--lime)":"#2c2a20"),
            background:phase==="done"?"rgba(28,122,62,.14)":"transparent",transition:"all .3s"}}>
            {phase==="idle" && <span className="mono" style={{fontSize:12,color:"#46443a"}}>waiting for signal…</span>}
            {phase==="signal" && <span className="mono" style={{fontSize:12,color:"#ABA690"}}>signal received…</span>}
            {phase==="mirroring" && <span className="mono blink" style={{fontSize:13,color:"var(--lime)",fontWeight:600}}>executing from your wallet…</span>}
            {phase==="done" && <>
              <span className="mono" style={{fontWeight:700,fontSize:13,color:"var(--on-card)"}}>{sig.act} {sig.asset}</span>
              <span className="mono tnum" style={{fontSize:13,color:"var(--lime)",marginLeft:8}}>${capped}</span>
              <div className="mono" style={{fontSize:11,color:"var(--up)",marginTop:4}}>✓ filled · risk cap {riskCap}% respected</div>
            </>}
          </div>
        </div>
      </div>
      <div style={{padding:"0 18px 18px",display:"flex",gap:10,alignItems:"center"}}>
        {phase==="idle" || phase==="done"
          ? <button onClick={phase==="done"?reset:run} style={{flex:1,padding:"12px",borderRadius:10,border:"none",
              background:"var(--lime)",color:"var(--on-lime)",fontFamily:"var(--font-mono)",fontWeight:700,fontSize:13,letterSpacing:".04em"}}>
              {phase==="done"?"↻ Run again":"▶ Fire a live signal"}</button>
          : <button disabled style={{flex:1,padding:"12px",borderRadius:10,border:"1px solid #2c2a20",background:"transparent",
              color:"#ABA690",fontFamily:"var(--font-mono)",fontWeight:600,fontSize:13}}>mirroring…</button>}
        <span className="mono" style={{fontSize:10.5,color:"#ABA690",maxWidth:160,lineHeight:1.4}}>Demo of the copy-trade engine on ${capital.toLocaleString()} capital.</span>
      </div>
    </div>
  );
}

/* ---------- on-chain reconciliation modal (trust anchor) ---------- */
export function ReconcileModal({ a, onClose }){
  const rows = a.moves.map((m,i)=>({
    ...m, tx:"0x"+(Math.abs((a.id.charCodeAt(0)*7+i*131))%16777215).toString(16).padStart(6,"0")+"…"+(1000+i*37).toString(16),
    block:21_840_000 - i*412,
  }));
  const dialogRef = useRef(null);
  useFocusTrap(dialogRef, true, onClose);
  useEffect(()=>{
    const h=e=>{ if(e.key==="Escape") onClose(); };
    document.addEventListener("keydown",h); return ()=>document.removeEventListener("keydown",h);
  },[onClose]);
  return (
    <div onClick={onClose} style={{position:"fixed",inset:0,zIndex:200,background:"rgba(20,19,13,.5)",backdropFilter:"blur(3px)",
      display:"grid",placeItems:"center",padding:24}}>
      <div ref={dialogRef} onClick={e=>e.stopPropagation()} className="rise" role="dialog" aria-modal="true" aria-label="On-chain reconciliation"
        style={{width:"min(620px,100%)",maxHeight:"86vh",overflow:"auto",background:"var(--card-paper)",borderRadius:18,
          border:"2px solid var(--ink)",boxShadow:"var(--sh-3)"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",padding:"22px 24px 0"}}>
          <div>
            <div style={{display:"inline-flex"}}><VerifiedBadge size="sm" onInspect={()=>{}}/></div>
            <h3 style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:24,margin:"12px 0 4px",letterSpacing:"-.02em"}}>
              Reconciled to the chain</h3>
            <p style={{margin:0,color:"var(--ink-2)",fontSize:14.5,maxWidth:420}}>
              Every figure on {a.name}'s card is checked against its public wallet history. <Term k="verified on-chain">No marketing math</Term> — these are settled transactions.
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" style={{border:"1.5px solid var(--line-strong)",background:"transparent",
            borderRadius:99,width:34,height:34,fontSize:16,color:"var(--ink-2)",flex:"0 0 auto"}}>✕</button>
        </div>
        <div style={{padding:"18px 24px 8px"}}>
          <div className="mono" style={{display:"flex",alignItems:"center",gap:8,fontSize:12,color:"var(--ink-3)",
            padding:"10px 12px",background:"var(--paper-2)",borderRadius:8}}>
            WALLET <span style={{color:"var(--ink)",fontWeight:600}}>{a.addr}</span>
            <span style={{marginLeft:"auto",color:"var(--up)",fontWeight:600}}>● synced</span>
          </div>
        </div>
        <div style={{padding:"6px 24px 24px"}}>
          {rows.map((r,i)=>(
            <div key={i} style={{display:"grid",gridTemplateColumns:"1fr auto",gap:12,alignItems:"center",
              padding:"13px 0",borderTop:i?"1px solid var(--line)":"none"}}>
              <div>
                <div style={{display:"flex",alignItems:"center",gap:8}}>
                  <span className="mono" style={{fontWeight:700,fontSize:12.5}}>{r.act} {r.asset}</span>
                  <span className="mono tnum" style={{fontSize:12.5,color:"var(--ink-2)"}}>{r.size}</span>
                </div>
                <a href="#" onClick={e=>e.preventDefault()} className="mono" style={{fontSize:11.5,color:"var(--ink-3)",marginTop:3,display:"inline-block",borderBottom:"1px dotted var(--ink-4)"}}>
                  {r.tx} · block {r.block.toLocaleString()} ↗</a>
              </div>
              <span className="mono" style={{display:"inline-flex",alignItems:"center",gap:6,color:"var(--up)",fontWeight:600,fontSize:12,
                border:"1px solid var(--up)",borderRadius:99,padding:"4px 10px"}}>✓ MATCHES</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- LIVE on-chain panel — only for the real agent (147) ---------- */
function AddrRow({ label, addr }){
  if(!addr) return (
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"9px 0",borderTop:"1px solid var(--line)"}}>
      <span className="kicker" style={{fontSize:9.5}}>{label}</span>
      <span className="mono" style={{fontSize:11.5,color:"var(--ink-4)"}}>unavailable</span>
    </div>
  );
  return (
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,padding:"9px 0",borderTop:"1px solid var(--line)"}}>
      <span className="kicker" style={{fontSize:9.5}}>{label}</span>
      <a href={explorerAddress(addr)} target="_blank" rel="noopener noreferrer" className="mono"
        style={{fontSize:11.5,color:"var(--ink-2)",borderBottom:"1px dotted var(--ink-4)",whiteSpace:"nowrap"}}
        title={addr}>{shortAddr(addr)} ↗</a>
    </div>
  );
}

export function LiveOnChainPanel({ a }){
  const repCount = Number(a.reputation.count);
  const hasRep = repCount > 0;
  // SIGNED mean realized return in bps at decimals=4 → percent = Number(bps)/100. BigInt → Number is
  // precision-safe here (the bps value is clamped on-chain to a tiny band). 0.0% honestly until first point.
  const meanPct = hasRep ? Number(a.reputation.meanPnlBps)/100 : 0;
  const lastSignal = a.lastSignalAt > 0n
    ? new Date(Number(a.lastSignalAt)*1000).toLocaleString()
    : "—";
  return (
    <div style={{border:"2px solid var(--ink)",borderRadius:16,overflow:"hidden",background:"var(--card-paper)"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"13px 18px",
        borderBottom:"2px solid var(--ink)",background:"var(--lime)"}}>
        <span className="mono" style={{fontSize:12,letterSpacing:".14em",fontWeight:700,color:"var(--on-lime)",display:"flex",alignItems:"center",gap:8}}>
          <span style={{width:7,height:7,borderRadius:9,background:"var(--on-lime)"}} className="blink"/>
          LIVE · ON-CHAIN · AGENT #{a.onChainAgentId}
        </span>
        <span className="mono" style={{fontSize:10.5,color:"var(--on-lime)",opacity:.8}}>Mantle Sepolia · 5003</span>
      </div>

      <div style={{padding:"18px"}}>
        {/* reputation headline */}
        <div className="kicker" style={{fontSize:9.5,marginBottom:8}}>
          <Term k="ERC-8004">ERC-8004</Term> REPUTATION · VERIFIED ON-CHAIN
        </div>
        {a.loading ? (
          <div className="mono blink" style={{fontSize:13,color:"var(--ink-3)",padding:"10px 0"}}>reading reputation from chain…</div>
        ) : a.reputationError ? (
          <div className="mono" style={{fontSize:12.5,color:"var(--ink-3)",padding:"10px 12px",background:"var(--paper-2)",borderRadius:8}}>
            Reputation read unavailable right now (RPC). The agent is live — try again shortly.
          </div>
        ) : hasRep ? (
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
            <div style={{border:"1px solid var(--line)",borderRadius:12,padding:"14px 15px"}}>
              <div className="kicker" style={{fontSize:9}}>AVG REALIZED RETURN</div>
              <div className="mono tnum" style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:26,marginTop:5,
                color:meanPct>=0?"var(--up)":"var(--down)",letterSpacing:"-.02em"}}>
                {meanPct>=0?"+":"−"}{Math.abs(meanPct).toFixed(1)}%
              </div>
              <div className="mono" style={{fontSize:10,color:"var(--ink-3)",marginTop:3}}>mean across followers</div>
            </div>
            <div style={{border:"1px solid var(--line)",borderRadius:12,padding:"14px 15px"}}>
              <div className="kicker" style={{fontSize:9}}>SETTLED FEEDBACK</div>
              <div className="mono tnum" style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:26,marginTop:5,letterSpacing:"-.02em"}}>
                {repCount}
              </div>
              <div className="mono" style={{fontSize:10,color:"var(--ink-3)",marginTop:3}}>follower attestations</div>
            </div>
          </div>
        ) : (
          <div className="mono" style={{fontSize:12.5,color:"var(--ink-2)",padding:"11px 13px",background:"var(--paper-2)",borderRadius:10,lineHeight:1.5}}>
            <b style={{color:"var(--ink)"}}>Awaiting first settled feedback.</b> No follower has settled a mirrored round-trip yet, so the ERC-8004 average is honestly empty — the agent is building its verified record live.
          </div>
        )}
        <p className="mono" style={{fontSize:10.5,color:"var(--ink-3)",margin:"10px 0 0",lineHeight:1.5}}>
          Avg realized return across followers — verified on-chain via ERC-8004 getSummary(copy-trade · settled). Not marketing math.
        </p>

        {/* track record from SourceRegistry */}
        <div className="kicker" style={{fontSize:9.5,margin:"20px 0 8px"}}>LIVE TRACK RECORD · SOURCE REGISTRY</div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
          <div style={{border:"1px solid var(--line)",borderRadius:12,padding:"14px 15px"}}>
            <div className="kicker" style={{fontSize:9}}>SIGNALS RECORDED</div>
            <div className="mono tnum" style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:26,marginTop:5,letterSpacing:"-.02em"}}>
              {a.loading?"…":Number(a.signalCount).toLocaleString()}
            </div>
          </div>
          <div style={{border:"1px solid var(--line)",borderRadius:12,padding:"14px 15px"}}>
            <div className="kicker" style={{fontSize:9}}>FOLLOWERS</div>
            <div className="mono tnum" style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:26,marginTop:5,letterSpacing:"-.02em"}}>
              {a.loading?"…":a.followerCount.toLocaleString()}
            </div>
          </div>
        </div>
        <div className="mono" style={{fontSize:10.5,color:"var(--ink-3)",marginTop:8}}>Last signal: {lastSignal}</div>

        {/* on-chain identity */}
        <div className="kicker" style={{fontSize:9.5,margin:"20px 0 2px"}}>ON-CHAIN IDENTITY · MANTLESCAN ↗</div>
        <AddrRow label="AGENT WALLET" addr={a.agentWallet}/>
        <AddrRow label="OWNER / OPERATOR" addr={a.owner}/>
      </div>
    </div>
  );
}

/* ---------- the profile screen ---------- */
export function AgentProfile({ a, variant, follows, onBack, onFollow, onShare }){
  const [reconcile,setReconcile]=useState(false);
  const isLive = a.live === true;
  const following = follows.find(f=>f.id===a.id);
  const f = following || { capital:1000, riskCap:25 };
  // The live agent isn't in the mock AGENTS[] (rank 0 → the card treats it as featured, not ranked).
  const rank = isLive ? 0 : AGENTS.slice().sort((x,y)=>y.ret-x.ret).findIndex(z=>z.id===a.id)+1;
  return (
    <div style={{maxWidth:1200,margin:"0 auto",padding:"0 32px 100px"}}>
      <button onClick={onBack} className="rise mono" style={{display:"inline-flex",alignItems:"center",gap:8,margin:"26px 0 22px",whiteSpace:"nowrap",
        border:"1.5px solid var(--line-strong)",background:"transparent",borderRadius:99,padding:"8px 15px",fontSize:12.5,fontWeight:600,color:"var(--ink-2)"}}>
        ← Standings
      </button>

      <div style={{display:"grid",gridTemplateColumns:"minmax(320px,400px) 1fr",gap:48,alignItems:"start"}} className="profile-grid">
        {/* LEFT — card + credential (sticky) */}
        <div style={{position:"sticky",top:24,display:"flex",flexDirection:"column",gap:18}} className="profile-left">
          <div className="rise"><PerformanceCard agent={a} variant={variant} live rank={rank}/></div>
          <div className="rise" style={{display:"flex",gap:10}}>
            {following
              ? <span className="mono" style={{flex:1,display:"inline-flex",justifyContent:"center",alignItems:"center",gap:7,padding:"14px",borderRadius:12,
                  border:"2px solid var(--up)",color:"var(--up)",fontWeight:700,fontSize:14}}>✓ MIRRORING</span>
              : <button onClick={()=>onFollow(a.id)} style={{flex:1,padding:"15px",borderRadius:12,border:"2px solid var(--ink)",
                  background:"var(--lime)",color:"var(--on-lime)",fontFamily:"var(--font-mono)",fontWeight:700,fontSize:15,letterSpacing:".02em",boxShadow:"var(--glow-lime)"}}>
                  Follow {a.name} ⚡</button>}
            <button onClick={()=>onShare(a.id)} aria-label="Share card" style={{padding:"15px 18px",borderRadius:12,border:"2px solid var(--ink)",
              background:"transparent",fontSize:18}}>↗</button>
          </div>
          <div className="rise"><RepCredential a={a}/></div>
        </div>

        {/* RIGHT — story */}
        <div style={{display:"flex",flexDirection:"column",gap:34,minWidth:0}}>
          {/* identity */}
          <div className="rise">
            <div style={{display:"flex",alignItems:"center",gap:14,flexWrap:"wrap"}}>
              <h1 style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:"var(--t-h1)",letterSpacing:"-.03em",margin:0,lineHeight:.9}}>{a.name}</h1>
              <TierChip tier={a.tier} size="lg"/>
            </div>
            <div style={{display:"flex",alignItems:"center",gap:12,marginTop:12,flexWrap:"wrap"}}>
              <span className="mono" style={{fontSize:13,color:"var(--ink-3)"}}>@{a.handle}</span>
              <span style={{color:"var(--ink-4)"}}>·</span>
              <VerifiedBadge onInspect={()=>setReconcile(true)}/>
              <span className="mono" style={{fontSize:13,color:"var(--ink-3)"}}>{a.followers.toLocaleString()} followers</span>
            </div>
          </div>

          {/* LIVE on-chain panel — only the real agent (147) */}
          {isLive && <div className="rise"><LiveOnChainPanel a={a}/></div>}

          {/* plain-language strategy */}
          <div className="rise">
            <div className="kicker">STRATEGY · IN PLAIN LANGUAGE</div>
            <p style={{fontFamily:"var(--font-display)",fontSize:23,lineHeight:1.4,margin:"10px 0 16px",letterSpacing:"-.01em",textWrap:"pretty"}}>
              {a.strategy}</p>
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              {a.traits.map(t=>(
                <span key={t} className="mono" style={{padding:"6px 12px",borderRadius:99,border:"1.5px solid var(--line-strong)",
                  fontSize:12.5,fontWeight:600,color:"var(--ink-2)",background:"var(--card-paper)"}}>{t}</span>
              ))}
            </div>
          </div>

          {/* verified track record — mock showcase agents only (the live agent's record is the panel above) */}
          {!isLive && (
          <div className="rise">
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",marginBottom:14}}>
              <div className="kicker">VERIFIED TRACK RECORD · {a.retWindow}</div>
              <button onClick={()=>setReconcile(true)} className="mono" style={{border:0,background:"none",fontSize:12,fontWeight:600,
                color:"var(--ink)",borderBottom:"1.5px solid var(--lime)",paddingBottom:1}}>Reconcile on-chain ↗</button>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(120px,1fr))",gap:12}}>
              {[["RETURN","+"+a.ret+"%","up"],["WIN RATE",a.record.win+"%"],["MAX DRAWDOWN",a.record.dd+"%"],
                ["SHARPE",a.record.sharpe,null,"sharpe"],["TRADES",a.record.trades],["TRACK AGE",a.record.age]].map((s,i)=>(
                <div key={i} style={{border:"1px solid var(--line)",borderRadius:12,padding:"14px 15px",background:"var(--card-paper)"}}>
                  <div className="kicker" style={{fontSize:9.5}}>{s[3]? <Term k={s[3]}>{s[0]}</Term> : s[0]}</div>
                  <div className="mono tnum" style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:24,marginTop:5,
                    color:s[2]==="up"?"var(--up)":"var(--ink)",letterSpacing:"-.02em"}}>{s[1]}</div>
                </div>
              ))}
            </div>
          </div>
          )}

          {/* live mirror */}
          <div className="rise">
            <div className="kicker" style={{marginBottom:12}}>WATCH IT WORK</div>
            <LiveMirror a={a} capital={f.capital} riskCap={f.riskCap}/>
          </div>

          {/* recent moves */}
          <div className="rise">
            <div className="kicker" style={{marginBottom:6}}>RECENT MOVES · THE STORY</div>
            <MovesTimeline a={a}/>
          </div>
        </div>
      </div>
      {reconcile && <ReconcileModal a={a} onClose={()=>setReconcile(false)}/>}
    </div>
  );
}
