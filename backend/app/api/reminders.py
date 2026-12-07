"""提醒邮件的公开退订接口（无需登录）。"""

from __future__ import annotations

import html

from fastapi import APIRouter, Depends
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session as OrmSession

from app.core.db import get_db
from app.services.notifications import reminders

router = APIRouter(prefix="/reminders", tags=["reminders"])

_PAGE = """<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title} · 随行旅行助手</title>
<style>
body{{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
background:#f6f7f9;color:#1f2937;font-family:-apple-system,"Segoe UI","PingFang SC",sans-serif}}
.card{{max-width:420px;padding:32px;text-align:center}}
h1{{font-size:20px;margin:0 0 12px}}
p{{color:#6b7280;line-height:1.7;margin:0 0 20px}}
button{{border:0;border-radius:10px;padding:12px 22px;font-size:15px;cursor:pointer;
background:#111827;color:#fff}}
a{{color:#6b7280;font-size:13px}}
</style></head>
<body><div class="card"><h1>{title}</h1><p>{body}</p>{action}</div></body></html>"""


def _render(title: str, body: str, action: str = "") -> HTMLResponse:
    """把标题、正文和操作链接渲染成简洁的 HTML 响应页。"""
    return HTMLResponse(
        _PAGE.format(title=html.escape(title), body=html.escape(body), action=action)
    )


@router.get("/unsubscribe/{token}", response_class=HTMLResponse)
def unsubscribe_page(token: str, db: OrmSession = Depends(get_db)) -> HTMLResponse:
    """校验退订令牌并展示确认页面，避免邮件客户端预取链接时直接退订。"""
    reminder = reminders.find_by_unsubscribe_token(db, token)
    if reminder is None:
        return _render("链接无效", "这个退订链接不存在或已失效。")
    if not reminder.enabled:
        return _render("已退订", "你已经关闭了这趟行程的邮件提醒。")
    action = (
        f'<form method="post" action="/api/reminders/unsubscribe/{html.escape(token)}">'
        '<button type="submit">确认关闭提醒</button></form>'
    )
    return _render("关闭行程提醒", "关闭后，这趟行程的行前准备与每日提醒都不会再发送。", action)


@router.post("/unsubscribe/{token}", response_class=HTMLResponse)
def unsubscribe_confirm(token: str, db: OrmSession = Depends(get_db)) -> HTMLResponse:
    """处理用户确认退订请求，关闭对应提醒并返回结果页。"""
    reminder = reminders.disable_by_token(db, token)
    if reminder is None:
        return _render("链接无效", "这个退订链接不存在或已失效。")
    return _render("已退订", "已关闭这趟行程的邮件提醒，你可以随时在行程页重新开启。")
