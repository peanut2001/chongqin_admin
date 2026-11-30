"""disease topic chapter (six systems of the course syllabus)

Revision ID: 8b3f6c1d2e47
Revises: 50ce4f2ea012
Create Date: 2026-11-29 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '8b3f6c1d2e47'
down_revision = '50ce4f2ea012'
branch_labels = None
depends_on = None

# 迁移内固定一份，不引用模型常量（以后改模型不影响历史迁移）
CHAPTERS = ("腹部系统", "心脏及大血管", "周围血管", "浅表器官", "妇科及产科", "小儿超声")

# 现有超声病种按课程大纲归入六大系统；与 content/disease_topics.json 中的 chapter 一致。
# 部署时只会自动执行迁移、不会重新导入内容，所以在这里回填，升级后章节掌握度立即按六大系统统计。
# CT / MRI / X 线 / 病理病种不在大纲内，保持为空。
BACKFILL = {
    "腹部系统": [
        "CASE-0013", "CASE-0014", "CASE-0015", "CASE-0016", "CASE-0004", "CASE-0017",
        "CASE-0018", "CASE-0019",
    ],
    "心脏及大血管": ["CASE-0035", "CASE-0036", "CASE-0037", "CASE-0038", "CASE-0039", "CASE-0040"],
    "周围血管": ["CASE-0034"],
    "浅表器官": [
        "CASE-0028", "CASE-0029", "CASE-0030", "CASE-0031", "CASE-0032", "CASE-0033",
        "CASE-0020", "CASE-0021", "CASE-0041", "CASE-0042",
    ],
    "妇科及产科": ["CASE-0022", "CASE-0023", "CASE-0024", "CASE-0025", "CASE-0026", "CASE-0027"],
}


def upgrade():
    with op.batch_alter_table('disease_topics', schema=None) as batch_op:
        batch_op.add_column(sa.Column('chapter', sa.Text(), nullable=True))
        batch_op.create_check_constraint(
            op.f('ck_disease_topics_chapter'),
            "chapter IN (" + ", ".join(f"'{c}'" for c in CHAPTERS) + ")",
        )

    topics = sa.table('disease_topics', sa.column('id', sa.Text()), sa.column('chapter', sa.Text()))
    for chapter, ids in BACKFILL.items():
        op.execute(topics.update().where(topics.c.id.in_(ids)).values(chapter=chapter))


def downgrade():
    with op.batch_alter_table('disease_topics', schema=None) as batch_op:
        batch_op.drop_constraint(op.f('ck_disease_topics_chapter'), type_='check')
        batch_op.drop_column('chapter')
