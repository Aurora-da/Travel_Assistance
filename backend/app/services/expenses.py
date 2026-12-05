"""Actual-spend ledger for a trip, compared against the plan estimate."""

from __future__ import annotations

from typing import Iterable, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session as OrmSession

from app.models import Trip, TripExpense
from app.schemas import (
    ExpenseCategory,
    ItineraryPlan,
    TripExpenseCategoryTotal,
    TripExpenseDayTotal,
    TripExpenseList,
    TripExpenseOut,
    TripExpenseSummary,
)

CATEGORY_ORDER: tuple[ExpenseCategory, ...] = (
    "transport",
    "food",
    "tickets",
    "lodging",
    "other",
)

ESTIMATE_FIELDS: dict[str, str] = {
    "transport": "transport",
    "food": "food",
    "tickets": "tickets",
    "lodging": "lodging",
    "other": "other",
}


def list_expenses(db: OrmSession, trip_id: str) -> list[TripExpense]:
    return list(
        db.scalars(
            select(TripExpense)
            .where(TripExpense.trip_id == trip_id)
            .order_by(TripExpense.created_at.asc(), TripExpense.id.asc())
        ).all()
    )


def summarize(trip: Trip, expenses: Iterable[TripExpense]) -> TripExpenseSummary:
    plan = ItineraryPlan.model_validate(trip.itinerary) if trip.itinerary else None
    rows = list(expenses)

    actual_by_category = {category: 0 for category in CATEGORY_ORDER}
    actual_by_day: dict[int, int] = {}
    for row in rows:
        actual_by_category[row.category] = actual_by_category.get(row.category, 0) + row.amount
        if row.day_index:
            actual_by_day[row.day_index] = actual_by_day.get(row.day_index, 0) + row.amount

    estimated_total = plan.budget.total if plan else 0
    per_category: list[TripExpenseCategoryTotal] = []
    for category in CATEGORY_ORDER:
        estimated = 0
        if plan is not None:
            estimated = getattr(plan.budget, ESTIMATE_FIELDS[category], 0)
        per_category.append(
            TripExpenseCategoryTotal(
                category=category,
                estimated=estimated,
                actual=actual_by_category.get(category, 0),
            )
        )

    per_day: list[TripExpenseDayTotal] = []
    if plan is not None:
        for day in plan.days:
            estimated = round((day.daily_cost_estimate.min + day.daily_cost_estimate.max) / 2)
            per_day.append(
                TripExpenseDayTotal(
                    day_index=day.day_index,
                    date=day.date,
                    estimated=estimated,
                    actual=actual_by_day.get(day.day_index, 0),
                )
            )

    actual_total = sum(row.amount for row in rows)
    return TripExpenseSummary(
        estimated_total=estimated_total,
        actual_total=actual_total,
        remaining=estimated_total - actual_total,
        per_category=per_category,
        per_day=per_day,
    )


def build_expense_list(db: OrmSession, trip: Trip) -> TripExpenseList:
    rows = list_expenses(db, trip.id)
    return TripExpenseList(
        items=[TripExpenseOut.model_validate(row) for row in rows],
        summary=summarize(trip, rows),
    )


def valid_day_index(trip: Trip, day_index: Optional[int]) -> bool:
    if day_index is None:
        return True
    if not trip.itinerary:
        return False
    plan = ItineraryPlan.model_validate(trip.itinerary)
    return any(day.day_index == day_index for day in plan.days)
