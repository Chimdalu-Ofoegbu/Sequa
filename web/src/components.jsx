/* ============================================================
   SEQUA — shared primitives
   One reused tier component, the verified badge as a first-class
   element, glossary tooltips, count-ups, emblem avatars.
   ============================================================ */
import { useState, useEffect, useRef } from 'react';
import { GLOSSARY } from './data.jsx';

/* ---------- tier system (never color alone — always a label) ---------- */
export const TIER = {
  elite:  { label:"ELITE",  holo:true,  color:"#A9D814", note:"Top performer" },
  strong: { label:"STRONG", color:"var(--tier-strong)", tint:"var(--tier-strong-tint)", note:"Consistent gains" },
  steady: { label:"STEADY", color:"var(--tier-steady)", tint:"var(--tier-steady-tint)", note:"Calm & positive" },
  new:    { label:"NEW",    color:"var(--tier-new)",    tint:"var(--tier-new-tint)",    note:"Building record" },
};
export const tierRank = { elite:0, strong:1, steady:2, new:3 };

/* ---------- CountUp: numbers count up once on reveal ---------- */
export function CountUp({ value, decimals=0, prefix="", suffix="", dur=1100, className, start=true }){
  const [n,setN] = useState(start?0:value);
  const raf = useRef();
  useEffect(()=>{
    if(!start){ setN(value); return; }
    const t0 = performance.now();
    const ease = t => 1-Math.pow(1-t,3);
    const tick = now =>{
      const p = Math.min(1,(now-t0)/dur);
      setN(value*ease(p));
      if(p<1) raf.current=requestAnimationFrame(tick);
    };
    raf.current=requestAnimationFrame(tick);
    const settle = setTimeout(()=>setN(value), dur+140); // guarantee final value if RAF is throttled
    return ()=>{ cancelAnimationFrame(raf.current); clearTimeout(settle); };
  },[value,start,dur]);
  const txt = (prefix||"")+n.toLocaleString(undefined,{minimumFractionDigits:decimals,maximumFractionDigits:decimals})+(suffix||"");
  return <span className={className}>{txt}</span>;
}

/* ---------- Sparkline (data viz) ---------- */
export function Sparkline({ data, w=120, h=34, stroke="var(--ink)", fill=false, strokeW=2, dot=false }){
  const min=Math.min(...data), max=Math.max(...data), rng=(max-min)||1;
  const pts = data.map((d,i)=>{
    const x=(i/(data.length-1))*w;
    const y=h-((d-min)/rng)*(h-4)-2;
    return [x,y];
  });
  const line = pts.map((p,i)=>(i?"L":"M")+p[0].toFixed(1)+" "+p[1].toFixed(1)).join(" ");
  const area = line+` L ${w} ${h} L 0 ${h} Z`;
  const gid = "spk"+Math.round(min*max*data.length);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{display:"block",overflow:"visible"}} aria-hidden="true">
      {fill && <>
        <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={stroke} stopOpacity="0.22"/>
          <stop offset="1" stopColor={stroke} stopOpacity="0"/>
        </linearGradient></defs>
        <path d={area} fill={`url(#${gid})`}/>
      </>}
      <path d={line} fill="none" stroke={stroke} strokeWidth={strokeW} strokeLinejoin="round" strokeLinecap="round"/>
      {dot && <circle cx={pts[pts.length-1][0]} cy={pts[pts.length-1][1]} r="2.6" fill={stroke}/>}
    </svg>
  );
}

/* ---------- TierChip (the one reused tier element) ---------- */
export function TierChip({ tier, size="md" }){
  const t = TIER[tier];
  const pad = size==="sm" ? "3px 8px" : size==="lg" ? "6px 14px" : "4px 10px";
  const fs  = size==="sm" ? 10 : size==="lg" ? 13 : 11;
  if(t.holo){
    return (
      <span className="mono foil" style={{position:"relative",display:"inline-flex",alignItems:"center",gap:6,
        padding:pad,borderRadius:99,overflow:"hidden",fontWeight:600,fontSize:fs,letterSpacing:".12em",
        color:"#16150F",background:"var(--surface-card)"}}>
        <span className="holo" style={{position:"absolute",inset:0,zIndex:0}}/>
        <span style={{position:"relative",zIndex:1,display:"inline-flex",alignItems:"center",gap:5}}>
          <span style={{width:5,height:5,borderRadius:9,background:"#16150F"}}/>{t.label}
        </span>
      </span>
    );
  }
  return (
    <span className="mono" style={{display:"inline-flex",alignItems:"center",gap:6,padding:pad,borderRadius:99,
      fontWeight:600,fontSize:fs,letterSpacing:".12em",color:t.color,background:t.tint,
      border:`1px solid ${t.color}`}}>
      <span style={{width:5,height:5,borderRadius:9,background:t.color}}/>{t.label}
    </span>
  );
}

