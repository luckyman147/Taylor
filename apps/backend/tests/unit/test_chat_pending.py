"""Unit tests for the chat pending-action store (DB-backed: expiry, thread scoping,
confirm, cancel).

The store used to be an in-memory dict (``_store_pending`` & co); it now lives in
the ``pending_actions`` table, so these tests run against the real isolated DB.
"""

from unittest.mock import AsyncMock, patch

import pytest

from app.services.chat_engine import cancel_pending, confirm_pending

THREAD = "thread-1"


class TestPendingStore:
    async def test_store_and_retrieve(self, isolated_db):
        token = await isolated_db.add_pending_action(
            THREAD, "create_skill", {"name": "Python"}, "Add skill: Python"
        )
        entry = await isolated_db.get_pending_action(token, THREAD)
        assert entry is not None
        assert entry["tool"] == "create_skill"
        assert entry["args"]["name"] == "Python"
        assert entry["status"] == "pending"

    async def test_retrieve_nonexistent_returns_none(self, isolated_db):
        assert await isolated_db.get_pending_action("nonexistent", THREAD) is None

    async def test_entry_is_scoped_to_its_thread(self, isolated_db):
        token = await isolated_db.add_pending_action(THREAD, "create_skill", {}, "Add")
        assert await isolated_db.get_pending_action(token, "other-thread") is None

    async def test_delete(self, isolated_db):
        token = await isolated_db.add_pending_action(THREAD, "create_skill", {}, "Add")
        assert await isolated_db.delete_pending_action(token, THREAD) is True
        assert await isolated_db.get_pending_action(token, THREAD) is None

    async def test_expired_entry_is_not_returned(self, isolated_db):
        token = await isolated_db.add_pending_action(
            THREAD, "create_skill", {}, "Add", expires_in_minutes=-1
        )
        assert await isolated_db.get_pending_action(token, THREAD) is None

    async def test_unexpired_entry_survives_alongside_expired_one(self, isolated_db):
        expired = await isolated_db.add_pending_action(
            THREAD, "create_skill", {"name": "A"}, "Add A", expires_in_minutes=-1
        )
        valid = await isolated_db.add_pending_action(
            THREAD, "create_skill", {"name": "B"}, "Add B"
        )
        assert await isolated_db.get_pending_action(expired, THREAD) is None
        assert await isolated_db.get_pending_action(valid, THREAD) is not None


class TestConfirmPending:
    async def test_confirm_nonexistent_raises(self, isolated_db):
        with pytest.raises(ValueError, match="expired or already confirmed"):
            await confirm_pending("nonexistent", THREAD)

    async def test_confirm_expired_raises(self, isolated_db):
        token = await isolated_db.add_pending_action(
            THREAD, "create_skill", {}, "Add", expires_in_minutes=-1
        )
        with pytest.raises(ValueError, match="expired or already confirmed"):
            await confirm_pending(token, THREAD)

    async def test_confirm_executes_once_then_cannot_be_replayed(self, isolated_db):
        token = await isolated_db.add_pending_action(
            THREAD, "create_skill", {"name": "Python"}, "Add Python"
        )
        execute = AsyncMock(return_value={"jobs": []})
        with patch("app.services.chat_tools.execute_tool_confirmed", execute):
            result = await confirm_pending(token, THREAD)
            assert result["ok"] is True
            execute.assert_awaited_once_with("create_skill", {"name": "Python"})

            with pytest.raises(ValueError, match="expired or already confirmed"):
                await confirm_pending(token, THREAD)
        assert execute.await_count == 1


class TestCancelPending:
    async def test_cancel_nonexistent_raises(self, isolated_db):
        with pytest.raises(ValueError, match="not found"):
            await cancel_pending("nonexistent", THREAD)

    async def test_cancel_removes_entry(self, isolated_db):
        token = await isolated_db.add_pending_action(
            THREAD, "create_skill", {"name": "Python"}, "Add Python"
        )
        result = await cancel_pending(token, THREAD)
        assert result["ok"] is True
        assert await isolated_db.get_pending_action(token, THREAD) is None
