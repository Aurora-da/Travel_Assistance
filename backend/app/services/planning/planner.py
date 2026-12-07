from __future__ import annotations

from datetime import date, timedelta
from typing import List, Optional, Set, Tuple

from app.schemas import (
    CostEstimate,
    DayPlan,
    ItineraryPlan,
    PlanItem,
    POI,
    TransitInfo,
    TripIntake,
)
from app.services.planning import demo_data
from app.services.planning.tools import ToolBox, ToolError
from app.services.planning.validator import finalize_plan, minutes_to_time, parse_date, time_to_minutes


MODE_LABEL = {"walk": "步行", "transit": "公共交通", "drive": "驾车", "taxi": "打车"}


def _transit_cost(transit: TransitInfo, travelers: int) -> CostEstimate:
    """根据交通方式、距离和出行人数估算一段交通的费用区间。"""
    if transit.mode == "walk":
        return CostEstimate(min=0, max=0)
    if transit.mode == "transit":
        each = max(2, min(15, int(transit.distance_m / 1200) + 2))
        return CostEstimate(min=each * travelers, max=each * travelers + 10)
    return CostEstimate(min=25, max=60)


def _tip_for(poi: POI, rainy: bool) -> List[str]:
    """根据地点类型和当天是否下雨生成对应的出行提示。"""
    tips: List[str] = []
    if poi.category in {"museum", "art", "family"}:
        tips.append("热门场馆建议提前在官方渠道预约")
    if rainy and ("outdoor" in poi.category or poi.category in {"street", "park", "landmark", "mountain"}):
        tips.append("当天可能有雨，注意防滑并准备室内备选")
    if poi.category in {"street", "nightlife"}:
        tips.append("傍晚至夜间氛围更好，注意保管随身物品")
    return tips


def _choose_food(foods: List[POI], day_index: int, slot: int) -> POI:
    """按天数和餐次确定性轮换选择餐厅，保证演示结果可复现。"""
    return foods[(day_index * 2 + slot) % len(foods)]


async def build_demo_itinerary(intake: TripIntake, toolbox: ToolBox) -> ItineraryPlan:
    """使用内置城市数据构建完整的演示行程，供离线运行和自动化测试使用。"""
    city = demo_data.normalize_city(intake.destination)
    if not city:
        raise ToolError(f"暂不支持目的地「{intake.destination}」，演示模式支持：{'、'.join(demo_data.supported_cities())}")

    spots = demo_data.city_pois(city)
    foods = demo_data.city_foods(city)
    hotel = demo_data.hotel_area_poi(city)
    toolbox.preload_city(city)

    start = parse_date(intake.start_date)
    weather = await toolbox.weather(city, start, intake.days)
    used_spots: Set[str] = set()
    limited_days: List[int] = []
    interest_tags = set(intake.interests or [])
    tags = demo_data.CITY_SEEDS[city].tags

    days: List[DayPlan] = []
    for day_offset in range(intake.days):
        day_date = start + timedelta(days=day_offset)
        day_weather = weather.get(day_date.isoformat())
        rainy = bool(day_weather and "雨" in day_weather.condition)
        available = [poi for poi in spots if poi.amap_id not in used_spots]
        if rainy:
            available.sort(key=lambda poi: (0 if _indoor(poi) else 1, poi.name))
        else:
            available.sort(key=lambda poi: (-_interest_score(poi, interest_tags, tags), poi.name))
        target_count = 3 if intake.pace == "packed" else 2
        chosen = available[:target_count]
        if len(chosen) < 2:
            raise ToolError("可选景点不足，无法生成完整行程")
        if len(chosen) < target_count:
            limited_days.append(day_offset + 1)
        used_spots.update(poi.amap_id for poi in chosen)

        lunch = _choose_food(foods, day_offset, 0)
        dinner = _choose_food(foods, day_offset, 1)
        items, warnings = await _schedule_day(
            toolbox=toolbox,
            city=city,
            day_index=day_offset + 1,
            chosen=chosen,
            lunch=lunch,
            dinner=dinner,
            hotel=hotel,
            travelers=intake.travelers,
            start_min=9 * 60 + (0 if day_offset else 30),
            rainy=rainy,
        )
        theme = _theme_for(chosen, day_offset)
        days.append(
            DayPlan(
                day_index=day_offset + 1,
                date=day_date.isoformat(),
                theme=theme,
                items=items,
                weather=day_weather,
            )
        )

    title = f"{city}{intake.days}日{'美食' if '美食' in interest_tags else '轻松'}之旅"
    summary = (
        f"为你安排 {city} {intake.days} 天行程，覆盖 {len(used_spots)} 个景点与当地特色餐饮。"
        f"节奏为{ {'relaxed': '轻松', 'balanced': '适中', 'packed': '紧凑'}[intake.pace] }，"
        f"预算按 { {'economy': '经济', 'comfort': '舒适', 'premium': '品质'}[intake.budget_level] } 档估算。"
    )
    plan = ItineraryPlan(title=title, summary=summary, destination=city, days=days)
    plan.warnings.append("当前为演示模式：地点、天气与预算为内置样例数据，接入高德和 DeepSeek 后会自动切换为实时数据。")
    plan.warnings.append("热门景点通常需要提前预约，请在出发前确认开放时间。")
    if limited_days:
        days_text = "、".join(str(day) for day in limited_days)
        plan.warnings.append(f"演示数据中的景点数量有限，第 {days_text} 天只安排了 2 个景点")
    plan, errors, _ = finalize_plan(plan, intake, toolbox.allowed_ids())
    if errors:
        raise ToolError("行程校验未通过：" + "；".join(errors))
    return plan


