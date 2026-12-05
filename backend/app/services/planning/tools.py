from __future__ import annotations

import time
from datetime import date, datetime, timezone
from typing import Dict, List, Optional, Tuple

import httpx

from app.core.config import Settings
from app.schemas import POI, TransitInfo, WeatherInfo
from app.services.planning import demo_data
from app.services.planning.geo import haversine_m


def _poi_from_amap_item(item: dict, fallback_prefix: str, index: int) -> Optional[POI]:
    location = item.get("location") or ""
    if isinstance(location, dict) or not isinstance(location, str) or "," not in location:
        return None
    lng, lat = location.split(",", 1)
    try:
        lng_value, lat_value = float(lng), float(lat)
    except ValueError:
        return None
    category = _text_value(item.get("type")) or "attraction"
    category = category.split(";")[0]
    food_like = "餐饮" in category or "美食" in category
    business = _business_mapping(item.get("business"))
    return POI(
        amap_id=_text_value(item.get("id")) or f"{fallback_prefix}-{index}",
        name=_text_value(item.get("name")) or "未命名地点",
        address=_stringify_address(item.get("address")),
        lng=lng_value,
        lat=lat_value,
        category="food" if food_like else category,
        rating=_optional_float(business.get("rating") or business.get("score")),
        avg_cost=_optional_float(
            business.get("cost") or business.get("avg_cost") or business.get("cost_avg")
        ),
        opening_hours=_first_text(business, ("opentime_today", "opentime_week", "opening_hours", "opentime")),
        telephone=_first_text(business, ("tel", "telephone", "phone")),
        business_area=_first_text(business, ("business_area", "area")),
        tags=_first_text(business, ("tag", "tags")),
    )


def _business_mapping(value: object) -> dict:
    """Normalize Amap business data, which may be an object or a list."""
    if isinstance(value, dict):
        return value
    if not isinstance(value, list):
        return {}
    merged: dict = {}
    for entry in value:
        if isinstance(entry, dict):
            merged.update(entry)
    return merged


def _text_value(value: object) -> str:
    if value is None or isinstance(value, (dict, list)):
        return ""
    text = str(value).strip()
    return "" if text in {"[]", "暂无", "null", "None"} else text


def _optional_float(value: object) -> Optional[float]:
    text = _text_value(value).replace(",", "")
    if not text:
        return None
    try:
        parsed = float(text)
    except ValueError:
        return None
    return parsed if parsed >= 0 else None


def _first_text(mapping: dict, keys: tuple[str, ...]) -> str:
    for key in keys:
        text = _text_value(mapping.get(key))
        if text:
            return text
    return ""


class ToolError(RuntimeError):
    pass


class AmapClient:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._client = httpx.AsyncClient(timeout=settings.tool_timeout_seconds)

    async def close(self) -> None:
        await self._client.aclose()

    async def _get(self, path: str, params: dict) -> dict:
        if not self.settings.amap_web_key:
            raise ToolError("未配置高德 Web 服务 Key")
        params = dict(params)
        params["key"] = self.settings.amap_web_key
        try:
            response = await self._client.get(f"https://restapi.amap.com{path}", params=params)
            response.raise_for_status()
            data = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise ToolError(f"高德接口请求失败: {exc}") from exc
        if str(data.get("status")) != "1":
            raise ToolError(f"高德接口返回错误: {data.get('info', 'unknown')}")
        return data

    async def search_poi(self, keyword: str, city: str, limit: int = 10) -> List[POI]:
        data = await self._get(
            "/v5/place/text",
            {
                "keywords": keyword,
                "region": city,
                "city_limit": "true",
                "page_size": max(1, min(limit, 25)),
                "show_fields": "business,address",
            },
        )
        pois = data.get("pois") or []
        if isinstance(pois, dict):
            pois = []
        result: List[POI] = []
        for item in pois:
            poi = _poi_from_amap_item(item, "amap", len(result))
            if poi is not None:
                result.append(poi)
        return result

    async def around_search(self, city: str, lng: float, lat: float, keyword: str, radius: int = 3000) -> List[POI]:
        data = await self._get(
            "/v5/place/around",
            {
                "keywords": keyword,
                "region": city,
                "location": f"{lng:.6f},{lat:.6f}",
                "radius": radius,
                "page_size": 10,
                "show_fields": "business,address",
            },
        )
        pois = data.get("pois") or []
        if isinstance(pois, dict):
            pois = []
        result: List[POI] = []
        for item in pois:
            poi = _poi_from_amap_item(item, "amap-around", len(result))
            if poi is not None:
                result.append(poi)
        return result

    async def route(self, city: str, origin: POI, destination: POI, mode: str = "auto") -> TransitInfo:
        distance = haversine_m(origin.lng, origin.lat, destination.lng, destination.lat)
        chosen = mode
        if mode == "auto":
            chosen = "walk" if distance < 1200 else ("transit" if distance < 6000 else "drive")
        if chosen == "walk":
            path, params = "/v3/direction/walking", {}
        elif chosen == "transit":
            path, params = "/v3/direction/transit/integrated", {"city": city}
        else:
            path, params = "/v3/direction/driving", {"strategy": "0"}
        data = await self._get(
            path,
            {
                **params,
                "origin": f"{origin.lng:.6f},{origin.lat:.6f}",
                "destination": f"{destination.lng:.6f},{destination.lat:.6f}",
                "extensions": "base",
            },
        )
        try:
            if chosen == "transit":
                transits = data["route"]["transits"]
                first = transits[0]
                return TransitInfo(
                    mode="transit",
                    distance_m=int(float(first.get("distance") or distance)),
                    duration_min=max(1, int(float(first.get("duration") or 0) / 60)),
                )
            path_data = data["route"]["paths"][0]
            return TransitInfo(
                mode=chosen,  # type: ignore[arg-type]
                distance_m=int(float(path_data.get("distance") or distance)),
                duration_min=max(1, int(float(path_data.get("duration") or 0) / 60)),
            )
        except (KeyError, IndexError, TypeError, ValueError) as exc:
            raise ToolError("高德路径规划返回结构异常") from exc

    async def weather(self, city: str, start: date, days: int) -> Dict[str, WeatherInfo]:
        data = await self._get(
            "/v3/weather/weatherInfo",
            {"city": city, "extensions": "all"},
        )
        forecasts = data.get("forecasts") or []
        casts = forecasts[0].get("casts", []) if forecasts else []
        result: Dict[str, WeatherInfo] = {}
        for cast in casts:
            day = str(cast.get("date") or "")
            if not day:
                continue
            result[day] = WeatherInfo(
                condition=str(cast.get("dayweather") or "未知"),
                temp_min=int(cast.get("nighttemp") or 0),
                temp_max=int(cast.get("daytemp") or 0),
                source="forecast",
            )
        return result


