"""Calendar Django app.

Re-exports Python's stdlib ``calendar`` module symbols so third-party libraries
(such as ``python-dateutil`` via Celery) can still ``from calendar import monthrange``
even though this package shares the ``calendar`` name on ``sys.path``.
"""

import importlib.util
import os
import sys
import sysconfig

_stdlib_calendar_path = os.path.join(sysconfig.get_path("stdlib"), "calendar.py")
_spec = importlib.util.spec_from_file_location("_stdlib_calendar", _stdlib_calendar_path)
if _spec and _spec.loader:
    _stdlib_calendar = importlib.util.module_from_spec(_spec)
    sys.modules["_stdlib_calendar"] = _stdlib_calendar
    _spec.loader.exec_module(_stdlib_calendar)
    for _attr in dir(_stdlib_calendar):
        if not _attr.startswith("__"):
            globals()[_attr] = getattr(_stdlib_calendar, _attr)
