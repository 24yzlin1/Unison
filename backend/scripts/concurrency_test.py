"""Check the concurrency promises the demo makes, with real threads.

Three phases, each fired from one barrier so the requests overlap instead of
queueing:

1. room creation      every room gets its own identifier, no room is lost.
2. single generation  many threads ask one room at once; exactly one question
                      is accepted and the rest receive a conflict, so a room
                      never runs two generations side by side.
3. concurrent edits   many threads edit from the same base version; exactly one
                      wins per round and the winning versions stay consecutive,
                      which is what a stale base version has to produce.

Phase 2 and 3 need the generation and edit routes. When a phase is not mounted
yet the request answers 404 and the phase is reported as skipped, not failed,
so the script stays usable while the routes are assembled. Pass --strict to
turn a skip into a failure.
"""

from __future__ import annotations

import argparse
import json
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Any, Callable, cast

DEFAULT_BASE_URL: str = "http://127.0.0.1:3000"
DEFAULT_WORKER_COUNT: int = 10
DEFAULT_EDIT_ROUNDS: int = 3
REQUEST_TIMEOUT_SECONDS: float = 20.0
GENERATION_WAIT_SECONDS: float = 30.0
GENERATION_POLL_SECONDS: float = 0.3
HTTP_OK: int = 200
HTTP_CONFLICT: int = 409
HTTP_NOT_FOUND: int = 404

PASSED: str = "PASSED"
FAILED: str = "FAILED"
SKIPPED: str = "SKIPPED"


@dataclass(frozen=True)
class TestOptions:
    base_url: str
    workers: int
    edit_rounds: int
    strict: bool


@dataclass(frozen=True)
class HttpResponse:
    status_code: int
    payload: dict[str, Any]


@dataclass(frozen=True)
class PhaseOutcome:
    name: str
    status: str
    detail: str
    problems: list[str]


def read_integer_option(parsed: dict[str, Any], key: str) -> int:
    value: Any = parsed[key]
    if not isinstance(value, int):
        raise SystemExit(f"The {key} option must be a whole number.")
    return value


def read_string_option(parsed: dict[str, Any], key: str) -> str:
    value: Any = parsed[key]
    if not isinstance(value, str):
        raise SystemExit(f"The {key} option must be text.")
    return value


def parse_arguments() -> TestOptions:
    parser: argparse.ArgumentParser = argparse.ArgumentParser(
        description="Run the concurrency checks for room creation, generation and edits.",
    )
    parser.add_argument("--base-url", type=str, default=DEFAULT_BASE_URL)
    parser.add_argument("--workers", type=int, default=DEFAULT_WORKER_COUNT)
    parser.add_argument("--edit-rounds", type=int, default=DEFAULT_EDIT_ROUNDS)
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Treat a skipped phase as a failure, which is what the gate run wants.",
    )
    parsed: dict[str, Any] = vars(parser.parse_args())
    workers: int = read_integer_option(parsed, "workers")
    edit_rounds: int = read_integer_option(parsed, "edit_rounds")
    if workers < 2:
        raise SystemExit("At least two workers are needed to test a conflict.")
    if edit_rounds < 1:
        raise SystemExit("At least one edit round is needed.")
    return TestOptions(
        base_url=read_string_option(parsed, "base_url").rstrip("/"),
        workers=workers,
        edit_rounds=edit_rounds,
        strict=bool(parsed["strict"]),
    )


def parse_body(raw: str) -> dict[str, Any]:
    try:
        value: Any = json.loads(raw)
    except json.JSONDecodeError:
        return {}
    if not isinstance(value, dict):
        return {}
    # The envelope keys are known by contract; cast keeps a decoded object usable
    # without asserting a shape the server never promised.
    return cast(dict[str, Any], value)


def send_json(
    base_url: str,
    method: str,
    path: str,
    body: dict[str, Any] | None = None,
    endpoint_identifier: str | None = None,
) -> HttpResponse:
    data: bytes | None = None if body is None else json.dumps(body).encode("utf-8")
    headers: dict[str, str] = {"Content-Type": "application/json"}
    if endpoint_identifier is not None:
        headers["X-Endpoint-Identifier"] = endpoint_identifier
    request: urllib.request.Request = urllib.request.Request(
        url=f"{base_url}{path}",
        data=data,
        headers=headers,
        method=method,
    )
    try:
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            return HttpResponse(status_code=int(response.status), payload=parse_body(response.read().decode("utf-8")))
    except urllib.error.HTTPError as error:
        return HttpResponse(status_code=int(error.code), payload=parse_body(error.read().decode("utf-8")))
    except urllib.error.URLError as error:
        raise SystemExit(f"The request to {path} failed: {error}") from error


