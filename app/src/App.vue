<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowUpRight, Fingerprint, Plus, Search, ShieldCheck, ClipboardList } from 'lucide-vue-next'
import { defineAsyncComponent } from 'vue'
const DataOrbit = defineAsyncComponent(() => import('./components/DataOrbit.vue'))
const RemotionSignal = defineAsyncComponent(() => import('./components/RemotionSignal.vue'))

const DEPLOYED_CONTRACT_ADDRESS = '0x29d9A24c64cc7054e9e926CcbB41B2Fe048A41ff'
const address = import.meta.env.VITE_CONTRACT_ADDRESS || DEPLOYED_CONTRACT_ADDRESS
const connected = computed(() => Boolean(address))
const account = ref(null)
const sceneSelection = ref(null)
const requests = ref([])
const search = ref('')
const selected = ref(null)
const purpose = ref('')
const clarifying = ref(null)
const clarificationPurpose = ref('')
const loading = ref(false)
const notice = ref('')
const publishOpen = ref(false)
const dialogElement = ref(null)
let returnFocusElement = null
const draft = ref({ title: '', description: '', version: '1.0', clauses: 'research: Non-commercial academic research\ncommercial: Commercial model training requires explicit approval\nprivacy: Do not attempt to identify individuals' })
const datasets = ref([{ id: 'demo-01', title: 'Community Health Survey', description: 'De-identified responses collected by a public health research network.', owner: 'Open Health Collective', version: '2.1', clauses: ['Academic research', 'No re-identification', 'Commercial use needs approval'], category: 'PUBLIC HEALTH' }])
const filtered = computed(() => datasets.value.filter(d => (d.title + ' ' + d.description).toLowerCase().includes(search.value.toLowerCase())))
const entries = value => value instanceof Map ? [...value.entries()] : Array.isArray(value) ? value.map((item, i) => [String(i), item]) : value && typeof value === 'object' ? Object.entries(value) : []
const object = value => value && typeof value === 'object' && !(value instanceof Map) ? value : Object.fromEntries(entries(value))
const asId = value => Number(value?.id ?? value)
const sameAddress = (left, right) => String(left || '').toLowerCase() === String(right || '').toLowerCase()
const clauseText = (request, id) => {
  const clause = request.dataset?.clauses?.find(item => String(typeof item === 'string' ? item : item.id) === String(id))
  return typeof clause === 'string' ? clause : clause?.text || id
}
const intentId = () => { if (!crypto.randomUUID) throw new Error('Secure intent IDs are unavailable in this browser.'); return crypto.randomUUID() }
const parseJson = (value, fallback = {}) => { try { return JSON.parse(value || JSON.stringify(fallback)) } catch { return fallback } }

