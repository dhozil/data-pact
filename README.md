# DataPact

DataPact lets dataset owners publish versioned use terms and lets prospective users request permission with a declared purpose. GenLayer validators compare that purpose with each published clause. The dataset owner makes the final grant or rejection, and the assessment plus decision remain auditable on-chain.

## Trust model and scope

The contract consensus-binds the request, purpose revision, dataset, license version, stored terms, and canonical status for every mandatory clause. A missing or conflicting validator result fails instead of silently approving. A grant requires an authenticated dataset-owner transaction and stores the exact assessed purpose, assessment ID, and terms snapshot. Requesters may clarify an unclear purpose, while either party can close an unresolved request through its authorized cancel or reject action.

This MVP assesses declared intent only. It does not fetch, validate, or prove dataset evidence, ownership, identity, or later compliance. It cannot enforce license restrictions after data is delivered, and its assessment is not legal advice. The actual permission is the owner's on-chain grant, with its recorded scope.

## Workflow

1. The dataset owner publishes a title, description, license version, and 1–32 mandatory clauses as JSON objects with unique IDs and text.
2. A requester submits a purpose statement.
3. Anyone may trigger an assessment. Validators must agree on every clause's `satisfied`, `violated`, or `unclear` status. The overall category is derived deterministically: any violation is incompatible; otherwise any unclear clause is unclear; otherwise compatible.
4. If unclear, only the requester can revise the purpose. Each assessment and purpose revision stays available in history.
5. Only the dataset owner can grant a compatible assessment or reject the request. A grant snapshots the license version, terms, purpose, and assessment used.

## Contract interface

The contract is `contracts/data_pact.py`. Public writes:

- `publish_dataset(title, description, license_version, terms, intent_id)` where `terms` is a list of `{id, text}` clause objects
- `request_access(dataset_id, purpose, intent_id)`
- `assess_request(request_id, expected_revision, intent_id)`
- `clarify_request(request_id, expected_revision, purpose)`
- `grant_access(request_id, expected_assessment_id)`
- `reject_access(request_id, expected_revision)`
- `cancel_request(request_id, expected_revision)`

Views include `get_datasets`, `get_requests`, `get_dataset`, `get_request`, `get_grant`, `get_assessment`, `get_assessment_history`, and `get_intent_record`. Each publishing, request, and assessment transaction uses a sender-scoped intent ID so the app can read back the exact operation's record after finalization.

## Checks

Install Python dependencies with `pip install -r requirements.txt` and run `pytest -q test/test_contract_logic.py` for the source-level adversarial harness. It tests authorization, stale revisions, replayed intents, validator disagreements, clause completeness, grants, and assessment history. The harness is not a GenVM execution or distributed-consensus test.

The Direct Mode suite in `test/test_data_pact.py` can be run with `gltest test/` where the pinned GenVM runner bundle is available. It uses the GenLayer Direct Mode toolchain; runner availability depends on the upstream release artifact.

Run `genvm-lint check contracts/data_pact.py` to validate the contract. The dependency in the contract header is pinned to the GenLayer version recognized by the current linter.

## Run the app

1. Set up GenLayer Studio using the [official tooling guide](https://docs.genlayer.com/developers/intelligent-contracts/tooling-setup).
2. The current deployment is `0x29d9A24c64cc7054e9e926CcbB41B2Fe048A41ff` on Studionet (chain ID `61999`). The deployment and tested writes were signed by the project operator's authorized `meme-deploy` account. Older deployments are not compatible with the current ABI.
3. Set `VITE_CONTRACT_ADDRESS` to the current deployment in `app/.env`. `VITE_STUDIO_URL` defaults to `https://studio.genlayer.com/api`.
4. Run `npm install` and `npm run dev` in `app`.

The landing page uses Three.js for the interactive data/license/purpose map and Remotion Player for its permission sequence. Wallet access uses an EIP-1193 browser wallet and `genlayer-js` on Studionet. Writes wait for a finalized successful receipt and then confirm the expected contract state. `node test/onchain_e2e.mjs` exercises the deployed workflow and adversarial cases. On-chain E2E writes were signed by one authorized account, so they do not establish multi-wallet authorization; caller isolation is covered in the source-level harness.

Remotion displays its license notice in the player. Review Remotion's current license terms before shipping the app or removing that notice.
