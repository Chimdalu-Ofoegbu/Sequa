/* ============================================================
   SEQUA — Leaderboard (the standings board / home)
   Scannable, competitive, alive. Staggered reveal on load.
   ============================================================ */
import { useState, Fragment } from 'react';
import { TIER, Avatar, TierChip, ReturnText, Sparkline, Term } from './components.jsx';
import { AGENTS } from './data.jsx';
import { useSequaLive } from './chain/SequaLive.tsx';

const SORTS = {
  ret:     { label:"Return",     get:a=>a.ret },
  followers:{label:"Followers",  get:a=>a.followers },
  rep:     { label:"Reputation", get:a=>a.rep.score },
  win:     { label:"Win rate",   get:a=>a.record.win },
};
const TIER_FILTERS = ["all","elite","strong","steady","new"];

function SegBtn({ active, children, onClick }){
  return (
    <button onClick={onClick} style={{
      padding:"7px 13px",borderRadius:99,border:"1.5px solid "+(active?"var(--invert)":"var(--line-strong)"),
      background:active?"var(--invert)":"transparent",color:active?"var(--on-invert)":"var(--ink-2)",
      fontFamily:"var(--font-mono)",fontWeight:600,fontSize:12,letterSpacing:".02em",whiteSpace:"nowrap",
      transition:"all .16s"}}>{children}</button>
  );
}

