from __future__ import annotations

import asyncio
from dataclasses import replace

import httpx
import pytest
import respx

from app.config import get_settings
from app.schemas import POI
from app.services.tools import AmapClient, TavilyClient, ToolBox, ToolError


def live_settings(**overrides):
    base = get_settings()
    values = {
        "demo_mode": False,
        "amap_web_key": "amap-test-key",
        "tavily_api_key": "tavily-test-key",
    }
    values.update(overrides)
    return replace(base, **values)


def test_amap_text_search_parses_pois():
    async def scenario():
        client = AmapClient(live_settings())
        try:
            with respx.mock(base_url="https://restapi.amap.com") as mock:
                mock.get("/v5/place/text").mock(
                    return_value=httpx.Response(
                        200,
                        json={
                            "status": "1",
                            "pois": [
                                {
                                    "id": "B001",
                                    "name": "武侯祠",
                                    "address": ["成都市武侯区"],
                                    "location": "104.043,30.645",
                                    "type": "风景名胜;公园广场",
                                },
                                {"id": "B002", "name": "坏数据", "location": ""},
                            ],
                        },
                    )
                )
                pois = await client.search_poi("武侯祠", "成都")
            assert len(pois) == 1
            assert pois[0].amap_id == "B001"
            assert pois[0].address == "成都市武侯区"
            assert pois[0].lng == pytest.approx(104.043)
        finally:
            await client.close()

    asyncio.run(scenario())


def test_toolbox_caches_repeated_search(monkeypatch):
    async def scenario():
        toolbox = ToolBox(live_settings())
        calls = []

        async def fake_search(keyword, city, limit):
            calls.append((keyword, city, limit))
            return [POI(amap_id="P1", name="趵突泉", lng=117.0, lat=36.66)]

        monkeypatch.setattr(toolbox.amap, "search_poi", fake_search)
        try:
            first = await toolbox.search_poi("景点", "济南", 6)
            second = await toolbox.search_poi("景点", "济南", 6)
            assert first == second
            assert len(calls) == 1
        finally:
            await toolbox.close()

    asyncio.run(scenario())


def test_amap_error_status_raises_tool_error():
    async def scenario():
        client = AmapClient(live_settings())
        try:
            with respx.mock(base_url="https://restapi.amap.com") as mock:
                mock.get("/v5/place/text").mock(
                    return_value=httpx.Response(200, json={"status": "0", "info": "INVALID_USER_KEY"})
                )
                with pytest.raises(ToolError, match="INVALID_USER_KEY"):
                    await client.search_poi("武侯祠", "成都")
        finally:
            await client.close()

    asyncio.run(scenario())


def test_amap_timeout_is_wrapped():
    async def scenario():
        client = AmapClient(live_settings())
        try:
            with respx.mock(base_url="https://restapi.amap.com") as mock:
                mock.get("/v5/place/text").mock(side_effect=httpx.ReadTimeout("timeout"))
                with pytest.raises(ToolError):
                    await client.search_poi("武侯祠", "成都")
        finally:
            await client.close()

    asyncio.run(scenario())


def test_amap_route_and_weather_contracts():
    async def scenario():
        client = AmapClient(live_settings())
        origin = POI(amap_id="a", name="A", lng=104.0, lat=30.6)
        destination = POI(amap_id="b", name="B", lng=104.01, lat=30.61)
        try:
            with respx.mock(base_url="https://restapi.amap.com") as mock:
                mock.get("/v3/direction/driving").mock(
                    return_value=httpx.Response(
                        200,
                        json={"status": "1", "route": {"paths": [{"distance": "3200", "duration": "720"}]}},
                    )
                )
                route = await client.route("成都", origin, destination, mode="drive")
                assert route.mode == "drive"
                assert route.distance_m == 3200
                assert route.duration_min == 12

                mock.get("/v3/weather/weatherInfo").mock(
                    return_value=httpx.Response(
                        200,
                        json={
                            "status": "1",
                            "forecasts": [
                                {
                                    "casts": [
                                        {"date": "2026-12-01", "dayweather": "晴", "daytemp": "15", "nighttemp": "6"}
                                    ]
                                }
                            ],
                        },
                    )
                )
                weather = await client.weather("成都", __import__("datetime").date(2026, 12, 1), 1)
                assert weather["2026-12-01"].condition == "晴"
                assert weather["2026-12-01"].source == "forecast"
        finally:
            await client.close()

    asyncio.run(scenario())


