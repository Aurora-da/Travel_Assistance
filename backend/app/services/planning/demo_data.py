from __future__ import annotations

import hashlib
from dataclasses import dataclass
from datetime import date
from typing import Dict, List, Optional, Tuple

from app.schemas import POI, WeatherInfo


@dataclass(frozen=True)
class DemoSpot:
    name: str
    category: str
    indoor: bool
    duration_min: int
    cost_min: float
    cost_max: float


@dataclass(frozen=True)
class DemoFood:
    name: str
    cost_min: float
    cost_max: float


@dataclass(frozen=True)
class CitySeed:
    code: str
    center: Tuple[float, float]
    spots: List[DemoSpot]
    foods: List[DemoFood]
    hotel_area: str
    tags: List[str]


def _spot(name: str, category: str, indoor: bool, duration: int, low: float, high: float) -> DemoSpot:
    """简洁地构造一个演示景点配置。"""
    return DemoSpot(name, category, indoor, duration, low, high)


def _food(name: str, low: float, high: float) -> DemoFood:
    """简洁地构造一个演示餐饮配置。"""
    return DemoFood(name, low, high)


CITY_SEEDS: Dict[str, CitySeed] = {
    "北京": CitySeed(
        "bj",
        (116.397, 39.909),
        [
            _spot("故宫博物院", "museum", True, 180, 60, 60),
            _spot("天安门广场", "landmark", False, 60, 0, 0),
            _spot("颐和园", "park", False, 150, 30, 60),
            _spot("天坛公园", "park", False, 100, 15, 34),
            _spot("国家博物馆", "museum", True, 150, 0, 0),
            _spot("八达岭长城", "landmark", False, 240, 40, 40),
            _spot("南锣鼓巷", "street", False, 90, 0, 0),
            _spot("什刹海", "street", False, 90, 0, 0),
            _spot("798艺术区", "art", False, 120, 0, 0),
            _spot("雍和宫", "temple", True, 80, 25, 25),
            _spot("景山公园", "park", False, 60, 2, 10),
            _spot("北海公园", "park", False, 90, 10, 20),
            _spot("恭王府", "museum", True, 90, 40, 40),
            _spot("北京天文馆", "museum", True, 100, 30, 45),
            _spot("奥林匹克公园", "park", False, 90, 0, 0),
            _spot("前门大街", "street", False, 80, 0, 0),
            _spot("圆明园遗址公园", "park", False, 150, 10, 25),
            _spot("香山公园", "park", False, 180, 10, 20),
            _spot("首都博物馆", "museum", True, 120, 0, 0),
            _spot("北京动物园", "family", False, 150, 15, 19),
            _spot("国家大剧院", "art", True, 60, 0, 40),
        ],
        [
            _food("四季民福烤鸭", 120, 180),
            _food("护国寺小吃", 40, 70),
            _food("局气北京菜", 90, 140),
            _food("南门涮肉", 100, 150),
        ],
        "王府井/东单",
        ["历史", "人文", "亲子", "美食"],
    ),
    "上海": CitySeed(
        "sh",
        (121.4737, 31.2304),
        [
            _spot("外滩", "landmark", False, 90, 0, 0),
            _spot("上海博物馆", "museum", True, 150, 0, 0),
            _spot("豫园", "garden", False, 100, 40, 40),
            _spot("武康路", "street", False, 90, 0, 0),
            _spot("田子坊", "street", False, 80, 0, 0),
            _spot("东方明珠", "landmark", True, 120, 160, 220),
            _spot("上海科技馆", "museum", True, 150, 45, 45),
            _spot("静安寺", "temple", True, 60, 50, 50),
            _spot("南京路步行街", "street", False, 80, 0, 0),
            _spot("朱家角古镇", "town", False, 180, 0, 30),
            _spot("上海自然博物馆", "museum", True, 120, 30, 30),
            _spot("陆家嘴滨江", "landmark", False, 60, 0, 0),
            _spot("思南公馆", "street", False, 70, 0, 0),
            _spot("M50创意园", "art", True, 90, 0, 0),
            _spot("上海迪士尼小镇", "family", False, 120, 0, 0),
            _spot("徐家汇书院", "museum", True, 80, 0, 0),
            _spot("上海图书馆东馆", "museum", True, 100, 0, 0),
            _spot("上海当代艺术博物馆", "art", True, 100, 0, 0),
            _spot("世纪公园", "park", False, 120, 10, 10),
            _spot("上海动物园", "family", False, 150, 40, 40),
            _spot("多伦路文化名人街", "street", False, 70, 0, 0),
        ],
        [
            _food("小杨生煎", 35, 60),
            _food("老吉士本帮菜", 120, 180),
            _food("南翔小笼", 50, 80),
            _food("沪西老弄堂面馆", 40, 70),
        ],
        "人民广场/静安",
        ["都市", "人文", "亲子", "美食"],
    ),
    "成都": CitySeed(
        "cd",
        (104.0665, 30.5728),
        [
            _spot("成都大熊猫繁育研究基地", "family", False, 180, 55, 55),
            _spot("宽窄巷子", "street", False, 90, 0, 0),
            _spot("武侯祠", "museum", True, 90, 50, 50),
            _spot("锦里古街", "street", False, 90, 0, 0),
            _spot("杜甫草堂", "museum", False, 100, 50, 50),
            _spot("成都博物馆", "museum", True, 120, 0, 0),
            _spot("人民公园", "park", False, 80, 0, 0),
            _spot("春熙路", "street", False, 70, 0, 0),
            _spot("太古里", "street", False, 70, 0, 0),
            _spot("金沙遗址博物馆", "museum", True, 100, 70, 70),
            _spot("青城山", "mountain", False, 240, 80, 80),
            _spot("都江堰景区", "landmark", False, 180, 80, 80),
            _spot("四川博物院", "museum", True, 120, 0, 0),
            _spot("九眼桥", "nightlife", False, 60, 0, 0),
            _spot("东郊记忆", "art", False, 90, 0, 0),
            _spot("望江楼公园", "park", False, 70, 20, 20),
            _spot("成都自然博物馆", "museum", True, 120, 0, 0),
            _spot("成都永陵博物馆", "museum", True, 80, 20, 20),
            _spot("天府艺术公园", "art", False, 90, 0, 0),
            _spot("铁像寺水街", "street", False, 70, 0, 0),
            _spot("成都动物园", "family", False, 150, 20, 20),
        ],
        [
            _food("蜀大侠火锅", 100, 150),
            _food("陈麻婆豆腐", 60, 90),
            _food("钟水饺", 30, 50),
            _food("马旺子川菜", 110, 170),
        ],
        "春熙路/太古里",
        ["美食", "休闲", "亲子", "人文"],
    ),
    "西安": CitySeed(
        "xa",
        (108.9398, 34.3416),
        [
            _spot("秦始皇帝陵博物院", "museum", True, 210, 120, 120),
            _spot("西安城墙", "landmark", False, 120, 54, 54),
            _spot("大雁塔", "temple", False, 90, 40, 50),
            _spot("陕西历史博物馆", "museum", True, 150, 0, 30),
            _spot("大唐不夜城", "street", False, 90, 0, 0),
            _spot("回民街", "street", False, 80, 0, 0),
            _spot("钟鼓楼", "landmark", False, 70, 30, 50),
            _spot("华清宫", "landmark", False, 150, 120, 120),
            _spot("碑林博物馆", "museum", True, 100, 65, 65),
            _spot("大明宫遗址公园", "park", False, 100, 0, 60),
            _spot("永兴坊", "street", False, 70, 0, 0),
            _spot("长安十二时辰主题街区", "museum", True, 100, 0, 0),
            _spot("曲江池遗址公园", "park", False, 80, 0, 0),
            _spot("西安博物院", "museum", True, 110, 0, 0),
            _spot("青龙寺", "temple", False, 70, 0, 0),
            _spot("洒金桥美食街", "street", False, 60, 0, 0),
            _spot("大唐芙蓉园", "garden", False, 120, 120, 120),
            _spot("兴庆宫公园", "park", False, 70, 0, 0),
            _spot("西安事变纪念馆", "museum", True, 70, 0, 0),
            _spot("陕西自然博物馆", "museum", True, 90, 30, 30),
            _spot("西安秦岭野生动物园", "family", False, 180, 100, 100),
        ],
        [
            _food("子午路张记肉夹馍", 30, 50),
            _food("魏家凉皮", 25, 45),
            _food("长安大牌档", 80, 130),
            _food("老孙家泡馍", 50, 80),
        ],
        "钟楼/南门",
        ["历史", "人文", "美食", "亲子"],
    ),
    "杭州": CitySeed(
        "hz",
        (120.1551, 30.2741),
        [
            _spot("西湖", "landmark", False, 180, 0, 0),
            _spot("灵隐寺", "temple", False, 120, 45, 75),
            _spot("西溪国家湿地公园", "park", False, 180, 80, 80),
            _spot("河坊街", "street", False, 80, 0, 0),
            _spot("浙江省博物馆", "museum", True, 120, 0, 0),
            _spot("雷峰塔", "landmark", False, 80, 40, 40),
            _spot("龙井村", "village", False, 100, 0, 0),
            _spot("南宋御街", "street", False, 70, 0, 0),
            _spot("中国茶叶博物馆", "museum", True, 90, 0, 0),
            _spot("九溪烟树", "park", False, 120, 0, 0),
            _spot("京杭大运河杭州段", "landmark", False, 90, 0, 60),
            _spot("良渚博物院", "museum", True, 110, 0, 0),
            _spot("孤山", "park", False, 70, 0, 0),
            _spot("苏堤春晓", "landmark", False, 80, 0, 0),
            _spot("中国美术学院象山校区", "art", False, 80, 0, 0),
            _spot("杭州植物园", "park", False, 100, 10, 10),
            _spot("湘湖", "landmark", False, 120, 0, 0),
            _spot("南宋官窑博物馆", "museum", True, 90, 0, 0),
            _spot("六和塔", "landmark", False, 60, 20, 20),
            _spot("杭州动物园", "family", False, 120, 20, 20),
            _spot("中国湿地博物馆", "museum", True, 90, 0, 0),
        ],
        [
            _food("知味观", 60, 100),
            _food("外婆家", 70, 110),
            _food("新白鹿餐厅", 60, 100),
            _food("方老大面馆", 35, 60),
        ],
        "西湖/武林广场",
        ["自然", "人文", "休闲", "美食"],
    ),
    "重庆": CitySeed(
        "cq",
        (106.5516, 29.563),
        [
            _spot("洪崖洞", "landmark", False, 90, 0, 0),
            _spot("解放碑", "landmark", False, 60, 0, 0),
            _spot("磁器口古镇", "town", False, 120, 0, 0),
            _spot("重庆中国三峡博物馆", "museum", True, 120, 0, 0),
            _spot("李子坝轻轨站", "landmark", False, 40, 0, 0),
            _spot("鹅岭二厂", "art", False, 90, 0, 0),
            _spot("长江索道", "landmark", False, 50, 30, 30),
            _spot("南山一棵树观景台", "landmark", False, 70, 30, 30),
            _spot("四川美术学院黄桷坪校区", "art", False, 80, 0, 0),
            _spot("山城步道", "street", False, 90, 0, 0),
            _spot("弹子石老街", "street", False, 80, 0, 0),
            _spot("重庆科技馆", "museum", True, 120, 0, 0),
            _spot("朝天门广场", "landmark", False, 60, 0, 0),
            _spot("白公馆", "museum", True, 80, 0, 0),
            _spot("涂鸦一条街", "street", False, 60, 0, 0),
            _spot("北仓文创街区", "art", True, 80, 0, 0),
            _spot("重庆动物园", "family", False, 150, 25, 25),
            _spot("南山植物园", "park", False, 120, 20, 20),
            _spot("重庆红岩革命历史博物馆", "museum", True, 90, 0, 0),
            _spot("黄桷垭老街", "street", False, 70, 0, 0),
            _spot("江北嘴中央公园", "park", False, 60, 0, 0),
        ],
        [
            _food("珮姐老火锅", 110, 160),
            _food("花市豌杂面", 20, 40),
            _food("杨记隆府", 80, 130),
            _food("胡记蹄花汤", 45, 70),
        ],
        "解放碑/洪崖洞",
        ["美食", "夜景", "人文", "休闲"],
    ),
    "广州": CitySeed(
        "gz",
        (113.2644, 23.1291),
        [
            _spot("广州塔", "landmark", True, 100, 150, 228),
            _spot("沙面岛", "street", False, 80, 0, 0),
            _spot("陈家祠", "museum", True, 80, 10, 10),
            _spot("越秀公园", "park", False, 90, 0, 0),
            _spot("广东省博物馆", "museum", True, 120, 0, 0),
            _spot("永庆坊", "street", False, 80, 0, 0),
            _spot("北京路步行街", "street", False, 70, 0, 0),
            _spot("珠江夜游", "landmark", False, 90, 80, 150),
            _spot("白云山", "mountain", False, 180, 5, 20),
            _spot("长隆野生动物世界", "family", False, 240, 300, 350),
            _spot("余荫山房", "garden", False, 80, 18, 18),
            _spot("广州博物馆", "museum", True, 90, 10, 10),
            _spot("沙湾古镇", "town", False, 120, 0, 0),
            _spot("岭南印象园", "town", False, 120, 60, 60),
            _spot("广州动物园", "family", False, 150, 20, 20),
            _spot("黄埔古港", "village", False, 90, 0, 0),
            _spot("南越王博物院", "museum", True, 80, 10, 10),
            _spot("光孝寺", "temple", True, 60, 5, 5),
            _spot("兰圃", "garden", False, 60, 10, 10),
            _spot("广州艺术博物院", "museum", True, 90, 0, 0),
            _spot("大夫山森林公园", "park", False, 120, 0, 0),
        ],
        [
            _food("点都德早茶", 70, 120),
            _food("炳胜品味", 120, 200),
            _food("银记肠粉", 30, 50),
            _food("达扬原味炖品", 40, 70),
        ],
        "北京路/珠江新城",
        ["美食", "都市", "亲子", "人文"],
    ),
    "厦门": CitySeed(
        "xm",
        (118.0894, 24.4798),
        [
            _spot("鼓浪屿", "landmark", False, 210, 35, 35),
            _spot("厦门大学", "landmark", False, 90, 0, 0),
            _spot("南普陀寺", "temple", True, 70, 0, 0),
            _spot("曾厝垵", "street", False, 80, 0, 0),
            _spot("环岛路", "landmark", False, 90, 0, 0),
            _spot("胡里山炮台", "museum", False, 80, 25, 25),
            _spot("中山路步行街", "street", False, 70, 0, 0),
            _spot("园林植物园", "park", False, 150, 30, 30),
            _spot("集美学村", "landmark", False, 100, 0, 0),
            _spot("沙坡尾", "street", False, 70, 0, 0),
            _spot("鼓浪屿风琴博物馆", "museum", True, 60, 20, 20),
            _spot("五缘湾湿地公园", "park", False, 90, 0, 0),
            _spot("日光岩", "landmark", False, 60, 50, 50),
            _spot("菽庄花园", "garden", False, 70, 30, 30),
            _spot("厦门市博物馆", "museum", True, 80, 0, 0),
            _spot("白鹭洲公园", "park", False, 80, 0, 0),
            _spot("观音山梦幻海岸", "family", False, 150, 0, 60),
            _spot("天竺山森林公园", "park", False, 150, 0, 0),
            _spot("青礁慈济宫", "temple", True, 80, 0, 0),
            _spot("厦门方特梦幻王国", "family", False, 240, 300, 300),
            _spot("大嶝岛战地观光园", "landmark", False, 90, 40, 40),
        ],
        [
            _food("八市海鲜大排档", 100, 180),
            _food("黄则和花生汤", 20, 40),
            _food("阿杰五香", 30, 50),
            _food("临家闽南菜", 90, 150),
        ],
        "中山路/厦大",
        ["海滨", "休闲", "美食", "人文"],
    ),
}

