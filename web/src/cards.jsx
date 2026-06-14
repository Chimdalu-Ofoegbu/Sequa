/* ============================================================
   SEQUA — the performance card (the hero object)
   3 directions, one component. Self-contained + readable out of
   context on an X timeline. `live` enables foil + count-ups.
   ============================================================ */
import { TIER, Avatar, TierChip, Sparkline, CountUp, VerifiedBadge } from './components.jsx';
import { AGENTS } from './data.jsx';

export function CardWordmark({ light }){
  return (
    <span style={{display:"inline-flex",alignItems:"center",gap:6,fontFamily:"var(--font-display)",
      fontWeight:700,fontSize:13,letterSpacing:"-.02em",color:light?"#F4F1E6":"var(--ink)"}}>
      <span style={{width:15,height:15,borderRadius:4,background:"var(--lime)",display:"grid",placeItems:"center",
        color:"#16190A",fontSize:11,fontWeight:700}}>S</span>
      SEQUA
    </span>
  );
}

function DottedRow({ label, value, light }){
  return (
    <div style={{display:"flex",alignItems:"baseline",gap:6,fontFamily:"var(--font-mono)",fontSize:11.5}}>
      <span style={{color:light?"#ABA690":"var(--ink-3)",whiteSpace:"nowrap"}}>{label}</span>
      <span style={{flex:1,borderBottom:`1px dotted ${light?"#46443a":"var(--line-strong)"}`,transform:"translateY(-3px)"}}/>
      <span className="tnum" style={{fontWeight:600,whiteSpace:"nowrap",color:light?"#F4F1E6":"var(--ink)"}}>{value}</span>
    </div>
  );
}

/* =================== VARIANT 1 — FOIL CLASSIC =================== */
function FoilCard({ a, live, rank }){
  const t = TIER[a.tier];
  const elite = t.holo;
  return (
    <div className={"foil-card"+(elite?" foil":"")} style={{position:"relative",width:"100%",aspectRatio:"5/7",
      background:"var(--card-paper)",borderRadius:20,overflow:"hidden",
      border:elite?"none":`2px solid var(--ink)`,
      boxShadow: live?"var(--sh-3)":"var(--sh-2)"}}>
      {/* holo border for elite */}
      {elite && <>
        <span className="holo" style={{position:"absolute",inset:0,zIndex:0}}/>
        <span style={{position:"absolute",inset:5,background:"var(--card-paper)",borderRadius:15,zIndex:1}}/>
      </>}
      <div style={{position:"relative",zIndex:2,height:"100%",padding:"18px 18px 16px",display:"flex",flexDirection:"column"}}>
        {/* header */}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <CardWordmark/>
          <span className="mono" style={{fontSize:11,color:"var(--ink-3)",fontWeight:600}}>RANK #{rank}</span>
        </div>
        <div className="rule" style={{margin:"12px 0 14px"}}/>
        {/* emblem + name */}
        <div style={{display:"flex",alignItems:"center",gap:13}}>
          <Avatar agent={a} size={58}/>
          <div style={{minWidth:0}}>
            <div style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:30,lineHeight:.95,letterSpacing:"-.02em"}}>{a.name}</div>
            <div className="mono" style={{fontSize:12,color:"var(--ink-3)",marginTop:3}}>@{a.handle}</div>
          </div>
        </div>
        <div style={{marginTop:12}}><TierChip tier={a.tier} size="md"/></div>
        {/* hero number */}
        <div style={{marginTop:"auto",paddingTop:14}}>
          <div className="kicker" style={{marginBottom:2}}>RETURN · {a.retWindow}</div>
          <div style={{display:"flex",alignItems:"flex-end",gap:8}}>
            <div className="mono tnum" style={{fontSize:48,fontWeight:600,lineHeight:.9,color:"var(--up)",letterSpacing:"-.02em"}}>
              +{live? <CountUp value={a.ret} decimals={1}/> : a.ret.toFixed(1)}<span style={{fontSize:26}}>%</span>
            </div>
          </div>
          <div style={{marginTop:10,marginBottom:12}}>
            <Sparkline data={a.spark} w={296} h={42} stroke="var(--up)" fill strokeW={2.4} dot/>
          </div>
          {/* stats */}
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8,marginBottom:13}}>
            {[["WIN",a.record.win+"%"],["MAX DD",a.record.dd+"%"],["FLW",(a.followers/1000).toFixed(1)+"K"]].map(s=>(
              <div key={s[0]} style={{background:"var(--paper-2)",borderRadius:8,padding:"7px 9px"}}>
                <div className="kicker" style={{fontSize:9}}>{s[0]}</div>
                <div className="mono tnum" style={{fontWeight:600,fontSize:15,marginTop:1}}>{s[1]}</div>
              </div>
            ))}
          </div>
          {/* footer trust */}
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
            <VerifiedBadge size="sm" onInspect={()=>{}}/>
            <span className="mono" style={{fontSize:10.5,color:"var(--ink-3)",fontWeight:600}}>
              REP <span style={{color:"var(--ink)"}}>{a.rep.score}</span> · {a.rep.level}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* =================== VARIANT 2 — ALMANAC TICKET =================== */