def read_payload_value(answer: HttpResponse, key: str) -> Any:
    payload: Any = answer.payload.get("payload")
    if not isinstance(payload, dict):
        return None
    content: dict[str, Any] = cast(dict[str, Any], payload)
    return content.get(key)


def read_text(answer: HttpResponse, key: str) -> str:
    value: Any = read_payload_value(answer, key)
    return value if isinstance(value, str) else ""


def read_number(answer: HttpResponse, key: str) -> int | None:
    value: Any = read_payload_value(answer, key)
    return value if isinstance(value, int) else None


def read_flag(answer: HttpResponse, key: str) -> bool:
    value: Any = read_payload_value(answer, key)
    return value is True


def read_message(answer: HttpResponse) -> str:
    value: Any = answer.payload.get("message")
    return value if isinstance(value, str) else ""


def read_code(answer: HttpResponse) -> int:
    # The envelope carries the verdict: every answer is HTTP 200, and the top
    # level code says whether it was a success, a conflict or an error. A route
    # that is not mounted answers a plain 404 with no envelope, so the transport
    # status is the fallback.
    value: Any = answer.payload.get("code")
    if isinstance(value, int):
        return value
    return answer.status_code


def probe_health(base_url: str) -> bool:
    try:
        with urllib.request.urlopen(f"{base_url}/api/health", timeout=2.0) as response:
            return int(response.status) == HTTP_OK
    except (urllib.error.URLError, OSError):
        return False


def summarize_statuses(answers: list[HttpResponse]) -> str:
    counts: dict[int, int] = {}
    for answer in answers:
        code: int = read_code(answer)
        counts[code] = counts.get(code, 0) + 1
    return ", ".join(f"{code}x{count}" for code, count in sorted(counts.items()))


def first_unexpected_message(answers: list[HttpResponse], allowed: tuple[int, ...]) -> str:
    for answer in answers:
        if read_code(answer) in allowed:
            continue
        message: str = read_message(answer)
        return f"{read_code(answer)}: {message}" if message != "" else f"{read_code(answer)}: no message"
    return ""


def run_together(workers: int, worker: Callable[[int], Any]) -> list[Any]:
    # One barrier for all workers: every thread reaches the same line before any
    # request leaves, so the requests really overlap on the server.
    barrier: threading.Barrier = threading.Barrier(workers)

    def guarded(index: int) -> Any:
        barrier.wait(timeout=REQUEST_TIMEOUT_SECONDS)
        return worker(index)

    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = [pool.submit(guarded, index) for index in range(workers)]
        return [future.result() for future in futures]


def prepare_room(options: TestOptions, label: str) -> tuple[str, str] | None:
    created: HttpResponse = send_json(options.base_url, "POST", "/api/rooms", {"displayName": label})
    room_identifier: str = read_text(created, "roomIdentifier")
    if read_code(created) != HTTP_OK or room_identifier == "":
        return None
    joined: HttpResponse = send_json(
        options.base_url,
        "POST",
        "/api/rooms/join",
        {"roomIdentifier": room_identifier, "displayName": f"{label} endpoint"},
    )
    endpoint_identifier: str = read_text(joined, "endpointIdentifier")
    if read_code(joined) != HTTP_OK or endpoint_identifier == "":
        return None
    return room_identifier, endpoint_identifier


def check_room_creation(options: TestOptions) -> PhaseOutcome:
    def worker(index: int) -> HttpResponse:
        return send_json(options.base_url, "POST", "/api/rooms", {"displayName": f"Concurrency room {index}"})

    answers: list[HttpResponse] = run_together(options.workers, worker)
    problems: list[str] = []
    identifiers: list[str] = []
    for index, answer in enumerate(answers):
        if read_code(answer) != HTTP_OK:
            problems.append(f"worker {index} answered {read_code(answer)}: {read_message(answer)}")
            continue
        identifiers.append(read_text(answer, "roomIdentifier"))
    if any(identifier == "" for identifier in identifiers):
        problems.append("a created room came back without an identifier")
    if len(set(identifiers)) != len(identifiers):
        problems.append("two workers received the same room identifier")
    status: str = FAILED if problems else PASSED
    detail: str = f"{len(identifiers)} rooms created, {len(set(identifiers))} distinct identifiers"
    return PhaseOutcome(name="room creation", status=status, detail=detail, problems=problems)


def wait_for_completion(options: TestOptions, room_identifier: str, endpoint_identifier: str) -> str:
    deadline: float = time.monotonic() + GENERATION_WAIT_SECONDS
    last_status: str = "unknown"
    while time.monotonic() < deadline:
        answer: HttpResponse = send_json(
            options.base_url,
            "GET",
            f"/api/rooms/{room_identifier}/generation",
            endpoint_identifier=endpoint_identifier,
        )
        value: Any = read_payload_value(answer, "status")
        if isinstance(value, str):
            last_status = value
            if value != "in_progress":
                return value
        time.sleep(GENERATION_POLL_SECONDS)
    return last_status


