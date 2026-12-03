import asyncio
import json

import httpx
import pytest
from pydantic import SecretStr

from app.config import Settings
from app.services.job_parser import DeepSeekJobParser, JobParserError

VALID_RESULT = {
    "location": "广州天河区",
    "salary": "180-220 元/天",
    "education": "本科及以上",
    "work_mode": "现场",
    "work_days_per_week": 4,
    "internship_months": 4,
    "required_skills": ["Python"],
    "bonus_skills": ["Docker"],
    "core_requirements": ["每周至少到岗 4 天"],
    "bonus_requirements": ["熟悉 Docker"],
}


def model_response(content: str, finish_reason: str = "stop") -> httpx.Response:
    return httpx.Response(
        200,
        json={
            "choices": [
                {
                    "finish_reason": finish_reason,
                    "message": {"content": content},
                }
            ]
        },
    )


def run_parser(handler, *, key: str = "test-key"):
    async def run():
        # 测试只使用内存中的 MockTransport，不会调用或消耗真实模型额度。
        settings = Settings(
            _env_file=None,
            deepseek_api_key=SecretStr(key),
            deepseek_base_url="https://model.example.test",
        )
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await DeepSeekJobParser(settings, client).parse(
                "AI 实习生", "每周至少到岗 4 天，广州现场实习。"
            )

    return asyncio.run(run())


def test_valid_json_is_parsed_and_uses_selected_model():
    def handler(request):
        payload = json.loads(request.content)
        assert payload["model"] == "deepseek-flash"
        assert payload["response_format"] == {"type": "json_object"}
        assert payload["thinking"] == {"type": "disabled"}
        return model_response(json.dumps(VALID_RESULT))

    result = run_parser(handler)
    assert result.location == "广州天河区"
    assert result.work_days_per_week == 4


@pytest.mark.parametrize(
    "bad_output",
    ["   ", "not json", json.dumps({**VALID_RESULT, "work_days_per_week": 9})],
)
def test_invalid_or_blank_output_retries_once(bad_output):
    calls = []

    def handler(request):
        calls.append(request)
        return model_response(
            bad_output if len(calls) == 1 else json.dumps(VALID_RESULT)
        )

    assert run_parser(handler).location == "广州天河区"
    assert len(calls) == 2


def test_repeated_invalid_output_stops_after_two_attempts():
    calls = []

    def handler(request):
        calls.append(request)
        return model_response("{}")

    with pytest.raises(JobParserError, match="连续两次"):
        run_parser(handler)
    assert len(calls) == 2


def test_truncated_output_is_not_accepted_even_if_json_is_valid():
    with pytest.raises(JobParserError, match="连续两次"):
        run_parser(lambda request: model_response(json.dumps(VALID_RESULT), "length"))


@pytest.mark.parametrize(
    "status, expected_status", [(401, 502), (429, 503), (500, 502)]
)
def test_service_errors_do_not_leak_upstream_body_or_retry(status, expected_status):
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(status, text="private upstream diagnostics")

    with pytest.raises(JobParserError) as caught:
        run_parser(handler)
    assert caught.value.status_code == expected_status
    assert "private upstream" not in str(caught.value)
    assert len(calls) == 1


def test_missing_key_fails_before_network_request():
    def unexpected_request(request):
        pytest.fail("缺少 Key 时不应发起网络请求")

    with pytest.raises(JobParserError, match="DEEPSEEK_API_KEY"):
        run_parser(unexpected_request, key="")


def test_timeout_has_actionable_error():
    def handler(request):
        raise httpx.ReadTimeout("private diagnostics", request=request)

    with pytest.raises(JobParserError) as caught:
        run_parser(handler)
    assert caught.value.status_code == 504


def test_unspecified_fields_can_stay_null():
    result = {**VALID_RESULT, "salary": None, "education": None, "bonus_skills": []}
    parsed = run_parser(lambda request: model_response(json.dumps(result)))
    assert parsed.salary is None
    assert parsed.education is None
    assert parsed.bonus_skills == []
