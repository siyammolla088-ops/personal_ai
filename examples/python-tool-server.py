"""
Close AI — Example Python FastAPI Server (Custom Tools + Self-Hosted GPU Model Endpoint)
Run with: uvicorn python-tool-server:app --host 0.0.0.0 --port 8000
Register in Close AI -> Settings -> Providers (OpenAI-compatible) or Tools & Agents.
"""
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel
import os
import time

app = FastAPI(title="Close AI Python Worker")
API_TOKEN = os.getenv("CUSTOM_AI_TOKEN", "")


def verify_auth(authorization: str | None):
    if API_TOKEN and authorization != f"Bearer {API_TOKEN}":
        raise HTTPException(status_code=401, detail="Unauthorized")


class ChatRequest(BaseModel):
    model: str
    messages: list[dict]


@app.get("/health")
def health():
    return {"status": "ok", "runtime": "python-fastapi"}


@app.post("/v1/chat/completions")
def chat_completions(body: ChatRequest, authorization: str | None = Header(default=None)):
    verify_auth(authorization)
    last_user_msg = next(
        (m.get("content", "") for m in reversed(body.messages) if m.get("role") == "user"),
        "",
    )
    return {
        "id": f"chatcmpl-{int(time.time())}",
        "object": "chat.completion",
        "choices": [
            {
                "index": 0,
                "message": {
                    "role": "assistant",
                    "content": f"[Python Worker: {body.model}] Received: {last_user_msg}",
                },
                "finish_reason": "stop",
            }
        ],
    }
