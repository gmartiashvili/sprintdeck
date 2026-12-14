import httpx
import pytest

from app import ai


def test_get_api_key_missing_raises(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    with pytest.raises(ai.AIError, match="OPENROUTER_API_KEY"):
        ai.get_api_key()


def test_chat_sends_expected_request_and_parses_reply(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    captured = {}

    def fake_post(url, *, headers, json, timeout):
        captured["url"] = url
        captured["headers"] = headers
        captured["json"] = json
        captured["timeout"] = timeout
        return httpx.Response(
            200,
            json={"choices": [{"message": {"role": "assistant", "content": " 4 "}}]},
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr(ai.httpx, "post", fake_post)

    reply = ai.ask("What is 2+2?")

    assert reply == "4"
    assert captured["url"] == ai.OPENROUTER_URL
    assert captured["headers"]["Authorization"] == "Bearer test-key"
    assert captured["json"] == {
        "model": ai.DEFAULT_MODEL,
        "messages": [{"role": "user", "content": "What is 2+2?"}],
    }


def test_chat_raises_on_http_error(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")

    def fake_post(url, **_kwargs):
        return httpx.Response(
            401,
            text="Invalid API key",
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr(ai.httpx, "post", fake_post)

    with pytest.raises(ai.AIError, match="401"):
        ai.ask("2+2")


def test_chat_raises_on_connection_error_after_retry_but_does_not_retry_timeout(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    calls = {"connect": 0, "timeout": 0}

    def fake_connect_error(url, **_kwargs):
        calls["connect"] += 1
        raise httpx.ConnectError("offline", request=httpx.Request("POST", url))

    monkeypatch.setattr(ai.httpx, "post", fake_connect_error)
    with pytest.raises(ai.AIError, match="connection error"):
        ai.ask("2+2")
    assert calls["connect"] == 2

    def fake_timeout(url, **_kwargs):
        calls["timeout"] += 1
        raise httpx.ReadTimeout("timed out", request=httpx.Request("POST", url))

    monkeypatch.setattr(ai.httpx, "post", fake_timeout)
    with pytest.raises(ai.AIError, match="connection error"):
        ai.ask("2+2")
    assert calls["timeout"] == 1


def test_chat_raises_on_malformed_or_empty_response(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")

    monkeypatch.setattr(
        ai.httpx,
        "post",
        lambda url, **_kwargs: httpx.Response(
            200, json={"choices": []}, request=httpx.Request("POST", url)
        ),
    )
    with pytest.raises(ai.AIError, match="response format"):
        ai.ask("2+2")

    monkeypatch.setattr(
        ai.httpx,
        "post",
        lambda url, **_kwargs: httpx.Response(
            200,
            json={"choices": [{"message": {"content": "   "}}]},
            request=httpx.Request("POST", url),
        ),
    )
    with pytest.raises(ai.AIError, match="empty response"):
        ai.ask("2+2")

    monkeypatch.setattr(
        ai.httpx,
        "post",
        lambda url, **_kwargs: httpx.Response(
            200,
            text="<html>bad gateway</html>",
            request=httpx.Request("POST", url),
        ),
    )
    with pytest.raises(ai.AIError, match="invalid JSON"):
        ai.ask("2+2")
