/* ============================================================
   SEQUA — the share moment (Community Voting engine)
   Generate the card as media, hand it to X in one tap, post
   pre-composed. The most satisfying action in the app.
   ============================================================ */
import { useState, useEffect } from 'react';
import { PerformanceCard } from './cards.jsx';
import { AGENTS } from './data.jsx';

export function ShareModal({ a, variant, onClose }){
  const [gen,setGen]=useState(true);      // generating shimmer
  const [posted,setPosted]=useState(false);
  const rank = AGENTS.slice().sort((x,y)=>y.ret-x.ret).findIndex(z=>z.id===a.id)+1;
  const post = `Just mirrored @${a.handle} on @sequa — verified +${a.ret}% (${a.retWindow}), ${a.record.win}% win-rate, fully on-chain. Copying its trades into my own wallet, I keep custody. ${a.tier==="elite"?"Certified ELITE. ":""}#Sequa #AIagents`;

  useEffect(()=>{ const t=setTimeout(()=>setGen(false),1100); return ()=>clearTimeout(t); },[]);
  useEffect(()=>{
    const h=e=>{ if(e.key==="Escape") onClose(); };
    document.addEventListener("keydown",h); return ()=>document.removeEventListener("keydown",h);
  },[onClose]);

  return (
    <div onClick={onClose} style={{position:"fixed",inset:0,zIndex:300,background:"rgba(20,19,13,.55)",backdropFilter:"blur(4px)",
      display:"grid",placeItems:"center",padding:24,overflow:"auto"}}>
      <div onClick={e=>e.stopPropagation()} className="rise" role="dialog" aria-modal="true" aria-label="Share performance card"
        style={{width:"min(880px,100%)",background:"var(--card-paper)",borderRadius:20,border:"2px solid var(--ink)",
          boxShadow:"var(--sh-3)",overflow:"hidden",margin:"auto"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"18px 22px",borderBottom:"2px solid var(--ink)"}}>
          <div>
            <div className="kicker">SHARE MOMENT</div>
            <h3 style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:22,margin:"3px 0 0",letterSpacing:"-.02em"}}>Post {a.name}'s card</h3>
          </div>
          <button onClick={onClose} aria-label="Close" style={{border:"1.5px solid var(--line-strong)",background:"transparent",
            borderRadius:99,width:34,height:34,fontSize:16,color:"var(--ink-2)"}}>✕</button>
        </div>

        <div style={{display:"grid",gridTemplateColumns:"300px 1fr",gap:0}} className="share-grid">
          {/* card preview */}
          <div style={{padding:"26px 24px",background:"var(--paper-2)",borderRight:"2px solid var(--ink)",display:"grid",placeItems:"center",position:"relative"}}>
            <div style={{width:252,position:"relative"}}>
              <PerformanceCard agent={a} variant={variant} live rank={rank}/>
              {gen && (
                <div style={{position:"absolute",inset:0,borderRadius:18,overflow:"hidden",display:"grid",placeItems:"center",
                  background:"rgba(244,241,230,.6)",backdropFilter:"blur(2px)"}}>
                  <span className="mono blink" style={{fontSize:12,color:"var(--ink)",fontWeight:600}}>rendering card image…</span>
                  <span className="holo" style={{position:"absolute",left:0,right:0,height:3,top:"50%",opacity:.8}}/>
                </div>
              )}
            </div>
            <span className="mono" style={{fontSize:10.5,color:"var(--ink-3)",marginTop:14,textAlign:"center"}}>
              {gen?"generating…":"✓ 1200×1500 · ready for X"}</span>
          </div>

          {/* X composer */}
          <div style={{padding:"22px 24px",display:"flex",flexDirection:"column"}}>
            {!posted ? <>
              <div className="kicker">PRE-COMPOSED POST</div>
              <div style={{border:"1.5px solid var(--line-strong)",borderRadius:12,padding:"14px 15px",marginTop:10,background:"var(--card-paper)"}}>
                <div style={{display:"flex",gap:10,alignItems:"center",marginBottom:10}}>
                  <span style={{width:38,height:38,borderRadius:99,background:"var(--surface-card)",color:"var(--on-card)",display:"grid",placeItems:"center",fontWeight:700}}>Y</span>
                  <div><div style={{fontWeight:700,fontSize:14}}>You</div><div className="mono" style={{fontSize:11,color:"var(--ink-3)"}}>@you</div></div>
                </div>
                <p style={{margin:0,fontSize:14.5,lineHeight:1.5,color:"var(--ink)",whiteSpace:"pre-wrap"}}>{post}</p>
                {/* attached media chip */}
                <div style={{marginTop:12,display:"flex",alignItems:"center",gap:10,border:"1px solid var(--line)",borderRadius:10,padding:"9px 11px",background:"var(--paper-2)"}}>
                  <span className="holo" style={{width:30,height:38,borderRadius:5,flex:"0 0 30px"}}/>
                  <div className="mono" style={{fontSize:11.5,color:"var(--ink-2)"}}>
                    {a.name}_sequa_card.png<div style={{color:"var(--ink-4)",fontSize:10}}>attached as media</div></div>
                  <span className="mono" style={{marginLeft:"auto",color:"var(--up)",fontWeight:600,fontSize:11}}>✓</span>
                </div>
              </div>
              <div style={{display:"flex",gap:8,marginTop:14,flexWrap:"wrap"}}>
                <span className="mono" style={{fontSize:11,color:"var(--ink-3)",alignSelf:"center"}}>{post.length} chars</span>
              </div>

              <div style={{marginTop:"auto",paddingTop:18,display:"flex",gap:10,flexWrap:"wrap"}}>
                <button onClick={()=>setPosted(true)} disabled={gen} style={{flex:"1 1 200px",padding:"15px",borderRadius:12,
                  border:"2px solid var(--invert)",background:gen?"var(--paper-3)":"var(--invert)",color:gen?"var(--ink-4)":"var(--on-invert)",
                  fontFamily:"var(--font-mono)",fontWeight:700,fontSize:15,display:"inline-flex",alignItems:"center",justifyContent:"center",gap:9}}>
                  <span style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:17}}>𝕏</span> Post to X</button>
                <button onClick={onClose} className="mono" style={{padding:"15px 16px",borderRadius:12,border:"1.5px solid var(--line-strong)",
                  background:"transparent",fontWeight:600,fontSize:13.5,color:"var(--ink-2)"}}>↓ Download</button>
                <button onClick={onClose} className="mono" style={{padding:"15px 16px",borderRadius:12,border:"1.5px solid var(--line-strong)",
                  background:"transparent",fontWeight:600,fontSize:13.5,color:"var(--ink-2)"}}>⎘ Copy link</button>
              </div>
            </> : (
              <div style={{flex:1,display:"grid",placeItems:"center",textAlign:"center",padding:"30px 0"}}>
                <div>
                  <div style={{width:72,height:72,margin:"0 auto",borderRadius:99,background:"var(--up)",color:"#F4F1E6",
                    display:"grid",placeItems:"center",fontSize:30,animation:"pop .5s cubic-bezier(.2,.8,.2,1) both"}}>✓</div>
                  <h3 className="rise" style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:26,margin:"18px 0 6px",animationDelay:".1s"}}>Posted to X</h3>
                  <p className="rise" style={{color:"var(--ink-2)",fontSize:14.5,maxWidth:300,margin:"0 auto",animationDelay:".18s"}}>
                    Your {a.name} card is live on the timeline. Every repost is a vote.</p>
                  <button onClick={onClose} className="rise" style={{marginTop:20,padding:"13px 22px",borderRadius:12,border:"2px solid var(--ink)",
                    background:"var(--lime)",color:"var(--on-lime)",fontFamily:"var(--font-mono)",fontWeight:700,fontSize:14,animationDelay:".26s"}}>Done</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
