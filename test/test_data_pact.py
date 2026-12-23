import json

import pytest

DATASET_TERMS = [
    {"id": "research", "text": "Academic research is permitted."},
    {"id": "commercial", "text": "Commercial training requires explicit approval."},
]


def test_publish_dataset_and_create_request(direct_deploy, direct_vm, direct_alice, direct_bob):
    contract = direct_deploy("contracts/data_pact.py")

    direct_vm.sender = direct_alice
    dataset_id = contract.publish_dataset("Community Health Survey", "De-identified survey data", "1.0", DATASET_TERMS, "dataset-intent")
    assert contract.get_dataset(dataset_id).title == "Community Health Survey"

    direct_vm.sender = direct_bob
    request_id = contract.request_access(dataset_id, "Academic research into public health trends.", "request-intent")
    request = contract.get_request(request_id)
    assert request.status == "pending_assessment"
    assert request.requester == direct_bob


def test_only_dataset_owner_can_grant_access(direct_deploy, direct_vm, direct_alice, direct_bob, direct_charlie):
    contract = direct_deploy("contracts/data_pact.py")

    direct_vm.sender = direct_alice
    dataset_id = contract.publish_dataset("Dataset", "Description", "1.0", DATASET_TERMS, "dataset-intent")
    direct_vm.sender = direct_bob
    request_id = contract.request_access(dataset_id, "Academic research.", "request-intent")

    direct_vm.sender = direct_charlie
    with pytest.raises(Exception, match="Only the dataset owner can grant access"):
        contract.grant_access(request_id, 1)


def test_validator_assessment_and_owner_grant(direct_deploy, direct_vm, direct_alice, direct_bob):
    contract = direct_deploy("contracts/data_pact.py")
    direct_vm.sender = direct_alice
    dataset_id = contract.publish_dataset("Dataset", "Description", "1.0", DATASET_TERMS, "dataset-intent")
    direct_vm.sender = direct_bob
    request_id = contract.request_access(dataset_id, "Academic research on public health.", "request-intent")

    direct_vm.mock_llm(
        "Return only JSON with this exact shape",
        json.dumps({
            "clauses": [
                {"id": "research", "status": "satisfied"},
                {"id": "commercial", "status": "satisfied"},
            ],
        }),
    )
    assessment_id = contract.assess_request(request_id, 1, "assessment-intent")
    request = contract.get_request(request_id)
    assert request.status == "awaiting_owner"
    assert len(json.loads(request.assessment_json)["clauses"]) == 2

    direct_vm.sender = direct_alice
    contract.grant_access(request_id, assessment_id)
    assert contract.get_request(request_id).status == "granted"

