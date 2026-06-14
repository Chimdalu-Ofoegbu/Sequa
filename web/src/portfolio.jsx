/* ============================================================
   SEQUA — Your follows (portfolio). Calm, legible, honest.
   ============================================================ */
import { Avatar, TierChip, ReturnText, Sparkline, Term } from './components.jsx';
import { AGENT_BY_ID, WALLET } from './data.jsx';

export function Portfolio({ follows, onOpen, onUnfollow, onBrowse, onShare }){
  const totalCap = follows.reduce((s,f)=>s+f.capital,0);
  const totalPnl = follows.reduce((s,f)=>s+f.pnl,0);
  const totalPct = totalCap? (totalPnl/totalCap*100):0;

  return (
    <div style={{maxWidth:1080,margin:"0 auto",padding:"0 32px 100px"}}>
      <div className="rise" style={{padding:"34px 0 22px",display:"flex",flexWrap:"wrap",gap:24,justifyContent:"space-between",alignItems:"flex-end"}}>
        <div>
          <div className="kicker">PORTFOLIO · MIRRORED INTO YOUR WALLET</div>
          <h1 style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:"var(--t-h1)",letterSpacing:"-.03em",margin:"6px 0 0",lineHeight:.96}}>Your follows</h1>
          <div className="mono" style={{display:"inline-flex",alignItems:"center",gap:8,marginTop:12,fontSize:12.5,color:"var(--ink-2)",
            border:"1.5px solid var(--line-strong)",borderRadius:99,padding:"7px 13px",background:"var(--card-paper)"}}>
            🔑 {WALLET.addr} · <Term k="non-custodial">{WALLET.custody}</Term>
          </div>
        </div>
        {/* aggregate */}
        <div style={{display:"flex",gap:30}}>
          <div>
            <div className="kicker" style={{fontSize:9.5}}>CAPITAL MIRRORING</div>
            <div className="mono tnum" style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:30,letterSpacing:"-.02em"}}>${totalCap.toLocaleString()}</div>
          </div>
          <div>
            <div className="kicker" style={{fontSize:9.5}}>TOTAL CONTRIBUTION</div>
            <div style={{marginTop:2}}><ReturnText value={totalPct} size={30}/></div>
            <div className="mono tnum" style={{fontSize:12,color:totalPnl>=0?"var(--up)":"var(--down)",fontWeight:600}}>
              {totalPnl>=0?"+":"−"}${Math.abs(totalPnl).toFixed(2)}</div>
          </div>
        </div>
      </div>
      <div className="rule-strong"/>

      {follows.length===0 ? (
        <div className="rise" style={{textAlign:"center",padding:"80px 20px"}}>
          <div style={{fontSize:46,opacity:.3}}>⚂</div>
          <h3 style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:26,margin:"14px 0 6px"}}>No follows yet</h3>
          <p style={{color:"var(--ink-2)",fontSize:15,maxWidth:380,margin:"0 auto 20px"}}>Find a verified agent on the leaderboard and mirror it in one tap. You'll see its live contribution here.</p>
          <button onClick={onBrowse} style={{padding:"14px 22px",borderRadius:12,border:"2px solid var(--ink)",background:"var(--lime)",
            color:"var(--on-lime)",fontFamily:"var(--font-mono)",fontWeight:700,fontSize:14}}>Browse the leaderboard →</button>
        </div>
      ) : (
        <div style={{display:"flex",flexDirection:"column",gap:16,marginTop:22}}>
          {follows.map((f,i)=>{
            const a = AGENT_BY_ID[f.id];
            return (
              <div key={f.id} className="rise pf-row" style={{animationDelay:(i*80)+"ms",border:"2px solid var(--ink)",borderRadius:16,
                background:"var(--card-paper)",padding:"18px 22px",display:"grid",
                gridTemplateColumns:"1fr 130px 130px 150px 120px",gap:20,alignItems:"center"}}>
                {/* agent */}
                <div role="button" tabIndex={0} onClick={()=>onOpen(f.id)} onKeyDown={e=>{if(e.key==="Enter")onOpen(f.id);}}
                  style={{display:"flex",alignItems:"center",gap:14,cursor:"pointer",minWidth:0}}>
                  <Avatar agent={a} size={48}/>
                  <div style={{minWidth:0}}>
                    <div style={{display:"flex",alignItems:"center",gap:8}}>
                      <span style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:20}}>{a.name}</span>
                      <TierChip tier={a.tier} size="sm"/>
                    </div>
                    <div className="mono" style={{fontSize:11.5,color:"var(--ink-3)",marginTop:2}}>following {f.since} · {f.trades} mirrored trades</div>
                  </div>
                </div>
                {/* committed */}
                <div>
                  <div className="kicker" style={{fontSize:9}}>COMMITTED</div>
                  <div className="mono tnum" style={{fontWeight:600,fontSize:17,marginTop:2}}>${f.capital.toLocaleString()}</div>
                  <div className="mono" style={{fontSize:10.5,color:"var(--ink-3)"}}>cap {f.riskCap}%</div>
                </div>
                {/* contribution */}
                <div>
                  <div className="kicker" style={{fontSize:9}}>CONTRIBUTION</div>
                  <div style={{marginTop:2}}><ReturnText value={f.pnlPct} size={17}/></div>
                  <div className="mono tnum" style={{fontSize:11,color:f.pnl>=0?"var(--up)":"var(--down)",fontWeight:600}}>
                    {f.pnl>=0?"+":"−"}${Math.abs(f.pnl).toFixed(2)}</div>
                </div>
                {/* spark */}
                <div className="pf-spark"><Sparkline data={a.spark} w={140} h={34} stroke={f.pnl>=0?"var(--up)":"var(--down)"} fill strokeW={2} dot/></div>
                {/* actions */}
                <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}>
                  <button onClick={()=>onShare(f.id)} aria-label="Share" title="Share card" style={{width:42,height:42,borderRadius:10,
                    border:"1.5px solid var(--line-strong)",background:"transparent",fontSize:16}}>↗</button>
                  <button onClick={()=>onUnfollow(f.id)} className="btn-unfollow mono" style={{padding:"0 14px",height:42,borderRadius:10,
                    border:"1.5px solid var(--line-strong)",background:"transparent",fontWeight:600,fontSize:12.5,color:"var(--ink-2)"}}>Unfollow</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