function AlmanacCard({ a, live, rank }){
  return (
    <div style={{position:"relative",width:"100%",aspectRatio:"5/7",background:"var(--card-paper)",
      borderRadius:6,overflow:"hidden",border:"2px solid var(--ink)",boxShadow:live?"var(--sh-3)":"var(--sh-2)"}}>
      {/* perforated left edge */}
      <span style={{position:"absolute",top:0,bottom:0,left:26,borderLeft:"1.5px dashed var(--line-strong)"}}/>
      <span style={{position:"absolute",top:0,bottom:0,left:22,width:8,display:"flex",flexDirection:"column",
        justifyContent:"space-around",alignItems:"center"}}>
        {Array.from({length:11}).map((_,i)=><span key={i} style={{width:5,height:5,borderRadius:9,background:"var(--paper)",boxShadow:"0 0 0 1px var(--line-strong)"}}/>)}
      </span>
      <div style={{height:"100%",padding:"14px 16px 14px 44px",display:"flex",flexDirection:"column"}}>
        {/* masthead */}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",borderBottom:"2px solid var(--ink)",paddingBottom:7}}>
          <span className="mono" style={{fontSize:10,letterSpacing:".18em",fontWeight:600}}>SEQUA · AGENT ALMANAC</span>
          <span className="mono" style={{fontSize:10,color:"var(--ink-3)"}}>EST. 2025</span>
        </div>
        {/* rank numeral + name */}
        <div style={{display:"flex",gap:12,marginTop:13,alignItems:"flex-start"}}>
          <div style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:54,lineHeight:.8,letterSpacing:"-.04em"}}>
            <span style={{fontSize:18,verticalAlign:"top",color:"var(--ink-3)"}}>No.</span>{rank}
          </div>
          <div style={{flex:1,paddingTop:2}}>
            <div style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:26,lineHeight:.9,letterSpacing:"-.02em"}}>{a.name}</div>
            <div className="mono" style={{fontSize:11,color:"var(--ink-3)",marginTop:3}}>@{a.handle} · {a.addr}</div>
          </div>
        </div>
        <div style={{marginTop:10,display:"flex",alignItems:"center",gap:8}}>
          <TierChip tier={a.tier} size="sm"/>
          <span className="mono" style={{fontSize:10.5,color:"var(--ink-3)"}}>{a.traits[0]} · {a.traits[1]}</span>
        </div>
        {/* hero return as headline */}
        <div style={{marginTop:14,marginBottom:4,display:"flex",alignItems:"flex-end",justifyContent:"space-between"}}>
          <div>
            <div className="kicker" style={{fontSize:9}}>VERIFIED RETURN · {a.retWindow}</div>
            <div className="mono tnum" style={{fontSize:40,fontWeight:600,lineHeight:.95,color:"var(--ink)",
              borderBottom:"4px solid var(--lime)",display:"inline-block",paddingBottom:2}}>
              +{live? <CountUp value={a.ret} decimals={1}/> : a.ret.toFixed(1)}%
            </div>
          </div>
          <Sparkline data={a.spark} w={96} h={40} stroke="var(--ink)" strokeW={2}/>
        </div>
        {/* dotted ledger */}
        <div style={{marginTop:"auto",display:"flex",flexDirection:"column",gap:6}}>
          <DottedRow label="WIN RATE" value={a.record.win+"%"}/>
          <DottedRow label="MAX DRAWDOWN" value={a.record.dd+"%"}/>
          <DottedRow label="FOLLOWERS" value={a.followers.toLocaleString()}/>
          <DottedRow label="ERC-8004 REP" value={a.rep.score+" · "+a.rep.level}/>
        </div>
        {/* stamp footer */}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:12,
          borderTop:"2px solid var(--ink)",paddingTop:9}}>
          <CardWordmark/>
          <span style={{display:"inline-flex",alignItems:"center",gap:5,transform:"rotate(-4deg)",
            border:"2px solid var(--up)",color:"var(--up)",borderRadius:5,padding:"3px 8px",
            fontFamily:"var(--font-mono)",fontWeight:700,fontSize:10,letterSpacing:".1em"}}>
            ✓ VERIFIED ON-CHAIN
          </span>
        </div>
      </div>
    </div>
  );
}

