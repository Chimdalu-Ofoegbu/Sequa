// chain/SequaLive.tsx
// The ONE place the live agent (147) merges into the app's agent map. useSequaAgent() can only run under
// the Wagmi/Query providers, and many components read agents by id — so we hydrate ONCE here and expose:
//   • liveAgent      — the AGENTS[]-shaped real agent (id "sequa")
//   • agentById(id)  — AGENT_BY_ID lookup that also resolves "sequa" to the live agent
//   • allAgents      — [liveAgent, ...mockAgents] so the leaderboard can feature 147 on top
//
// This keeps data.jsx (the mock showcase field) untouched while making the real agent a first-class,
// centrally-merged entry. Components call useSequaLive() instead of importing AGENT_BY_ID directly for
// the merged view.

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { AGENTS, AGENT_BY_ID } from '../data.jsx';
import { useSequaAgent, type SequaAgent } from './useSequaAgent';
import { SEQUA_AGENT_KEY } from './agentId';

interface SequaLiveValue {
  liveAgent: SequaAgent;
  /** All agents with the live agent featured first, then the mock showcase cast. */
  allAgents: any[];
  /** AGENT_BY_ID lookup that also resolves the live "sequa" id. */
  agentById: (id: string | null | undefined) => any;
}

const Ctx = createContext<SequaLiveValue | null>(null);

export function SequaLiveProvider({ children }: { children: ReactNode }) {
  const liveAgent = useSequaAgent();

  const value = useMemo<SequaLiveValue>(() => {
    const allAgents = [liveAgent, ...AGENTS];
    const agentById = (id: string | null | undefined) => {
      if (!id) return null;
      if (id === SEQUA_AGENT_KEY) return liveAgent;
      return AGENT_BY_ID[id] ?? null;
    };
    return { liveAgent, allAgents, agentById };
  }, [liveAgent]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSequaLive(): SequaLiveValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSequaLive must be used within <SequaLiveProvider>');
  return v;
}