async function read(functionName, args = []) {
  const { getReadClient } = await import('./services/genlayer')
  return getReadClient().readContract({ address, functionName, args })
}
async function load() {
  if (!connected.value) return
  try {
    const [rawDatasets, rawRequests] = await Promise.all([read('get_datasets'), read('get_requests')])
    datasets.value = entries(rawDatasets).map(([id, raw]) => {
      const d = object(raw)
      return { id: asId(d.id ?? id), title: d.title, description: d.description, owner: String(d.owner), version: d.license_version, clauses: parseJson(d.terms_json, []), category: 'DATASET' }
    })
    requests.value = entries(rawRequests).map(([id, raw]) => {
      const r = object(raw)
      return { ...r, id: asId(r.id ?? id), revision: asId(r.revision), assessment_id: asId(r.assessment_id), assessment: parseJson(r.assessment_json), purposeHistory: parseJson(r.purpose_history_json, []), dataset: datasets.value.find(d => Number(d.id) === Number(r.dataset_id)) }
    })
  } catch (error) { notice.value = 'Could not read DataPact state: ' + error.message }
}
async function transact(functionName, args, success, verify) {
  if (loading.value) return null
  if (!connected.value) { notice.value = 'You are viewing a sample. Deploy DataPact and set VITE_CONTRACT_ADDRESS to enable on-chain actions.'; return null }
  if (!account.value) { notice.value = 'Connect an EVM wallet before sending a transaction.'; return null }
  loading.value = true
  try {
    const { getWalletClient, getReadClient, isSuccessful } = await import('./services/genlayer')
    const client = getWalletClient()
    if (!client) throw new Error('Reconnect your wallet before sending this transaction.')
    const estimate = await client.estimateTransactionFeesForWrite({ address, functionName, args })
    const hash = await client.writeContract({
      address,
      functionName,
      args,
      fees: { distribution: estimate.distribution, feeValue: estimate.feeValue },
    })
    const receipt = await getReadClient().waitForTransactionReceipt({ hash, waitUntil: 'finalized', fullTransaction: true, interval: 3000, retries: 80 })
    if (!isSuccessful(receipt)) throw new Error('Finalized transaction did not execute successfully. ' + hash)
    const record = await verify()
    if (!record) throw new Error('Transaction finalized, but the expected state change could not be verified. ' + hash)
    await load()
    notice.value = success + ' Verified on-chain. ' + hash
    return record
  } catch (error) { notice.value = 'Transaction not verified: ' + error.message; return null }
  finally { loading.value = false }
}
async function connect() {
  try { const { connectWallet } = await import('./services/genlayer'); const result = await connectWallet(); account.value = result.address; notice.value = 'Wallet connected to GenLayer Studionet.'; await load() }
  catch (error) { notice.value = error.message || 'Wallet connection failed.' }
}
async function handleWalletAccounts(accounts) {
  const { setWalletAddress } = await import('./services/genlayer')
  try { account.value = await setWalletAddress(accounts?.[0] || null); await load(); if (!account.value) notice.value = 'Wallet disconnected.' }
  catch (error) { account.value = null; notice.value = error.message || 'Could not connect the selected account to GenLayer Studionet.' }
}
async function handleWalletChain() {
  if (!account.value) return
  const { setWalletAddress } = await import('./services/genlayer')
  try { account.value = await setWalletAddress(account.value); await load() }
  catch (error) { account.value = null; notice.value = error.message || 'Switch your wallet back to GenLayer Studionet.' }
}
async function request() {
  if (!purpose.value.trim()) return
  const intendedPurpose = purpose.value.trim(), intent = intentId(), datasetId = Number(selected.value.id)
  const result = await transact('request_access', [datasetId, intendedPurpose, intent], 'Request submitted.', async () => {
    const id = await read('get_intent_record', ['request', account.value, intent])
    const record = object(await read('get_request', [id]))
    return sameAddress(record.requester, account.value) && record.purpose === intendedPurpose && Number(record.dataset_id) === datasetId
  })
  if (result) { purpose.value = ''; selected.value = null }
}
async function publish() {
  const clauses = draft.value.clauses.split('\n').filter(Boolean).map(line => { const [id, ...text] = line.split(':'); return { id: id.trim(), text: text.join(':').trim() } })
  if (!draft.value.title.trim() || !draft.value.version.trim() || !clauses.length || clauses.some(c => !c.id || !c.text) || new Set(clauses.map(c => c.id)).size !== clauses.length) { notice.value = 'Add a name, license version, and unique clause IDs with text.'; return }
  const title = draft.value.title.trim(), version = draft.value.version.trim(), description = draft.value.description.trim(), intent = intentId()
  const result = await transact('publish_dataset', [title, description, version, clauses, intent], 'Dataset published.', async () => {
    const id = await read('get_intent_record', ['dataset', account.value, intent])
    const record = object(await read('get_dataset', [id]))
    return sameAddress(record.owner, account.value) && record.title === title && record.license_version === version && JSON.stringify(parseJson(record.terms_json, [])) === JSON.stringify(clauses)
  })
  if (result) publishOpen.value = false
}
async function assess(request) {
  const intent = intentId()
  return transact('assess_request', [request.id, request.revision, intent], 'Assessment completed.', async () => {
    const id = await read('get_intent_record', ['assessment:' + request.id, account.value, intent])
    const assessment = object(await read('get_assessment', [id]))
    return Number(assessment.request_id) === request.id && Number(assessment.revision) === request.revision && assessment.purpose === request.purpose ? assessment : null
  })
}
async function clarify(request) {
  if (!clarificationPurpose.value.trim()) return
  const purpose = clarificationPurpose.value.trim()
  const result = await transact('clarify_request', [request.id, request.revision, purpose], 'Purpose revision saved.', async () => {
    const current = object(await read('get_request', [request.id]))
    return Number(current.revision) === request.revision + 1 && current.purpose === purpose && current.status === 'pending_assessment'
  })
  if (result) { clarifying.value = null; clarificationPurpose.value = '' }
}
async function decide(request, grant) {
  if (grant) return transact('grant_access', [request.id, request.assessment_id], 'Permission grant recorded.', async () => {
    const [rawGrant, rawRequest] = await Promise.all([read('get_grant', [request.id]), read('get_request', [request.id])])
    const g = object(rawGrant), r = object(rawRequest)
    return r.status === 'granted' && Number(r.assessment_id) === request.assessment_id && Number(g.revision) === request.revision && Number(g.assessment_id) === request.assessment_id && g.purpose === request.purpose && sameAddress(g.requester, request.requester) && sameAddress(g.owner, account.value)
  })
  return transact('reject_access', [request.id, request.revision], 'Request rejected.', async () => {
    const current = object(await read('get_request', [request.id]))
    return current.status === 'rejected' && Number(current.revision) === request.revision
  })
}
async function cancel(request) {
  return transact('cancel_request', [request.id, request.revision], 'Request cancelled.', async () => {
    const current = object(await read('get_request', [request.id]))
    return current.status === 'cancelled' && Number(current.revision) === request.revision
  })
}
async function toggleHistory(request) {
  if (request.history) { request.historyOpen = !request.historyOpen; return }
  try { request.history = entries(await read('get_assessment_history', [request.id])).map(([, raw]) => object(raw)); request.historyOpen = true }
  catch (error) { notice.value = 'Could not load assessment history: ' + error.message }
}
function closeDialog() {
  selected.value = null
  clarifying.value = null
  publishOpen.value = false
}
function handleDialogKeys(event) {
  if (!dialogElement.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    closeDialog()
    return
  }
  if (event.key !== 'Tab') return
  const focusable = [...dialogElement.value.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
  if (!focusable.length) { event.preventDefault(); dialogElement.value.focus(); return }
  const first = focusable[0], last = focusable[focusable.length - 1]
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
}
watch([selected, clarifying, publishOpen], async (values, previous) => {
  const isOpen = Boolean(values[0] || values[1] || values[2])
  const wasOpen = Boolean(previous[0] || previous[1] || previous[2])
  if (isOpen && !wasOpen) {
    returnFocusElement = document.activeElement
    await nextTick()
    dialogElement.value?.querySelector('input, textarea, button:not([disabled])')?.focus()
  } else if (!isOpen && wasOpen) {
    await nextTick()
    returnFocusElement?.focus?.()
    returnFocusElement = null
  }
})
onMounted(async () => {
  window.addEventListener('keydown', handleDialogKeys)
  await load()
  const provider = window.ethereum
  provider?.on?.('accountsChanged', handleWalletAccounts)
  provider?.on?.('chainChanged', handleWalletChain)
  if (provider?.request) {
    try { await handleWalletAccounts(await provider.request({ method: 'eth_accounts' })) } catch { /* A read-only session remains available when wallet discovery fails. */ }
  }
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleDialogKeys)
  window.ethereum?.removeListener?.('accountsChanged', handleWalletAccounts)
  window.ethereum?.removeListener?.('chainChanged', handleWalletChain)
})
</script>
<template>
  <div class="shell">
    <header class="topbar">
      <a class="brand" href="#top"><span class="brand-icon"><Fingerprint :size="19" /></span> datapact<span class="period">.</span></a>
      <nav><a class="nav-active" href="#explore">Explore data</a><a href="#requests">Requests</a><a href="#how">How it works</a></nav>
      <div class="top-actions">
        <span class="network"><i></i>GenLayer Studionet</span>
        <button v-if="!account" class="account-button connect-button" @click="connect"><span class="connect-full">Connect wallet</span><span class="connect-short">Connect</span><ArrowUpRight :size="14" /></button>
        <span v-else class="account-chip"><i></i>{{ String(account).slice(0, 6) }}…{{ String(account).slice(-4) }}</span>
        <button class="primary" @click="publishOpen = true"><Plus :size="16" /> Publish dataset</button>
      </div>
    </header>
    <main id="top">
      <section class="hero">
        <div class="hero-copy">
          <div class="eyebrow"><span></span> A PUBLIC RECORD OF PERMISSION</div>
          <h1>Data has a source.<br /><em>Use it with permission.</em></h1>
          <p>Give dataset owners a clear way to publish terms. Give researchers a clear way to explain their work. Let every yes carry its scope.</p>
          <a class="hero-link" href="#explore">Explore community data <ArrowUpRight :size="15" /></a>
          <div class="hero-trust"><span><i></i>Consent first</span><span><i></i>Owner decides</span><span><i></i>On-chain record</span></div>
        </div>
        <div class="hero-visual">
          <div class="scene-index"><span>DATASET / 0001</span><span>LIVE LICENSE MAP</span></div>
          <DataOrbit @select="sceneSelection = $event" />
          <div class="scene-selection" :class="{ 'has-selection': sceneSelection }"><span class="selection-dot"></span><span>{{ sceneSelection?.label || 'MOVE THROUGH THE DATA PACT' }}</span><b>{{ sceneSelection ? 'NODE SELECTED' : '3 ACTIVE NODES' }}</b></div>
          <div class="signal-overlay"><RemotionSignal /></div>
          <div class="scene-caption">{{ sceneSelection?.id === 'purpose' ? 'Declared intent' : sceneSelection?.id === 'license' ? 'Published terms' : sceneSelection?.id === 'source' ? 'Dataset provenance' : 'Source · terms · purpose' }} <span>— click any node</span></div>
        </div>
        <div class="hero-index"><span>OPEN DATA, FAIR USE</span><div></div><span>GENLAYER · STUDIONET</span></div>
      </section>
      <section id="explore" class="library">
        <div class="section-head"><div><div class="eyebrow muted">THE COMMUNITY LIBRARY</div><h2>Find data. <em>Know the terms.</em></h2></div><button class="text-button" @click="publishOpen = true">Share your dataset <ArrowUpRight :size="15" /></button></div>
        <div class="toolbar"><label class="search"><Search :size="17" /><input v-model="search" placeholder="Search datasets or topics..." /></label><span class="count">{{ connected ? '' : 'SAMPLE LIBRARY · ' }}{{ filtered.length }} DATASET{{ filtered.length === 1 ? '' : 'S' }}</span></div>
        <div class="cards">
          <article v-for="d in filtered" :key="d.id" class="card">
            <div class="card-meta"><span>{{ d.category }}</span><span>LICENSE {{ d.version }}</span></div>
            <h3>{{ d.title }}</h3><p class="description">{{ d.description }}</p>
            <div class="terms"><span v-for="term in d.clauses" :key="typeof term === 'string' ? term : term.id"><ShieldCheck :size="13" /> {{ typeof term === 'string' ? term : term.text }}</span></div>
            <div class="card-bottom"><span class="owner"><b>{{ (d.owner || 'O').slice(0, 1) }}</b>{{ d.owner }}</span><button class="request-button" @click="selected = d">Request access <ArrowUpRight :size="14" /></button></div>
          </article>
          <div v-if="!filtered.length" class="empty">No datasets match that search yet.</div>
        </div>
      </section>
      <section id="requests" class="requests-section">
        <div class="section-head"><div><div class="eyebrow muted">ON-CHAIN ACTIVITY</div><h2>Requests <em>and decisions.</em></h2></div><button class="text-button" @click="load"><ClipboardList :size="15" /> Refresh requests</button></div>
        <div v-if="requests.length" class="request-list">
          <article v-for="r in requests" :key="r.id" class="request-row">
            <div class="request-info">
              <span class="request-id">REQUEST {{ String(r.id).padStart(3, '0') }} · REVISION {{ r.revision }}</span>
              <h3>{{ r.dataset?.title || 'Dataset #' + r.dataset_id }}</h3><p>{{ r.purpose }}</p>
              <div v-if="r.assessment?.result" class="assessment-card">
                <div class="assessment-heading"><strong class="assessment-result" :class="'result-' + r.assessment.result">{{ r.assessment.result }}</strong><span>Assessment of the declared purpose against every published clause.</span></div>
                <div class="clause-assessments"><div v-for="row in r.assessment.clauses" :key="row.id" class="clause-assessment"><span>{{ clauseText(r, row.id) }}</span><b :class="'clause-' + row.status">{{ row.status }}</b></div></div>
                <small>Assessment is a review aid. Only the dataset owner can grant permission.</small>
              </div>
              <div v-if="r.status === 'granted'" class="grant-note">Permission recorded for license {{ r.dataset?.version }} and the purpose shown above.</div>
              <div v-if="r.historyOpen" class="assessment-history">
                <h4>Assessment history</h4>
                <div v-for="item in r.history || []" :key="item.id" class="history-entry"><span>Revision {{ item.revision }} · {{ item.license_version }} · assessment #{{ item.id }}</span><b>{{ parseJson(item.assessment_json).result || 'unavailable' }}</b></div>
                <p v-if="!r.history?.length">No assessments have been recorded for this request.</p>
              </div>
            </div>
            <div class="request-controls">
              <span class="status" :class="r.status">{{ r.status.replaceAll('_', ' ') }}</span>
              <button v-if="r.status === 'pending_assessment'" class="request-button" :disabled="loading || !account" @click="assess(r)">Run assessment <ArrowUpRight :size="14" /></button>
              <template v-if="sameAddress(r.dataset?.owner, account) && ['awaiting_owner', 'assessment_unclear'].includes(r.status)">
                <button v-if="r.assessment?.result === 'compatible'" class="approve-button" :disabled="loading" @click="decide(r, true)">Grant permission</button>
                <button class="decline-button" :disabled="loading" @click="decide(r, false)">Decline</button>
              </template>
              <button v-if="sameAddress(r.requester, account) && r.status === 'assessment_unclear'" class="request-button" :disabled="loading" @click="clarifying = r; clarificationPurpose = r.purpose">Clarify purpose</button>
              <button v-if="sameAddress(r.requester, account) && ['pending_assessment', 'assessment_unclear', 'awaiting_owner'].includes(r.status)" class="decline-button" :disabled="loading" @click="cancel(r)">Cancel request</button>
              <span v-if="r.status === 'awaiting_owner' && !sameAddress(r.dataset?.owner, account)" class="owner-note">Waiting for dataset owner</span>
              <button class="history-button" :disabled="!account" @click="toggleHistory(r)">{{ r.historyOpen ? 'Hide' : 'View' }} assessment history</button>
            </div>
          </article>
        </div>
        <div v-else class="empty request-empty">No on-chain requests yet. Publish a dataset or request access to start the review.</div>
      </section>
      <section id="how" class="process">
        <div><div class="eyebrow muted">A MORE HUMAN DATA ECONOMY</div><h2>Permission is<br /><em>a conversation.</em></h2><p>Clear terms help researchers and dataset owners work together without guesswork.</p></div>
        <div class="steps">
          <div class="step"><b>01</b><div><h3>Owner publishes terms</h3><p>Each dataset has a visible license version and specific usage clauses.</p></div><ShieldCheck :size="17" /></div>
          <div class="step"><b>02</b><div><h3>You explain your purpose</h3><p>Describe your project so it can be compared with the owner's terms.</p></div><ShieldCheck :size="17" /></div>
          <div class="step"><b>03</b><div><h3>Owner decides</h3><p>Validators agree on the clause outcomes. The owner grants or declines access.</p></div><ShieldCheck :size="17" /></div>
        </div>
      </section>
      <footer><a class="brand" href="#top"><span class="brand-icon"><Fingerprint :size="17" /></span> datapact<span class="period">.</span></a><span>Built for consent, clarity, and community.</span><span>Powered by GenLayer</span></footer>
    </main>
    <div v-if="selected" class="overlay" @click.self="selected = null"><section ref="dialogElement" class="dialog" role="dialog" aria-modal="true" aria-labelledby="access-dialog-title" tabindex="-1"><button class="close" aria-label="Close dialog" @click="selected = null">×</button><div class="eyebrow muted">ACCESS REQUEST · LICENSE {{ selected.version }}</div><h2 id="access-dialog-title">{{ selected.title }}</h2><p class="dialog-copy">Tell the dataset owner how you plan to use this data. Your request will be checked against the published terms.</p><label class="field">YOUR INTENDED USE<textarea v-model="purpose" placeholder="I am studying... The data will be used to..."></textarea></label><div class="caveat"><ShieldCheck :size="16" /> An assessment does not grant permission. The dataset owner makes the final decision.</div><button class="primary wide" :disabled="loading || !purpose.trim()" @click="request">{{ loading ? 'Submitting…' : 'Submit access request' }} <ArrowUpRight :size="15" /></button></section></div>
    <div v-if="clarifying" class="overlay" @click.self="clarifying = null"><section ref="dialogElement" class="dialog" role="dialog" aria-modal="true" aria-labelledby="clarify-dialog-title" tabindex="-1"><button class="close" aria-label="Close dialog" @click="clarifying = null">×</button><div class="eyebrow muted">REQUEST {{ String(clarifying.id).padStart(3, '0') }} · REVISION {{ clarifying.revision }}</div><h2 id="clarify-dialog-title">Clarify your purpose</h2><p class="dialog-copy">The assessment marked at least one clause unclear. Add details so validators can reassess every clause. The earlier assessment will remain in the history.</p><label class="field">REVISED INTENDED USE<textarea v-model="clarificationPurpose" placeholder="Add the missing details about your project..."></textarea></label><button class="primary wide" :disabled="loading || !clarificationPurpose.trim() || clarificationPurpose.trim() === clarifying.purpose" @click="clarify(clarifying)">{{ loading ? 'Saving…' : 'Save revised purpose' }} <ArrowUpRight :size="15" /></button></section></div>
    <div v-if="publishOpen" class="overlay" @click.self="publishOpen = false"><section ref="dialogElement" class="dialog" role="dialog" aria-modal="true" aria-labelledby="publish-dialog-title" tabindex="-1"><button class="close" aria-label="Close dialog" @click="publishOpen = false">×</button><div class="eyebrow muted">CONTRIBUTE TO THE LIBRARY</div><h2 id="publish-dialog-title">Publish a dataset</h2><p class="dialog-copy">Add a description and explicit license clauses. Keep dataset files off-chain.</p><label class="field">DATASET NAME<input v-model="draft.title" placeholder="Community air quality readings" /></label><label class="field">DESCRIPTION<textarea v-model="draft.description" placeholder="What does this dataset contain?"></textarea></label><label class="field">LICENSE VERSION<input v-model="draft.version" /></label><label class="field">TERMS, ONE ID: CLAUSE PER LINE<textarea v-model="draft.clauses"></textarea></label><button class="primary wide" :disabled="loading || !draft.title.trim()" @click="publish">{{ loading ? 'Publishing…' : 'Publish license' }} <ArrowUpRight :size="15" /></button></section></div>
    <div v-if="notice" class="toast" role="status"><span>{{ notice }}</span><button aria-label="Dismiss notification" @click="notice = ''">�</button></div>
  </div>
</template>
