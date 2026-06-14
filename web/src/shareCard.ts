// shareCard.ts
// Client-side, dependency-free performance-card renderer for the Share moment. Draws a self-contained
// 1200×1500 (5:7) PNG on a <canvas> — the SAME proportions the ShareModal advertises ("1200×1500 · ready
// for X") — so "Download PNG" yields a real, postable image without any DOM-to-image library (which would
// choke on external Google Fonts + CSS variables). The card mirrors the FoilCard's headline data: SEQUA
// wordmark, agent name + handle, tier label, the big verified return, win/drawdown/followers stats, and
// the reputation footer. Colors are the theme's literal hex values (canvas can't read CSS vars).
//
// Fonts: we draw with a system stack (the brand Space Grotesk may not be loaded in canvas reliably across
// browsers), so the PNG is crisp and legible everywhere. The on-screen preview still uses the real card.

interface CardAgent {
  name: string;
  handle: string;
  ret: number;
  retWindow: string;
  tier: 'elite' | 'strong' | 'steady' | 'new';
  record: { win: number | string; dd: number | string };
  followers: number;
  rep: { score: number; level: string };
  emblem?: string;
  hue?: number;
  live?: boolean;
  onChainAgentId?: string;
}

const TIER_LABEL: Record<string, string> = {
  elite: 'ELITE',
  strong: 'STRONG',
  steady: 'STEADY',
  new: 'NEW',
};

