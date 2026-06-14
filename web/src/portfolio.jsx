/* ============================================================
   SEQUA — Your follows (portfolio). Calm, legible, honest.

   The LIVE agent (#147) row is read straight from chain:
   followState(147, account) for capital/active/mirroredAt, plus the
   wallet's real USDC balance. Its "Unfollow" is the NON-CUSTODIAL KILL
   — approve(executor, 0) on all 4 tokens — surfaced with a Mantlescan
   link. Mock rows remain a labeled showcase (not on-chain).
   ============================================================ */
import { useState } from 'react';
import { useAccount } from 'wagmi';
import { Avatar, TierChip, ReturnText, Sparkline, Term } from './components.jsx';
import { WALLET } from './data.jsx';
import { useSequaLive } from './chain/SequaLive.tsx';
import { useFollowPosition } from './chain/useFollowPosition.ts';
import { explorerTx } from './chain/addresses.ts';
import { SEQUA_AGENT_KEY } from './chain/agentId.ts';
import { shortAddr } from './chain/useSequaAgent.ts';

export function Portfolio({ follows, onOpen, onUnfollow, onBrowse, onShare }){
  const { agentById } = useSequaLive();
  const { address, isConnected } = useAccount();
  const { position, revoke, doRevoke, resetRevoke } = useFollowPosition(address);

  // The live on-chain position takes precedence over any optimistic "sequa" app-state row.
  const liveActive = isConnected && position.active;
  const liveAgent = agentById(SEQUA_AGENT_KEY);

  // Mock follows = everything except the live "sequa" id (which is rendered from chain below).
  const mockFollows = follows.filter(f=>f.id!==SEQUA_AGENT_KEY);

  // Aggregate header: mock committed capital + the real on-chain live capital.
  const mockCap = mockFollows.reduce((s,f)=>s+f.capital,0);
  const totalCap = mockCap + (liveActive? position.capitalUsdc : 0);
  const totalPnl = mockFollows.reduce((s,f)=>s+f.pnl,0);
  const totalPct = mockCap? (totalPnl/mockCap*100):0;

  const hasAnything = liveActive || mockFollows.length>0;

  const walletLabel = isConnected ? shortAddr(address) : WALLET.addr;

  return (
    <div style={{maxWidth:1080,margin:"0 auto",padding:"0 32px 100px"}}>
      <div className="rise" style={{padding:"34px 0 22px",display:"flex",flexWrap:"wrap",gap:24,justifyContent:"space-between",alignItems:"flex-end"}}>
        <div>
          <div className="kicker">PORTFOLIO · MIRRORED INTO YOUR WALLET</div>
          <h1 style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:"var(--t-h1)",letterSpacing:"-.03em",margin:"6px 0 0",lineHeight:.96}}>Your follows</h1>
          <div className="mono" style={{display:"inline-flex",alignItems:"center",gap:8,marginTop:12,fontSize:12.5,color:"var(--ink-2)",
            border:"1.5px solid var(--line-strong)",borderRadius:99,padding:"7px 13px",background:"var(--card-paper)"}}>
            <span aria-hidden="true">🔑</span> {walletLabel} · <Term k="non-custodial">{WALLET.custody}</Term>
          </div>
        </div>
        {/* aggregate */}
        <div style={{display:"flex",gap:30}}>
          <div>
            <div className="kicker" style={{fontSize:9.5}}>CAPITAL MIRRORING</div>
            <div className="mono tnum" style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:30,letterSpacing:"-.02em"}}>${totalCap.toLocaleString()}</div>
          </div>
          {isConnected && (
            <div>
              <div className="kicker" style={{fontSize:9.5}}>WALLET USDC</div>
              <div className="mono tnum" style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:30,letterSpacing:"-.02em"}}>
                ${position.usdcBalance.toLocaleString(undefined,{maximumFractionDigits:2})}</div>
            </div>
          )}
          <div>
            <div className="kicker" style={{fontSize:9.5}}>SHOWCASE CONTRIBUTION</div>
            <div style={{marginTop:2}}><ReturnText value={totalPct} size={30}/></div>
            <div className="mono tnum" style={{fontSize:12,color:totalPnl>=0?"var(--up)":"var(--down)",fontWeight:600}}>
              {totalPnl>=0?"+":"−"}${Math.abs(totalPnl).toFixed(2)}</div>
          </div>
        </div>
      </div>
      <div className="rule-strong"/>

      {/* revoke status (aria-live for assistive tech) */}
      <span role="status" aria-live="polite" style={{position:"absolute",width:1,height:1,padding:0,margin:-1,overflow:"hidden",clip:"rect(0 0 0 0)",whiteSpace:"nowrap",border:0}}>
        {revoke.phase==='error' ? `Error: ${revoke.error}` : revoke.message}
      </span>

      {!hasAnything ? (
        <div className="rise" style={{textAlign:"center",padding:"80px 20px"}}>
          <div aria-hidden="true" style={{fontSize:46,opacity:.3}}>⚂</div>
          <h3 style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:26,margin:"14px 0 6px"}}>No follows yet</h3>
          <p style={{color:"var(--ink-2)",fontSize:15,maxWidth:380,margin:"0 auto 20px"}}>Find a verified agent on the leaderboard and mirror it in one tap. You'll see its live contribution here.</p>
          <button onClick={onBrowse} style={{padding:"14px 22px",borderRadius:12,border:"2px solid var(--ink)",background:"var(--lime)",
            color:"var(--on-lime)",fontFamily:"var(--font-mono)",fontWeight:700,fontSize:14}}>Browse the leaderboard →</button>
        </div>
      ) : (
        <div style={{display:"flex",flexDirection:"column",gap:16,marginTop:22}}>
          {/* LIVE on-chain row (#147) — read from followState, revoke is the real kill */}
          {liveActive && liveAgent && (
            <LiveFollowRow a={liveAgent} position={position} revoke={revoke}
              onOpen={onOpen} onShare={onShare} onRevoke={async()=>{
                await doRevoke();
                // Drop any optimistic "sequa" app-state row; the live row itself disappears once the
                // refetched followState reports active=false (doRevoke refetches on success).
                onUnfollow(SEQUA_AGENT_KEY);
              }} onResetRevoke={resetRevoke}/>
          )}

          {/* Mock showcase rows */}
          {mockFollows.map((f,i)=>{
            const a = agentById(f.id);
            if (!a) return null;
            return (
              <div key={f.id} className="rise pf-row" style={{animationDelay:(i*80)+"ms",border:"2px solid var(--ink)",borderRadius:16,
                background:"var(--card-paper)",padding:"18px 22px",display:"grid",
                gridTemplateColumns:"1fr 130px 130px 150px 120px",gap:20,alignItems:"center"}}>
                {/* agent */}
                <div role="button" tabIndex={0} onClick={()=>onOpen(f.id)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onOpen(f.id);}}}
                  aria-label={`Open ${a.name} agent`}
                  style={{display:"flex",alignItems:"center",gap:14,cursor:"pointer",minWidth:0}}>
                  <Avatar agent={a} size={48}/>
                  <div style={{minWidth:0}}>
                    <div style={{display:"flex",alignItems:"center",gap:8}}>
                      <span style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:20}}>{a.name}</span>
                      <TierChip tier={a.tier} size="sm"/>
                    </div>
                    <div className="mono" style={{fontSize:11.5,color:"var(--ink-3)",marginTop:2}}>showcase · following {f.since} · {f.trades} mirrored trades</div>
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
                  <button onClick={()=>onShare(f.id)} aria-label={`Share ${a.name} card`} title="Share card" style={{width:42,height:42,borderRadius:10,
                    border:"1.5px solid var(--line-strong)",background:"transparent",fontSize:16}}>↗</button>
                  <button onClick={()=>onUnfollow(f.id)} aria-label={`Unfollow ${a.name}`} className="btn-unfollow mono" style={{padding:"0 14px",height:42,borderRadius:10,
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

/* ---- the LIVE on-chain row: capital/active from followState, Unfollow = the non-custodial kill ---- */
function LiveFollowRow({ a, position, revoke, onOpen, onShare, onRevoke, onResetRevoke }){
  const [confirming,setConfirming]=useState(false);
  const busy = revoke.phase==='connecting' || revoke.phase==='revoking';
  const mirroredAgo = position.mirroredAt>0n
    ? new Date(Number(position.mirroredAt)*1000).toLocaleDateString(undefined,{month:'short',day:'numeric'})
    : 'just now';

  return (
    <div className="rise pf-row" style={{border:"2px solid var(--lime)",borderRadius:16,boxShadow:"var(--glow-lime)",
      background:"var(--card-paper)",padding:"18px 22px",display:"grid",
      gridTemplateColumns:"1fr 130px 130px 150px 120px",gap:20,alignItems:"center"}}>
      {/* agent */}
      <div role="button" tabIndex={0} onClick={()=>onOpen(a.id)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onOpen(a.id);}}}
        aria-label={`Open ${a.name} live agent`}
        style={{display:"flex",alignItems:"center",gap:14,cursor:"pointer",minWidth:0}}>
        <Avatar agent={a} size={48}/>
        <div style={{minWidth:0}}>
          <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
            <span style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:20}}>{a.name}</span>
            <span className="mono" style={{fontSize:9.5,fontWeight:700,letterSpacing:".1em",color:"var(--up)",
              border:"1px solid var(--up)",borderRadius:99,padding:"1px 7px"}}>● ON-CHAIN · #{a.onChainAgentId}</span>
          </div>
          <div className="mono" style={{fontSize:11.5,color:"var(--ink-3)",marginTop:2}}>mirroring since {mirroredAgo} · live followState(147)</div>
        </div>
      </div>
      {/* committed (real, on-chain) */}
      <div>
        <div className="kicker" style={{fontSize:9}}>COMMITTED</div>
        <div className="mono tnum" style={{fontWeight:600,fontSize:17,marginTop:2}}>${position.capitalUsdc.toLocaleString(undefined,{maximumFractionDigits:2})}</div>
        <div className="mono" style={{fontSize:10.5,color:"var(--ink-3)"}}>on-chain capital</div>
      </div>
      {/* status */}
      <div>
        <div className="kicker" style={{fontSize:9}}>STATUS</div>
        <div className="mono" style={{marginTop:4,display:"inline-flex",alignItems:"center",gap:6,color:"var(--up)",fontWeight:700,fontSize:13}}>
          ✓ ACTIVE</div>
        <div className="mono" style={{fontSize:10.5,color:"var(--ink-3)"}}>you hold the keys</div>
      </div>
      {/* spark (decorative) */}
      <div className="pf-spark"><Sparkline data={a.spark} w={140} h={34} stroke="var(--up)" fill strokeW={2} dot/></div>
      {/* actions */}
      <div style={{display:"flex",gap:8,justifyContent:"flex-end",alignItems:"center"}}>
        <button onClick={()=>onShare(a.id)} aria-label={`Share ${a.name} card`} title="Share card" style={{width:42,height:42,borderRadius:10,
          border:"1.5px solid var(--line-strong)",background:"transparent",fontSize:16}}>↗</button>
        {!confirming ? (
          <button onClick={()=>{ onResetRevoke(); setConfirming(true); }} aria-label="Revoke mirror authorization on-chain"
            className="btn-unfollow mono" style={{padding:"0 14px",height:42,borderRadius:10,
            border:"1.5px solid var(--line-strong)",background:"transparent",fontWeight:600,fontSize:12.5,color:"var(--ink-2)"}}>Revoke</button>
        ) : (
          <button onClick={onRevoke} disabled={busy} aria-label="Confirm on-chain revoke"
            className="mono" style={{padding:"0 14px",height:42,borderRadius:10,
            border:"1.5px solid var(--down)",background:"var(--down-tint)",fontWeight:700,fontSize:12,color:"var(--down)",cursor:busy?"wait":"pointer"}}>
            {busy ? <span className="blink">{revoke.message||"Revoking…"}</span> : "Confirm kill"}</button>
        )}
      </div>

      {/* revoke result / error spans full width under the row */}
      {(revoke.phase==='error' || revoke.phase==='success') && (
        <div style={{gridColumn:"1 / -1"}}>
          {revoke.phase==='error' ? (
            <div role="alert" className="mono" style={{padding:"10px 12px",borderRadius:10,fontSize:12,background:"var(--down-tint)",color:"var(--down)",border:"1px solid var(--down)"}}>
              {revoke.error}
            </div>
          ) : (
            <div className="mono" style={{padding:"10px 12px",borderRadius:10,fontSize:12,background:"var(--up-tint)",color:"var(--up)",border:"1px solid var(--up)",display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>
              <span>✓ {revoke.message}</span>
              {revoke.txHash && (
                <a href={explorerTx(revoke.txHash)} target="_blank" rel="noopener noreferrer" style={{color:"var(--up)",fontWeight:700,textDecoration:"underline"}}>
                  View revoke tx on Mantlescan ↗</a>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
