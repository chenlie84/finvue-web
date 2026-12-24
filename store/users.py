"""FinVue store."users" submodule (split from monolithic store.py). Domain: users & permissions."""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
import db
from .utils import iso, parse_json, safe_object, safe_array, text, to_int, normalize_user_permissions, _json, _dt

def list_users() -> list[dict[str, Any]]:
    rows = db.fetch_all(
        """
        SELECT username, role, permissions, created_at, password_salt, password_hash
        FROM finvue_users
        ORDER BY username ASC
        """
    )
    return [
        {
            "username": row["username"],
            "role": row.get("role") or "user",
            "permissions": normalize_user_permissions(row.get("role") or "user", parse_json(row.get("permissions"), {})),
            "createdAt": iso(row.get("created_at")),
            "passwordSalt": row.get("password_salt"),
            "passwordHash": row.get("password_hash"),
        }
        for row in rows
    ]
def get_user_by_username(username: str) -> dict[str, Any] | None:
    row = db.fetch_one(
        """
        SELECT username, role, permissions, created_at, password_salt, password_hash
        FROM finvue_users
        WHERE username = %s
        """,
        (str(username or "").strip().lower(),),
    )
    if not row:
        return None
    return {
        "username": row["username"],
        "role": row.get("role") or "user",
        "permissions": normalize_user_permissions(row.get("role") or "user", parse_json(row.get("permissions"), {})),
        "createdAt": iso(row.get("created_at")),
        "passwordSalt": row.get("password_salt"),
        "passwordHash": row.get("password_hash"),
    }
def save_user(user: dict[str, Any]) -> dict[str, Any]:
    username = str(user.get("username") or "").strip().lower()
    role = user.get("role") or "user"
    permissions = normalize_user_permissions(role, user.get("permissions"))
    db.execute(
        """
        INSERT INTO finvue_users (username, role, permissions, password_salt, password_hash, created_at, updated_at)
        VALUES (%s, %s, %s, %s, %s, COALESCE(%s, CURRENT_TIMESTAMP), CURRENT_TIMESTAMP)
        ON DUPLICATE KEY UPDATE
          role = VALUES(role),
          permissions = VALUES(permissions),
          password_salt = VALUES(password_salt),
          password_hash = VALUES(password_hash),
          updated_at = CURRENT_TIMESTAMP
        """,
        (
            username,
            role,
            _json(permissions),
            user.get("passwordSalt") or user.get("password_salt"),
            user.get("passwordHash") or user.get("password_hash"),
            _dt(user.get("createdAt")),
        ),
    )
    saved = get_user_by_username(username)
    if not saved:
        raise RuntimeError("用户保存失败")
    return saved
def update_user_role(username: str, role: str) -> dict[str, Any] | None:
    db.execute(
        "UPDATE finvue_users SET role = %s, permissions = %s, updated_at = CURRENT_TIMESTAMP WHERE username = %s",
        (role, _json(normalize_user_permissions(role)), username),
    )
    return get_user_by_username(username)
def update_user_permissions(username: str, permissions: Any) -> dict[str, Any] | None:
    user = get_user_by_username(username)
    if not user:
        return None
    next_permissions = normalize_user_permissions(user.get("role", "user"), permissions)
    db.execute("UPDATE finvue_users SET permissions = %s, updated_at = CURRENT_TIMESTAMP WHERE username = %s", (_json(next_permissions), username))
    return get_user_by_username(username)
def delete_user(username: str) -> bool:
    result = db.execute("DELETE FROM finvue_users WHERE username = %s", (str(username or "").strip().lower(),))
    return bool(result)
