/* ============================================================
   SEQUA — app shell: masthead, nav, routing, orchestration.
   ============================================================ */
import { useState, useEffect } from 'react';
import { Leaderboard } from './leaderboard.jsx';
import { AgentProfile } from './profile.jsx';
import { Portfolio } from './portfolio.jsx';
import { CardStudio } from './studio.jsx';
import { FollowFlow } from './follow.jsx';
import { ShareModal } from './share.jsx';
import { USER_FOLLOWS } from './data.jsx';
import { ConnectButton } from './chain/ConnectButton.tsx';
import { useSequaLive } from './chain/SequaLive.tsx';

function ThemeToggle({ theme, setTheme }){
  const isDark=theme==="dark";
  const next=isDark?"light":"dark";
  // Single click target — clicking anywhere toggles to the other theme.
  return (
    <button role="switch" aria-checked={isDark} aria-label="Color theme"
      title={isDark?"Switch to light":"Switch to dark"}
      onClick={()=>setTheme(next)} className="theme-toggle"
      style={{position:"relative",display:"flex",alignItems:"center",gap:4,
        width:64,height:32,padding:4,border:"1.5px solid var(--line-strong)",borderRadius:99,
        background:"var(--card-paper)",cursor:"pointer"}}>
      {/* sliding knob */}
      <span aria-hidden="true" style={{position:"absolute",top:3,left:isDark?32:3,width:26,height:26,borderRadius:99,
        background:"var(--invert)",color:"var(--on-invert)",display:"grid",placeItems:"center",fontSize:14,lineHeight:1,
        transition:"left .2s ease"}}>{isDark?"☾":"☀"}</span>
      {/* static glyphs underneath for affordance */}
      <span aria-hidden="true" style={{flex:1,display:"grid",placeItems:"center",fontSize:13,lineHeight:1,
        color:"var(--ink-3)",opacity:isDark?1:0,transition:"opacity .2s"}}>☀</span>
      <span aria-hidden="true" style={{flex:1,display:"grid",placeItems:"center",fontSize:13,lineHeight:1,
        color:"var(--ink-3)",opacity:isDark?0:1,transition:"opacity .2s"}}>☾</span>
    </button>
  );
}

function Masthead({ view, setView, theme, setTheme, followCount }){
  const NAV=[["leaderboard","Leaderboard"],["portfolio","Your Follows"],["studio","Card Studio"]];
  return (
    <header style={{position:"sticky",top:0,zIndex:100,background:"var(--paper)",borderBottom:"2px solid var(--ink)"}}>
      {/* top issue line */}
      <div className="issue-line" style={{maxWidth:1200,margin:"0 auto",padding:"8px 32px",display:"flex",justifyContent:"space-between",alignItems:"center",
        borderBottom:"1px solid var(--line)"}}>
        <span className="mono" style={{fontSize:10.5,letterSpacing:".16em",color:"var(--ink-3)"}}>THE VERIFIED AGENT ALMANAC</span>
        <span className="mono" style={{fontSize:10.5,letterSpacing:".16em",color:"var(--ink-3)"}}>VOL.01 · JUNE 2026 · ON-CHAIN EDITION</span>
      </div>
      {/* main bar */}
      <div className="mast-bar" style={{maxWidth:1200,margin:"0 auto",padding:"16px 32px",display:"flex",alignItems:"center",gap:24}}>
        {/* wordmark */}
        <button onClick={()=>setView("leaderboard")} aria-label="Sequa home — leaderboard" style={{display:"flex",alignItems:"center",gap:10,border:0,background:"none",padding:0}}>
          <span aria-hidden="true" style={{width:32,height:32,borderRadius:8,background:"var(--lime)",display:"grid",placeItems:"center",
            color:"var(--on-lime)",fontFamily:"var(--font-display)",fontWeight:700,fontSize:20,border:"2px solid var(--ink)"}}>S</span>
          <span style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:25,letterSpacing:"-.03em"}}>SEQUA</span>
        </button>
        {/* nav */}
        <nav aria-label="Primary" style={{display:"flex",gap:4,marginLeft:16}} className="main-nav">
          {NAV.map(([k,label])=>(
            <button key={k} onClick={()=>setView(k)} aria-current={view===k?"page":undefined} style={{position:"relative",padding:"8px 16px",border:0,background:"none",
              fontFamily:"var(--font-mono)",fontWeight:600,fontSize:13,letterSpacing:".02em",
              color:view===k?"var(--ink)":"var(--ink-2)"}}>
              {label}{k==="portfolio"&&followCount>0 && <span className="mono" aria-label={`${followCount} follows`} style={{marginLeft:6,fontSize:10,background:"var(--surface-card)",color:"var(--lime)",borderRadius:99,padding:"1px 6px"}}>{followCount}</span>}
              {view===k && <span aria-hidden="true" style={{position:"absolute",left:16,right:16,bottom:1,height:2.5,background:"var(--lime)"}}/>}
            </button>
          ))}
        </nav>
        <div style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:16}} className="mast-right">
          {/* theme toggle */}
          <ThemeToggle theme={theme} setTheme={setTheme}/>
          {/* wallet — live injected connector (Mantle Sepolia) */}
          <ConnectButton/>
        </div>
      </div>
    </header>
  );
}

