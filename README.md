# DataPact

**Versioned dataset licensing for AI — dataset owners publish use terms, buyers declare a purpose, GenLayer validators match the purpose against the clauses, and the owner grants or rejects access on-chain.**

DataPact lets dataset owners publish versioned use terms and lets prospective users request permission with a declared purpose. GenLayer validators compare that purpose with each published clause. The dataset owner makes the final grant or rejection, and the assessment plus decision remain auditable on-chain.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

---

## Table of contents

- [What is DataPact?](#what-is-datapact)
- [Trust model and scope](#trust-model-and-scope)
- [Workflow](#workflow)
- [Contract interface](#contract-interface)
- [Running the checks](#running-the-checks)
- [Deployment](#deployment)
- [Run the app](#run-the-app)
- [Project structure](#project-structure)
- [MVP limitations](#mvp-limitations)

---

## What is DataPact?

DataPact is a consent and licensing layer for datasets used by AI projects. The core flow:

| Step | Who | What happens |
| --- | --- | --- |
| 1. Publish | Dataset owner | Publishes a dataset with a title, description, license version, and 1–32 mandatory clauses. |
| 2. Request | Requester | Submits a purpose statement for the dataset. |
| 3. Assess | Anyone | Validators compare the declared purpose against every clause and must agree on each clause's outcome. |
| 4. Decide | Dataset owner | Grants or rejects the access, based on the agreed clause outcomes. |

The contract consensus-binds the request, purpose revision, dataset, license version, stored terms, and canonical status for every mandatory clause. A missing or conflicting validator result fails instead of silently approving.

## Trust model and scope

- A grant requires an authenticated dataset-owner transaction.
- A grant snapshots the license version, terms, purpose, and assessment used, so the on-chain record shows the exact scope that was granted.
- Requesters may clarify an unclear purpose; the earlier assessment stays in the history.
- Either party can close an unresolved request through its authorized `cancel_request` or `reject_access` action.
- The MVP assesses declared intent only. It does not fetch, validate, or prove dataset evidence, ownership, identity, or later compliance.
- It cannot enforce license restrictions after data is delivered, and its assessment is not legal advice.
- The actual permission is the owner's on-chain grant, with its recorded scope.

## Workflow

1. The dataset owner publishes a title, description, license version, and 1–32 mandatory clauses as JSON objects with unique IDs and text.
2. A requester submits a purpose statement.
3. Anyone may trigger an assessment. Validators must agree on every clause's `satisfied`, `violated`, or `unclear` status. The overall category is derived deterministically:
   - any `violated` clause → `incompatible`
   - otherwise any `unclear` clause → `unclear`
   - otherwise → `compatible`
4. If unclear, only the requester can revise the purpose. Each assessment and purpose revision stays available in history.
5. Only the dataset owner can grant a compatible assessment or reject the request. A grant snapshots the license version, terms, purpose, and assessment used.

## Contract interface

The contract is `contracts/data_pact.py`.

### Public writes

| Function | Signature |
| --- | --- |
| `publish_dataset` | `publish_dataset(title, description, license_version, terms, intent_id)` — `terms` is a list of `{id, text}` clause objects |
| `request_access` | `request_access(dataset_id, purpose, intent_id)` |
| `assess_request` | `assess_request(request_id, expected_revision, intent_id)` |
| `clarify_request` | `clarify_request(request_id, expected_revision, purpose)` |
| `grant_access` | `grant_access(request_id, expected_assessment_id)` |
| `reject_access` | `reject_access(request_id, expected_revision)` |
| `cancel_request` | `cancel_request(request_id, expected_revision)` |

### Views

`get_datasets`, `get_requests`, `get_dataset`, `get_request`, `get_grant`, `get_assessment`, `get_assessment_history`, and `get_intent_record`.

Each publishing, request, and assessment transaction uses a sender-scoped intent ID so the app can read back the exact operation's record after finalization.

## Running the checks

Install Python dependencies with `pip install -r requirements.txt` and run:

```bash
pytest -q test/test_contract_logic.py
```

This is the source-level adversarial harness. It tests authorization, stale revisions, replayed intents, validator disagreements, clause completeness, grants, and assessment history. The harness is not a GenVM execution or distributed-consensus test.

The Direct Mode suite in `test/test_data_pact.py` can be run with `gltest test/` where the pinned GenVM runner bundle is available. The pinned version is `v0.3.0-rc7`; the bundle is published at `https://github.com/genlayerlabs/genvm/releases/download/v0.3.0-rc7/genvm-runners-all.tar.xz` (note: it lives in the retired `genvm` repo, not `genvm-manager`). Place it in gltest's bundle cache as `~/.cache/gltest-direct/bundles-v2/genvm-universal-v0.3.0-rc7.tar.xz` (or let gltest fetch it there). It uses the GenLayer Direct Mode toolchain; runner availability depends on the upstream release artifact.

Run:

```bash
genvm-lint check contracts/data_pact.py
```

to validate the contract. The dependency in the contract header is pinned to the GenLayer version recognized by the current linter.

## Deployment

The current DataPact deployment is on GenLayer Studionet (chain ID `61999`):

- Contract address: `0x29d9A24c64cc7054e9e926CcbB41B2Fe048A41ff`
- The deployment and tested writes were signed by the project operator's authorized `meme-deploy` account.
- Older deployments are not compatible with the current ABI.

Deployment checks (see `artifacts/onchain-results.json`):

- deployed code is readable
- collection views expose current deployment state
- existing deployment state is reused
- readback dataset matches committed E2E record
- readback granted request
- readback cancelled request
- readback rejected request
- readback revised awaiting-owner request
- readback preserves assessment history
- readback grant snapshot
- readback exact dataset intent
- readback exact request intent

## Run the app

1. Set up GenLayer Studio using the [official tooling guide](https://docs.genlayer.com/developers/intelligent-contracts/tooling-setup).
2. The app targets the deployment address above by default. To target a different deployment, set `VITE_CONTRACT_ADDRESS` in `app/.env`; `VITE_STUDIO_URL` defaults to `https://studio.genlayer.com/api`.
3. Run `npm install` and `npm run dev` in `app`.

The landing page uses Three.js for the interactive data/license/purpose map and Remotion Player for its permission sequence. Wallet access uses an EIP-1193 browser wallet and `genlayer-js` on Studionet. Wallet compatibility: the app works with any EIP-1193 wallet (MetaMask, Rabby, etc.). Snap installation (`wallet_getSnaps` / `wallet_requestSnaps`) is optional and skipped gracefully on wallets that do not support the snaps API. Writes wait for a finalized successful receipt and then confirm the expected contract state. `node test/onchain_e2e.mjs` exercises the deployed workflow and adversarial cases. On-chain E2E writes were signed by one authorized account, so they do not establish multi-wallet authorization; caller isolation is covered in the source-level harness.

Remotion displays its license notice in the player. Review Remotion's current license terms before shipping the app or removing that notice.

## Project structure

```text
.
├── contracts/          # GenLayer contract (data_pact.py)
├── config/             # GenLayer config
├── deploy/             # deploy script (deployScript.ts)
├── tools/              # calldata / transaction / response helpers
├── test/               # contract logic tests and the on-chain e2e script
├── app/                # Vue 3 + Vite frontend
│   └── src/            # App.vue, DataOrbit (Three.js scene), Remotion signal, genlayer service
├── requirements.txt
├── package.json
└── tsconfig.json
```

## MVP limitations

This MVP assesses declared intent only. It does not fetch, validate, or prove dataset evidence, ownership, identity, or later compliance. It cannot enforce license restrictions after data is delivered, and its assessment is not legal advice. The actual permission is the owner's on-chain grant, with its recorded scope.
