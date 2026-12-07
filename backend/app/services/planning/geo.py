from __future__ import annotations

import math


def haversine_m(lng1: float, lat1: float, lng2: float, lat2: float) -> int:
    """使用 Haversine 公式计算两个经纬度坐标之间的球面距离，单位为米。"""
    radius = 6371000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return int(2 * radius * math.asin(math.sqrt(a)))
