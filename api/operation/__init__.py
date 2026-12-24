"""FinVue operation API package (facade).

Keeps `from api import operation; operation.router` working, and exposes the shared
`db` module so tests that monkeypatch `operation.db` keep working.
"""
import db  # noqa: F401
from ._common import router  # noqa: F401
from . import csv_import  # noqa: F401,E402
from . import records  # noqa: F401,E402
from . import analytics  # noqa: F401,E402
from . import online_import  # noqa: F401,E402
