"""Trigger one fault injection action from a terminal.

The demo console can call the same endpoint, but a terminal command is easier
to rehearse and easier to paste into a run sheet. The script sends only a
control command: the target keeps running unless the action is stop-instance.
"""

from __future__ import annotations

import argparse
import json
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any, cast

DEFAULT_BASE_URL: str = "http://127.0.0.1:3000"
REQUEST_TIMEOUT_SECONDS: float = 15.0
ACTION_NAMES: tuple[str, ...] = (
    "stop-instance",
    "endpoint-offline",
    "raise-concurrency",
    "inject-latency",
)


@dataclass(frozen=True)
class FaultOptions:
    base_url: str
    action: str
    target_instance_identifier: str | None
    target_endpoint_identifier: str | None
    concurrent_room_count: int | None
    latency_milliseconds: int | None


def read_optional_string(parsed: dict[str, Any], key: str) -> str | None:
    value: Any = parsed[key]
    if value is None:
        return None
    if not isinstance(value, str):
        raise SystemExit(f"The {key} option must be text.")
    return value


def read_optional_integer(parsed: dict[str, Any], key: str) -> int | None:
    value: Any = parsed[key]
    if value is None:
        return None
    if not isinstance(value, int):
        raise SystemExit(f"The {key} option must be a whole number.")
    return value


def parse_arguments() -> FaultOptions:
    parser: argparse.ArgumentParser = argparse.ArgumentParser(
        description="Send one fault injection action to a running instance.",
    )
    parser.add_argument("--base-url", type=str, default=DEFAULT_BASE_URL)
    parser.add_argument("--action", type=str, required=True, choices=ACTION_NAMES)
    parser.add_argument("--target-instance", type=str, default=None)
    parser.add_argument("--target-endpoint", type=str, default=None)
    parser.add_argument("--concurrent-rooms", type=int, default=None)
    parser.add_argument("--latency", type=int, default=None)
    parsed: dict[str, Any] = vars(parser.parse_args())
    base_url: Any = parsed["base_url"]
    action: Any = parsed["action"]
    if not isinstance(base_url, str) or not isinstance(action, str):
        raise SystemExit("The base URL and the action must be text.")
    return FaultOptions(
        base_url=base_url.rstrip("/"),
        action=action,
        target_instance_identifier=read_optional_string(parsed, "target_instance"),
        target_endpoint_identifier=read_optional_string(parsed, "target_endpoint"),
        concurrent_room_count=read_optional_integer(parsed, "concurrent_rooms"),
        latency_milliseconds=read_optional_integer(parsed, "latency"),
    )


def build_request_body(options: FaultOptions) -> bytes:
    body: dict[str, object] = {
        "targetInstanceIdentifier": options.target_instance_identifier,
        "targetEndpointIdentifier": options.target_endpoint_identifier,
        "concurrentRoomCount": options.concurrent_room_count,
        "latencyMilliseconds": options.latency_milliseconds,
    }
    return json.dumps(body).encode("utf-8")


# The answer is JSON without a shared schema on this side, so it is returned
# untyped and inspected by the caller. Typecasting it here would only move the
# same check one level down.
def send_action(options: FaultOptions) -> Any:
    request: urllib.request.Request = urllib.request.Request(
        url=f"{options.base_url}/api/faults/{options.action}",
        data=build_request_body(options),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.URLError as error:
        raise SystemExit(f"The request failed: {error}") from error


def main() -> None:
    options: FaultOptions = parse_arguments()
    raw: Any = send_action(options)
    if not isinstance(raw, dict):
        raise SystemExit("The server answered with an unexpected body.")
    answer: dict[str, object] = cast(dict[str, object], raw)
    code: object = answer.get("code")
    message: object = answer.get("message")
    print(f"code={code} message={message}")
    result: object = answer.get("payload")
    if isinstance(result, dict):
        print(json.dumps(result, indent=2, sort_keys=True))
    if code != 200:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