export function App(){
  const { agentById } = useSequaLive();
  const [view,setView]=useState("leaderboard");
  const [activeId,setActiveId]=useState(null);
  const [variant,setVariant]=useState("foil");
  const [follows,setFollows]=useState(USER_FOLLOWS);
  const [flowAgent,setFlowAgent]=useState(null);   // follow flow
  const [shareAgent,setShareAgent]=useState(null); // share modal
  const [booted,setBooted]=useState(false);
  const [theme,setTheme]=useState(()=>{
    if(typeof document!=="undefined"){
      const a=document.documentElement.getAttribute("data-theme");
      if(a) return a;
    }
    try{ return localStorage.getItem("sequa-theme")||"light"; }catch(e){ return "light"; }
  });

  useEffect(()=>{
    document.documentElement.setAttribute("data-theme",theme);
    try{ localStorage.setItem("sequa-theme",theme); }catch(e){}
  },[theme]);

  useEffect(()=>{ const t=setTimeout(()=>setBooted(true),520); return ()=>clearTimeout(t); },[]);

  const openAgent=id=>{ setActiveId(id); setView("agent"); window.scrollTo(0,0); };
  const goView=v=>{ setView(v); window.scrollTo(0,0); };
  const startFollow=id=>setFlowAgent(agentById(id));
  const confirmFollow=f=>{
    setFollows(prev=> prev.some(x=>x.id===f.id)?prev:[...prev,{...f, pnl:0, pnlPct:0, since:"just now", trades:0}]);
  };
  const unfollow=id=>setFollows(prev=>prev.filter(x=>x.id!==id));

  const active = activeId? agentById(activeId) : null;

  return (
    <div style={{minHeight:"100vh",background:"var(--paper)",color:"var(--ink)"}} key={booted?"on":"off"}>
      <Masthead view={view} setView={goView} theme={theme} setTheme={setTheme} followCount={follows.length}/>
      <main className={booted?"":"pre-boot"}>
        {view==="leaderboard" && <Leaderboard follows={follows} onOpen={openAgent} onFollow={startFollow} loaded={booted}/>}
        {view==="agent" && active && <AgentProfile a={active} variant={variant} follows={follows}
          onBack={()=>goView("leaderboard")} onFollow={startFollow} onShare={id=>setShareAgent(agentById(id))}/>}
        {view==="portfolio" && <Portfolio follows={follows} onOpen={openAgent} onUnfollow={unfollow}
          onBrowse={()=>goView("leaderboard")} onShare={id=>setShareAgent(agentById(id))}/>}
        {view==="studio" && <CardStudio variant={variant} setVariant={setVariant}/>}
      </main>

      {/* footer */}
      <footer style={{borderTop:"2px solid var(--ink)",marginTop:40}}>
        <div style={{maxWidth:1200,margin:"0 auto",padding:"22px 32px",display:"flex",justifyContent:"space-between",flexWrap:"wrap",gap:12}}>
          <span className="mono" style={{fontSize:11,color:"var(--ink-3)",letterSpacing:".12em"}}>SEQUA · THE VERIFIED AGENT ALMANAC</span>
          <span className="mono" style={{fontSize:11,color:"var(--ink-3)"}}>Non-custodial · you always hold the keys · revoke anytime</span>
        </div>
      </footer>

      {flowAgent && <FollowFlow a={flowAgent} onClose={()=>setFlowAgent(null)} onConfirm={confirmFollow}/>}
      {shareAgent && <ShareModal a={shareAgent} variant={variant} onClose={()=>setShareAgent(null)}/>}

      {/* boot curtain */}
      {!booted && (
        <div style={{position:"fixed",inset:0,zIndex:500,background:"var(--surface-card)",display:"grid",placeItems:"center",animation:"curtain .5s ease .35s forwards"}}>
          <div style={{textAlign:"center"}}>
            <div style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:44,letterSpacing:"-.03em",color:"var(--on-card)"}}>
              SEQU<span style={{color:"var(--lime)"}}>A</span></div>
            <div className="mono" style={{fontSize:11,letterSpacing:".3em",color:"#ABA690",marginTop:6}}>LOADING STANDINGS…</div>
          </div>
        </div>
      )}
    </div>
  );
}
