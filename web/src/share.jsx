/* ============================================================
   SEQUA — the share moment (Community Voting engine)
   Generate the card as media, hand it to X in one tap, post
   pre-composed. The most satisfying action in the app.

   Build C: Download PNG (real canvas render) + Copy link + Copy post
   all work client-side; "Post to X" opens the real X web-intent with
   the pre-composed text. Modal has a focus trap + Escape + labelled
   dialog. The card image is 1200×1500, ready for a timeline.
   ============================================================ */
import { useState, useEffect, useRef } from 'react';
import { PerformanceCard } from './cards.jsx';
import { AGENTS } from './data.jsx';
import { downloadShareCard, copyToClipboard, shareUrl } from './shareCard.ts';
import { useFocusTrap } from './chain/useFocusTrap.ts';

export function ShareModal({ a, variant, onClose }){
  const [gen,setGen]=useState(true);      // generating shimmer
  const [toast,setToast]=useState("");     // transient action feedback (aria-live)
  const rank = AGENTS.slice().sort((x,y)=>y.ret-x.ret).findIndex(z=>z.id===a.id)+1;
  const liveRank = rank>0 ? rank : 1;      // the live agent isn't in AGENTS — show #1 (featured)
  const url = shareUrl(a.id);
  const post = `Just mirrored @${a.handle} on @sequa — verified ${a.ret>=0?'+':''}${a.ret}% (${a.retWindow}), ${a.record.win}% win-rate, fully on-chain. Copying its trades into my own wallet, I keep custody. ${a.tier==="elite"?"Certified ELITE. ":""}#Sequa #AIagents`;

  const dialogRef = useRef(null);
  const titleId = "share-title";
  useFocusTrap(dialogRef, true, onClose);

  useEffect(()=>{ const t=setTimeout(()=>setGen(false),1100); return ()=>clearTimeout(t); },[]);
  useEffect(()=>{
    const h=e=>{ if(e.key==="Escape") onClose(); };
    document.addEventListener("keydown",h); return ()=>document.removeEventListener("keydown",h);
  },[onClose]);

  // transient toast helper (announced via aria-live)
  const flash = (msg)=>{ setToast(msg); setTimeout(()=>setToast(""),2600); };

  const onDownload = async ()=>{
    const ok = await downloadShareCard(a, liveRank);
    flash(ok ? "Card downloaded as PNG." : "Could not generate the image.");
  };
  const onCopyLink = async ()=>{
    const ok = await copyToClipboard(url);
    flash(ok ? "Share link copied to clipboard." : "Copy failed — select the link manually.");
  };
  const onCopyPost = async ()=>{
    const ok = await copyToClipboard(`${post}\n${url}`);
    flash(ok ? "Post text copied to clipboard." : "Copy failed.");
  };
  const onPostX = ()=>{
    const intent = `https://twitter.com/intent/tweet?text=${encodeURIComponent(post)}&url=${encodeURIComponent(url)}`;
    window.open(intent, "_blank", "noopener,noreferrer");
    flash("Opened X composer in a new tab.");
  };

  return (
    <div onClick={onClose} style={{position:"fixed",inset:0,zIndex:300,background:"rgba(20,19,13,.55)",backdropFilter:"blur(4px)",
      display:"grid",placeItems:"center",padding:24,overflow:"auto"}}>
      <div ref={dialogRef} onClick={e=>e.stopPropagation()} className="rise" role="dialog" aria-modal="true" aria-labelledby={titleId}
        style={{width:"min(880px,100%)",background:"var(--card-paper)",borderRadius:20,border:"2px solid var(--ink)",
          boxShadow:"var(--sh-3)",overflow:"hidden",margin:"auto"}}>

        {/* aria-live action feedback */}
        <span role="status" aria-live="polite" style={{position:"absolute",width:1,height:1,padding:0,margin:-1,overflow:"hidden",clip:"rect(0 0 0 0)",whiteSpace:"nowrap",border:0}}>{toast}</span>

        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"18px 22px",borderBottom:"2px solid var(--ink)"}}>
          <div>
            <div className="kicker">SHARE MOMENT</div>
            <h3 id={titleId} style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:22,margin:"3px 0 0",letterSpacing:"-.02em"}}>Post {a.name}'s card</h3>
          </div>
          <button onClick={onClose} aria-label="Close dialog" style={{border:"1.5px solid var(--line-strong)",background:"transparent",
            borderRadius:99,width:34,height:34,fontSize:16,color:"var(--ink-2)"}}>✕</button>
        </div>

        <div style={{display:"grid",gridTemplateColumns:"300px 1fr",gap:0}} className="share-grid">
          {/* card preview */}
          <div style={{padding:"26px 24px",background:"var(--paper-2)",borderRight:"2px solid var(--ink)",display:"grid",placeItems:"center",position:"relative"}}>
            <div style={{width:252,position:"relative"}}>
              <PerformanceCard agent={a} variant={variant} live rank={liveRank}/>
              {gen && (
                <div aria-hidden="true" style={{position:"absolute",inset:0,borderRadius:18,overflow:"hidden",display:"grid",placeItems:"center",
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
            <div className="kicker">PRE-COMPOSED POST</div>
            <div style={{border:"1.5px solid var(--line-strong)",borderRadius:12,padding:"14px 15px",marginTop:10,background:"var(--card-paper)"}}>
              <div style={{display:"flex",gap:10,alignItems:"center",marginBottom:10}}>
                <span aria-hidden="true" style={{width:38,height:38,borderRadius:99,background:"var(--surface-card)",color:"var(--on-card)",display:"grid",placeItems:"center",fontWeight:700}}>Y</span>
                <div><div style={{fontWeight:700,fontSize:14}}>You</div><div className="mono" style={{fontSize:11,color:"var(--ink-3)"}}>@you</div></div>
              </div>
              <p style={{margin:0,fontSize:14.5,lineHeight:1.5,color:"var(--ink)",whiteSpace:"pre-wrap"}}>{post}</p>
              {/* attached media chip */}
              <div style={{marginTop:12,display:"flex",alignItems:"center",gap:10,border:"1px solid var(--line)",borderRadius:10,padding:"9px 11px",background:"var(--paper-2)"}}>
                <span aria-hidden="true" className="holo" style={{width:30,height:38,borderRadius:5,flex:"0 0 30px"}}/>
                <div className="mono" style={{fontSize:11.5,color:"var(--ink-2)"}}>
                  {a.name.toLowerCase()}_sequa_card.png<div style={{color:"var(--ink-4)",fontSize:10}}>attached as media</div></div>
                <span aria-hidden="true" className="mono" style={{marginLeft:"auto",color:"var(--up)",fontWeight:600,fontSize:11}}>✓</span>
              </div>
            </div>
            <div style={{display:"flex",gap:8,marginTop:14,flexWrap:"wrap"}}>
              <span className="mono" style={{fontSize:11,color:"var(--ink-3)",alignSelf:"center"}}>{post.length} chars</span>
              <button onClick={onCopyPost} className="mono" style={{fontSize:11.5,color:"var(--ink-2)",background:"transparent",
                border:"1px solid var(--line-strong)",borderRadius:8,padding:"4px 10px"}}>Copy post text</button>
            </div>

            <div style={{marginTop:"auto",paddingTop:18,display:"flex",gap:10,flexWrap:"wrap"}}>
              <button onClick={onPostX} disabled={gen} style={{flex:"1 1 200px",padding:"15px",borderRadius:12,
                border:"2px solid var(--invert)",background:gen?"var(--paper-3)":"var(--invert)",color:gen?"var(--ink-4)":"var(--on-invert)",
                fontFamily:"var(--font-mono)",fontWeight:700,fontSize:15,display:"inline-flex",alignItems:"center",justifyContent:"center",gap:9}}>
                <span aria-hidden="true" style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:17}}>𝕏</span> Post to X</button>
              <button onClick={onDownload} disabled={gen} className="mono" style={{padding:"15px 16px",borderRadius:12,border:"1.5px solid var(--line-strong)",
                background:"transparent",fontWeight:600,fontSize:13.5,color:"var(--ink-2)",opacity:gen?.6:1}}>↓ Download PNG</button>
              <button onClick={onCopyLink} className="mono" style={{padding:"15px 16px",borderRadius:12,border:"1.5px solid var(--line-strong)",
                background:"transparent",fontWeight:600,fontSize:13.5,color:"var(--ink-2)"}}>⎘ Copy link</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
