import asyncio
import json
from typing import Dict, Set
from fastapi import WebSocket


class RealtimeHub:
    """In-process WebSocket pub/sub hub scoped by restaurant slug."""

    def __init__(self) -> None:
        self._rooms: Dict[str, Set[WebSocket]] = {}

    async def connect(self, slug: str, ws: WebSocket) -> None:
        await ws.accept()
        self._rooms.setdefault(slug, set()).add(ws)

    def disconnect(self, slug: str, ws: WebSocket) -> None:
        conns = self._rooms.get(slug)
        if conns and ws in conns:
            conns.discard(ws)

    async def broadcast(self, slug: str, event: str, payload: dict | None = None) -> None:
        conns = list(self._rooms.get(slug, set()))
        if not conns:
            return
        message = json.dumps({"event": event, "payload": payload or {}}, default=str)
        dead = []
        for ws in conns:
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(slug, ws)

    def emit_sync(self, slug: str, event: str, payload: dict | None = None) -> None:
        try:
            loop = asyncio.get_running_loop()
            loop.create_task(self.broadcast(slug, event, payload))
        except RuntimeError:
            # No active event loop (e.g., synchronous unit test); skip WS push cleanly
            pass


hub = RealtimeHub()
