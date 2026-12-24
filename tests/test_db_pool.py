from __future__ import annotations

import pytest

import db


def test_db_module_imports_and_pool_lazy(monkeypatch):
    # Importing db must not create any connection pools eagerly.
    assert isinstance(db._POOLS, dict)
    monkeypatch.setattr(db.config, "has_mysql_config", lambda: False)
    assert db._POOLS == {}


def test_get_connection_raises_without_mysql(monkeypatch):
    monkeypatch.setattr(db.config, "has_mysql_config", lambda: False)
    with pytest.raises(RuntimeError, match="MySQL is not configured"):
        db.get_connection()


def test_get_connection_raises_without_mysql_multi(monkeypatch):
    monkeypatch.setattr(db.config, "has_mysql_config", lambda: False)
    with pytest.raises(RuntimeError, match="MySQL is not configured"):
        db.get_connection(multi_statements=True)
