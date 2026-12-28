import os
import atexit
from pathlib import Path
from urllib.parse import urlsplit

from contextlib import contextmanager
from psycopg.rows import tuple_row
from psycopg_pool import ConnectionPool
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env", interpolate=False)
AUTH_URL = os.environ.get("NEON_AUTH_URL", "").strip().rstrip("/")
parsed = urlsplit(AUTH_URL)
if (parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
        or parsed.query or parsed.fragment or not parsed.path.endswith("/auth")):
    raise RuntimeError("Check NEON_AUTH_URL in backend/.env")
ORIGIN = f"https://{parsed.netloc}"
DATABASE = os.environ.get("DATABASE_URL", "")
if not DATABASE.startswith(("postgresql://", "postgres://")):
    raise RuntimeError("Check DATABASE_URL in backend/.env")


_pool = ConnectionPool(DATABASE, min_size=0, max_size=4, max_idle=60, timeout=12,
                       kwargs={"connect_timeout": 10, "prepare_threshold": None},
                       open=True)
atexit.register(_pool.close)


@contextmanager
def connect():
    with _pool.connection() as db:
        # Academic queries use dictionaries, session queries expect tuples.
        db.row_factory = tuple_row
        db.autocommit = False
        yield db
