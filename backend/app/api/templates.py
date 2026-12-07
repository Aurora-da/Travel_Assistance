from __future__ import annotations

from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session as OrmSession

from app.core.config import get_settings
from app.core.db import get_db
from app.core.deps import current_identity, owned_trip, require_user
from app.models import TripTemplate, utcnow
from app.schemas import (
    ItineraryPlan,
    TripIntake,
    TripResponse,
    TripTemplateCreate,
    TripTemplateOut,
    TripTemplateUseRequest,
)
from app.services.planning.itinerary_shift import shift_itinerary
from app.services.rate_limit import RateLimitError, ensure_copy_allowed
from app.services.trips.serializers import trip_response
from app.services.trips.trip_factory import create_trip_from_snapshot

router = APIRouter(tags=["templates"], dependencies=[Depends(require_user)])


def _template_out(template: TripTemplate) -> TripTemplateOut:
    """把模板数据库模型转换为接口返回结构。"""
    intake = TripIntake.model_validate(template.intake or {})
    plan = ItineraryPlan.model_validate(template.itinerary)
    return TripTemplateOut(
        id=template.id,
        name=template.name,
        title=plan.title,
        destination=intake.destination or plan.destination,
        start_date=intake.start_date,
        days=len(plan.days),
        travelers=intake.travelers,
        created_at=template.created_at,
        updated_at=template.updated_at,
    )


def _owned_template(db: OrmSession, template_id: str, user_id: Optional[str]) -> TripTemplate:
    """读取模板并校验归属，匿名模板只允许同一会话访问。"""
    template = db.get(TripTemplate, template_id)
    if template is None or not user_id or template.user_id != user_id:
        raise HTTPException(status_code=404, detail="模板不存在")
    return template


@router.post("/trips/{trip_id}/templates", response_model=TripTemplateOut)
def save_template(
    trip_id: str,
    request: Request,
    payload: Optional[TripTemplateCreate] = None,
    db: OrmSession = Depends(get_db),
) -> TripTemplateOut:
    """将账号自己的某个行程保存为私有可复用模板。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    if trip.itinerary is None:
        raise HTTPException(status_code=409, detail="生成行程后才能保存为模板")

    settings = get_settings()
    count = int(
        db.scalar(
            select(func.count(TripTemplate.id)).where(TripTemplate.user_id == identity.user_id)
        )
        or 0
    )
    if count >= settings.max_templates_per_user:
        raise HTTPException(
            status_code=429,
            detail={
                "code": "template_limit_reached",
                "message": f"最多保存 {settings.max_templates_per_user} 个模板，请先删除不用的模板。",
            },
        )

    plan = ItineraryPlan.model_validate(trip.itinerary)
    intake = TripIntake.model_validate(trip.intake or {})
    requested_name = (payload.name or "").strip() if payload else ""
    name = (requested_name or plan.title or "我的行程模板")[:200]

    template = TripTemplate(
        id=str(uuid4()),
        user_id=identity.user_id,
        name=name,
        intake=intake.model_dump(mode="json"),
        itinerary=plan.model_dump(mode="json"),
        created_at=utcnow(),
        updated_at=utcnow(),
    )
    db.add(template)
    db.commit()
    db.refresh(template)
    return _template_out(template)


@router.get("/templates", response_model=list[TripTemplateOut])
def list_templates(
    request: Request,
    db: OrmSession = Depends(get_db),
) -> list[TripTemplateOut]:
    """列出当前账号或匿名会话可以使用的私有模板。"""
    identity = current_identity(request, db)
    if not identity.user_id:
        return []
    templates = db.scalars(
        select(TripTemplate)
        .where(TripTemplate.user_id == identity.user_id)
        .order_by(TripTemplate.updated_at.desc(), TripTemplate.created_at.desc())
        .limit(50)
    ).all()
    return [_template_out(template) for template in templates]


@router.post("/templates/{template_id}/use", response_model=TripResponse)
def use_template(
    template_id: str,
    request: Request,
    payload: Optional[TripTemplateUseRequest] = None,
    db: OrmSession = Depends(get_db),
) -> TripResponse:
    """基于私有模板快照创建新的可编辑行程。"""
    identity = current_identity(request, db)
    template = _owned_template(db, template_id, identity.user_id)
    settings = get_settings()

    try:
        ensure_copy_allowed(db, identity.session_id, settings, identity.user_id)
    except RateLimitError as exc:
        raise HTTPException(
            status_code=429,
            detail={"code": "copy_rate_limited", "message": str(exc)},
        ) from exc

    plan = ItineraryPlan.model_validate(template.itinerary)
    intake = TripIntake.model_validate(template.intake or {})
    itinerary = plan.model_dump(mode="json")
    message = f"已从模板「{template.name}」创建新的行程，可以自由修改，模板本身不会受影响。"

    if payload and payload.start_date:
        try:
            itinerary = shift_itinerary(itinerary, payload.start_date)
        except ValueError as exc:
            raise HTTPException(
                status_code=422,
                detail={"code": "invalid_start_date", "message": str(exc)},
            ) from exc
        intake = intake.model_copy(update={"start_date": payload.start_date})
        message = (
            f"已从模板「{template.name}」创建行程，并按 {payload.start_date} 平移每日安排。"
            "天气请临近出发时重新查询。"
        )

    trip, message_row = create_trip_from_snapshot(
        db,
        session_id=identity.session_id,
        user_id=identity.user_id,
        intake=intake.model_dump(mode="json"),
        itinerary=itinerary,
        title=template.name or plan.title,
        message=message,
        revision_source="template",
    )
    return trip_response(trip, [message_row], settings)


@router.delete("/templates/{template_id}", status_code=204)
def delete_template(
    template_id: str,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> Response:
    """删除当前账号或匿名会话拥有的私有模板。"""
    identity = current_identity(request, db)
    template = _owned_template(db, template_id, identity.user_id)
    db.delete(template)
    db.commit()
    return Response(status_code=204)

