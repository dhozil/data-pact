"""Source-level tests execute actual contract methods and both validator callbacks.
The in-memory host does NOT verify GenVM storage, rollback or distributed consensus.
"""
import ast
import json
from dataclasses import dataclass
from pathlib import Path
from types import SimpleNamespace
import pytest

TERMS = [{"id": "research", "text": "Academic research only."},
         {"id": "privacy", "text": "No re-identification."}]

def output(a="satisfied", b="satisfied"):
    return {"clauses": [{"id": "research", "status": a}, {"id": "privacy", "status": b}]}

@pytest.fixture
def h():
    class UserError(Exception):
        pass
    @dataclass
    class Return:
        calldata: str
    responses = []
    identity = lambda fn: fn
    gl = SimpleNamespace(Contract=object, message=SimpleNamespace(sender_address="owner"),
                         public=SimpleNamespace(write=identity, view=identity))
    def prompt(*args, **kwargs):
        result = responses.pop(0)
        if isinstance(result, Exception):
            raise result
        return result
    def run(leader, validator):
        result = leader()
        if not validator(Return(result)):
            raise UserError("Validator disagreement")
        return result
    gl.nondet = SimpleNamespace(exec_prompt=prompt)
    gl.vm = SimpleNamespace(UserError=UserError, Return=Return, run_nondet_unsafe=run)
    tree = ast.parse(Path("contracts/data_pact.py").read_text(encoding="utf-8"))
    tree.body = [n for n in tree.body if not isinstance(n, ast.ImportFrom) or n.module != "genlayer"]
    scope = {"gl": gl, "TreeMap": dict, "u256": int, "Address": str,
             "allow_storage": identity, "__name__": __name__}
    exec(compile(tree, "contracts/data_pact.py", "exec"), scope)
    c = scope["DataPact"]()
    for field in ("datasets", "requests", "assessments", "grants", "intent_records", "assessment_history_ids"):
        setattr(c, field, {})
    d = c.publish_dataset("Health", "Survey", "1.0", TERMS, "dataset-a")
    gl.message.sender_address = "buyer"
    r = c.request_access(d, "Academic research without identifying individuals.", "request-a")
    def assess(a=None, b=None):
        responses.extend([a if a is not None else output(), b if b is not None else output()])
        return c.assess_request(r, c.requests[r].revision, "assessment-" + str(c.next_assessment_id))
    return SimpleNamespace(c=c, d=d, r=r, gl=gl, assess=assess, error=UserError,
                           normalize=scope["normalize_assessment"])

def test_grant_binds_all_inputs(h):
    a = h.assess()
    h.gl.message.sender_address = "owner"
    h.c.grant_access(h.r, a)
    g = h.c.get_grant(h.r)
    assert (g.request_id, g.dataset_id, g.assessment_id, g.revision) == (h.r, h.d, a, 1)
    assert g.owner == "owner" and g.requester == "buyer"
    assert g.purpose == h.c.requests[h.r].purpose and g.license_version == "1.0"
    assert json.loads(g.terms_json) == TERMS
    assert json.loads(g.assessment_json) == {
        "result": "compatible",
        "clauses": [{"id": "research", "status": "satisfied"},
                     {"id": "privacy", "status": "satisfied"}],
    }

@pytest.mark.parametrize("bad", [
    {"clauses": [output()["clauses"][0]]},
    {"clauses": [output()["clauses"][0]] * 2},
    {"clauses": [{"id": "unknown", "status": "satisfied"}, output()["clauses"][1]]},
    output(b="approved"), {**output(), "reason": "Unchecked claim"},
    {**output(), "restrictions": ["Invented permission"]}, {"clauses": [None, None]},
])
def test_incomplete_or_invented_assessments_rejected(h, bad):
    with pytest.raises(h.error):
        h.normalize(bad, TERMS)

@pytest.mark.parametrize("a,b", [
    (output(), output(b="unclear")),
    (output("violated", "satisfied"), output("satisfied", "violated")),
    (output(), RuntimeError("model failure")),
])
def test_disagreement_including_same_overall_category_fails(h, a, b):
    with pytest.raises(h.error, match="disagreement"):
        h.assess(a, b)
    assert not h.c.assessments and h.c.requests[h.r].assessment_id == 0

def test_clause_order_is_canonical(h):
    h.assess(output(), {"clauses": list(reversed(output()["clauses"]))})
    assert h.c.requests[h.r].status == "awaiting_owner"

