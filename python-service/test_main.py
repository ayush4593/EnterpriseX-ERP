from fastapi.testclient import TestClient
from main import app
client=TestClient(app)
def test_health(): assert client.get("/health").json()["status"]=="ok"
def test_balanced_journal():
    r=client.post("/validate-journal",json={"reference":"JE-1","lines":[{"account":"Cash","debit":"100","credit":"0"},{"account":"Sales","debit":"0","credit":"100"}]})
    assert r.status_code==200 and r.json()["valid"]
def test_unbalanced_journal():
    r=client.post("/validate-journal",json={"reference":"JE-2","lines":[{"account":"Cash","debit":"100","credit":"0"},{"account":"Sales","debit":"0","credit":"90"}]})
    assert r.status_code==422
