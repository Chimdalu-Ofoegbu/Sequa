/* ============================================================
   SEQUA — Card Studio. Compare the 3 card directions and choose
   the one wired through the whole product (profile + share).
   ============================================================ */
import { useState } from 'react';
import { Avatar } from './components.jsx';
import { PerformanceCard, CARD_VARIANTS } from './cards.jsx';
import { AGENTS, AGENT_BY_ID } from './data.jsx';

export function CardStudio({ variant, setVariant }){
  const [agentId,setAgentId]=useState("atlas");
  const a = AGENT_BY_ID[agentId];
  const variants = Object.keys(CARD_VARIANTS);
  return (
    <div style={{maxWidth:1200,margin:"0 auto",padding:"0 32px 100px"}}>
      <div className="rise" style={{padding:"32px 0 16px"}}>
        <div className="kicker">DESIGN · THE HERO OBJECT</div>
        <h1 style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:"var(--t-h1)",letterSpacing:"-.03em",margin:"6px 0 0",lineHeight:.96}}>Card Studio</h1>
        <p style={{maxWidth:560,color:"var(--ink-2)",fontSize:15.5,margin:"10px 0 0"}}>
          The card is what gets screenshot and posted. Pick the direction — it's applied everywhere a card appears.</p>
      </div>

      {/* preview agent picker */}
      <div className="rise" style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center",margin:"8px 0 24px"}}>
        <span className="kicker" style={{marginRight:4}}>PREVIEW AGENT</span>
        {AGENTS.slice(0,6).map(ag=>(
          <button key={ag.id} onClick={()=>setAgentId(ag.id)} className="mono" style={{display:"inline-flex",alignItems:"center",gap:7,
            padding:"6px 12px 6px 7px",borderRadius:99,border:"1.5px solid "+(agentId===ag.id?"var(--invert)":"var(--line-strong)"),
            background:agentId===ag.id?"var(--invert)":"transparent",color:agentId===ag.id?"var(--on-invert)":"var(--ink-2)",fontWeight:600,fontSize:12.5}}>
            <Avatar agent={ag} size={22} tierRing={false}/>{ag.name}</button>
        ))}
      </div>

      <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:36,alignItems:"start"}} className="studio-grid">
        {variants.map((v,i)=>{
          const active = variant===v;
          return (
            <div key={v} className="rise" style={{animationDelay:(i*90)+"ms"}}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:13}}>
                <span style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:18}}>{CARD_VARIANTS[v].label}</span>
                {active
                  ? <span className="mono" style={{fontSize:10.5,fontWeight:700,letterSpacing:".1em",color:"var(--on-lime)",background:"var(--lime)",padding:"4px 10px",borderRadius:99}}>● ACTIVE</span>
                  : <span className="mono" style={{fontSize:11,color:"var(--ink-3)"}}>0{i+1}</span>}
              </div>
              <button onClick={()=>setVariant(v)} aria-pressed={active} aria-label={`Use ${CARD_VARIANTS[v].label}`}
                style={{display:"block",width:"100%",padding:active?6:0,borderRadius:active?22:18,border:"none",cursor:"pointer",
                  background:active?"var(--invert)":"transparent",transition:"padding .2s, background .2s"}}>
                <PerformanceCard agent={a} variant={v} live/>
              </button>
              <p style={{fontSize:13.5,color:"var(--ink-2)",margin:"14px 0 14px",lineHeight:1.5}}>{CARD_VARIANTS[v].desc}</p>
              <button onClick={()=>setVariant(v)} disabled={active} style={{width:"100%",padding:"12px",borderRadius:10,
                border:"1.5px solid var(--ink)",background:active?"transparent":"var(--lime)",color:active?"var(--ink-3)":"var(--on-lime)",
                fontFamily:"var(--font-mono)",fontWeight:700,fontSize:13,cursor:active?"default":"pointer"}}>
                {active?"In use everywhere":"Use this direction"}</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