CITY_ALIASES = {
    "北京市": "北京",
    "上海市": "上海",
    "成都市": "成都",
    "西安市": "西安",
    "杭州市": "杭州",
    "重庆市": "重庆",
    "广州市": "广州",
    "厦门市": "厦门",
}


def normalize_city(value: Optional[str]) -> Optional[str]:
    """把用户输入的城市名或别名归一化为内置演示城市名称。"""
    if not value:
        return None
    value = value.strip()
    if value in CITY_SEEDS:
        return value
    if value in CITY_ALIASES:
        return CITY_ALIASES[value]
    for city in CITY_SEEDS:
        if city in value:
            return city
    return None


def supported_cities() -> List[str]:
    """返回演示模式当前支持的城市列表。"""
    return list(CITY_SEEDS.keys())


def _offset(seed: CitySeed, index: int) -> Tuple[float, float]:
    """根据城市种子和序号生成确定性的经纬度偏移，让演示地点在地图上分散开。"""
    row, col = divmod(index, 4)
    lat = seed.center[1] + (row - 1.5) * 0.028
    lng = seed.center[0] + (col - 1.5) * 0.034
    return round(lng, 6), round(lat, 6)


def _food_offset(seed: CitySeed, index: int) -> Tuple[float, float]:
    """将演示餐厅放在市中心附近，并避开景点网格。"""
    return (
        round(seed.center[0] + 0.004 * (index - 1.5), 6),
        round(seed.center[1] + (0.003 if index % 2 else -0.003), 6),
    )


