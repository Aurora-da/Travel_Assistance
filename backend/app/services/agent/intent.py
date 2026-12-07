from __future__ import annotations

import re
from datetime import date, timedelta
from typing import Dict, Optional

from app.schemas import TripIntake
from app.services.planning import demo_data

CHINESE_NUMBERS = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10}

INTEREST_KEYWORDS = {
    "美食": "美食",
    "吃": "美食",
    "火锅": "美食",
    "历史": "历史",
    "人文": "人文",
    "博物馆": "人文",
    "文化": "人文",
    "自然": "自然",
    "公园": "自然",
    "山": "自然",
    "亲子": "亲子",
    "孩子": "亲子",
    "摄影": "摄影",
    "拍照": "摄影",
    "夜景": "夜景",
    "海边": "海滨",
    "海岛": "海滨",
    "休闲": "休闲",
    "慢": "休闲",
}


def parse_intake_demo(text: str) -> Dict[str, object]:
    """用规则从自然语言中提取目的地、日期、人数、预算、节奏和兴趣等行程偏好。"""
    patch: Dict[str, object] = {}
    text = text or ""

    if any(word in text for word in ("还没想好", "不知道去哪", "推荐目的地", "随便去哪", "去哪都行")):
        patch["undecided_destination"] = True
        patch["destination"] = None

    departure = re.search(r"从([\u4e00-\u9fa5]{2,6}?)出发", text)
    if departure:
        patch["departure_city"] = departure.group(1)
    departure_city = patch.get("departure_city")

    destination = None
    explicit = re.search(
        r"(?:去|到|想去)([\u4e00-\u9fa5]{2,8}?)(?=玩|旅游|旅行|出差|[，,。；;\s]|$)", text
    )
    if explicit:
        destination = demo_data.normalize_city(explicit.group(1))
    if destination is None and departure_city:
        destination = demo_data.normalize_city(text.replace(str(departure_city), "", 1))
    if destination is None:
        route = re.search(r"([\u4e00-\u9fa5]{2,6})到([\u4e00-\u9fa5]{2,6})", text)
        if route:
            destination = demo_data.normalize_city(route.group(2))
            if not departure_city:
                patch["departure_city"] = route.group(1)
    if destination is None:
        destination = demo_data.normalize_city(text)

    if destination:
        patch["destination"] = destination
        patch["undecided_destination"] = False
    else:
        match = re.search(r"(?:去|到|想去)([\u4e00-\u9fa5]{2,6})(?:玩|旅游|旅行|出差|$)", text)
        if match:
            candidate = match.group(1)
            for suffix in ("旅游", "旅行", "玩"):
                candidate = candidate.replace(suffix, "")
            if candidate:
                patch["destination"] = candidate
                patch["undecided_destination"] = False
    days = re.search(r"(\d+)\s*(?:天|日游)", text)
    if days:
        patch["days"] = max(2, min(7, int(days.group(1))))

    travelers = re.search(r"(\d+)\s*(?:人|位|个人)", text)
    if travelers:
        patch["travelers"] = max(1, min(6, int(travelers.group(1))))
    elif "一个人" in text or "独自" in text:
        patch["travelers"] = 1
    elif "情侣" in text or "两个人" in text or "二人" in text:
        patch["travelers"] = 2

    if any(word in text for word in ("经济", "穷游", "省钱", "便宜")):
        patch["budget_level"] = "economy"
    elif any(word in text for word in ("品质", "高端", "豪华", "不差钱")):
        patch["budget_level"] = "premium"
    elif any(word in text for word in ("舒适", "中等", "正常预算")):
        patch["budget_level"] = "comfort"

    if any(word in text for word in ("轻松", "悠闲", "慢一点", "不要太赶", "休闲")):
        patch["pace"] = "relaxed"
    elif any(word in text for word in ("紧凑", "特种兵", "多去几个", "赶一点")):
        patch["pace"] = "packed"
    elif "适中" in text:
        patch["pace"] = "balanced"

    interests = [value for keyword, value in INTEREST_KEYWORDS.items() if keyword in text]
    if interests:
        patch["interests"] = list(dict.fromkeys(interests))

    start_date = _parse_date(text)
    if start_date:
        patch["start_date"] = start_date
    return patch