def check_single_generation(options: TestOptions) -> PhaseOutcome:
    prepared: tuple[str, str] | None = prepare_room(options, "Concurrency generation")
    if prepared is None:
        return PhaseOutcome(
            name="single generation",
            status=FAILED,
            detail="the room could not be prepared",
            problems=["room creation or join failed"],
        )
    room_identifier, endpoint_identifier = prepared

    def worker(index: int) -> HttpResponse:
        return send_json(
            options.base_url,
            "POST",
            f"/api/rooms/{room_identifier}/questions",
            {
                "generationIdentifier": f"GEN-CONCURRENCY-{index}",
                "baseVersion": 0,
                "content": f"Concurrency question {index}: explain the version adjudication.",
            },
            endpoint_identifier,
        )

    answers: list[HttpResponse] = run_together(options.workers, worker)
    if all(read_code(answer) == HTTP_NOT_FOUND for answer in answers):
        return PhaseOutcome(
            name="single generation",
            status=SKIPPED,
            detail="POST /questions answers 404, the generation route is not mounted",
            problems=[],
        )

    accepted: list[HttpResponse] = [answer for answer in answers if read_code(answer) == HTTP_OK]
    conflicts: list[HttpResponse] = [answer for answer in answers if read_code(answer) == HTTP_CONFLICT]
    problems: list[str] = []
    if len(accepted) != 1:
        problems.append(
            f"{len(accepted)} questions were accepted, exactly one is allowed (answers: {summarize_statuses(answers)})",
        )
    unexpected: str = first_unexpected_message(answers, (HTTP_OK, HTTP_CONFLICT))
    if unexpected != "":
        problems.append(f"an unexpected answer appeared: {unexpected}")

    final_status: str = wait_for_completion(options, room_identifier, endpoint_identifier)
    if final_status != "completed":
        problems.append(f"the accepted generation ended as {final_status}, not completed")

    snapshot: HttpResponse = send_json(
        options.base_url,
        "GET",
        f"/api/rooms/{room_identifier}/snapshot",
        endpoint_identifier=endpoint_identifier,
    )
    records: Any = read_payload_value(snapshot, "records")
    record_count: int = len(cast(list[Any], records)) if isinstance(records, list) else 0
    if record_count < 1:
        problems.append("no confirmed record was written for the accepted question")

    status: str = FAILED if problems else PASSED
    detail: str = f"{len(accepted)} accepted, {len(conflicts)} conflicts, generation {final_status}, {record_count} records"
    return PhaseOutcome(name="single generation", status=status, detail=detail, problems=problems)


def read_current_version(options: TestOptions, room_identifier: str, endpoint_identifier: str) -> int:
    answer: HttpResponse = send_json(
        options.base_url,
        "GET",
        f"/api/rooms/{room_identifier}/status",
        endpoint_identifier=endpoint_identifier,
    )
    return read_number(answer, "currentVersion") or 0


def read_target_record(options: TestOptions, room_identifier: str, endpoint_identifier: str) -> str:
    answer: HttpResponse = send_json(
        options.base_url,
        "GET",
        f"/api/rooms/{room_identifier}/snapshot",
        endpoint_identifier=endpoint_identifier,
    )
    records: Any = read_payload_value(answer, "records")
    if not isinstance(records, list):
        return ""
    record_list: list[Any] = cast(list[Any], records)
    if len(record_list) == 0:
        return ""
    first: Any = record_list[0]
    if not isinstance(first, dict):
        return ""
    record: dict[str, Any] = cast(dict[str, Any], first)
    identifier: Any = record.get("identifier")
    return identifier if isinstance(identifier, str) else ""