async def _schedule_day(
    toolbox: ToolBox,
    city: str,
    day_index: int,
    chosen: List[POI],
    lunch: POI,
    dinner: POI,
    hotel: POI,
    travelers: int,
    start_min: int,
    rainy: bool,
) -> Tuple[List[PlanItem], List[str]]:
    """排布一天内的景点、餐饮、交通和住宿项目，返回项目列表与提醒。"""
    items: List[PlanItem] = []
    warnings: List[str] = []
    cursor = start_min
    previous: Optional[POI] = None

    async def transit_to(target: POI) -> None:
        """在上一个地点与目标地点之间插入交通项目，并推进当前时间。"""
        nonlocal cursor, previous
        if previous is None:
            previous = target
            return
        info = await _safe_route(toolbox, city, previous, target)
        end = cursor + info.duration_min
        items.append(
            PlanItem(
                type="transit",
                title=f"{MODE_LABEL.get(info.mode, '前往')}前往{target.name}",
                start_time=minutes_to_time(cursor),
                end_time=minutes_to_time(end),
                transit=info,
                cost_estimate=_transit_cost(info, travelers),
            )
        )
        cursor = end
        previous = target

    async def add_poi(poi: POI, item_type: str, duration: int, tips: List[str]) -> None:
        """把景点追加到当天行程，计算交通与门票估算并写入导航链接。"""
        nonlocal cursor
        if item_type == "attraction":
            await transit_to(poi)
        start = cursor
        duration = max(30, min(duration, 180))
        end = start + duration
        if end > 22 * 60:
            end = 22 * 60
            duration = end - start
            warnings.append("当天安排较满，最后一项活动已压缩到 22:00 前结束")
        if duration < 20:
            return
        meta = demo_data.demo_spot_meta(city, poi.amap_id)
        if item_type == "meal":
            cost = CostEstimate(min=50, max=100)
        elif meta:
            cost = CostEstimate(min=meta.cost_min, max=meta.cost_max)
        else:
            cost = CostEstimate(min=0, max=0)
        items.append(
            PlanItem(
                type=item_type,  # type: ignore[arg-type]
                title=poi.name,
                start_time=minutes_to_time(start),
                end_time=minutes_to_time(end),
                poi=poi,
                cost_estimate=cost,
                tips=tips,
                navigation_url=f"https://uri.amap.com/marker?name={poi.name}&position={poi.lng},{poi.lat}",
            )
        )
        cursor = end

    morning = chosen[0]
    morning_meta = demo_data.demo_spot_meta(city, morning.amap_id)
    morning_duration = min(morning_meta.duration_min, 180) if morning_meta else 90
    await add_poi(morning, "attraction", morning_duration, _tip_for(morning, rainy))

    if cursor < 12 * 60:
        cursor = 12 * 60
    lunch_meta = demo_data.demo_food_meta(city, lunch.amap_id)
    lunch_cost = CostEstimate(
        min=(lunch_meta.cost_min if lunch_meta else 60),
        max=(lunch_meta.cost_max if lunch_meta else 100),
    )
    await transit_to(lunch)
    lunch_start = cursor
    lunch_end = lunch_start + 90
    items.append(
        PlanItem(
            type="meal",
            title=lunch.name,
            start_time=minutes_to_time(lunch_start),
            end_time=minutes_to_time(lunch_end),
            poi=lunch,
            cost_estimate=lunch_cost,
            tips=["午餐建议错峰，热门餐厅可提前取号"],
        )
    )
    cursor = lunch_end

    for spot in chosen[1:]:
        meta = demo_data.demo_spot_meta(city, spot.amap_id)
        duration = min(meta.duration_min, 150) if meta else 90
        await add_poi(spot, "attraction", duration, _tip_for(spot, rainy))

    if cursor < 17 * 60 + 30:
        cursor = 17 * 60 + 30
    dinner_meta = demo_data.demo_food_meta(city, dinner.amap_id)
    dinner_cost = CostEstimate(
        min=(dinner_meta.cost_min if dinner_meta else 80),
        max=(dinner_meta.cost_max if dinner_meta else 140),
    )
    await transit_to(dinner)
    dinner_start = cursor
    dinner_end = dinner_start + 90
    items.append(
        PlanItem(
            type="meal",
            title=dinner.name,
            start_time=minutes_to_time(dinner_start),
            end_time=minutes_to_time(dinner_end),
            poi=dinner,
            cost_estimate=dinner_cost,
            tips=["晚餐后可散步消食，注意夜间交通安全"],
        )
    )
    cursor = dinner_end

    if cursor <= 21 * 60 + 30:
        hotel_start = max(cursor + 10, 20 * 60)
        items.append(
            PlanItem(
                type="hotel_area",
                title=f"返回{hotel.name}",
                start_time=minutes_to_time(hotel_start),
                end_time=minutes_to_time(hotel_start + 30),
                poi=hotel,
                cost_estimate=CostEstimate(min=0, max=0),
                tips=["建议选择交通便利、评价稳定的住宿区域"],
            )
        )
    return items, warnings