def _poi_from_spot(city: str, seed: CitySeed, index: int, spot: DemoSpot) -> POI:
    """把内置景点配置转换为带坐标、分类和人均消费的 POI 对象。"""
    lng, lat = _offset(seed, index)
    return POI(
        amap_id=f"demo-{seed.code}-s{index + 1:02d}",
        name=spot.name,
        address=f"{city}{spot.name}（演示数据）",
        lng=lng,
        lat=lat,
        category=spot.category if spot.indoor else f"{spot.category}-outdoor",
    )


def city_pois(city: str) -> List[POI]:
    """返回指定城市的全部演示景点。"""
    seed = CITY_SEEDS[city]
    return [_poi_from_spot(city, seed, i, spot) for i, spot in enumerate(seed.spots)]


def city_foods(city: str) -> List[POI]:
    """返回指定城市的全部演示餐饮地点。"""
    seed = CITY_SEEDS[city]
    result: List[POI] = []
    for i, food in enumerate(seed.foods):
        lng, lat = _food_offset(seed, i)
        result.append(
            POI(
                amap_id=f"demo-{seed.code}-f{i + 1:02d}",
                name=food.name,
                address=f"{city}{food.name}（演示数据）",
                lng=lng,
                lat=lat,
                category="food",
            )
        )
    return result


