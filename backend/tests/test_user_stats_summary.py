import sys
from datetime import datetime, timedelta
from decimal import Decimal
from typing import List, Optional

import pytest

sys.path.insert(0, '/Users/user/Applications/SG Tracker/SG-Tracker-New/backend')

from app.models.rounds import Round  # noqa: E402
from app.models.stats import UserStatsSummary, UserStatsSummaryRound  # noqa: E402
from app.repositories.rounds import RoundRepository  # noqa: E402


class _DummyDB:
    """Firestore互換APIを持つダミークライアント（テスト用）。"""

    def collection(self, *_args, **_kwargs):  # pragma: no cover - not expected to be called
        raise RuntimeError("collection() should not be called in unit tests")


def _make_repo() -> RoundRepository:
    return RoundRepository(_DummyDB())


def test_round_to_summary_entry_normalizes_decimal_values():
    repo = _make_repo()
    round_obj = Round(
        id="round-1",
        user_id="user-1",
        played_at=datetime(2024, 1, 1, 10, 0, 0),
        total_strokes=72,
        to_par=0,
        putts=30,
        sg_total=Decimal("1.5"),
        sg_off_tee=Decimal("0.6"),
        sg_approach=Decimal("0.5"),
        sg_around_green=Decimal("0.3"),
        sg_putting=Decimal("0.1"),
        status="completed",
    )

    entry = repo._round_to_summary_entry(round_obj)

    assert entry.round_id == "round-1"
    assert entry.total_strokes == 72
    assert entry.putts == 30
    assert entry.sg_total == pytest.approx(1.5)
    assert entry.sg_off_tee == pytest.approx(0.6)
    assert entry.sg_around_green == pytest.approx(0.3)


def test_aggregate_from_entries_calculates_means():
    repo = _make_repo()
    now = datetime.utcnow()
    entries = [
        UserStatsSummaryRound(
            round_id="r1",
            played_at=now,
            total_strokes=70,
            to_par=-2,
            putts=28,
            sg_total=1.0,
            sg_off_tee=0.4,
            sg_approach=0.3,
            sg_around_green=0.2,
            sg_putting=0.1,
        ),
        UserStatsSummaryRound(
            round_id="r2",
            played_at=now,
            total_strokes=74,
            to_par=2,
            putts=32,
            sg_total=-0.5,
            sg_off_tee=-0.1,
            sg_approach=0.0,
            sg_around_green=-0.2,
            sg_putting=-0.2,
        ),
    ]

    stats = repo._aggregate_from_entries(entries)

    assert stats["rounds_count"] == 2
    assert stats["avg_score"] == pytest.approx(72.0)
    assert stats["avg_to_par"] == pytest.approx(0.0)
    assert stats["avg_putts"] == pytest.approx(30.0)
    assert stats["avg_sg_total"] == pytest.approx(0.25)
    assert stats["avg_sg_off_tee"] == pytest.approx(0.15)
    assert stats["avg_sg_around_green"] == pytest.approx(0.0)
    assert stats["avg_sg_putting"] == pytest.approx(-0.05)


class _StubRoundRepository(RoundRepository):
    def __init__(self, rounds: List[Round]):
        super().__init__(_DummyDB())
        self._stub_rounds = rounds

    async def list_by_user(
        self,
        user_id: str,
        limit: Optional[int] = None,
        status: Optional[str] = None,
        **kwargs,
    ) -> List[Round]:  # type: ignore[override]
        items = [r for r in self._stub_rounds if r.user_id == user_id]
        if status:
            items = [r for r in items if r.status == status]
        
        # Sort by played_at desc to mimic real repo
        items.sort(key=lambda r: r.played_at or datetime.min, reverse=True)

        if limit:
            return items[:limit]
        return items


@pytest.mark.asyncio
async def test_get_latest_stats_timestamp_returns_latest_completed_round():
    now = datetime.utcnow()
    rounds = [
        Round(
            id="old",
            user_id="user-1",
            played_at=now - timedelta(days=3),
            total_strokes=75,
            to_par=3,
            include_in_stats=True,
            status="completed",
            tee_name="Blue",
            updated_at=now - timedelta(days=2),
        ),
        Round(
            id="new",
            user_id="user-1",
            played_at=now - timedelta(days=1),
            total_strokes=70,
            to_par=-2,
            include_in_stats=True,
            status="completed",
            tee_name="Blue",
            updated_at=now - timedelta(hours=2),
        ),
        Round(
            id="ignored",
            user_id="user-1",
            played_at=now,
            total_strokes=80,
            to_par=8,
            include_in_stats=False,
            status="completed",
            tee_name="Blue",
            updated_at=now,
        ),
    ]

    repo = _StubRoundRepository(rounds)
    latest_ts = await repo._get_latest_stats_timestamp("user-1")
    assert latest_ts == rounds[1].updated_at


@pytest.mark.asyncio
async def test_get_latest_stats_timestamp_finds_old_round_updated_recently():
    now = datetime.utcnow()
    # Create 6 rounds, so limit=5 would exclude the oldest one
    rounds = []
    for i in range(6):
        rounds.append(Round(
            id=f"r{i}",
            user_id="user-1",
            played_at=now - timedelta(days=i), # r0 is newest, r5 is oldest
            total_strokes=72,
            to_par=0,
            include_in_stats=True,
            status="completed",
            tee_name="Blue",
            updated_at=now - timedelta(days=i), # Default updated_at matches played_at
        ))
    
    # Update the oldest round (r5) to be very recent (now)
    # Update the newest round (r0) to be slightly older (now - 10min)
    rounds[5].updated_at = now
    rounds[0].updated_at = now - timedelta(minutes=10)
    
    repo = _StubRoundRepository(rounds)
    
    latest_ts = await repo._get_latest_stats_timestamp("user-1")
    
    # Should find r5's timestamp because it is the most recent update,
    # even though r5 is the oldest round by played_at.
    assert latest_ts == rounds[5].updated_at



def test_needs_stats_refresh_without_cache():
    repo = _make_repo()
    assert repo._needs_stats_refresh(None, datetime.utcnow()) is True


def test_needs_stats_refresh_when_cache_older():
    repo = _make_repo()
    cache = UserStatsSummary(id="user-1", user_id="user-1", stats_by_limit={})
    cache.updated_at = datetime(2023, 1, 1)
    latest_ts = datetime(2023, 1, 2)
    assert repo._needs_stats_refresh(cache, latest_ts) is True


def test_needs_stats_refresh_when_cache_recent():
    repo = _make_repo()
    cache = UserStatsSummary(id="user-1", user_id="user-1", stats_by_limit={})
    cache.updated_at = datetime(2023, 1, 3)
    latest_ts = datetime(2023, 1, 2)
    assert repo._needs_stats_refresh(cache, latest_ts) is False