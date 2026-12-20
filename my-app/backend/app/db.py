from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase
from .config import normalize_database_url, settings


class Base(DeclarativeBase):
    pass


_db_url, _connect_args = normalize_database_url(settings.database_url)
_engine_kwargs: dict = {}
if _db_url.startswith('postgresql+asyncpg://'):
    _engine_kwargs = {
        'connect_args': _connect_args,
        'pool_pre_ping': True,
        'pool_recycle': 300,
    }

engine = create_async_engine(_db_url, **_engine_kwargs)
Session = async_sessionmaker(engine, expire_on_commit=False)


async def get_db():
    async with Session() as session:
        yield session