def hotel_area_poi(city: str) -> POI:
    """返回指定城市的推荐住宿区域 POI。"""
    seed = CITY_SEEDS[city]
    return POI(
        amap_id=f"demo-{seed.code}-hotel",
        name=f"{seed.hotel_area}住宿区",
        address=f"{city}{seed.hotel_area}",
        lng=seed.center[0],
        lat=seed.center[1],
        category="hotel",
    )


def demo_poi_details(city: str, poi_id: str) -> Optional[POI]:
    """按城市和 POI ID 查找演示地点，景点与餐饮都会参与匹配。"""
    for poi in city_pois(city) + city_foods(city) + [hotel_area_poi(city)]:
        if poi.amap_id == poi_id:
            return poi
    return None


def demo_spot_meta(city: str, poi_id: str) -> Optional[DemoSpot]:
    """按城市和 POI ID 查找景点元数据。"""
    seed = CITY_SEEDS[city]
    for index, spot in enumerate(seed.spots):
        if f"demo-{seed.code}-s{index + 1:02d}" == poi_id:
            return spot
    return None


def demo_food_meta(city: str, poi_id: str) -> Optional[DemoFood]:
    """按城市和 POI ID 查找餐饮元数据。"""
    seed = CITY_SEEDS[city]
    for index, food in enumerate(seed.foods):
        if f"demo-{seed.code}-f{index + 1:02d}" == poi_id:
            return food
    return None