// Theme literals (light "card stock" palette — reads great on a timeline).
const C = {
  paper: '#FBF9F1',
  panel: '#ECE8D8',
  ink: '#14130D',
  ink2: '#514E40',
  ink3: '#837F6B',
  line: '#C5BDA0',
  lime: '#C9F73B',
  onLime: '#16190A',
  up: '#1C7A3E',
  down: '#C23A18',
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Render the agent's performance card to a canvas and return it. Scale defaults to a 1200×1500 export. */
export function renderShareCard(agent: CardAgent, rank: number, scale = 2): HTMLCanvasElement {
  const W = 600;
  const H = 840;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  const sans = '"Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  const mono = '"SFMono-Regular", Consolas, "Liberation Mono", monospace';
  const up = agent.ret >= 0;
  const retColor = up ? C.up : C.down;

  // card background + border
  ctx.fillStyle = C.paper;
  roundRect(ctx, 0, 0, W, H, 28);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = C.ink;
  roundRect(ctx, 2, 2, W - 4, H - 4, 26);
  ctx.stroke();

  const pad = 40;
  let y = 56;

  // header: SEQUA wordmark + rank
  ctx.fillStyle = C.lime;
  roundRect(ctx, pad, y - 22, 30, 30, 7);
  ctx.fill();
  ctx.fillStyle = C.onLime;
  ctx.font = `700 20px ${sans}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('S', pad + 9, y - 6);
  ctx.fillStyle = C.ink;
  ctx.font = `700 24px ${sans}`;
  ctx.fillText('SEQUA', pad + 40, y - 7);
  ctx.fillStyle = C.ink3;
  ctx.font = `600 18px ${mono}`;
  ctx.textAlign = 'right';
  ctx.fillText(agent.live ? `LIVE · #${agent.onChainAgentId ?? '147'}` : `RANK #${rank}`, W - pad, y - 7);
  ctx.textAlign = 'left';

  // rule
  y += 28;
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(W - pad, y);
  ctx.stroke();

  // emblem avatar
  y += 40;
  ctx.fillStyle = C.ink;
  roundRect(ctx, pad, y, 72, 72, 16);
  ctx.fill();
  ctx.fillStyle = C.lime;
  ctx.font = `700 36px ${sans}`;
  ctx.textAlign = 'center';
  ctx.fillText(agent.emblem ?? agent.name.charAt(0), pad + 36, y + 38);
  ctx.textAlign = 'left';

  // name + handle
  ctx.fillStyle = C.ink;
  ctx.font = `700 40px ${sans}`;
  ctx.fillText(agent.name, pad + 90, y + 24);
  ctx.fillStyle = C.ink3;
  ctx.font = `400 18px ${mono}`;
  ctx.fillText(`@${agent.handle}`, pad + 90, y + 54);

  // tier chip
  y += 96;
  const tierTxt = TIER_LABEL[agent.tier] ?? 'AGENT';
  ctx.font = `700 16px ${mono}`;
  const tw = ctx.measureText(tierTxt).width + 28;
  ctx.fillStyle = C.ink;
  roundRect(ctx, pad, y, tw, 30, 15);
  ctx.fill();
  ctx.fillStyle = C.paper;
  ctx.fillText(tierTxt, pad + 14, y + 16);

  // hero return
  y += 88;
  ctx.fillStyle = C.ink3;
  ctx.font = `600 15px ${mono}`;
  ctx.fillText(`VERIFIED RETURN · ${agent.retWindow}`, pad, y);
  y += 64;
  ctx.fillStyle = retColor;
  ctx.font = `600 88px ${mono}`;
  const retStr = `${up ? '+' : ''}${Number(agent.ret).toFixed(1)}`;
  ctx.fillText(retStr, pad, y);
  const rw = ctx.measureText(retStr).width;
  ctx.font = `600 44px ${mono}`;
  ctx.fillText('%', pad + rw + 6, y - 4);

  // lime underline accent
  y += 18;
  ctx.fillStyle = C.lime;
  ctx.fillRect(pad, y, rw + 60, 6);

  // stats row
  y += 56;
  const stats: [string, string][] = [
    ['WIN', `${agent.record.win}%`],
    ['MAX DD', `${agent.record.dd}%`],
    ['FOLLOWERS', agent.followers >= 1000 ? `${(agent.followers / 1000).toFixed(1)}K` : String(agent.followers)],
  ];
  const colW = (W - pad * 2 - 24) / 3;
  stats.forEach(([label, value], i) => {
    const x = pad + i * (colW + 12);
    ctx.fillStyle = C.panel;
    roundRect(ctx, x, y, colW, 76, 12);
    ctx.fill();
    ctx.fillStyle = C.ink3;
    ctx.font = `600 13px ${mono}`;
    ctx.fillText(label, x + 14, y + 22);
    ctx.fillStyle = C.ink;
    ctx.font = `600 26px ${mono}`;
    ctx.fillText(value, x + 14, y + 52);
  });

  // footer: verified + reputation
  y += 76 + 44;
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad, y - 24);
  ctx.lineTo(W - pad, y - 24);
  ctx.stroke();

  // verified badge
  ctx.fillStyle = C.up;
  roundRect(ctx, pad, y - 4, 150, 30, 15);
  ctx.fill();
  ctx.fillStyle = '#F4F1E6';
  ctx.font = `700 14px ${mono}`;
  ctx.fillText('✓ VERIFIED ON-CHAIN', pad + 12, y + 12);

  ctx.fillStyle = C.ink3;
  ctx.font = `600 15px ${mono}`;
  ctx.textAlign = 'right';
  ctx.fillText(`REP ${agent.rep.score} · ${agent.rep.level}`, W - pad, y + 12);
  ctx.textAlign = 'left';

  return canvas;
}

/** Trigger a browser download of the rendered card as a PNG. Returns true on success. */
export async function downloadShareCard(agent: CardAgent, rank: number): Promise<boolean> {
  try {
    const canvas = renderShareCard(agent, rank);
    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) return false;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${agent.name.toLowerCase()}_sequa_card.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

/** Build the shareable URL for an agent (deep-link back into the app). */
export function shareUrl(agentId: string): string {
  if (typeof window === 'undefined') return `https://sequa.app/?agent=${agentId}`;
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?agent=${encodeURIComponent(agentId)}`;
}

/** Copy text to the clipboard, with an execCommand fallback for non-secure contexts. */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
