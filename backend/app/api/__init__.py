from flask import Flask


def register_blueprints(app: Flask) -> None:
    from app.api import (
        ai,
        auth,
        cases,
        classes,
        health,
        me,
        media,
        meta,
        practice,
        semesters,
        settings,
        stats,
        training,
        users,
    )

    for module in (
        health, auth, me, media, meta, users, classes, semesters, cases, practice, ai, training, stats, settings,
    ):
        app.register_blueprint(module.bp, url_prefix="/api")