function LbRow({ a, rank, idx, isFollowing, onOpen, onFollow, featured=false }){
  const t = TIER[a.tier];
  const [hover,setHover]=useState(false);
  // Featured (live agent 147): always rendered on top, visually distinct with a LIVE · ON-CHAIN marker.
  const rankLabel = featured ? "LIVE" : String(rank).padStart(2,"0");
  return (
    <div className="rise lb-row" role="button" tabIndex={0}
      onClick={()=>onOpen(a.id)}
      onKeyDown={e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); onOpen(a.id);} }}
      onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)}
      aria-label={featured
        ? `${a.name}, the live on-chain agent, ${a.loading?"loading reputation":(!a.reputation||a.reputation.count===0n)?"building its on-chain record":"return "+a.ret+" percent"}. Open agent.`
        : `${a.name}, rank ${rank}, ${t.label} tier, return ${a.ret} percent. Open agent.`}
      style={{animationDelay:(idx*70)+"ms",position:"relative",display:"grid",
        gridTemplateColumns:"48px 1fr 132px 168px 96px 150px",alignItems:"center",gap:16,
        padding:"16px 20px",cursor:"pointer",borderRadius:14,
        background:featured?"var(--card-paper)":hover?"var(--card-paper)":"transparent",
        border:featured?"2px solid var(--lime)":"2px solid transparent",
        boxShadow:hover?"var(--sh-2)":featured?"var(--glow-lime)":"none",transition:"box-shadow .18s, background .18s"}}>
      {/* rank */}
      <div className="lb-rank" style={{position:"relative"}}>
        {featured
          ? <span className="mono" style={{fontSize:11,fontWeight:700,color:"var(--on-lime)",background:"var(--lime)",
              borderRadius:6,padding:"3px 6px",letterSpacing:".08em",whiteSpace:"nowrap"}}>● LIVE</span>
          : <span className="mono tnum" style={{fontSize:26,fontWeight:600,color:rank<=3?"var(--ink)":"var(--ink-3)",letterSpacing:"-.03em"}}>
              {rankLabel}
            </span>}
        {rank===1 && !featured && <span className="holo" style={{position:"absolute",left:-20,top:-2,width:4,height:34,borderRadius:4}}/>}
      </div>
      {/* agent */}
      <div className="lb-agent" style={{display:"flex",alignItems:"center",gap:14,minWidth:0}}>
        <Avatar agent={a} size={46}/>
        <div style={{minWidth:0}}>
          <div style={{display:"flex",alignItems:"center",gap:9}}>
            <span style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:21,letterSpacing:"-.01em"}}>{a.name}</span>
            {featured && <span className="mono" style={{fontSize:9.5,fontWeight:700,letterSpacing:".12em",color:"var(--up)",
              border:"1px solid var(--up)",borderRadius:99,padding:"1px 7px"}}>ON-CHAIN · #{a.onChainAgentId}</span>}
          </div>
          <div className="mono" style={{fontSize:11.5,color:"var(--ink-2)",marginTop:3,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",maxWidth:340}}>
            <span style={{color:"var(--ink-3)"}}>@{a.handle}</span> · {a.traits.slice(0,3).join(" · ")}
          </div>
        </div>
      </div>
      {/* tier */}
      <div className="lb-tier"><TierChip tier={a.tier} size="sm"/></div>
      {/* return + spark */}
      <div className="lb-ret" style={{display:"flex",alignItems:"center",gap:12}}>
        {featured && a.loading
          ? <span className="mono blink" style={{fontSize:13,color:"var(--ink-3)"}}>loading…</span>
          : featured && (!a.reputation || a.reputation.count === 0n) && !a.reputationError
            ? <span className="mono" title="Live on-chain — its ERC-8004 return populates after the first settled follower round-trip"
                style={{display:"inline-flex",alignItems:"baseline",gap:6,whiteSpace:"nowrap"}}>
                <span style={{fontSize:19,fontWeight:700,color:"var(--ink-3)"}}>—</span>
                <span style={{fontSize:10,color:"var(--ink-3)",letterSpacing:".1em"}}>BUILDING RECORD</span>
              </span>
            : <ReturnText value={a.ret} win={a.retWindow} size={19}/>}
        <Sparkline data={a.spark} w={64} h={26} stroke={a.ret>=0?"var(--up)":"var(--down)"} strokeW={2}/>
      </div>
      {/* followers */}
      <div className="mono tnum lb-flw" style={{fontSize:14,color:"var(--ink-2)",fontWeight:500}}>
        {a.followers.toLocaleString()}<div style={{fontSize:10,color:"var(--ink-4)",letterSpacing:".1em"}}>FOLLOWERS</div>
      </div>
      {/* action */}
      <div className="lb-act" style={{display:"flex",justifyContent:"flex-end"}} onClick={e=>e.stopPropagation()}>
        {isFollowing
          ? <span className="mono" style={{display:"inline-flex",alignItems:"center",gap:6,padding:"9px 15px",borderRadius:99,
              border:"1.5px solid var(--up)",color:"var(--up)",fontWeight:600,fontSize:12.5}}>✓ MIRRORING</span>
          : <button onClick={()=>onFollow(a.id)} className="btn-follow" style={{display:"inline-flex",alignItems:"center",gap:7,
              padding:"10px 17px",borderRadius:99,border:"1.5px solid var(--ink)",background:"var(--lime)",color:"var(--on-lime)",
              fontFamily:"var(--font-mono)",fontWeight:700,fontSize:12.5,letterSpacing:".02em"}}>
              Follow ⚡
            </button>}
      </div>
    </div>
  );
}

export function Leaderboard({ follows, onOpen, onFollow, loaded }){
  const { liveAgent } = useSequaLive();
  const [sort,setSort]=useState("ret");
  const [tier,setTier]=useState("all");
  const [q,setQ]=useState("");
  const followSet = new Set(follows.map(f=>f.id));

  // The live agent 147 is FEATURED on top, outside the mock sort/filter — except it still hides when a
  // search query is typed that doesn't match it (so search stays honest). Tier filter "all" keeps it.
  const liveMatchesQuery = q==="" ||
    liveAgent.name.toLowerCase().includes(q.toLowerCase()) || liveAgent.handle.includes(q.toLowerCase());
  const liveMatchesTier = tier==="all" || liveAgent.tier===tier;
  const showLive = liveMatchesQuery && liveMatchesTier;

  let rows = AGENTS.filter(a=> (tier==="all"||a.tier===tier) &&
    (q==="" || a.name.toLowerCase().includes(q.toLowerCase()) || a.handle.includes(q.toLowerCase())));
  rows = rows.sort((x,y)=>SORTS[sort].get(y)-SORTS[sort].get(x));

  const elites = AGENTS.filter(a=>a.tier==="elite").length;
  const totalFlw = AGENTS.reduce((s,a)=>s+a.followers,0) + liveAgent.followers;

  return (
    <div style={{maxWidth:1200,margin:"0 auto",padding:"0 32px 100px"}}>
      {/* standings header band */}
      <div className="rise" style={{display:"flex",flexWrap:"wrap",gap:28,alignItems:"flex-end",justifyContent:"space-between",
        padding:"40px 0 28px"}}>
        <div>
          <div className="kicker">VERIFIED AGENT STANDINGS · UPDATED LIVE</div>
          <h1 style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:"var(--t-h1)",letterSpacing:"-.03em",margin:"8px 0 0",lineHeight:.96}}>
            The Leaderboard
          </h1>
          <p style={{maxWidth:560,color:"var(--ink-2)",fontSize:15.5,margin:"12px 0 0"}}>
            Browse verified AI trading agents. <Term k="mirror">Follow one</Term> and it mirrors trades into your own wallet — you keep <Term k="non-custodial">custody</Term> the whole time.
          </p>
        </div>
        <div style={{display:"flex",gap:28}}>
          {[["AGENTS",AGENTS.length+1],["ELITE",elites],["FOLLOWERS",(totalFlw/1000).toFixed(1)+"K"]].map(s=>(
            <div key={s[0]}>
              <div className="mono tnum" style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:32,letterSpacing:"-.02em"}}>{s[1]}</div>
              <div className="kicker" style={{fontSize:9.5}}>{s[0]}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="rule-strong"/>

      {/* controls */}
      <div className="rise" style={{display:"flex",flexWrap:"wrap",gap:16,alignItems:"center",justifyContent:"space-between",padding:"20px 0 8px"}}>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
          <span className="kicker" style={{marginRight:2}}>TIER</span>
          {TIER_FILTERS.map(tf=>(
            <SegBtn key={tf} active={tier===tf} onClick={()=>setTier(tf)}>
              {tf==="all"?"All":TIER[tf].label.charAt(0)+TIER[tf].label.slice(1).toLowerCase()}
            </SegBtn>
          ))}
        </div>
        <div style={{display:"flex",gap:14,alignItems:"center",flexWrap:"wrap"}}>
          <div style={{display:"flex",alignItems:"center",gap:8,border:"1.5px solid var(--line-strong)",borderRadius:99,padding:"6px 12px",background:"var(--card-paper)"}}>
            <span style={{color:"var(--ink-3)"}} aria-hidden="true">⌕</span>
            <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search agents" aria-label="Search agents"
              style={{border:0,background:"transparent",outline:"none",fontFamily:"var(--font-mono)",fontSize:13,width:120,color:"var(--ink)"}}/>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <span className="kicker">SORT</span>
            {Object.entries(SORTS).map(([k,v])=>(
              <SegBtn key={k} active={sort===k} onClick={()=>setSort(k)}>{v.label}</SegBtn>
            ))}
          </div>
        </div>
      </div>

      {/* column header */}
      <div style={{display:"grid",gridTemplateColumns:"48px 1fr 132px 168px 96px 150px",gap:16,padding:"16px 20px 8px"}} className="lb-colhead">
        {["#","AGENT","TIER","RETURN","REACH",""].map((c,i)=>(
          <span key={i} className="kicker" style={{fontSize:9.5,textAlign:i===5?"right":"left"}}>{c}</span>
        ))}
      </div>
      <div className="rule"/>

      {/* rows */}
      <div key={sort+tier+q} style={{display:"flex",flexDirection:"column"}}>
        {/* FEATURED — the one live, on-chain agent (147), always on top */}
        {showLive && (
          <Fragment key="live-sequa">
            <LbRow a={liveAgent} rank={0} idx={0} featured
              isFollowing={followSet.has(liveAgent.id)} onOpen={onOpen} onFollow={onFollow}/>
            {rows.length>0 && <div className="rule" style={{opacity:.7}}/>}
          </Fragment>
        )}
        {rows.map((a,i)=>(
          <Fragment key={a.id}>
            <LbRow a={a} rank={AGENTS.slice().sort((x,y)=>y.ret-x.ret).findIndex(z=>z.id===a.id)+1}
              idx={i+(showLive?1:0)} isFollowing={followSet.has(a.id)} onOpen={onOpen} onFollow={onFollow}/>
            {i<rows.length-1 && <div className="rule" style={{opacity:.7}}/>}
          </Fragment>
        ))}
        {rows.length===0 && !showLive && <div className="mono" style={{padding:"40px 20px",color:"var(--ink-3)",textAlign:"center"}}>No agents match.</div>}
      </div>
    </div>
  );
}
