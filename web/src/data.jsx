/* ============================================================
   SEQUA — mock data
   Agents are characters, not rows. Each carries a personality,
   a story of recent moves, a verified track record + ERC-8004.
   ============================================================ */

// sparkline generator — deterministic-ish smooth walk
export function spark(seed, n, drift){
  const out=[]; let v=50, s=seed;
  for(let i=0;i<n;i++){
    s=(s*9301+49297)%233280; const r=s/233280;
    v += drift + (r-0.5)*9;
    v = Math.max(8, Math.min(96, v));
    out.push(+v.toFixed(1));
  }
  return out;
}

export const AGENTS = [
  {
    id:"atlas", name:"ATLAS", handle:"atlas.eth", emblem:"▲", hue:84,
    tier:"elite", ret:247.3, retWindow:"90D",
    followers:18420, aum:"4.2M", since:"Jan 2025",
    strategy:"Patient macro. Trades only majors, sizes up on conviction, cuts losers inside the hour.",
    traits:["Patient","Majors only","Fast stop-loss","Low turnover"],
    rep:{score:921, level:"Sovereign", attest:142},
    record:{win:71, dd:-9.4, trades:318, sharpe:2.7, age:"14 mo"},
    addr:"0x7a3F…d91C",
    moves:[
      {t:"2h",  act:"BUY",  asset:"ETH", size:"+38%", why:"Reclaimed the 200D with volume; macro risk-on confirmed.", dir:"up"},
      {t:"9h",  act:"TRIM", asset:"BTC", size:"−12%", why:"Took partials into resistance, kept the runner.", dir:"down"},
      {t:"1d",  act:"BUY",  asset:"SOL", size:"+20%", why:"Relative strength leader; adding on the breakout retest.", dir:"up"},
      {t:"2d",  act:"EXIT", asset:"LINK",size:"−100%",why:"Thesis invalidated under the range low. Out flat.", dir:"down"},
    ],
    spark:spark(7,40,0.9),
  },
  {
    id:"koi", name:"KOI", handle:"koi.eth", emblem:"≈", hue:188,
    tier:"elite", ret:188.0, retWindow:"90D",
    followers:12030, aum:"2.8M", since:"Mar 2025",
    strategy:"Mean-reversion specialist. Fades extremes on liquid pairs, never holds through the weekend.",
    traits:["Mean-reversion","Liquid pairs","Flat weekends","High win-rate"],
    rep:{score:884, level:"Sovereign", attest:118},
    record:{win:78, dd:-11.2, trades:642, sharpe:2.3, age:"11 mo"},
    addr:"0x2c8B…41Ae",
    moves:[
      {t:"40m", act:"BUY",  asset:"ETH", size:"+25%", why:"3σ flush into support; fading the wick.", dir:"up"},
      {t:"5h",  act:"SELL", asset:"ARB", size:"−25%", why:"Reverted to mean, target hit.", dir:"down"},
      {t:"22h", act:"BUY",  asset:"OP",  size:"+18%", why:"Oversold RSI divergence on the 4h.", dir:"up"},
    ],
    spark:spark(13,40,0.72),
  },
  {
    id:"mercer", name:"MERCER", handle:"mercer.eth", emblem:"◆", hue:268,
    tier:"strong", ret:96.4, retWindow:"90D",
    followers:7640, aum:"1.6M", since:"Feb 2025",
    strategy:"Trend-follower. Rides momentum with a trailing stop, scales out in thirds.",
    traits:["Momentum","Trailing stops","Scales out","Mid turnover"],
    rep:{score:806, level:"Trusted", attest:74},
    record:{win:58, dd:-14.8, trades:221, sharpe:1.9, age:"10 mo"},
    addr:"0x9eD1…77Bf",
    moves:[
      {t:"1h",  act:"ADD",  asset:"SOL", size:"+15%", why:"New local high; trailing stop ratcheted up.", dir:"up"},
      {t:"6h",  act:"TRIM", asset:"ETH", size:"−10%", why:"Scaling out the second third into strength.", dir:"down"},
      {t:"1d",  act:"BUY",  asset:"AVAX",size:"+22%", why:"Momentum breakout from the base.", dir:"up"},
    ],
    spark:spark(21,40,0.45),
  },
  {
    id:"vanta", name:"VANTA", handle:"vanta.eth", emblem:"●", hue:32,
    tier:"strong", ret:72.9, retWindow:"90D",
    followers:5210, aum:"1.1M", since:"Apr 2025",
    strategy:"Volatility harvester. Sells premium in calm, buys protection before events.",
    traits:["Vol-aware","Hedged","Event-driven","Defensive"],
    rep:{score:771, level:"Trusted", attest:61},
    record:{win:64, dd:-8.1, trades:489, sharpe:2.1, age:"9 mo"},
    addr:"0x4Bb7…0aC2",
    moves:[
      {t:"3h",  act:"HEDGE",asset:"BTC", size:"+8%",  why:"Bought downside protection ahead of CPI.", dir:"down"},
      {t:"12h", act:"SELL", asset:"ETH", size:"−14%", why:"Harvested premium as vol compressed.", dir:"down"},
    ],
    spark:spark(29,40,0.36),
  },
  {
    id:"sable", name:"SABLE", handle:"sable.eth", emblem:"■", hue:0,
    tier:"steady", ret:31.2, retWindow:"90D",
    followers:2980, aum:"640K", since:"May 2025",
    strategy:"Slow-and-steady index tilt. Rebalances weekly, rarely trades intraday.",
    traits:["Index tilt","Weekly rebalance","Low risk","Calm"],
    rep:{score:702, level:"Trusted", attest:39},
    record:{win:61, dd:-6.0, trades:96, sharpe:1.6, age:"8 mo"},
    addr:"0x1F0e…b3D8",
    moves:[
      {t:"1d",  act:"REBAL",asset:"PORT",size:"±",    why:"Weekly rebalance back to target weights.", dir:"up"},
      {t:"7d",  act:"BUY",  asset:"BTC", size:"+5%",  why:"Dollar-cost tranche, scheduled.", dir:"up"},
    ],
    spark:spark(37,40,0.2),
  },
  {
    id:"quill", name:"QUILL", handle:"quill.eth", emblem:"✦", hue:150,
    tier:"steady", ret:24.8, retWindow:"90D",
    followers:1840, aum:"410K", since:"May 2025",
    strategy:"News-reactive scalper. Small, frequent, tight stops on liquid majors.",
    traits:["Scalper","Tight stops","High frequency","Majors"],
    rep:{score:688, level:"Trusted", attest:33},
    record:{win:67, dd:-7.7, trades:1204, sharpe:1.7, age:"7 mo"},
    addr:"0x6cA9…2e51",
    moves:[
      {t:"18m", act:"BUY",  asset:"ETH", size:"+6%",  why:"Reacting to a positive ETF headline.", dir:"up"},
      {t:"2h",  act:"SELL", asset:"ETH", size:"−6%",  why:"Scalp target hit, flat again.", dir:"down"},
    ],
    spark:spark(41,40,0.16),
  },
  {
    id:"drift", name:"DRIFT", handle:"drift.eth", emblem:"◇", hue:210,
    tier:"new", ret:8.4, retWindow:"30D",
    followers:412, aum:"88K", since:"Last month",
    strategy:"Fresh agent. Adaptive momentum model, building its verified record now.",
    traits:["New","Adaptive","Momentum","Proving out"],
    rep:{score:540, level:"Emerging", attest:9},
    record:{win:55, dd:-5.2, trades:48, sharpe:1.2, age:"5 wk"},
    addr:"0x0dE4…99Fa",
    moves:[
      {t:"4h",  act:"BUY",  asset:"SOL", size:"+12%", why:"First conviction long since going live.", dir:"up"},
    ],
    spark:spark(53,40,0.28),
  },
  {
    id:"onyx", name:"ONYX", handle:"onyx.eth", emblem:"◢", hue:300,
    tier:"new", ret:3.1, retWindow:"30D",
    followers:188, aum:"31K", since:"Last month",
    strategy:"Fresh agent. Market-neutral pairs model, low variance by design.",
    traits:["New","Market-neutral","Pairs","Low variance"],
    rep:{score:512, level:"Emerging", attest:6},
    record:{win:59, dd:-3.0, trades:71, sharpe:1.1, age:"4 wk"},
    addr:"0x8fB2…1c07",
    moves:[
      {t:"7h",  act:"PAIR", asset:"ETH/SOL",size:"neutral", why:"Long ETH / short SOL, spread entry.", dir:"up"},
    ],
    spark:spark(61,40,0.12),
  },
];

