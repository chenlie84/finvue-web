"""FinVue store package facade.

Preserves the historical `store.<name>` API by re-exporting every public
function/constant from the domain submodules, plus the few underscore-prefixed
helpers that call sites reference directly (store._id / store._json / store._dt).
`import store` + `store.text(...)` etc. keep working unchanged everywhere.
"""
from .prompts import *   # noqa: F401,F403
from ._common import *   # noqa: F401,F403
from .utils import *     # noqa: F401,F403
from .settings import *  # noqa: F401,F403
from .users import *     # noqa: F401,F403
from .anchors import *   # noqa: F401,F403
from .libraries import * # noqa: F401,F403
from .customers import * # noqa: F401,F403
from .jobs import *      # noqa: F401,F403

# underscore helpers referenced by call sites (not exported by `import *`)
from .utils import _id, _json, _dt  # noqa: F401

# internal default content, kept for parity with the original module surface
from .prompts import _DEFAULT_PROMPT_CONTENT  # noqa: F401

# private helpers kept for full surface parity with the original store.py
from .prompts import _load_prompt_file  # noqa: F401
from .libraries import _library_get  # noqa: F401
from .anchors import (  # noqa: F401
    _report_snapshot_from_raw,
    _merge_profile_report_snapshots,
)
from .customers import (  # noqa: F401
    _customer_latest_session,
    _compute_anchor_group_stats,
    _add_months,
    _month_of_date,
)
