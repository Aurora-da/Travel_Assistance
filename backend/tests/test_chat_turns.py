from __future__ import annotations

import asyncio
from contextlib import suppress

from sqlalchemy import func, select

from app.db import SessionLocal
from app.models import AgentRun, ChatTurn, Message, Trip, TripItemProgress, TripRevision
from app.schemas import ChatRequest
from app.services.rate_limit import ActiveTrips

from conftest import collect_sse, generate_trip


def _send_chat(client, trip_id: str, message: str, **extra) -> list[dict]:
    with client.stream(
        "POST",
        f"/api/trips/{trip_id}/chat",
        json={"message": message, **extra},
    ) as response:
        assert response.status_code == 200, response.text
        return collect_sse(response)


def _messages(client, trip_id: str) -> list[dict]:
    return client.get(f"/api/trips/{trip_id}").json()["messages"]


def test_chat_records_turns_and_reruns_from_the_message_checkpoint(client):
    trip_id, _ = generate_trip(client, days=3)
    first_edit = _send_chat(client, trip_id, "第二天太赶了，轻松一点")
    assert any(event["event"] == "itinerary" for event in first_edit)

    messages = _messages(client, trip_id)
    user_messages = [message for message in messages if message["role"] == "user"]
    assert len(user_messages) == 2
    second_user_id = user_messages[-1]["id"]

    db = SessionLocal()
    try:
        turns = db.scalars(
            select(ChatTurn)
            .where(ChatTurn.trip_id == trip_id)
            .order_by(ChatTurn.id)
        ).all()
        assert len(turns) == 2
        assert turns[-1].user_message_id == second_user_id
        assert turns[-1].status == "completed"
    finally:
        db.close()

    _send_chat(
        client,
        trip_id,
        "第三天太赶了，轻松一点",
        replace_message_id=second_user_id,
    )

    replaced = _messages(client, trip_id)
    contents = [message["content"] for message in replaced]
    assert contents.count("按这些信息开始生成行程") == 1
    assert "第二天太赶了，轻松一点" not in contents
    assert "第三天太赶了，轻松一点" in contents

    # The rerun replays the same turn, so the conversation keeps exactly one
    # saved response for the edited message instead of appending a new branch.
    assert len([message for message in replaced if message["role"] == "user"]) == 2

    db = SessionLocal()
    try:
        turns = db.scalars(select(ChatTurn).where(ChatTurn.trip_id == trip_id)).all()
        assert len(turns) == 2
        assert all(turn.status == "completed" for turn in turns)
        assert all(turn.user_message_id is not None for turn in turns)
        new_user = next(
            message
            for message in replaced
            if message["role"] == "user" and message["content"] == "第三天太赶了，轻松一点"
        )
        assert {turn.user_message_id for turn in turns} == {
            message["id"]
            for message in replaced
            if message["role"] == "user"
        }
        assert new_user["id"] in {turn.user_message_id for turn in turns}
    finally:
        db.close()


def test_rerun_rejects_non_user_foreign_and_uncheckpointed_messages(client):
    trip_id, _ = generate_trip(client, days=2)
    other_trip_id, _ = generate_trip(client, days=2)

    messages = _messages(client, trip_id)
    assistant_id = next(message["id"] for message in messages if message["role"] == "assistant")
    user_id = next(message["id"] for message in messages if message["role"] == "user")
    other_user_id = next(
        message["id"]
        for message in _messages(client, other_trip_id)
        if message["role"] == "user"
    )

    non_user = client.post(
        f"/api/trips/{trip_id}/chat",
        json={"message": "改一下", "replace_message_id": assistant_id},
    )
    assert non_user.status_code == 422

    foreign = client.post(
        f"/api/trips/{trip_id}/chat",
        json={"message": "改一下", "replace_message_id": other_user_id},
    )
    assert foreign.status_code == 422

    db = SessionLocal()
    try:
        legacy = Message(trip_id=trip_id, role="user", content="没有检查点的旧消息")
        db.add(legacy)
        db.commit()
        legacy_id = legacy.id
    finally:
        db.close()

    missing_turn = client.post(
        f"/api/trips/{trip_id}/chat",
        json={"message": "改一下", "replace_message_id": legacy_id},
    )
    assert missing_turn.status_code == 409
    assert user_id != legacy_id