async def _safe_route(toolbox: ToolBox, city: str, origin: POI, destination: POI) -> TransitInfo:
    """查询两地点间的路线；查询失败时按直线距离给出保守的出租车估时。"""
    try:
        return await toolbox.route(city, origin, destination)
    except ToolError:
        from .geo import haversine_m

        distance = haversine_m(origin.lng, origin.lat, destination.lng, destination.lat)
        return TransitInfo(mode="taxi", distance_m=int(distance * 1.3), duration_min=max(8, int(distance / 400)))


def _indoor(poi: POI) -> bool:
    """根据 POI 分类粗略判断该地点是否为室内场所。"""
    return "outdoor" not in poi.category and poi.category not in {"street", "park", "mountain", "landmark", "town", "village", "nightlife"}


def _interest_score(poi: POI, interests: Set[str], city_tags: List[str]) -> int:
    """按用户兴趣和城市标签给候选景点打分，用于当天排序。"""
    score = 0
    category_map = {
        "museum": "人文",
        "art": "人文",
        "temple": "人文",
        "park": "自然",
        "mountain": "自然",
        "family": "亲子",
        "food": "美食",
        "nightlife": "夜景",
    }
    mapped = category_map.get(poi.category)
    if mapped and mapped in interests:
        score += 3
    if any(tag in interests for tag in city_tags):
        score += 1
    return score


def _theme_for(chosen: List[POI], day_offset: int) -> str:
    """根据当天入选地点的类别生成一句行程主题。"""
    if day_offset == 0:
        return "初见城市 · 经典地标"
    categories = {poi.category for poi in chosen}
    if any("museum" in category or "art" in category for category in categories):
        return "人文博物馆 · 城市故事"
    if any("park" in category or "mountain" in category for category in categories):
        return "自然风光 · 慢行时光"
    if any("street" in category or "food" in category for category in categories):
        return "街巷漫步 · 当地烟火"
    return "深度探索 · 城市漫游"
