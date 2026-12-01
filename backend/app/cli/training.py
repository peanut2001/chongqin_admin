"""病例训练导入：flask training import <目录>

目录结构（院内病例含真实患者影像，即使已脱敏也不能进仓库，开发环境放在 backend/content-private/training/）：
  training_cases.json        {"cases": [...]}，结构见 TrainingCaseIn
  TC-0001/01.webp ...        各病例图片（导入前必须已裁掉姓名、检查号、日期等身份信息）

先全量校验再写库；图片复制到 UPLOAD_DIR/training/<病例编号>/（生产环境即 uploads 数据卷），
重复导入会覆盖同一病例。已有训练记录保存了各阶段参考要点的快照，不受重新导入影响。
"""

import json
import shutil
from pathlib import Path
from typing import Literal

import click
from flask import current_app
from flask.cli import AppGroup
from PIL import Image
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator
from pydantic.alias_generators import to_camel
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.extensions import db
from app.models import DiseaseTopic, TrainingCase

training_cli = AppGroup("training", help="病例训练导入")


class _M(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class BoxIn(_M):
    x: float = Field(ge=0, le=100)
    y: float = Field(ge=0, le=100)
    w: float = Field(gt=0, le=100)
    h: float = Field(gt=0, le=100)


class AnnotationIn(_M):
    image: int = Field(ge=1)  # 病例图片序号，从 1 开始
    label: str = Field(min_length=1)
    box: BoxIn


class PointIn(_M):
    text: str = Field(min_length=2)
    # 未启用 AI 模型时按关键词比对学生作答（命中任一即算答到）
    keywords: list[str] = Field(min_length=1)


class ReferenceIn(_M):
    answer: str = Field(min_length=2)
    points: list[PointIn] = Field(min_length=1)
    annotations: list[AnnotationIn] = []


class MaterialIn(_M):
    title: str = Field(min_length=1)
    body: str = Field(min_length=1)


class StageIn(_M):
    key: str = Field(pattern=r"^[a-z][a-z0-9-]*$")
    title: str = Field(min_length=1)
    goal: str = ""
    materials: list[MaterialIn] = []
    images: list[int] = []  # 本阶段展示的病例图片序号
    # 无问题的阶段（如最后的病理揭晓与总结）只展示资料
    question: str | None = None
    placeholder: str = ""
    reference: ReferenceIn | None = None
    hint: str = ""  # 预置追问：未启用模型时作为点评后的追问

    @model_validator(mode="after")
    def _check(self):
        if (self.question is None) != (self.reference is None):
            raise ValueError(f"阶段 {self.key}：question 与 reference 必须同时填写或同时省略")
        return self


class ImageIn(_M):
    file: str = Field(pattern=r"^[\w-]+\.(?:webp|png|jpe?g)$")
    # 图片说明对学生可见，不能透露本阶段要判读的所见
    caption: str = ""


class TrainingCaseIn(_M):
    id: str = Field(pattern=r"^TC-\d{4}$")
    title: str = Field(min_length=2)
    diagnosis: str = Field(min_length=2)
    topic_id: str | None = None
    difficulty: Literal["基础", "进阶", "疑难"]
    summary: str = Field(min_length=2)
    source: str = Field(min_length=2)
    images: list[ImageIn] = []
    stages: list[StageIn] = Field(min_length=1)
    sort_order: int = 0

    @model_validator(mode="after")
    def _check(self):
        n = len(self.images)
        errors = []
        if not any(s.question for s in self.stages):
            errors.append("至少需要一个作答阶段")
        if len({s.key for s in self.stages}) != len(self.stages):
            errors.append("阶段 key 重复")
        for s in self.stages:
            bad = [i for i in s.images if not 1 <= i <= n]
            if bad:
                errors.append(f"阶段 {s.key} 引用了不存在的图片 {bad}")
            for a in s.reference.annotations if s.reference else []:
                if a.image not in s.images:
                    errors.append(f"阶段 {s.key} 的标注图片 {a.image} 不在本阶段图片中")
        if errors:
            raise ValueError(f"{self.id}：" + "；".join(errors))
        return self


class TrainingFileIn(_M):
    cases: list[TrainingCaseIn]


def load_training(src: Path) -> list[TrainingCaseIn]:
    try:
        data = TrainingFileIn.model_validate(json.loads((src / "training_cases.json").read_text(encoding="utf-8")))
    except (OSError, ValueError, ValidationError) as exc:
        raise click.ClickException(f"病例训练文件校验失败：{exc}") from exc

    errors = []
    topic_ids = set(db.session.scalars(select(DiseaseTopic.id)))
    for c in data.cases:
        if c.topic_id and c.topic_id not in topic_ids:
            errors.append(f"{c.id}: 未知病种 {c.topic_id}（请先执行 flask content import）")
        for img in c.images:
            if not (src / c.id / img.file).is_file():
                errors.append(f"{c.id}: 图片文件不存在 {c.id}/{img.file}")
    if len({c.id for c in data.cases}) != len(data.cases):
        errors.append("病例编号重复")
    if errors:
        raise click.ClickException("病例训练校验失败：\n" + "\n".join(errors[:20]))
    return data.cases


def import_training(src: Path) -> int:
    cases = load_training(src)
    root = Path(current_app.config["UPLOAD_DIR"]) / "training"

    rows = []
    for c in cases:
        dest = root / c.id
        if dest.exists():
            shutil.rmtree(dest)
        dest.mkdir(parents=True)
        images = []
        for img in c.images:
            target = dest / img.file
            shutil.copyfile(src / c.id / img.file, target)
            with Image.open(target) as im:
                width, height = im.size
            images.append({"key": f"{c.id}/{img.file}", "caption": img.caption, "width": width, "height": height})
        rows.append(
            {
                "id": c.id,
                "title": c.title,
                "diagnosis": c.diagnosis,
                "topic_id": c.topic_id,
                "difficulty": c.difficulty,
                "summary": c.summary,
                "source": c.source,
                "images": images,
                "stages": [s.model_dump() for s in c.stages],
                "sort_order": c.sort_order,
                "is_published": True,
            }
        )

    stmt = insert(TrainingCase).values(rows)
    db.session.execute(
        stmt.on_conflict_do_update(index_elements=["id"], set_={k: stmt.excluded[k] for k in rows[0] if k != "id"})
    )
    db.session.commit()
    return len(rows)


@training_cli.command("import")
@click.argument("directory", type=click.Path(exists=True, file_okay=False, path_type=Path))
def import_cmd(directory: Path):
    """导入病例训练（training_cases.json + 各病例图片目录）。"""
    n = import_training(directory)
    click.echo(f"imported: training_cases={n}")