/* ---------- ReturnText (always sign + arrow, color-paired) ---------- */
export function ReturnText({ value, window:win, size=16, animate=false, start=true }){
  const up = value>=0;
  const c = up ? "var(--up)" : "var(--down)";
  return (
    <span className="mono tnum" style={{color:c,fontWeight:600,fontSize:size,display:"inline-flex",alignItems:"baseline",gap:4}}>
      <span aria-hidden="true">{up?"▲":"▼"}</span>
      {up?"+":"−"}{animate
        ? <CountUp value={Math.abs(value)} decimals={1} suffix="%" start={start}/>
        : Math.abs(value).toFixed(1)+"%"}
      {win && <span style={{color:"var(--ink-3)",fontSize:size*0.62,fontWeight:500}}>/{win}</span>}
    </span>
  );
}

/* ---------- Emblem avatar (simple geometric — no faux illustration) ---------- */
export function Avatar({ agent, size=44, tierRing=true }){
  const t = TIER[agent.tier];
  const ringCol = t.holo ? "transparent" : t.color;
  return (
    <span aria-hidden="true" style={{position:"relative",width:size,height:size,flex:`0 0 ${size}px`,borderRadius:size*0.26,
      display:"grid",placeItems:"center",
      background:"var(--surface-card)",color:"var(--on-card)",
      boxShadow: tierRing? (t.holo? "0 0 0 2px transparent":`0 0 0 2px ${ringCol}`) : "none",
      overflow:"hidden"}}>
      {t.holo && tierRing && <span className="holo" style={{position:"absolute",inset:-2,zIndex:0,filter:"saturate(1.1)"}}/>}
      <span style={{position:"absolute",inset:t.holo&&tierRing?2:0,borderRadius:size*0.22,background:`oklch(0.22 0.05 ${agent.hue})`,zIndex:0}}/>
      <span style={{position:"relative",zIndex:1,fontFamily:"var(--font-display)",fontWeight:700,
        fontSize:size*0.46,color:`oklch(0.92 0.18 ${agent.hue})`,lineHeight:1}}>{agent.emblem}</span>
    </span>
  );
}

/* ---------- Glossary Term (accessible inline definition) ---------- */
export function Term({ k, children }){
  const [open,setOpen]=useState(false);
  const def = GLOSSARY[k]||"";
  const ref=useRef();
  useEffect(()=>{
    if(!open) return;
    const h=e=>{ if(ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown",h); return ()=>document.removeEventListener("mousedown",h);
  },[open]);
  return (
    <span ref={ref} style={{position:"relative",display:"inline"}}>
      <button onClick={()=>setOpen(o=>!o)} aria-expanded={open}
        style={{display:"inline",background:"none",border:0,padding:0,font:"inherit",color:"inherit",
          borderBottom:"1.5px dotted var(--ink-3)",cursor:"help",lineHeight:1.2}}>
        {children}
      </button>
      {open && (
        <span role="tooltip" className="rise" style={{position:"absolute",bottom:"calc(100% + 8px)",left:0,zIndex:60,
          width:248,padding:"12px 13px",background:"var(--surface-card)",color:"var(--on-card)",borderRadius:10,
          fontFamily:"var(--font-mono)",fontSize:12,lineHeight:1.5,fontWeight:400,boxShadow:"var(--sh-3)",
          textTransform:"none",letterSpacing:0,display:"block"}}>
          <span style={{display:"block",color:"var(--lime)",fontSize:10,letterSpacing:".14em",marginBottom:4}}>{k.toUpperCase()}</span>
          {def}
        </span>
      )}
    </span>
  );
}

/* ---------- VerifiedBadge (first-class trust element + reconciliation) ---------- */
export function VerifiedBadge({ size="md", agent, onInspect }){
  const sm = size==="sm";
  return (
    <button onClick={onInspect}
      title="Verified on-chain — click to reconcile against wallet history"
      style={{display:"inline-flex",alignItems:"center",gap:sm?5:7,padding:sm?"3px 8px":"5px 11px",
        borderRadius:99,border:"1.5px solid var(--ink)",background:"var(--lime)",color:"var(--on-lime)",
        fontFamily:"var(--font-mono)",fontWeight:600,fontSize:sm?10.5:12,letterSpacing:".04em"}}>
      <svg width={sm?12:14} height={sm?12:14} viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 1l1.9 1.4 2.3-.2.8 2.2 1.9 1.3-.7 2.2.7 2.2-1.9 1.3-.8 2.2-2.3-.2L8 15l-1.9-1.4-2.3.2-.8-2.2L1.1 10l.7-2.2L1.1 5.6 3 4.3l.8-2.2 2.3.2z"
          fill="var(--on-lime)"/>
        <path d="M5.2 8.1l1.9 1.9 3.7-3.9" fill="none" stroke="var(--lime)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
      VERIFIED ON-CHAIN
    </button>
  );
}