def search_pois(city: str, keyword: str = "", limit: int = 10) -> List[POI]:
    """在演示数据中按关键词搜索景点和餐饮，供离线模式复用。"""
    if city not in CITY_SEEDS:
        return []
    keyword = (keyword or "").strip()
    all_pois = city_pois(city) + city_foods(city)
    if not keyword:
        return all_pois[:limit]
    matched = [
        poi
        for poi in all_pois
        if keyword in poi.name or keyword in poi.category or any(tag in keyword for tag in CITY_SEEDS[city].tags)
    ]
    return matched[:limit]


def seasonal_weather(city: str, target: date) -> WeatherInfo:
    """按城市与日期生成稳定的季节性天气，避免演示结果随机变化。"""
    city_adjust = {"北京": -2, "西安": -2, "上海": 1, "杭州": 1, "成都": 2, "重庆": 3, "广州": 5, "厦门": 4}
    monthly = [4, 7, 12, 18, 23, 27, 30, 29, 25, 19, 12, 6]
    base = monthly[target.month - 1] + city_adjust.get(city, 0)
    digest = hashlib.md5(f"{city}-{target.isoformat()}".encode("utf-8")).hexdigest()
    bucket = int(digest[:2], 16) % 10
    if bucket < 2:
        condition = "小雨"
        low, high = base - 4, base - 1
    elif bucket < 5:
        condition = "多云"
        low, high = base - 3, base + 3
    else:
        condition = "晴"
        low, high = base - 4, base + 5
    return WeatherInfo(condition=condition, temp_min=low, temp_max=high, source="seasonal")


