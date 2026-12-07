"""Start several backend instances on one machine with one command.

Each instance gets its own port and its own instance identity, and all of them
share one SQLite file, which is what the demo needs: four terminals, several
instances, one authoritative version sequence.

The launcher writes one process identifier file per instance next to the
database. Fault injection reads those files, so stop-instance can terminate an
instance that the request did not reach.
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any

DEFAULT_INSTANCE_COUNT: int = 3
DEFAULT_BASE_PORT: int = 3000
DEFAULT_HOST: str = "0.0.0.0"
DEFAULT_DATABASE_PATH: str = "./.data/unison.sqlite"
DEFAULT_TAKEOVER_LEASE_MILLISECONDS: int = 2000
DEFAULT_HEARTBEAT_INTERVAL_MILLISECONDS: int = 1000
HEALTH_TIMEOUT_SECONDS: float = 40.0
HEALTH_POLL_INTERVAL_SECONDS: float = 0.4


@dataclass(frozen=True)
class LaunchOptions:
    instance_count: int
    base_port: int
    host: str
    database_path: Path
    mock_stream: bool
    takeover_lease_milliseconds: int
    heartbeat_interval_milliseconds: int


def read_string_option(parsed: dict[str, Any], key: str) -> str:
    value: Any = parsed[key]
    if not isinstance(value, str):
        raise SystemExit(f"The {key} option must be text.")
    return value


def read_integer_option(parsed: dict[str, Any], key: str) -> int:
    value: Any = parsed[key]
    if not isinstance(value, int):
        raise SystemExit(f"The {key} option must be a whole number.")
    return value


def parse_arguments() -> LaunchOptions:
    parser: argparse.ArgumentParser = argparse.ArgumentParser(
        description="Start several Unison backend instances that share one database.",
    )
    parser.add_argument("--instances", type=int, default=DEFAULT_INSTANCE_COUNT)
    parser.add_argument("--base-port", type=int, default=DEFAULT_BASE_PORT)
    parser.add_argument("--host", type=str, default=DEFAULT_HOST)
    parser.add_argument("--database", type=str, default=DEFAULT_DATABASE_PATH)
    parser.add_argument(
        "--mock",
        action="store_true",
        help="Serve the prerecorded stream and skip model API key validation.",
    )
    parser.add_argument(
        "--lease-ms",
        type=int,
        default=DEFAULT_TAKEOVER_LEASE_MILLISECONDS,
        help="Silence after which a running task may be taken over, in milliseconds.",
    )
    parser.add_argument(
        "--heartbeat-ms",
        type=int,
        default=DEFAULT_HEARTBEAT_INTERVAL_MILLISECONDS,
        help="Interval between two liveness beats, in milliseconds.",
    )
    parsed: dict[str, Any] = vars(parser.parse_args())
    options: LaunchOptions = LaunchOptions(
        instance_count=read_integer_option(parsed, "instances"),
        base_port=read_integer_option(parsed, "base_port"),
        host=read_string_option(parsed, "host"),
        database_path=Path(read_string_option(parsed, "database")),
        mock_stream=bool(parsed["mock"]),
        takeover_lease_milliseconds=read_integer_option(parsed, "lease_ms"),
        heartbeat_interval_milliseconds=read_integer_option(parsed, "heartbeat_ms"),
    )
    # A lease that is not longer than the beat makes a healthy generation look
    # dead between two beats, which is the one way this path can misbehave.
    if options.takeover_lease_milliseconds <= options.heartbeat_interval_milliseconds:
        raise SystemExit(
            "The lease must be longer than the heartbeat interval, "
            f"got --lease-ms {options.takeover_lease_milliseconds} and "
            f"--heartbeat-ms {options.heartbeat_interval_milliseconds}.",
        )
    return options


def resolve_node_executable() -> str:
    node_executable: str | None = shutil.which("node")
    if node_executable is None:
        raise SystemExit("The node executable was not found on PATH.")
    return node_executable


def build_environment(options: LaunchOptions, port: int, instance_identifier: str) -> dict[str, str]:
    environment: dict[str, str] = dict(os.environ)
    environment["PORT"] = str(port)
    environment["HOST"] = options.host
    environment["INSTANCE_IDENTIFIER"] = instance_identifier
    environment["DATABASE_PATH"] = str(options.database_path)
    environment["MOCK_STREAM_ENABLED"] = "true" if options.mock_stream else "false"
    environment["TAKEOVER_LEASE_MILLISECONDS"] = str(options.takeover_lease_milliseconds)
    environment["HEARTBEAT_INTERVAL_MILLISECONDS"] = str(options.heartbeat_interval_milliseconds)
    return environment


def probe_health(port: int) -> bool:
    url: str = f"http://127.0.0.1:{port}/api/health"
    try:
        with urllib.request.urlopen(url, timeout=1.0) as response:
            return int(response.status) == 200
    except (urllib.error.URLError, OSError):
        return False


def wait_until_healthy(port: int) -> bool:
    deadline: float = time.monotonic() + HEALTH_TIMEOUT_SECONDS
    while time.monotonic() < deadline:
        if probe_health(port):
            return True
        time.sleep(HEALTH_POLL_INTERVAL_SECONDS)
    return False


def write_process_identifier(directory: Path, instance_identifier: str, process_identifier: int) -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    file_path: Path = directory / f"{instance_identifier}.pid"
    file_path.write_text(str(process_identifier), encoding="utf-8")
    return file_path


def launch_instances(options: LaunchOptions) -> None:
    node_executable: str = resolve_node_executable()
    instance_directory: Path = options.database_path.parent / "instances"
    processes: list[subprocess.Popen[bytes]] = []
    try:
        for index in range(options.instance_count):
            port: int = options.base_port + index
            instance_identifier: str = f"instance-{port}"
            command: list[str] = [node_executable, "--import", "tsx", "src/main.ts"]
            process: subprocess.Popen[bytes] = subprocess.Popen(
                command,
                cwd=Path.cwd(),
                env=build_environment(options, port, instance_identifier),
            )
            processes.append(process)
            write_process_identifier(instance_directory, instance_identifier, process.pid)
            print(f"Started {instance_identifier} on port {port} with process {process.pid}.")
            # Wait for this instance before starting the next one. Two processes
            # opening the same brand new database at the same moment can make one
            # of them open it read-only on Windows, and the failure is silent
            # until the health check times out. A sequential start costs a second
            # or two per instance and removes the race entirely.
            if not wait_until_healthy(port):
                raise SystemExit(f"The instance on port {port} did not become healthy in time.")
            print(f"{port} is healthy.")
        print(
            f"{options.instance_count} instances are ready on ports "
            f"{options.base_port} to {options.base_port + options.instance_count - 1}.",
        )
        print("Press Ctrl+C to stop every instance.")
        while True:
            # An instance stopped by a fault injection must not leave this
            # launcher spinning forever; once nothing is alive it exits too.
            if all(process.poll() is not None for process in processes):
                print("Every instance has exited. The launcher stops as well.")
                return
            time.sleep(1.0)
    except KeyboardInterrupt:
        print("Stopping every instance.")
    finally:
        for index, process in enumerate(processes):
            if process.poll() is not None:
                continue
            process.terminate()
        for index, process in enumerate(processes):
            if process.poll() is None:
                try:
                    process.wait(timeout=5.0)
                except subprocess.TimeoutExpired:
                    process.kill()
        for index in range(options.instance_count):
            port = options.base_port + index
            pid_file: Path = instance_directory / f"instance-{port}.pid"
            if pid_file.exists():
                pid_file.unlink()


def main() -> None:
    if shutil.which("node") is None:
        raise SystemExit("The node executable was not found on PATH.")
    if not Path("src/main.ts").exists():
        raise SystemExit("Run this script from the backend directory.")
    launch_instances(parse_arguments())
    sys.exit(0)


if __name__ == "__main__":
    main()
