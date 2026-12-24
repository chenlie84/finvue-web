"""MySQL data access helpers backed by a lazily-initialized connection pool."""
from __future__ import annotations

import contextlib
import threading
from typing import Any, Iterator
from urllib.parse import unquote, urlparse

import pymysql
from dbutils.pooled_db import PooledDB
from pymysql.constants import CLIENT
from pymysql.cursors import DictCursor

import config


def _connection_kwargs(*, autocommit: bool = False, multi_statements: bool = False) -> dict[str, Any]:
    if config.MYSQL_URL:
        parsed = urlparse(config.MYSQL_URL)
        kwargs = {
            "host": parsed.hostname or "127.0.0.1",
            "port": parsed.port or 3306,
            "user": unquote(parsed.username or ""),
            "password": unquote(parsed.password or ""),
            "database": parsed.path.lstrip("/"),
        }
    else:
        kwargs = {
            "host": config.MYSQL_HOST,
            "port": config.MYSQL_PORT,
            "user": config.MYSQL_USER,
            "password": config.MYSQL_PASSWORD,
            "database": config.MYSQL_DATABASE,
        }
    kwargs.update(
        charset="utf8mb4",
        cursorclass=DictCursor,
        autocommit=autocommit,
    )
    if multi_statements:
        # The multi-statement client flag must not leak into normal pooled
        # connections, so multi-statement pools are kept separate (below).
        kwargs["client_flag"] = CLIENT.MULTI_STATEMENTS
    return kwargs


# Pools are keyed by (autocommit, multi_statements). The multi-statement pool is
# a separate, smaller pool so CLIENT.MULTI_STATEMENTS never propagates into the
# connections used by the regular helpers.
_POOLS: dict[tuple[bool, bool], PooledDB] = {}
_POOL_LOCK = threading.Lock()


def _create_pool(*, autocommit: bool, multi_statements: bool) -> PooledDB:
    if multi_statements:
        return PooledDB(
            creator=pymysql,
            mincached=0,
            maxcached=2,
            maxconnections=4,
            blocking=True,
            ping=1,
            **_connection_kwargs(autocommit=autocommit, multi_statements=True),
        )
    return PooledDB(
        creator=pymysql,
        mincached=1,
        maxcached=8,
        maxconnections=20,
        blocking=True,
        ping=1,
        **_connection_kwargs(autocommit=autocommit, multi_statements=False),
    )


def _get_pool(*, autocommit: bool, multi_statements: bool) -> PooledDB:
    key = (bool(autocommit), bool(multi_statements))
    pool = _POOLS.get(key)
    if pool is None:
        with _POOL_LOCK:
            pool = _POOLS.get(key)
            if pool is None:
                pool = _create_pool(autocommit=autocommit, multi_statements=multi_statements)
                _POOLS[key] = pool
    return pool


def get_connection(*, autocommit: bool = False, multi_statements: bool = False):
    if not config.has_mysql_config():
        raise RuntimeError("MySQL is not configured")
    return _get_pool(autocommit=autocommit, multi_statements=multi_statements).connection()


@contextlib.contextmanager
def cursor() -> Iterator[DictCursor]:
    conn = get_connection()
    try:
        cur = conn.cursor()
        try:
            yield cur
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            cur.close()
    finally:
        # Returns the underlying connection to the pool (does not close the
        # physical connection).
        conn.close()


def fetch_one(sql: str, args: tuple[Any, ...] = ()) -> dict[str, Any] | None:
    with cursor() as cur:
        cur.execute(sql, args)
        return cur.fetchone()


def fetch_all(sql: str, args: tuple[Any, ...] = ()) -> list[dict[str, Any]]:
    with cursor() as cur:
        cur.execute(sql, args)
        return list(cur.fetchall())


def execute(sql: str, args: tuple[Any, ...] = ()) -> int:
    with cursor() as cur:
        return cur.execute(sql, args)


def executemany(sql: str, args_list: list[tuple[Any, ...]]) -> int:
    """批量执行SQL，用于批量插入."""
    with cursor() as cur:
        return cur.executemany(sql, args_list)


def execute_multi(sqls: list[str]) -> None:
    """在同一条连接中执行多条SQL语句."""
    conn = get_connection(multi_statements=True)
    try:
        cur = conn.cursor()
        try:
            for sql in sqls:
                cur.execute(sql)
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            cur.close()
    finally:
        conn.close()
