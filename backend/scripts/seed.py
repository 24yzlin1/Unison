"""Insert demo rows into a database the server has already initialised.

The table definitions live in src/repos/database.ts and stay the single source
of truth. This script never creates a table: running it against an empty file
must fail loudly, because a second schema definition would drift from the one
the server uses and would only surface as a confusing missing-column error
during an integration run.
"""

from __future__ import annotations

import argparse
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DEMO_ROOM_IDENTIFIER: str = "ROOM-DEMO0001"
DEMO_INSTANCE_IDENTIFIER: str = "instance-demo"
DEMO_ENDPOINT_IDENTIFIERS: tuple[str, ...] = (
    "ENDPOINT-DEMO0001",
    "ENDPOINT-DEMO0002",
)
DEMO_DISPLAY_NAMES: tuple[str, ...] = ("Alice", "Bob")
DEMO_RECORDS: tuple[tuple[str, str, str], ...] = (
    (
        "question",
        "Alice",
        "Explain the server side version adjudication in one sentence.",
    ),
    (
        "answer",
        "Alice",
        "Every committed change asks the server for the next version inside one transaction.",
    ),
    (
        "answer",
        "Bob",
        "The server is the only writer, so two endpoints never allocate the same version.",
    ),
)

DEFAULT_DATABASE_PATH: str = "./.data/unison.sqlite"


def parse_arguments() -> Path:
    parser: argparse.ArgumentParser = argparse.ArgumentParser(
        description="Insert the demo room into an initialised Unison database.",
    )
    parser.add_argument(
        "--database",
        type=str,
        default=DEFAULT_DATABASE_PATH,
        help="Path to the SQLite file the server has already created.",
    )
    parsed: dict[str, Any] = vars(parser.parse_args())
    database_text: Any = parsed["database"]
    if not isinstance(database_text, str):
        raise SystemExit("The database path is missing.")
    return Path(database_text)


def current_timestamp() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def require_schema(connection: sqlite3.Connection) -> None:
    cursor: sqlite3.Cursor = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'rooms'",
    )
    row: tuple[Any, ...] | None = cursor.fetchone()
    if row is None:
        raise SystemExit(
            "The database has no schema yet. Start the server once so that "
            "initializeSchema creates the tables, then run this script again.",
        )


def clear_demo_room(connection: sqlite3.Connection) -> None:
    # The demo room is disposable, so a re-run replaces it instead of failing on
    # the unique indexes that protect version continuity.
    connection.execute(
        "DELETE FROM version_log WHERE room_identifier = ?",
        (DEMO_ROOM_IDENTIFIER,),
    )
    connection.execute(
        "DELETE FROM records WHERE room_identifier = ?",
        (DEMO_ROOM_IDENTIFIER,),
    )
    connection.execute(
        "DELETE FROM endpoints WHERE room_identifier = ?",
        (DEMO_ROOM_IDENTIFIER,),
    )
    connection.execute(
        "DELETE FROM rooms WHERE identifier = ?",
        (DEMO_ROOM_IDENTIFIER,),
    )


def insert_demo_room(connection: sqlite3.Connection, issued_at: str) -> None:
    committed_version: int = len(DEMO_RECORDS)
    connection.execute(
        "INSERT INTO rooms (identifier, current_version, created_at) VALUES (?, ?, ?)",
        (DEMO_ROOM_IDENTIFIER, committed_version, issued_at),
    )
    for index, endpoint_identifier in enumerate(DEMO_ENDPOINT_IDENTIFIERS):
        connection.execute(
            "INSERT INTO endpoints (identifier, display_name, room_identifier, online, "
            "attached_instance_identifier, last_heartbeat_at) VALUES (?, ?, ?, 1, ?, ?)",
            (
                endpoint_identifier,
                DEMO_DISPLAY_NAMES[index],
                DEMO_ROOM_IDENTIFIER,
                DEMO_INSTANCE_IDENTIFIER,
                issued_at,
            ),
        )
    for index, record in enumerate(DEMO_RECORDS, start=1):
        kind: str = record[0]
        display_name: str = record[1]
        content: str = record[2]
        author_endpoint_identifier: str = DEMO_ENDPOINT_IDENTIFIERS[
            0 if display_name == DEMO_DISPLAY_NAMES[0] else 1
        ]
        connection.execute(
            "INSERT INTO records (identifier, room_identifier, version, kind, "
            "author_endpoint_identifier, display_name, content, generation_identifier, "
            "boundary, issued_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, ?)",
            (
                f"RECORD-DEMO{index:04d}",
                DEMO_ROOM_IDENTIFIER,
                index,
                kind,
                author_endpoint_identifier,
                display_name,
                content,
                issued_at,
            ),
        )
        connection.execute(
            "INSERT INTO version_log (room_identifier, version, frame_kind, "
            "payload_reference, issued_at) VALUES (?, ?, ?, NULL, ?)",
            (DEMO_ROOM_IDENTIFIER, index, "confirm", issued_at),
        )


def main() -> None:
    database_path: Path = parse_arguments()
    if not database_path.exists():
        raise SystemExit(
            f"The database file {database_path} does not exist. Start the server "
            "once so that it creates the schema, then run this script again.",
        )
    connection: sqlite3.Connection = sqlite3.connect(database_path)
    try:
        require_schema(connection)
        issued_at: str = current_timestamp()
        with connection:
            clear_demo_room(connection)
            insert_demo_room(connection, issued_at)
    finally:
        connection.close()
    print(
        f"Seeded {DEMO_ROOM_IDENTIFIER} with {len(DEMO_RECORDS)} committed records "
        f"into {database_path}.",
    )


if __name__ == "__main__":
    main()
