"""Local-only smoke/load profile using synthetic ATS data."""
from urllib.parse import urlsplit

from locust import HttpUser, constant_pacing, task


class HirePilotLocalUser(HttpUser):
    wait_time = constant_pacing(0.5)

    @task(4)
    def board_lookup(self):
        parsed = urlsplit(self.host)
        origin = f"{parsed.scheme}://{parsed.netloc}"
        with self.client.post(
            "/api/jobs",
            json={"provider": "greenhouse", "slug": "fixture-board"},
            headers={"Origin": origin, "X-HirePilot": "1"},
            name="POST /api/jobs [synthetic board]",
            catch_response=True,
        ) as response:
            if response.status_code != 200:
                response.failure(f"HTTP {response.status_code}: {response.text[:120]}")

    @task
    def dashboard(self):
        self.client.get("/", name="GET / [dashboard]")

    @task
    def board_catalog(self):
        self.client.get("/boards.js", name="GET /boards.js [catalog]")
