"""Run a repeatable local benchmark against synthetic ATS fixtures only."""
import argparse
import csv
import json
import os
import pathlib
import subprocess
import sys
import time
import urllib.request
import socket

import psutil

ROOT = pathlib.Path(__file__).resolve().parents[2]
LOAD_DIR = pathlib.Path(__file__).resolve().parent


def read_json(url):
    with urllib.request.urlopen(url, timeout=1) as response:
        return json.loads(response.read())


def wait_for(url, process):
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError(f"service exited with status {process.returncode}")
        try:
            read_json(url)
            return
        except Exception:
            time.sleep(0.1)
    raise TimeoutError(f"service did not become ready: {url}")


def rows_from(path):
    with open(path, newline="", encoding="utf-8") as file:
        return list(csv.DictReader(file))


def local_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--users", type=int, default=15)
    parser.add_argument("--spawn-rate", type=float, default=3)
    parser.add_argument("--duration", type=int, default=30)
    parser.add_argument("--output", default="/private/tmp/hirepilot-benchmark")
    parser.add_argument("--server-python")
    parser.add_argument("--cache-mode", choices=("off", "on"), default="on")
    args = parser.parse_args()
    server_python = args.server_python or str(ROOT / ".venv" / "bin" / "python")
    if not pathlib.Path(server_python).is_file():
        server_python = sys.executable
    prefix = pathlib.Path(args.output)
    prefix.parent.mkdir(parents=True, exist_ok=True)
    for suffix in ("_stats.csv", "_failures.csv", "_exceptions.csv"):
        pathlib.Path(str(prefix) + suffix).unlink(missing_ok=True)

    app_port = local_port()
    fixture_port = local_port()
    app_origin = f"http://127.0.0.1:{app_port}"
    fixture_url = f"http://127.0.0.1:{fixture_port}"
    env = os.environ.copy()
    env.update({
        "HIREPILOT_ENABLE_TEST_ATS": "1",
        "HIREPILOT_TEST_ATS_BASE_URL": fixture_url,
        "HIREPILOT_DISABLE_DISCOVERY_CACHE": "1" if args.cache_mode == "off" else "0",
        "HIREPILOT_FIXTURE_PORT": str(fixture_port),
        "HIREPILOT_BIND_HOST": "127.0.0.1",
        "HIREPILOT_ALLOWED_HOST": f"127.0.0.1:{app_port}",
        "HIREPILOT_PORT": str(app_port),
    })
    fixture = subprocess.Popen([sys.executable, str(LOAD_DIR / "fixture_ats.py")], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    server = subprocess.Popen([server_python, "server.py"], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        wait_for(fixture_url + "/__stats", fixture)
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            if server.poll() is not None:
                raise RuntimeError(f"server exited with status {server.returncode}")
            try:
                with urllib.request.urlopen(app_origin + "/", timeout=1):
                    break
            except Exception:
                time.sleep(0.1)
        else:
            raise TimeoutError("HirePilot local service did not become ready")

        command = [
            sys.executable, "-m", "locust", "-f", str(LOAD_DIR / "locustfile.py"),
            "--headless", "--host", app_origin,
            "--users", str(args.users), "--spawn-rate", str(args.spawn_rate),
            "--run-time", f"{args.duration}s", "--only-summary", "--csv", str(prefix),
        ]
        locust = subprocess.Popen(command, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        app_process = psutil.Process(server.pid)
        app_process.cpu_percent(interval=None)
        max_rss = 0
        cpu_samples = []
        while locust.poll() is None:
            try:
                max_rss = max(max_rss, app_process.memory_info().rss)
                cpu_samples.append(app_process.cpu_percent(interval=None))
            except psutil.Error:
                pass
            time.sleep(0.1)
        output, _ = locust.communicate()
        print(output, end="")
        rows = rows_from(str(prefix) + "_stats.csv")
        stats = next(row for row in rows if row.get("Name") == "Aggregated")
        board = next(row for row in rows if row.get("Name") == "POST /api/jobs [synthetic board]")
        fixture_calls = read_json(fixture_url + "/__stats")["requests"]
        total_requests = int(stats["Request Count"])
        board_requests = int(board["Request Count"])
        board_failures = int(board["Failure Count"])
        cache_effectiveness = (1 - fixture_calls / board_requests) if board_requests else 0
        result = {
            "scenario": "local-only synthetic ATS + dashboard GETs",
            "cache_mode": args.cache_mode,
            "users": args.users,
            "duration_seconds": args.duration,
            "requests": total_requests,
            "throughput_requests_per_second": float(stats["Requests/s"]),
            "p50_ms": float(stats["50%"]),
            "p95_ms": float(stats["95%"]),
            "p99_ms": float(stats["99%"]),
            "failures": int(stats["Failure Count"]),
            "failure_rate": (int(stats["Failure Count"]) / total_requests) if total_requests else 0,
            "board_requests": board_requests,
            "board_throughput_requests_per_second": float(board["Requests/s"]),
            "board_p50_ms": float(board["50%"]),
            "board_p95_ms": float(board["95%"]),
            "board_p99_ms": float(board["99%"]),
            "board_failures": board_failures,
            "board_failure_rate": (board_failures / board_requests) if board_requests else 0,
            "server_peak_rss_mb": round(max_rss / (1024 * 1024), 2),
            "server_average_cpu_percent": round(sum(cpu_samples) / len(cpu_samples), 2) if cpu_samples else None,
            "server_peak_cpu_percent": round(max(cpu_samples), 2) if cpu_samples else None,
            "server_cpu_sample_count": len(cpu_samples),
            "synthetic_ats_fixture_calls": fixture_calls,
            "cache_effectiveness": cache_effectiveness,
            "locust_exit_code": locust.returncode,
            "locust_csv_prefix": str(prefix),
        }
        summary_path = pathlib.Path(str(prefix) + "_summary.json")
        summary_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(result, indent=2))
        if locust.returncode:
            raise RuntimeError(f"Locust recorded load failures; summary saved to {summary_path}")
    finally:
        for process in (server, fixture):
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()


if __name__ == "__main__":
    main()