def test_stop_requires_trip_ownership(client, second_client):
    trip_id, _ = generate_trip(client, days=2)

    response = second_client.post(f"/api/trips/{trip_id}/chat/stop")

    assert response.status_code == 404


def test_cancelling_chat_restores_the_pre_turn_checkpoint(client, monkeypatch):
    from app.config import get_settings
    from app.services import chat_service

    trip_id, _ = generate_trip(client, days=2, title="用户起的名字")
    db = SessionLocal()
    try:
        trip = db.get(Trip, trip_id)
        assert trip is not None
        session_id = trip.session_id
        user_id = trip.user_id
        item_id = trip.itinerary["days"][0]["items"][0]["id"]
        db.add(TripItemProgress(trip_id=trip_id, item_id=item_id, status="done"))
        db.commit()
        before = {
            "title": trip.title,
            "custom_title": trip.custom_title,
            "status": trip.status,
            "intake": trip.intake,
            "itinerary": trip.itinerary,
            "version": trip.version,
            "message_ids": [
                row.id
                for row in db.scalars(
                    select(Message).where(Message.trip_id == trip_id).order_by(Message.id)
                )
            ],
            "run_ids": [
                row.id
                for row in db.scalars(
                    select(AgentRun).where(AgentRun.trip_id == trip_id).order_by(AgentRun.id)
                )
            ],
            "turn_ids": [
                row.id
                for row in db.scalars(
                    select(ChatTurn).where(ChatTurn.trip_id == trip_id).order_by(ChatTurn.id)
                )
            ],
            "revision_versions": [
                row.version
                for row in db.scalars(
                    select(TripRevision)
                    .where(TripRevision.trip_id == trip_id)
                    .order_by(TripRevision.version)
                )
            ],
        }
    finally:
        db.close()

    started = asyncio.Event()

    class SlowAgent:
        def __init__(self, settings):
            self.settings = settings

        async def generate(self, intake, history, text, emit):
            started.set()
            await asyncio.sleep(30)

        async def edit(self, intake, plan, history, text, emit):
            started.set()
            await asyncio.sleep(30)

        async def reply(self, intake, history, text, emit):
            started.set()
            await asyncio.sleep(30)

        async def close(self):
            return None

    monkeypatch.setattr(chat_service, "AgentService", SlowAgent)

    async def run_chat() -> None:
        queue: asyncio.Queue = asyncio.Queue()
        active = ActiveTrips()
        assert await active.acquire(trip_id)
        task = asyncio.create_task(
            chat_service.process_chat(
                trip_id,
                session_id,
                ChatRequest(message="第二天太赶了，轻松一点", force_generate=True),
                queue,
                active,
                get_settings(),
                user_id,
            )
        )
        await asyncio.wait_for(started.wait(), timeout=5)
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
        assert not active.is_active(trip_id)

    asyncio.run(run_chat())

    db = SessionLocal()
    try:
        restored = db.get(Trip, trip_id)
        assert restored is not None
        assert restored.title == before["title"]
        assert restored.custom_title == before["custom_title"]
        assert restored.status == before["status"]
        assert restored.intake == before["intake"]
        assert restored.itinerary == before["itinerary"]
        assert restored.version == before["version"]
        assert [
            row.id
            for row in db.scalars(
                select(Message).where(Message.trip_id == trip_id).order_by(Message.id)
            )
        ] == before["message_ids"]
        assert [
            row.id
            for row in db.scalars(
                select(AgentRun).where(AgentRun.trip_id == trip_id).order_by(AgentRun.id)
            )
        ] == before["run_ids"]
        assert [
            row.id
            for row in db.scalars(
                select(ChatTurn).where(ChatTurn.trip_id == trip_id).order_by(ChatTurn.id)
            )
        ] == before["turn_ids"]
        assert [
            row.version
            for row in db.scalars(
                select(TripRevision)
                .where(TripRevision.trip_id == trip_id)
                .order_by(TripRevision.version)
            )
        ] == before["revision_versions"]
        assert db.scalar(
            select(func.count(TripItemProgress.id)).where(
                TripItemProgress.trip_id == trip_id,
                TripItemProgress.item_id == item_id,
                TripItemProgress.status == "done",
            )
        ) == 1
    finally:
        db.close()
