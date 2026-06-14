import { createRoot } from 'react-dom/client'
import { WagmiProvider } from 'wagmi'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './theme.css'
import { App } from './App.jsx'
import { wagmiConfig } from './chain/wagmi'
import { SequaLiveProvider } from './chain/SequaLive'

// One QueryClient for the app. wagmi v2 reads on-chain data through @tanstack/react-query, so both
// providers wrap App: WagmiProvider supplies the chain/transport/connectors, QueryClientProvider caches
// the reads. The live Sequa-agent reads run off the public RPC transport with NO wallet connected.
const queryClient = new QueryClient()

createRoot(document.getElementById('root')!).render(
  <WagmiProvider config={wagmiConfig}>
    <QueryClientProvider client={queryClient}>
      <SequaLiveProvider>
        <App />
      </SequaLiveProvider>
    </QueryClientProvider>
  </WagmiProvider>
)
