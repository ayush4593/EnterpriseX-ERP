"""Optional analytics microservice for EnterpriseX (FastAPI)."""
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from decimal import Decimal
from typing import List
app=FastAPI(title="EnterpriseX Analytics",version="1.0.0")
class Line(BaseModel):
    account: str = Field(min_length=2)
    debit: Decimal = Field(ge=0)
    credit: Decimal = Field(ge=0)
class Journal(BaseModel):
    reference: str
    lines: List[Line] = Field(min_length=2)
@app.get("/health")
def health(): return {"status":"ok","service":"enterprisex-analytics"}
@app.post("/validate-journal")
def validate_journal(payload: Journal):
    debit=sum(x.debit for x in payload.lines); credit=sum(x.credit for x in payload.lines)
    if debit != credit: raise HTTPException(422,detail={"message":"Journal is not balanced","debit":str(debit),"credit":str(credit)})
    return {"valid":True,"reference":payload.reference,"debit_total":str(debit),"credit_total":str(credit)}
