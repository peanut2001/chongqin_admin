"""病例训练：阶段可见性、学生作答的点评（AI 模型点评，未启用或失败时按参考要点关键词比对）。

阶段 i 可见的条件：它之前的作答阶段都已作答。参考要点只在作答后随记录返回；
调用模型时只提供本阶段及之前的资料，避免模型在点评中透露后续检查结果或最终诊断。
"""

import re
from typing import Literal

from flask import current_app
from pydantic import BaseModel, Field, ValidationError, field_validator

from app.errors import ApiError
from app.models import TrainingAttempt, TrainingCase
from app.services import ai_model
from app.services.signing import training_image_url

VERDICTS = ("到位", "基本到位", "需加强")
# 模型照抄的列表符号或序号
_LIST_MARK = re.compile(r"^(?:[-*•]\s*|\d+\s*[.、．)]\s*)")


# ===== 阶段与进度 =====


def question_stages(case: TrainingCase) -> list[int]:
    return [i for i, s in enumerate(case.stages) if s.get("question")]


def next_stage(case: TrainingCase, attempt: TrainingAttempt) -> int | None:
    """下一个待作答的阶段序号；全部作答完为 None。"""
    answered = {a["stage"] for a in attempt.answers}
    return next((i for i in question_stages(case) if i not in answered), None)


def visible_count(case: TrainingCase, attempt: TrainingAttempt) -> int:
    nxt = next_stage(case, attempt)
    return len(case.stages) if nxt is None else nxt + 1


def public_stage(case: TrainingCase, index: int) -> dict:
    """返回给前端的阶段内容（不含参考要点与预置追问）。"""
    s = case.stages[index]
    return {
        "index": index,
        "key": s["key"],
        "title": s["title"],
        "goal": s.get("goal") or "",
        "materials": s.get("materials") or [],
        "images": [image_dict(case, n) for n in s.get("images") or []],
        "question": s.get("question"),
        "placeholder": s.get("placeholder") or "",
    }


def image_dict(case: TrainingCase, n: int) -> dict:
    img = case.images[n - 1]
    return {
        "index": n,
        "url": training_image_url(img["key"]),
        "caption": img["caption"],
        "width": img["width"],
        "height": img["height"],
    }


def reference_snapshot(stage: dict) -> dict:
    ref = stage["reference"]
    return {
        "answer": ref["answer"],
        "points": [p["text"] for p in ref["points"]],
        "annotations": ref.get("annotations") or [],
    }


# ===== 点评 =====


def preset_feedback(stage: dict, answer: str) -> dict:
    """按参考要点的关键词比对（命中任一关键词即算答到）。"""
    text = answer.lower()
    points = stage["reference"]["points"]
    hits = [p["text"] for p in points if any(k.lower() in text for k in p["keywords"])]
    missed = [p["text"] for p in points if p["text"] not in hits]
    ratio = len(hits) / len(points)
    verdict = "到位" if ratio >= 0.75 else "基本到位" if ratio >= 0.4 else "需加强"
    comment = f"你的作答涉及了 {len(hits)}/{len(points)} 个参考要点。"
    if missed:
        comment += "对照下方参考答案，想一想遗漏的要点为什么重要。"
    return {
        "verdict": verdict,
        "hits": hits,
        "missed": missed,
        "comment": comment,
        "followUp": stage.get("hint") or None,
        "overall": None,
    }


SYSTEM_PROMPT = """你是超声医学带教老师，正在用一个真实病例分阶段训练医学研究生的临床诊断思维：学生在每个阶段先看到资料、写下自己的思考，再由你点评。

请对照「本阶段参考要点」点评学生本阶段的作答，只输出一个 JSON 对象，不要输出任何其他文字或 Markdown 代码块。格式如下：
{
  "verdict": "到位",
  "hits": ["学生已答到的参考要点（照抄参考要点原文）"],
  "missed": ["学生遗漏或答错的参考要点（照抄参考要点原文）"],
  "comment": "2～4 句点评",
  "followUp": "一句启发式追问"
}

要求：
- verdict 只能是「到位」「基本到位」「需加强」之一。
- 判断「答到」看核心意思：学生换了说法、没写具体数值或细节不够完整，只要抓住了该要点的关键判断就算答到，细节上的不足放在 comment 里提醒；只有完全没提到或判断错误才算遗漏。hits 与 missed 合起来应覆盖全部参考要点。
- comment 先肯定思路中合理的部分，再挑最重要的 1～2 处遗漏、错误或推理跳跃具体说明，不要逐条罗列细节；学生写出参考要点以外但合理的考虑，也给予肯定。
- followUp 针对最重要的遗漏或错误提出一个问题，引导学生自己想到，不要直接给出答案。
- 只能依据已提供的资料，不要透露后续阶段才会出现的检查结果或最终诊断（本阶段参考要点中已有的除外）。
- 语气鼓励、具体；全部使用简体中文。"""

