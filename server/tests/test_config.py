"""Отображаемое название не должно ломать HTTP-клиенты источников данных."""

import httpx

from app.config import APP_NAME, Settings


def test_localized_app_name_keeps_user_agent_ascii() -> None:
    assert APP_NAME == "Доступная поездка"
    request = httpx.Request(
        "GET", "https://source.test", headers={"User-Agent": Settings().user_agent}
    )
    assert request.headers["User-Agent"].startswith("GoPoint/")
    assert request.headers["User-Agent"].isascii()