def _parse_date(text: str) -> Optional[str]:
    """识别 ISO 日期、月日、明天、后天、下周六和周末等常见出发日期表达。"""
    today = date.today()
    iso = re.search(r"(20\d{2}-\d{1,2}-\d{1,2})", text)
    if iso:
        try:
            return date.fromisoformat(iso.group(1)).isoformat()
        except ValueError:
            return None
    month_day = re.search(r"(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]", text)
    if month_day:
        try:
            value = date(today.year, int(month_day.group(1)), int(month_day.group(2)))
        except ValueError:
            return None
        if value < today:
            value = date(today.year + 1, value.month, value.day)
        return value.isoformat()
    if "后天" in text:
        return (today + timedelta(days=2)).isoformat()
    if "明天" in text:
        return (today + timedelta(days=1)).isoformat()
    if "下周六" in text:
        days_ahead = (5 - today.weekday()) % 7 + 7
        return (today + timedelta(days=days_ahead)).isoformat()
    if "周末" in text:
        days_ahead = (5 - today.weekday()) % 7
        return (today + timedelta(days=days_ahead)).isoformat()
    return None


def parse_day_index(text: str) -> Optional[int]:
    """从“第几天”表达中解析出一到七之间的行程日序号。"""
    match = re.search(r"第\s*([一二三四五六七八九十\d]+)\s*天", text or "")
    if not match:
        return None
    raw = match.group(1)
    if raw.isdigit():
        value = int(raw)
    else:
        value = CHINESE_NUMBERS.get(raw)
    if value and 1 <= value <= 7:
        return value
    return None


def merge_intake(current: TripIntake, patch: Dict[str, object]) -> TripIntake:
    """把新识别出的字段合并到当前偏好，并正确处理“还没想好目的地”的状态。"""
    data = current.model_dump()
    for key, value in patch.items():
        if key not in data:
            continue
        if value is not None:
            data[key] = value
    if patch.get("undecided_destination"):
        data["destination"] = None
    elif patch.get("destination"):
        data["undecided_destination"] = False
    return TripIntake.model_validate(data)


def is_generation_intent(text: str) -> bool:
    """判断用户话语是否在明确要求开始生成行程。"""
    return any(
        word in (text or "")
        for word in ("开始", "生成", "规划", "安排", "制定", "帮我做", "做一份", "出发", "开始吧", "就按这个")
    )


def is_regenerate_intent(text: str) -> bool:
    """判断用户是否要求重新生成或换一版行程。"""
    return any(word in (text or "") for word in ("重新生成", "重做", "换一版", "重新规划", "再来一份"))


# 即使行程已存在，事实类查询也应留在对话中处理。
# 明确的编辑指令优先于这些词，因此“门票太贵，换一家”仍会
# 被视为编辑，而不是纯信息问答。
_EDIT_INTENT_WORDS = (
    "改成",
    "改为",
    "改到",
    "改一下",
    "调整",
    "修改",
    "换一家",
    "换一个",
    "换个",
    "换成",
    "换到",
    "替换",
    "删除",
    "删掉",
    "去掉",
    "移除",
    "添加",
    "加上",
    "增加",
    "减少",
    "缩短",
    "延长",
    "提前",
    "推迟",
    "挪到",
    "移到",
    "排到",
    "安排到",
    "轻松一点",
    "轻松点",
    "紧凑一点",
    "紧凑点",
    "太赶",
    "太松",
    "优化一下",
    "重排",
    "重新安排",
)

_INFORMATION_WORDS = (
    "多少钱",
    "票价",
    "门票",
    "价格",
    "费用",
    "花费",
    "学生票",
    "优惠",
    "免票",
    "半价",
    "买票",
    "购票",
    "开放时间",
    "营业时间",
    "几点开门",
    "几点关门",
    "闭馆",
    "预约",
    "天气",
    "气温",
    "下雨",
    "怎么去",
    "怎么走",
    "多远",
    "车程",
    "地铁",
    "公交",
    "值得去",
    "地址",
    "电话",
)

_QUESTION_WORDS = (
    "?",
    "？",
    "吗",
    "呢",
    "多少",
    "多久",
    "是否",
    "能不能",
    "可不可以",
    "有没有",
    "怎么样",
    "如何",
    "什么",
    "哪些",
)


def is_edit_intent(text: str) -> bool:
    """判断用户是否在要求修改、替换、移动或删除现有行程内容。"""
    text = text or ""
    return any(word in text for word in _EDIT_INTENT_WORDS)


def is_information_intent(text: str) -> bool:
    """判断用户是否在询问价格、时间、交通等事实信息，而不是要求修改行程。"""
    text = (text or "").strip()
    if not text or is_edit_intent(text):
        return False
    if any(word in text for word in _INFORMATION_WORDS):
        return True
    return any(word in text for word in _QUESTION_WORDS)