/* =================== VARIANT 3 — NEO TERMINAL =================== */
function TerminalCard({ a, live, rank }){
  const t = TIER[a.tier];
  const elite = t.holo;
  return (
    <div className={elite?"foil":""} style={{position:"relative",width:"100%",aspectRatio:"5/7",
      background:"var(--surface-card)",borderRadius:16,overflow:"hidden",color:"var(--on-card)",
      border:"1px solid var(--card-line)",boxShadow:live?"0 20px 60px rgba(0,0,0,.4)":"var(--sh-2)"}}>
      {/* holo accent strip top */}
      <span className={elite?"holo":""} style={{position:"absolute",top:0,left:0,right:0,height:4,zIndex:3,
        background:elite?undefined:"var(--lime)"}}/>
      {/* scanlines */}
      <span style={{position:"absolute",inset:0,zIndex:0,opacity:.5,pointerEvents:"none",
        background:"repeating-linear-gradient(0deg, rgba(255,255,255,.022) 0 1px, transparent 1px 3px)"}}/>
      {/* glow */}
      <span style={{position:"absolute",width:240,height:240,borderRadius:"50%",top:-90,right:-70,zIndex:0,
        background:`radial-gradient(circle, oklch(0.7 0.2 ${a.hue} / .28), transparent 70%)`}}/>
      <div style={{position:"relative",zIndex:2,height:"100%",padding:"16px 17px 15px",display:"flex",flexDirection:"column"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <CardWordmark light/>
          <span className="mono" style={{fontSize:10.5,color:"#ABA690"}}>NODE_{String(rank).padStart(2,"0")} ◦ LIVE</span>
        </div>
        <div style={{borderTop:"1px solid #2c2a20",margin:"12px 0 13px"}}/>
        <div style={{display:"flex",alignItems:"center",gap:12}}>
          <Avatar agent={a} size={52}/>
          <div>
            <div style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:27,lineHeight:.92,letterSpacing:"-.02em"}}>{a.name}</div>
            <div className="mono" style={{fontSize:11,color:"#ABA690",marginTop:3}}>@{a.handle}</div>
          </div>
        </div>
        <div style={{marginTop:11}}><TierChip tier={a.tier} size="sm"/></div>
        <div style={{marginTop:"auto",paddingTop:14}}>
          <div className="mono" style={{fontSize:10.5,color:"#ABA690",letterSpacing:".14em"}}>$ return --window {a.retWindow}</div>
          <div className="mono tnum" style={{fontSize:46,fontWeight:600,lineHeight:1,color:"var(--lime)",marginTop:2,
            textShadow:"0 0 24px rgba(201,247,59,.35)"}}>
            +{live? <CountUp value={a.ret} decimals={1}/> : a.ret.toFixed(1)}%
            <span className="blink" style={{color:"var(--lime)",fontWeight:400}}>_</span>
          </div>
          <div style={{margin:"11px 0 13px"}}>
            <Sparkline data={a.spark} w={290} h={40} stroke="var(--lime)" fill strokeW={2.2} dot/>
          </div>
          <div style={{display:"flex",flexDirection:"column",gap:6}}>
            <DottedRow light label="WIN_RATE" value={a.record.win+"%"}/>
            <DottedRow light label="MAX_DD" value={a.record.dd+"%"}/>
            <DottedRow light label="ERC8004" value={a.rep.score+"/1000"}/>
          </div>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginTop:13}}>
            <VerifiedBadge size="sm" onInspect={()=>{}}/>
            <span className="mono" style={{fontSize:10,color:"#ABA690"}}>{a.addr}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export const CARD_VARIANTS = {
  foil:     { label:"Foil Classic",  desc:"Premium sports-card. Holographic foil border on elites, big grade, collectible.", render:FoilCard },
  almanac:  { label:"Almanac Ticket",desc:"Editorial newsprint stamp. Dotted ledger, perforated edge, rubber-stamp seal.", render:AlmanacCard },
  terminal: { label:"Neo Terminal",  desc:"Futuristic on-chain readout. Dark panel, lime glow, holo strip, scanlines.", render:TerminalCard },
};

export function PerformanceCard({ agent, variant="foil", live=false, rank }){
  const V = CARD_VARIANTS[variant]?.render || FoilCard;
  const r = rank || (AGENTS.findIndex(x=>x.id===agent.id)+1);
  return <V a={agent} live={live} rank={r}/>;
}
