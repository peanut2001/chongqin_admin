"""病例训练：按阶段展示临床资料与图像，学生每阶段先写思考，再看 AI 点评与参考要点。

流程：开始（或继续）训练 → 逐阶段作答（必须按顺序）→ 全部作答后揭晓最终诊断与总结。
学生只能查看和作答自己的训练；教师 / 管理员可查看全部学生的训练记录，了解其推理过程。
"""

from flask import Blueprint, current_app, request
from pydantic import Field
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.auth.decorators import auth_required, me
from app.errors import ApiError, not_found
from app.extensions import db
from app.models import TrainingAttempt, TrainingCase, User
from app.schemas import CamelModel, parse_body
from app.services import training
from app.services.timeutil import iso, now_utc
from app.services.users import parse_uuid

bp = Blueprint("training", __name__)


def _can_view_all(user: User) -> bool:
    return user.role != "student"


def case_brief(c: TrainingCase) -> dict:
    """训练开始前可见的信息：不含诊断与病种。"""
    return {
        "id": c.id,
        "title": c.title,
        "summary": c.summary,
        "difficulty": c.difficulty,
        "chapter": c.topic.chapter if c.topic else None,
        "source": c.source,
        "outline": [{"title": s["title"], "hasQuestion": bool(s.get("question"))} for s in c.stages],
    }


def answer_dict(a: dict, case: TrainingCase) -> dict:
    return {
        "stage": a["stage"],
        "stageTitle": case.stages[a["stage"]]["title"],
        "answer": a["answer"],
        "feedback": a["feedback"],
        # 对外只区分 AI 点评与参考要点比对，不暴露实际调用的模型
        "source": a["source"],
        "modelName": current_app.config["AI_MODEL_DISPLAY_NAME"] if a["source"] == "model" else None,
        "notice": a.get("notice"),
        "reference": a["reference"],
        "at": a["at"],
    }


def attempt_dict(t: TrainingAttempt, viewer: User) -> dict:
    c = t.case
    finished = t.finished_at is not None
    return {
        "id": str(t.id),
        "student": t.user.display_name if _can_view_all(viewer) and t.user else None,
        "isMine": t.user_id == viewer.id,
        "case": case_brief(c),
        "stages": [training.public_stage(c, i) for i in range(training.visible_count(c, t))],
        "answers": [answer_dict(a, c) for a in t.answers],
        "nextStage": training.next_stage(c, t),
        # 全部作答后才揭晓
        "diagnosis": c.diagnosis if finished else None,
        "topic": {"id": c.topic.id, "title": c.topic.title} if finished and c.topic else None,
        "finishedAt": iso(t.finished_at),
        "createdAt": iso(t.created_at),
    }


def attempt_brief(t: TrainingAttempt, viewer: User) -> dict:
    return {
        "id": str(t.id),
        "student": t.user.display_name if _can_view_all(viewer) and t.user else None,
        "caseId": t.case_id,
        "caseTitle": t.case.title,
        "diagnosis": t.case.diagnosis if t.finished_at else None,
        "answered": len(t.answers),
        "total": len(training.question_stages(t.case)),
        "verdicts": [a["feedback"]["verdict"] for a in t.answers],
        "finishedAt": iso(t.finished_at),
        "createdAt": iso(t.created_at),
    }


def _published_case(case_id: str) -> TrainingCase:
    c = db.session.get(TrainingCase, case_id)
    if c is None or not c.is_published:
        raise not_found("训练病例")
    return c


def _latest(user_id, case_id: str) -> TrainingAttempt | None:
    return db.session.scalar(
        select(TrainingAttempt)
        .where(TrainingAttempt.user_id == user_id, TrainingAttempt.case_id == case_id)
        .order_by(TrainingAttempt.created_at.desc())
        .limit(1)
    )


@bp.get("/training/cases")
@auth_required()
def list_cases():
    user = me()
    rows = db.session.scalars(
        select(TrainingCase)
        .options(selectinload(TrainingCase.topic))
        .where(TrainingCase.is_published.is_(True))
        .order_by(TrainingCase.sort_order, TrainingCase.id)
    ).all()
    items = []
    for c in rows:
        last = _latest(user.id, c.id)
        items.append(
            {
                **case_brief(c),
                "questionCount": len(training.question_stages(c)),
                "progress": (
                    {"attemptId": str(last.id), "answered": len(last.answers), "finished": last.finished_at is not None}
                    if last
                    else None
                ),
            }
        )
    return {"items": items}