def test_amap_malformed_route_structure_raises():
    async def scenario():
        client = AmapClient(live_settings())
        origin = POI(amap_id="a", name="A", lng=104.0, lat=30.6)
        destination = POI(amap_id="b", name="B", lng=104.01, lat=30.61)
        try:
            with respx.mock(base_url="https://restapi.amap.com") as mock:
                mock.get("/v3/direction/driving").mock(
                    return_value=httpx.Response(200, json={"status": "1", "route": {}})
                )
                with pytest.raises(ToolError, match="结构异常"):
                    await client.route("成都", origin, destination, mode="drive")
        finally:
            await client.close()

    asyncio.run(scenario())


def test_tavily_search_parses_and_caches_results():
    async def scenario():
        client = TavilyClient(live_settings())
        try:
            with respx.mock() as mock:
                route = mock.post("https://api.tavily.com/search").mock(
                    return_value=httpx.Response(
                        200,
                        json={
                            "results": [
                                {"title": "成都攻略", "url": "https://example.com", "content": "内容" * 400}
                            ]
                        },
                    )
                )
                first = await client.search("成都 冬季 攻略")
                second = await client.search("成都 冬季 攻略")
            assert first == second
            assert route.call_count == 1
            assert len(first[0]["content"]) <= 500
        finally:
            await client.close()

    asyncio.run(scenario())


def test_tavily_error_is_wrapped():
    async def scenario():
        client = TavilyClient(live_settings())
        try:
            with respx.mock() as mock:
                mock.post("https://api.tavily.com/search").mock(
                    return_value=httpx.Response(500, json={"detail": "server error"})
                )
                with pytest.raises(ToolError):
                    await client.search("成都")
        finally:
            await client.close()

    asyncio.run(scenario())

def test_amap_text_search_parses_business_object():
    async def scenario():
        client = AmapClient(live_settings())
        try:
            with respx.mock(base_url="https://restapi.amap.com") as mock:
                mock.get("/v5/place/text").mock(
                    return_value=httpx.Response(
                        200,
                        json={
                            "status": "1",
                            "pois": [
                                {
                                    "id": "B100",
                                    "name": "宽窄巷子",
                                    "address": "成都市青羊区",
                                    "location": "104.05,30.66",
                                    "type": "风景名胜;公园广场",
                                    "business": {
                                        "rating": "4.7",
                                        "cost": "0",
                                        "opentime_week": "全天开放",
                                        "tel": "028-12345678",
                                        "business_area": "宽窄巷子",
                                        "tag": "热门景点",
                                    },
                                }
                            ],
                        },
                    )
                )
                pois = await client.search_poi("宽窄巷子", "成都")
            assert len(pois) == 1
            poi = pois[0]
            assert poi.rating == pytest.approx(4.7)
            assert poi.avg_cost == 0
            assert poi.opening_hours == "全天开放"
            assert poi.telephone == "028-12345678"
            assert poi.business_area == "宽窄巷子"
            assert poi.tags == "热门景点"
        finally:
            await client.close()

    asyncio.run(scenario())


def test_amap_business_list_is_merged():
    async def scenario():
        client = AmapClient(live_settings())
        try:
            with respx.mock(base_url="https://restapi.amap.com") as mock:
                mock.get("/v5/place/around").mock(
                    return_value=httpx.Response(
                        200,
                        json={
                            "status": "1",
                            "pois": [
                                {
                                    "id": "B101",
                                    "name": "小馆",
                                    "location": "104.06,30.67",
                                    "type": "餐饮服务;中餐厅",
                                    "business": [
                                        {"rating": "4.2"},
                                        {"cost": "88", "opentime_today": "10:00-22:00"},
                                    ],
                                }
                            ],
                        },
                    )
                )
                pois = await client.around_search("成都", 104.0, 30.6, "美食")
            poi = pois[0]
            assert poi.category == "food"
            assert poi.rating == pytest.approx(4.2)
            assert poi.avg_cost == pytest.approx(88.0)
            assert poi.opening_hours == "10:00-22:00"
        finally:
            await client.close()

    asyncio.run(scenario())


def test_amap_business_invalid_values_are_ignored():
    async def scenario():
        client = AmapClient(live_settings())
        try:
            with respx.mock(base_url="https://restapi.amap.com") as mock:
                mock.get("/v5/place/text").mock(
                    return_value=httpx.Response(
                        200,
                        json={
                            "status": "1",
                            "pois": [
                                {
                                    "id": "B102",
                                    "name": "坏营业数据",
                                    "location": "104.06,30.67",
                                    "type": "风景名胜",
                                    "business": {
                                        "rating": "暂无",
                                        "cost": "abc",
                                        "tel": ["028-1"],
                                        "opentime_week": "[]",
                                    },
                                }
                            ],
                        },
                    )
                )
                pois = await client.search_poi("坏营业数据", "成都")
            poi = pois[0]
            assert poi.rating is None
            assert poi.avg_cost is None
            assert poi.opening_hours == ""
            assert poi.telephone == ""
        finally:
            await client.close()

    asyncio.run(scenario())