def _stringify_address(value) -> str:
    if isinstance(value, list):
        return "".join(str(item) for item in value)
    return str(value or "")


class TavilyClient:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._client = httpx.AsyncClient(timeout=settings.tool_timeout_seconds * 2)
        self._cache: Dict[str, Tuple[float, list]] = {}

    async def close(self) -> None:
        await self._client.aclose()

    async def search(self, query: str, max_results: int = 5) -> list:
        if not self.settings.tavily_api_key:
            raise ToolError("未配置 Tavily Key")
        now = time.time()
        cached = self._cache.get(query)
        if cached and now - cached[0] < 86400:
            return cached[1]
        try:
            response = await self._client.post(
                "https://api.tavily.com/search",
                json={
                    "api_key": self.settings.tavily_api_key,
                    "query": query,
                    "max_results": max_results,
                    "search_depth": "basic",
                    "include_answer": False,
                },
            )
            response.raise_for_status()
            data = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise ToolError(f"Tavily 搜索失败: {exc}") from exc
        results = []
        for item in data.get("results") or []:
            results.append(
                {
                    "title": str(item.get("title") or ""),
                    "url": str(item.get("url") or ""),
                    "content": str(item.get("content") or "")[:500],
                }
            )
        self._cache[query] = (now, results)
        return results