LAST_STAGE_NOTE = """
本阶段是最后一个作答阶段，请在 JSON 中额外输出 "overall" 字段：结合学生各阶段的作答，用 2～3 句话总体点评其诊断思路（从临床资料提出问题、图像所见、鉴别诊断到综合判断是否连贯），并给出一条最值得改进的建议。"""


class _Feedback(BaseModel):
    verdict: Literal["到位", "基本到位", "需加强"]
    hits: list[str] = Field(default_factory=list, max_length=20)
    missed: list[str] = Field(default_factory=list, max_length=20)
    comment: str = Field(min_length=1, max_length=1000)
    followUp: str | None = Field(default=None, max_length=300)
    overall: str | None = Field(default=None, max_length=1000)

    @field_validator("hits", "missed")
    @classmethod
    def _strip(cls, v: list[str]) -> list[str]:
        # 去掉模型照抄的列表符号或序号（如「- 」「2. 」）
        items = (_LIST_MARK.sub("", s.strip()) for s in v if isinstance(s, str))
        return [s[:200] for s in items if s]


def _stage_material_text(case: TrainingCase, index: int) -> str:
    s = case.stages[index]
    lines = [f"### 阶段 {index + 1}：{s['title']}"]
    lines += [f"【{m['title']}】{m['body']}" for m in s.get("materials") or []]
    lines += [f"【图 {n}】{case.images[n - 1]['caption'] or '（图像）'}" for n in s.get("images") or []]
    return "\n".join(lines)


def build_prompt(case: TrainingCase, attempt: TrainingAttempt, index: int, answer: str) -> str:
    stage = case.stages[index]
    ref = stage["reference"]
    shown = "\n\n".join(_stage_material_text(case, i) for i in range(index + 1))
    previous = "\n".join(
        f"- 阶段 {a['stage'] + 1}（{case.stages[a['stage']]['title']}）：{a['answer']}" for a in attempt.answers
    ) or "（无）"
    points = "\n".join(f"- {p['text']}" for p in ref["points"])
    return f"""【病例概况】{case.summary}

【已展示给学生的资料】
{shown}

【学生之前各阶段的作答】
{previous}

【本阶段问题】{stage['question']}

【本阶段参考答案】{ref['answer']}

【本阶段参考要点】
{points}

【学生本阶段作答】
{answer}

请严格按要求只输出 JSON。"""


def model_feedback(cfg: dict, case: TrainingCase, attempt: TrainingAttempt, index: int, answer: str) -> dict:
    is_last = index == question_stages(case)[-1]
    system = SYSTEM_PROMPT + (LAST_STAGE_NOTE if is_last else "")
    text = ai_model.complete_text(cfg, system, build_prompt(case, attempt, index, answer))
    data = ai_model.extract_json(text, "点评")
    fb = _Feedback.model_validate(data).model_dump()
    if not is_last:
        fb["overall"] = None
    return fb


def review(case: TrainingCase, attempt: TrainingAttempt, index: int, answer: str) -> dict:
    """生成一条作答记录：{stage, answer, feedback, source, notice, reference, at}（at 由调用方填写）。"""
    stage = case.stages[index]
    cfg = ai_model.active_config()
    source, notice, model_version = "preset", None, None
    if cfg is not None:
        try:
            feedback = model_feedback(cfg, case, attempt, index, answer)
            source, model_version = "model", cfg["model"]
        except (ApiError, ValidationError) as exc:
            current_app.logger.warning("病例训练 AI 点评失败，改用参考要点比对：%s", exc)
            feedback = preset_feedback(stage, answer)
            notice = "AI 点评暂时不可用，已按参考要点自动比对。"
    else:
        feedback = preset_feedback(stage, answer)
    return {
        "stage": index,
        "answer": answer,
        "feedback": feedback,
        "source": source,
        "modelVersion": model_version,
        "notice": notice,
        "reference": reference_snapshot(stage),
    }
