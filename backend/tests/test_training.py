"""病例训练：导入校验、按阶段解锁、参考要点不提前泄露、AI 点评与兜底、签名图片、记录权限。

测试数据是虚构的小病例，不使用院内病例。
"""

import json
from pathlib import Path

import click
import pytest
from flask import current_app
from PIL import Image

from app.cli.training import import_training
from app.errors import ApiError
from app.services import ai_model

CASE = {
    "id": "TC-9001",
    "title": "胸痛伴气促",
    "diagnosis": "虚构诊断甲",
    "difficulty": "基础",
    "summary": "男，50 岁，胸痛 1 天。",
    "source": "测试病例",
    "images": [{"file": "01.png", "caption": "二维图像"}, {"file": "02.png", "caption": "造影图像"}],
    "stages": [
        {
            "key": "clinical",
            "title": "临床资料",
            "materials": [{"title": "主诉", "body": "胸痛 1 天。"}],
            "question": "初步考虑是什么？",
            "reference": {
                "answer": "考虑心源性胸痛。",
                "points": [
                    {"text": "考虑心源性胸痛", "keywords": ["心源性"]},
                    {"text": "需评估心包", "keywords": ["心包"]},
                ],
            },
            "hint": "还有哪些致命性胸痛需要排除？",
        },
        {
            "key": "echo",
            "title": "超声图像",
            "materials": [{"title": "测值", "body": "左室舒张末内径 50 mm。"}],
            "images": [1],
            "question": "描述所见。",
            "reference": {
                "answer": "心包积液。",
                "points": [{"text": "心包积液", "keywords": ["积液"]}],
                "annotations": [{"image": 1, "label": "积液", "box": {"x": 10, "y": 10, "w": 20, "h": 20}}],
            },
        },
        {
            "key": "summary",
            "title": "揭晓",
            "materials": [{"title": "病理", "body": "后续阶段才出现的秘密资料"}],
            "images": [2],
        },
    ],
}


def _write_case(root: Path, case: dict) -> Path:
    (root / case["id"]).mkdir(parents=True, exist_ok=True)
    for img in case["images"]:
        Image.new("RGB", (40, 30), "black").save(root / case["id"] / img["file"])
    (root / "training_cases.json").write_text(json.dumps({"cases": [case]}, ensure_ascii=False), encoding="utf-8")
    return root


@pytest.fixture
def training_case(app, tmp_path):
    with app.app_context():
        import_training(_write_case(tmp_path, CASE))


def _start(client, h, restart=False):
    resp = client.post("/api/training/cases/TC-9001/attempts", json={"restart": restart}, headers=h)
    assert resp.status_code in (200, 201), resp.get_json()
    return resp.get_json()


def _answer(client, h, attempt_id, stage, answer):
    return client.post(f"/api/training/attempts/{attempt_id}/answers", json={"stage": stage, "answer": answer}, headers=h)


def test_import_validates_before_writing(app, tmp_path):
    bad = json.loads(json.dumps(CASE))
    bad["stages"][1]["reference"]["annotations"][0]["image"] = 2  # 标注图片不在本阶段
    with app.app_context():
        with pytest.raises(click.ClickException, match="不在本阶段图片中"):
            import_training(_write_case(tmp_path / "bad", bad))
        missing = json.loads(json.dumps(CASE))
        missing["images"].append({"file": "03.png"})
        root = _write_case(tmp_path / "missing", CASE)
        (root / "training_cases.json").write_text(json.dumps({"cases": [missing]}, ensure_ascii=False), encoding="utf-8")
        with pytest.raises(click.ClickException, match="图片文件不存在"):
            import_training(root)

        assert import_training(_write_case(tmp_path / "ok", CASE)) == 1
        assert (Path(current_app.config["UPLOAD_DIR"]) / "training" / "TC-9001" / "01.png").is_file()


def test_stages_unlock_in_order_without_leaking_answers(client, make_user, auth_headers, training_case):
    make_user("s@test.com")
    h = auth_headers("s@test.com")

    cases = client.get("/api/training/cases", headers=h).get_json()["items"]
    assert [c["id"] for c in cases] == ["TC-9001"]
    assert "diagnosis" not in cases[0] and cases[0]["progress"] is None

    attempt = _start(client, h)
    assert attempt["nextStage"] == 0 and attempt["diagnosis"] is None
    assert [s["key"] for s in attempt["stages"]] == ["clinical"]  # 只解锁第一阶段
    assert "秘密资料" not in json.dumps(attempt, ensure_ascii=False)
    assert all("reference" not in s and "hint" not in s for s in attempt["stages"])
    # 继续训练返回同一次
    assert _start(client, h)["id"] == attempt["id"]

    assert _answer(client, h, attempt["id"], 1, "跳过第一阶段").status_code == 409
    assert _answer(client, h, attempt["id"], 0, " ").status_code == 422

    data = _answer(client, h, attempt["id"], 0, "考虑心源性胸痛").get_json()
    first = data["answers"][0]
    assert first["source"] == "preset" and first["modelName"] is None
    assert first["feedback"]["hits"] == ["考虑心源性胸痛"]
    assert first["feedback"]["missed"] == ["需评估心包"]
    assert first["feedback"]["verdict"] == "基本到位"
    assert first["feedback"]["followUp"] == "还有哪些致命性胸痛需要排除？"
    assert first["reference"]["answer"] == "考虑心源性胸痛。"
    assert data["nextStage"] == 1 and len(data["stages"]) == 2
    assert data["stages"][1]["images"][0]["url"].startswith("/api/media/training-images/")

    done = _answer(client, h, attempt["id"], 1, "心包积液").get_json()
    assert done["finishedAt"] and done["nextStage"] is None
    assert done["diagnosis"] == "虚构诊断甲"
    assert [s["key"] for s in done["stages"]] == ["clinical", "echo", "summary"]
    assert done["answers"][1]["reference"]["annotations"][0]["label"] == "积液"
    assert _answer(client, h, attempt["id"], 1, "再答一次").status_code == 409

    # 完成后再开始是新的一次
    again = _start(client, h)
    assert again["id"] != attempt["id"] and again["answers"] == []
    progress = client.get("/api/training/cases", headers=h).get_json()["items"][0]["progress"]
    assert progress == {"attemptId": again["id"], "answered": 0, "finished": False}