def recommend_destinations(departure_city: Optional[str], month: int) -> List[dict]:
    """根据出发城市和月份返回若干演示推荐目的地。"""
    seasonal = {
        "春天": [("杭州", "西湖春色正当时，城市节奏舒服"), ("成都", "美食与周边山水兼顾，适合慢游"), ("厦门", "海风舒适，城市尺度适合短途")],
        "夏天": [("厦门", "海滨氛围浓，适合亲子和休闲"), ("成都", "周边青城山、都江堰适合避暑"), ("杭州", "西湖与山林组合，早晚出行更舒适")],
        "秋天": [("北京", "秋高气爽，历史景点选择多"), ("西安", "天气舒适，适合人文深度游"), ("成都", "美食与周边自然兼顾")],
        "冬天": [("厦门", "冬季温暖，适合短途放松"), ("广州", "气温舒适，美食密度高"), ("重庆", "冬日烟火气足，夜景出色")],
    }
    if month in (3, 4, 5):
        key = "春天"
    elif month in (6, 7, 8):
        key = "夏天"
    elif month in (9, 10, 11):
        key = "秋天"
    else:
        key = "冬天"
    items = seasonal[key]
    if departure_city:
        items = [item for item in items if item[0] != departure_city] or items
    return [{"city": city, "reason": reason} for city, reason in items[:3]]