class StartBody(CamelModel):
    restart: bool = False


@bp.post("/training/cases/<case_id>/attempts")
@auth_required()
def start_attempt(case_id: str):
    """开始训练：默认继续最近一次未完成的训练；restart=true 时重新开始。"""
    user = me()
    c = _published_case(case_id)
    body = StartBody.model_validate(request.get_json(silent=True) or {})
    last = _latest(user.id, c.id)
    if last is not None and last.finished_at is None and not body.restart:
        return attempt_dict(last, user)
    attempt = TrainingAttempt(user_id=user.id, case_id=c.id, answers=[], created_at=now_utc(), updated_at=now_utc())
    db.session.add(attempt)
    db.session.commit()
    return attempt_dict(attempt, user), 201


def _attempt_or_404(attempt_id: str, *, for_update: bool = False) -> TrainingAttempt:
    rid = parse_uuid(attempt_id)
    stmt = select(TrainingAttempt).where(TrainingAttempt.id == rid)
    if for_update:
        stmt = stmt.with_for_update()
    attempt = db.session.scalar(stmt) if rid else None
    user = me()
    if attempt is None or (attempt.user_id != user.id and not _can_view_all(user)):
        raise not_found("训练记录")
    return attempt


@bp.get("/training/attempts/<attempt_id>")
@auth_required()
def get_attempt(attempt_id: str):
    return attempt_dict(_attempt_or_404(attempt_id), me())


class AnswerBody(CamelModel):
    stage: int = Field(ge=0)
    answer: str = Field(min_length=2, max_length=2000)


@bp.post("/training/attempts/<attempt_id>/answers")
@auth_required()
def submit_answer(attempt_id: str):
    """提交某阶段的思考，返回点评与参考要点，并解锁下一阶段。"""
    user = me()
    body = AnswerBody.model_validate({**(request.get_json(silent=True) or {}), "answer": _stripped_answer()})
    attempt = _attempt_or_404(attempt_id, for_update=True)
    if attempt.user_id != user.id:
        raise not_found("训练记录")
    c = attempt.case
    nxt = training.next_stage(c, attempt)
    if nxt is None:
        raise ApiError(409, "already_finished", "本次训练已完成，可重新开始训练。")
    if body.stage != nxt:
        raise ApiError(409, "wrong_stage", "请按顺序完成各阶段，页面可能已过期，请刷新。")

    record = training.review(c, attempt, nxt, body.answer)
    now = now_utc()
    record["at"] = iso(now)
    # jsonb 列整体赋值，才能被识别为已修改
    attempt.answers = [*attempt.answers, record]
    attempt.updated_at = now
    if training.next_stage(c, attempt) is None:
        attempt.finished_at = now
    db.session.commit()
    return attempt_dict(attempt, user)


def _stripped_answer() -> str:
    data = request.get_json(silent=True)
    value = data.get("answer") if isinstance(data, dict) else None
    if not isinstance(value, str) or len(value.strip()) < 2:
        raise ApiError(422, "validation_error", "请先写下你的思考。", {"answer": "至少 2 个字"})
    return value.strip()


@bp.get("/training/attempts")
@auth_required()
def list_attempts():
    """训练记录：学生只看自己的；教师 / 管理员看全部（mine=true 时只看自己的）。"""
    user = me()
    page = max(request.args.get("page", 1, type=int), 1)
    page_size = min(max(request.args.get("pageSize", 10, type=int), 1), 50)
    conds = []
    if not _can_view_all(user) or request.args.get("mine") == "true":
        conds.append(TrainingAttempt.user_id == user.id)
    # 只列出已作答过的训练（刚打开未作答的不算）
    conds.append(func.jsonb_array_length(TrainingAttempt.answers) > 0)
    total = db.session.scalar(select(func.count()).select_from(TrainingAttempt).where(*conds)) or 0
    rows = db.session.scalars(
        select(TrainingAttempt)
        .options(selectinload(TrainingAttempt.case), selectinload(TrainingAttempt.user))
        .where(*conds)
        .order_by(TrainingAttempt.updated_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return {"items": [attempt_brief(t, user) for t in rows], "total": total, "page": page, "pageSize": page_size}