def test_training_image_requires_valid_signature(client, make_user, auth_headers, training_case):
    make_user("s@test.com")
    h = auth_headers("s@test.com")
    attempt = _start(client, h)
    attempt = _answer(client, h, attempt["id"], 0, "心源性").get_json()
    url = attempt["stages"][1]["images"][0]["url"]
    resp = client.get(url)
    assert resp.status_code == 200 and resp.mimetype == "image/png"
    assert "private" in resp.headers["Cache-Control"]
    assert client.get(url[:-3] + "abc").status_code == 403


def test_model_feedback_and_fallback(app, client, make_user, auth_headers, training_case, monkeypatch):
    make_user("s@test.com")
    h = auth_headers("s@test.com")
    prompts = []
    reply = {
        "verdict": "到位",
        "hits": ["1. 考虑心源性胸痛", "- 需评估心包"],  # 模型照抄的序号会被去掉
        "missed": [],
        "comment": "思路清晰。",
        "followUp": "下一步做什么？",
        "overall": "不应出现在非最后阶段",
    }
    monkeypatch.setattr(ai_model, "active_config", lambda: {"provider": "anthropic", "model": "m-1"})

    def fake_complete(cfg, system, prompt, show_detail=False):
        prompts.append((system, prompt))
        return "```json\n" + json.dumps(reply, ensure_ascii=False) + "\n```"

    monkeypatch.setattr(ai_model, "complete_text", fake_complete)
    attempt = _start(client, h)
    data = _answer(client, h, attempt["id"], 0, "心源性胸痛，需看心包").get_json()
    first = data["answers"][0]
    assert first["source"] == "model" and first["modelName"]
    assert first["feedback"]["verdict"] == "到位" and first["feedback"]["overall"] is None
    assert first["feedback"]["hits"] == ["考虑心源性胸痛", "需评估心包"]
    system, prompt = prompts[0]
    assert "考虑心源性胸痛" in prompt and "胸痛 1 天" in prompt
    # 不向模型提供后续阶段的资料
    assert "左室舒张末内径" not in prompt and "秘密资料" not in prompt
    assert "overall" not in system

    def failing(*a, **kw):
        raise ApiError(502, "model_error", "模型不可用")

    monkeypatch.setattr(ai_model, "complete_text", failing)
    data = _answer(client, h, attempt["id"], 1, "少量积液").get_json()
    last = data["answers"][1]
    assert last["source"] == "preset" and last["notice"]
    assert last["feedback"]["hits"] == ["心包积液"]


def test_records_visibility(client, make_user, auth_headers, training_case):
    make_user("a@test.com", first_name="甲")
    make_user("b@test.com")
    make_user("t@test.com", role="teacher")
    a, b, t = auth_headers("a@test.com"), auth_headers("b@test.com"), auth_headers("t@test.com")

    attempt = _start(client, a)
    # 未作答的训练不计入记录
    assert client.get("/api/training/attempts", headers=t).get_json()["total"] == 0
    _answer(client, a, attempt["id"], 0, "心源性")

    assert client.get(f"/api/training/attempts/{attempt['id']}", headers=b).status_code == 404
    assert _answer(client, b, attempt["id"], 1, "积液").status_code == 404
    assert _answer(client, t, attempt["id"], 1, "积液").status_code == 404  # 教师只能查看
    assert client.get("/api/training/attempts", headers=b).get_json()["total"] == 0

    own = client.get("/api/training/attempts", headers=a).get_json()
    assert own["total"] == 1 and own["items"][0]["student"] is None

    listing = client.get("/api/training/attempts", headers=t).get_json()
    assert listing["total"] == 1
    item = listing["items"][0]
    assert item["student"] and item["answered"] == 1 and item["total"] == 2 and item["diagnosis"] is None
    detail = client.get(f"/api/training/attempts/{attempt['id']}", headers=t).get_json()
    assert detail["answers"][0]["answer"] == "心源性" and detail["isMine"] is False
