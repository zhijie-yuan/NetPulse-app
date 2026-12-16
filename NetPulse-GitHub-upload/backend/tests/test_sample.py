"""Exercise the dashboard's sample CSV against the real API and a temporary database."""

from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from fastapi.testclient import TestClient

from app.main import create_app


SAMPLE = Path(__file__).resolve().parents[2] / "frontend" / "public" / "sample-network.csv"
ENDPOINT = "/api/analyses"


class SampleUploadTest(TestCase):
    def test_rejected_upload_preserves_saved_report_across_restart(self):
        sample = SAMPLE.read_text(encoding="utf-8")
        # Change only the final packet_loss field. All preceding rows are valid.
        invalid = sample.rstrip().rsplit(",", 1)[0] + ",101\n"

        with TemporaryDirectory() as folder:
            db = str(Path(folder) / "demo.sqlite3")
            with TestClient(create_app(db)) as client:
                saved = client.post(ENDPOINT, files={"file": (SAMPLE.name, sample)})
                self.assertEqual(saved.status_code, 201)
                report = saved.json()
                self.assertEqual(report["row_count"], 12)
                self.assertEqual(report["summary"]["latency"]["maximum"], 42)
                self.assertAlmostEqual(report["summary"]["download_speed"]["average"], 227.5)

                rejected = client.post(ENDPOINT, files={"file": ("invalid.csv", invalid)})
                self.assertEqual(rejected.status_code, 422)
                self.assertIn("packet_loss", rejected.json()["detail"])

                history = client.get(ENDPOINT)
                self.assertEqual(history.status_code, 200)
                self.assertEqual([row["id"] for row in history.json()], [report["id"]])

            with TestClient(create_app(db)) as restarted:
                restored = restarted.get(f"{ENDPOINT}/{report['id']}")
                self.assertEqual(restored.status_code, 200)
                self.assertEqual(restored.json(), report)