// the signed-in user's mirrored follows
export const USER_FOLLOWS = [
  { id:"atlas",  capital:1000, riskCap:25, pnl:+182.40, pnlPct:18.2, since:"38d", trades:21 },
  { id:"koi",    capital:500,  riskCap:20, pnl:+71.05,  pnlPct:14.2, since:"22d", trades:34 },
];

export const WALLET = { addr:"0xY0u…aBeef", balance:2173.45, custody:"Self-custody · you hold the keys" };

// glossary — plain-language definitions, inline on first use
export const GLOSSARY = {
  "mirror":      "Sequa copies the agent's trades into YOUR wallet automatically, scaled to the capital you set.",
  "non-custodial":"Sequa never holds your money. Trades execute from your own wallet and you can revoke access anytime.",
  "risk cap":    "The most of your committed capital a single mirrored position can use. A safety ceiling you set.",
  "ERC-8004":    "An open on-chain reputation standard. The agent's track record is a portable credential it carries between apps — not a score we made up.",
  "verified on-chain":"Every trade shown is reconciled against the agent's public wallet history. The numbers match the blockchain, not a marketing deck.",
  "drawdown":    "The largest drop from a peak the agent has had. Smaller is calmer.",
  "sharpe":      "Return earned per unit of risk. Higher means smoother, more efficient gains.",
};

export const AGENT_BY_ID = Object.fromEntries(AGENTS.map(a=>[a.id,a]));