def check_concurrent_edits(options: TestOptions) -> PhaseOutcome:
    prepared: tuple[str, str] | None = prepare_room(options, "Concurrency edits")
    if prepared is None:
        return PhaseOutcome(
            name="concurrent edits",
            status=FAILED,
            detail="the room could not be prepared",
            problems=["room creation or join failed"],
        )
    room_identifier, endpoint_identifier = prepared

    # An edit needs one confirmed record to target, so the room asks once first.
    asked: HttpResponse = send_json(
        options.base_url,
        "POST",
        f"/api/rooms/{room_identifier}/questions",
        {
            "generationIdentifier": "GEN-CONCURRENCY-EDITS",
            "baseVersion": 0,
            "content": "Concurrency edit seed: explain the version adjudication.",
        },
        endpoint_identifier,
    )
    if read_code(asked) == HTTP_NOT_FOUND:
        return PhaseOutcome(
            name="concurrent edits",
            status=SKIPPED,
            detail="POST /questions answers 404, the generation route is not mounted",
            problems=[],
        )
    if read_code(asked) != HTTP_OK:
        return PhaseOutcome(
            name="concurrent edits",
            status=FAILED,
            detail="the seed question was rejected",
            problems=[f"{read_code(asked)}: {read_message(asked)}"],
        )
    wait_for_completion(options, room_identifier, endpoint_identifier)

    target_record: str = read_target_record(options, room_identifier, endpoint_identifier)
    if target_record == "":
        return PhaseOutcome(
            name="concurrent edits",
            status=FAILED,
            detail="the room has no confirmed record to edit",
            problems=["the seed question produced no record"],
        )

    problems: list[str] = []
    accepted_count: int = 0
    version: int = read_current_version(options, room_identifier, endpoint_identifier)
    for round_index in range(options.edit_rounds):
        base_version: int = version

        def worker(index: int, base: int = base_version, current_round: int = round_index) -> HttpResponse:
            return send_json(
                options.base_url,
                "POST",
                f"/api/rooms/{room_identifier}/edits",
                {
                    "baseVersion": base,
                    "targetRecordIdentifier": target_record,
                    "content": f"Concurrency edit {current_round} from worker {index}.",
                    "editIdentifier": f"EDIT-CONCURRENCY-{current_round}-{index}",
                },
                endpoint_identifier,
            )

        answers: list[HttpResponse] = run_together(options.workers, worker)
        if all(read_code(answer) == HTTP_NOT_FOUND for answer in answers):
            return PhaseOutcome(
                name="concurrent edits",
                status=SKIPPED,
                detail="POST /edits answers 404, the edit route is not mounted",
                problems=[],
            )
        winners: list[HttpResponse] = [
            answer for answer in answers if read_code(answer) == HTTP_OK and read_flag(answer, "accepted")
        ]
        losers: list[HttpResponse] = [answer for answer in answers if read_code(answer) == HTTP_CONFLICT]
        if len(winners) != 1:
            problems.append(
                f"round {round_index}: {len(winners)} edits were accepted, exactly one is allowed "
                f"(answers: {summarize_statuses(answers)})",
            )
            unexpected_round: str = first_unexpected_message(answers, (HTTP_OK, HTTP_CONFLICT))
            if unexpected_round != "":
                problems.append(f"round {round_index}: an unexpected answer appeared: {unexpected_round}")
            break
        if len(losers) != options.workers - 1:
            problems.append(
                f"round {round_index}: {len(losers)} stale edits returned 409, "
                f"the other workers answered something else (answers: {summarize_statuses(answers)})",
            )
            break
        winning_version: int | None = read_number(winners[0], "version")
        if winning_version != base_version + 1:
            problems.append(
                f"round {round_index}: the winner wrote version {winning_version}, expected {base_version + 1}",
            )
            break
        version = winning_version if winning_version is not None else base_version
        accepted_count += 1

    if not problems:
        observed: int = read_current_version(options, room_identifier, endpoint_identifier)
        if observed != version:
            problems.append(f"the room reports version {observed}, the winners ended at {version}")

    status: str = FAILED if problems else PASSED
    detail: str = f"{accepted_count} rounds, one winner each, versions 1 to {version}"
    return PhaseOutcome(name="concurrent edits", status=status, detail=detail, problems=problems)


def print_outcome(outcome: PhaseOutcome) -> None:
    print(f"{outcome.name:<20} {outcome.status:<8} {outcome.detail}")
    for problem in outcome.problems:
        print(f"{'':<20} {'':<8} - {problem}")


def main() -> int:
    options: TestOptions = parse_arguments()
    if not probe_health(options.base_url):
        raise SystemExit(f"No healthy backend answered at {options.base_url}. Start one first.")
    if not options.strict:
        print("Skips are allowed in this run. Pass --strict to fail on a missing route.")
    print(f"{'phase':<20} {'result':<8} observation")
    outcomes: list[PhaseOutcome] = [
        check_room_creation(options),
        check_single_generation(options),
        check_concurrent_edits(options),
    ]
    for outcome in outcomes:
        print_outcome(outcome)

    failed: list[PhaseOutcome] = [outcome for outcome in outcomes if outcome.status == FAILED]
    skipped: list[PhaseOutcome] = [outcome for outcome in outcomes if outcome.status == SKIPPED]
    print("")
    if failed:
        print(f"RESULT failed: {len(failed)} phase(s) did not hold the promise.")
        return 1
    if skipped:
        detail: str = ", ".join(outcome.name for outcome in skipped)
        if options.strict:
            print(f"RESULT failed: {detail} could not be verified because a route is missing.")
            return 1
        print(f"RESULT partial: {detail} skipped, the rest held the promise.")
        return 0
    print("RESULT passed: every concurrency promise held.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
