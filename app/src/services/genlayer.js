import { createClient } from 'genlayer-js'
import { studionet } from 'genlayer-js/chains'
import { getAddress } from 'viem'

const endpoint = import.meta.env.VITE_STUDIO_URL || undefined

async function fetchChainTransactionFees() {
  const rpcUrl = endpoint || studionet.rpcUrls.default.http[0]
  const rpcCall = async (method) => {
    const response = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [] }),
    })
    if (!response.ok) throw new Error('RPC request failed: ' + response.status)
    const json = await response.json()
    if (json.error) throw new Error(json.error.message)
    return json.result
  }
  const [gasPrice, maxPriorityFeePerGas] = await Promise.all([
    rpcCall('eth_gasPrice'),
    rpcCall('eth_maxPriorityFeePerGas'),
  ])
  const toHex = (value) => '0x' + BigInt(value).toString(16)
  return {
    gasPrice: toHex(gasPrice),
    maxPriorityFeePerGas: toHex(maxPriorityFeePerGas),
    maxFeePerGas: toHex(BigInt(gasPrice) + BigInt(maxPriorityFeePerGas) * 2n),
  }
}

async function getChain() {
  try {
    const { transaction } = await fetchChainTransactionFees()
    return { ...studionet, transaction }
  } catch {
    return studionet
  }
}

let walletClient = null
let connectedAddress = null

export async function getReadClient() {
  const chain = await getChain()
  return createClient({ chain, ...(endpoint ? { endpoint } : {}) })
}

export async function connectWallet() {
  const provider = window.ethereum
  if (!provider?.request) throw new Error('Install an EVM wallet such as MetaMask or Rabby to continue.')
  const accounts = await provider.request({ method: 'eth_requestAccounts' })
  if (!accounts?.length) throw new Error('The wallet did not return an account.')
  const nextClient = createClient({
    chain: await getChain(),
    account: getAddress(accounts[0]),
    provider,
    ...(endpoint ? { endpoint } : {}),
  })
  // genlayer-js' connect() also installs the GenLayer snap via wallet_getSnaps /
  // wallet_requestSnaps, which not every EVM wallet supports (e.g., Rabby).
  // The chain switch and client setup already happened; keep the connection usable
  // even when the wallet rejects the snap requests.
  try {
    await nextClient.connect('studionet')
  } catch {
    /* Snap installation is optional for wallets that do not support the snaps API. */
  }
  walletClient = nextClient
  connectedAddress = getAddress(accounts[0])
  return { address: connectedAddress, client: walletClient }
}

export function getConnectedAddress() {
  return connectedAddress
}

export function getWalletClient() {
  return walletClient
}

export async function setWalletAddress(address) {
  walletClient = null
  connectedAddress = null
  if (!address || !window.ethereum) {
    connectedAddress = null
    walletClient = null
    return null
  }

  const nextClient = createClient({
    chain: await getChain(),
    account: getAddress(address),
    provider: window.ethereum,
    ...(endpoint ? { endpoint } : {}),
  })
  // genlayer-js' connect() also installs the GenLayer snap via wallet_getSnaps /
  // wallet_requestSnaps, which not every EVM wallet supports (e.g., Rabby).
  // The chain switch and client setup already happened; keep the connection usable
  // even when the wallet rejects the snap requests.
  try {
    await nextClient.connect('studionet')
  } catch {
    /* Snap installation is optional for wallets that do not support the snaps API. */
  }
  connectedAddress = getAddress(address)
  walletClient = nextClient
  return connectedAddress
}

export { isSuccessful } from 'genlayer-js'