class ToolBox:
    """Executes the whitelisted tools and remembers every POI the agent has seen."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.demo_mode = settings.demo_mode
        self.amap = AmapClient(settings)
        self.tavily = TavilyClient(settings)
        self.seen_pois: Dict[str, POI] = {}
        self._search_cache: Dict[Tuple[str, str, int], List[POI]] = {}
        self._around_cache: Dict[Tuple[str, float, float, str], List[POI]] = {}
        self._route_cache: Dict[Tuple[str, str, str, str], TransitInfo] = {}
        self._weather_cache: Dict[Tuple[str, str, int], Dict[str, WeatherInfo]] = {}

    async def close(self) -> None:
        await self.amap.close()
        await self.tavily.close()

    async def search_poi(self, keyword: str, city: str, limit: int = 10) -> List[POI]:
        key = (city.strip(), keyword.strip(), max(1, min(limit, 25)))
        cached = self._search_cache.get(key)
        if cached is not None:
            return list(cached)
        if self.demo_mode or not self.settings.amap_web_key:
            pois = demo_data.search_pois(city, keyword, limit)
        else:
            pois = await self.amap.search_poi(keyword, city, limit)
        self._search_cache[key] = list(pois)
        self._remember(pois)
        return list(pois)

    async def around_search(self, city: str, lng: float, lat: float, keyword: str) -> List[POI]:
        key = (city.strip(), round(lng, 6), round(lat, 6), keyword.strip())
        cached = self._around_cache.get(key)
        if cached is not None:
            return list(cached)
        if self.demo_mode or not self.settings.amap_web_key:
            pois = [
                poi
                for poi in demo_data.search_pois(city, "", 40)
                if haversine_m(lng, lat, poi.lng, poi.lat) < 6000
            ][:8]
            if keyword:
                matches = [poi for poi in pois if keyword in poi.name]
                pois = matches or pois
        else:
            pois = await self.amap.around_search(city, lng, lat, keyword)
        self._around_cache[key] = list(pois)
        self._remember(pois)
        return list(pois)

    async def route(self, city: str, origin: POI, destination: POI, mode: str = "auto") -> TransitInfo:
        key = (city.strip(), origin.amap_id, destination.amap_id, mode)
        cached = self._route_cache.get(key)
        if cached is not None:
            return cached
        self._remember([origin, destination])
        if self.demo_mode or not self.settings.amap_web_key:
            distance = int(haversine_m(origin.lng, origin.lat, destination.lng, destination.lat) * 1.28)
            chosen = mode
            if mode == "auto":
                chosen = "walk" if distance < 1500 else ("transit" if distance < 6000 else "drive")
            speed = {"walk": 75.0, "transit": 260.0, "drive": 420.0, "taxi": 420.0}.get(chosen, 300.0)
            info = TransitInfo(mode=chosen, distance_m=distance, duration_min=max(5, int(distance / speed) + 6))
        else:
            info = await self.amap.route(city, origin, destination, mode)
        self._route_cache[key] = info
        return info

    async def weather(self, city: str, start: date, days: int) -> Dict[str, WeatherInfo]:
        cache_key = (city.strip(), start.isoformat(), days)
        cached = self._weather_cache.get(cache_key)
        if cached is not None:
            return dict(cached)
        from datetime import timedelta

        if self.demo_mode or not self.settings.amap_web_key:
            data = {
                (start + timedelta(days=i)).isoformat(): demo_data.seasonal_weather(city, start + timedelta(days=i))
                for i in range(days)
            }
        else:
            data = await self.amap.weather(city, start, days)
            for i in range(days):
                day_key = (start + timedelta(days=i)).isoformat()
                if day_key not in data:
                    data[day_key] = demo_data.seasonal_weather(city, start + timedelta(days=i))
        self._weather_cache[cache_key] = dict(data)
        return data

    async def web_search(self, query: str) -> list:
        if self.demo_mode or not self.settings.tavily_api_key:
            return [
                {"title": "本地演示提示", "url": "", "content": "当前为演示模式：联网搜索未启用，行程基于内置目的地数据生成。"},
                {"title": "出行建议", "url": "", "content": "热门景点建议提前预约，节假日预留更多交通时间。"},
            ]
        return await self.tavily.search(query)

    async def verify_place_info(self, city: str, place_name: str, info_type: str = "all") -> dict:
        """Search for official evidence about a place's price, hours or booking rules.

        The returned pages are evidence only. They are never treated as a final
        official confirmation, and without a live search key we return an
        explicit ``no_results`` payload instead of demo text pretending to be a
        source.
        """
        if info_type not in _VERIFICATION_QUERY_TEMPLATES:
            info_type = "all"
        query = _verification_query(city, place_name, info_type)
        base = {
            "city": city,
            "place_name": place_name,
            "info_type": info_type,
            "query": query,
            "retrieved_at": datetime.now(timezone.utc).isoformat(),
        }
        if self.demo_mode or not self.settings.tavily_api_key:
            return {
                **base,
                "status": "no_results",
                "results": [],
                "notice": "当前未启用联网搜索，暂时无法核验官方门票、开放时间或预约信息。",
            }
        results = await self.tavily.search(query)
        results = [result for result in results if result.get("url")][:5]
        if not results:
            return {
                **base,
                "status": "no_results",
                "results": [],
                "notice": "没有找到可核验的网页结果，请以景区官网或官方公众号为准。",
            }
        return {
            **base,
            "status": "ok",
            "results": results,
            "notice": "网页结果仅作为核验证据，不代表信息已被官方最终确认。",
        }

    def remember_plan(self, plan) -> None:
        for day in plan.days:
            for item in day.items:
                if item.poi is not None:
                    self.seen_pois[item.poi.amap_id] = item.poi

    def preload_city(self, city: str) -> List[POI]:
        pois = demo_data.city_pois(city) + demo_data.city_foods(city) + [demo_data.hotel_area_poi(city)]
        self._remember(pois)
        return pois

    def cached_route(self, city: str, origin_id: str, dest_id: str) -> Optional[TransitInfo]:
        """Return a route already planned between two POIs, preferring transit."""
        for mode in ("transit", "auto", "walk", "drive", "taxi"):
            info = self._route_cache.get((city.strip(), origin_id, dest_id, mode))
            if info is not None:
                return info
        return None

    def known_poi(self, poi_id: str) -> Optional[POI]:
        return self.seen_pois.get(poi_id)

    def allowed_ids(self) -> set:
        return set(self.seen_pois.keys())

    def _remember(self, pois: List[POI]) -> None:
        for poi in pois:
            self.seen_pois[poi.amap_id] = poi


_VERIFICATION_QUERY_TEMPLATES = {
    "price": "{city} {place_name} 官网 门票价格",
    "opening": "{city} {place_name} 开放时间 闭馆日",
    "reservation": "{city} {place_name} 预约 购票 官网",
    "all": "{city} {place_name} 官网 门票 开放时间 预约 闭馆",
}


def _verification_query(city: str, place_name: str, info_type: str) -> str:
    template = _VERIFICATION_QUERY_TEMPLATES[
        info_type if info_type in _VERIFICATION_QUERY_TEMPLATES else "all"
    ]
    return template.format(city=city.strip(), place_name=place_name.strip())
