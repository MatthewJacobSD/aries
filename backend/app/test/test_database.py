import app.database as database


class _FakeCursor:
    def __init__(self, calls):
        self.calls = calls

    def execute(self, statement):
        self.calls.append(statement)

    def close(self):
        self.calls.append("close")


class _FakeConnection:
    def __init__(self, calls):
        self.calls = calls

    def cursor(self):
        self.calls.append("cursor")
        return _FakeCursor(self.calls)


def test_sqlite_pragma_is_applied_for_sqlite(monkeypatch):
    calls = []
    monkeypatch.setattr(database.engine.dialect, "name", "sqlite")

    database._set_sqlite_pragma(_FakeConnection(calls), None)

    assert calls == ["cursor", "PRAGMA foreign_keys=ON", "close"]


def test_sqlite_pragma_is_skipped_for_postgres(monkeypatch):
    calls = []
    monkeypatch.setattr(database.engine.dialect, "name", "postgresql")

    database._set_sqlite_pragma(_FakeConnection(calls), None)

    assert calls == []