def test_clarification_authorization_history_and_stale_grant(h):
    old = h.assess(output(b="unclear"), output(b="unclear"))
    original = h.c.requests[h.r].purpose
    h.gl.message.sender_address = "attacker"
    with pytest.raises(h.error):
        h.c.clarify_request(h.r, 1, "Changed purpose")
    h.gl.message.sender_address = "buyer"
    h.c.clarify_request(h.r, 1, original + " No commercial use.")
    assert h.c.requests[h.r].assessment_id == 0
    assert h.c.get_assessment(old).purpose == original
    with pytest.raises(h.error):
        h.c.assess_request(h.r, 1, "stale")
    new = h.assess()
    h.gl.message.sender_address = "owner"
    with pytest.raises(h.error):
        h.c.grant_access(h.r, old)
    h.c.grant_access(h.r, new)
    assert h.c.get_grant(h.r).revision == 2
    assert len(h.c.get_assessment_history(h.r)) == 2
    assert len(json.loads(h.c.requests[h.r].purpose_history_json)) == 2

@pytest.mark.parametrize("status", ["unclear", "violated"])
def test_noncompatible_cannot_grant(h, status):
    a = h.assess(output(b=status), output(b=status))
    h.gl.message.sender_address = "owner"
    with pytest.raises(h.error):
        h.c.grant_access(h.r, a)
    assert not h.c.grants

def test_ownership_and_one_time_decisions(h):
    a = h.assess()
    h.gl.message.sender_address = "attacker"
    for fn, args in [(h.c.grant_access, [h.r, a]), (h.c.reject_access, [h.r, 1]),
                     (h.c.cancel_request, [h.r, 1])]:
        with pytest.raises(h.error):
            fn(*args)
    h.gl.message.sender_address = "owner"
    h.c.grant_access(h.r, a)
    for fn, args in [(h.c.grant_access, [h.r, a]), (h.c.reject_access, [h.r, 1]),
                     (h.c.assess_request, [h.r, 1, "again"])]:
        with pytest.raises(h.error):
            fn(*args)
    h.gl.message.sender_address = "buyer"
    with pytest.raises(h.error):
        h.c.cancel_request(h.r, 1)

@pytest.mark.parametrize("actor,status", [("buyer", "cancelled"), ("owner", "rejected")])
def test_model_failure_has_authenticated_exit(h, actor, status):
    h.gl.message.sender_address = actor
    if actor == "buyer":
        h.c.cancel_request(h.r, 1)
    else:
        h.c.reject_access(h.r, 1)
    assert h.c.requests[h.r].status == status

def test_concurrent_intents_are_exact_and_sender_scoped(h):
    other = h.c.request_access(h.d, "Another purpose", "request-b")
    assert h.c.get_intent_record("request", "buyer", "request-a") == h.r
    assert h.c.get_intent_record("request", "buyer", "request-b") == other
    with pytest.raises(h.error):
        h.c.request_access(h.d, "Duplicate", "request-a")
    h.gl.message.sender_address = "other"
    third = h.c.request_access(h.d, "Third purpose", "request-a")
    assert third != h.r and h.c.get_intent_record("request", "buyer", "request-a") == h.r

def test_assessment_intent_is_exact_and_cannot_be_replayed(h):
    first = h.assess()
    assert h.c.get_intent_record("assessment:" + str(h.r), "buyer", "assessment-1") == first
    h.gl.message.sender_address = "attacker"
    with pytest.raises(h.error):
        h.c.assess_request(h.r, 1, "assessment-1")

def test_public_collection_views_use_string_keys(h):
    assert list(h.c.get_datasets()) == [str(h.d)]
    assert list(h.c.get_requests()) == [str(h.r)]
    assessment_id = h.assess()
    assert list(h.c.get_assessment_history(h.r)) == [str(assessment_id)]
    assert h.c.requests[h.r].assessment_id == assessment_id

    h.gl.message.sender_address = "buyer"
    with pytest.raises(h.error):
        h.c.assess_request(h.r, 1, "assessment-1")

@pytest.mark.parametrize("terms", [[], [{"id": "x", "text": " "}],
    [{"id": "x", "text": "A"}] * 2, [{"id": "x", "text": "A", "optional": True}]])
def test_invalid_licenses(h, terms):
    with pytest.raises(h.error):
        h.c.publish_dataset("Health", "Survey", "1", terms, "new")

