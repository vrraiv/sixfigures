"""download.fetch keeps a file only when all of it arrived, and download.trreb tells a report
that isn't posted yet (HTTP 404) from one it couldn't reach.

    python -m unittest discover -s pipeline/tests
"""
import contextlib
import http.server
import io
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import download  # noqa: E402

BODY = b"%PDF" + b"x" * 5000


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/whole":
            self.send_response(200)
            self.send_header("Content-Length", str(len(BODY)))
            self.end_headers()
            self.wfile.write(BODY)
        elif path == "/cut-short":  # says 1,000,000 bytes, sends 5,004, hangs up
            self.send_response(200)
            self.send_header("Content-Length", "1000000")
            self.end_headers()
            self.wfile.write(BODY)
        elif path == "/moved":
            self.send_error(500)
        else:
            self.send_error(404)

    def log_message(self, *args):
        pass


def quiet(fn, *args, **kwargs):
    with contextlib.redirect_stdout(io.StringIO()):
        return fn(*args, **kwargs)


class Server(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = http.server.HTTPServer(("127.0.0.1", 0), Handler)
        cls.base = f"http://127.0.0.1:{cls.server.server_address[1]}"
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        # the test server is on this machine: don't send its requests through a proxy
        cls.enterClassContext(mock.patch.dict("os.environ", {"no_proxy": "127.0.0.1", "NO_PROXY": "127.0.0.1"}))

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))


class Fetch(Server):
    def test_a_whole_file_is_kept(self):
        dest = self.dir / "a.pdf"
        self.assertTrue(quiet(download.fetch, f"{self.base}/whole", dest, b"%PDF"))
        self.assertEqual(dest.read_bytes(), BODY)

    def test_a_file_that_changed_size_on_disk_is_not_trusted(self):
        dest, other = self.dir / "a.pdf", self.dir / "older.pdf"
        quiet(download.fetch, f"{self.base}/whole", dest, b"%PDF")
        self.assertTrue(download.intact(dest))
        dest.write_bytes(BODY[:100])  # cut short after the download: still starts with %PDF
        self.assertFalse(quiet(download.intact, dest))
        other.write_bytes(BODY[:100])  # on disk from before sizes were recorded: taken as it is
        self.assertTrue(download.intact(other))
        quiet(download.fetch, f"{self.base}/whole", dest, b"%PDF")  # fetched again, it is whole
        self.assertTrue(download.intact(dest))

    def test_a_file_cut_short_is_not_kept(self):
        dest, errors = self.dir / "a.pdf", []
        self.assertFalse(quiet(download.fetch, f"{self.base}/cut-short", dest, b"%PDF", errors=errors))
        self.assertFalse(dest.exists())
        self.assertFalse(dest.with_name("a.pdf.part").exists())
        self.assertIn("incomplete", str(errors[0]))

    def test_the_wrong_kind_of_file_is_not_kept(self):
        dest = self.dir / "a.zip"
        self.assertFalse(quiet(download.fetch, f"{self.base}/whole", dest, b"PK"))
        self.assertFalse(dest.exists())

    def test_the_reason_for_a_failure_is_passed_back(self):
        errors = []
        quiet(download.fetch, f"{self.base}/absent", self.dir / "a.pdf", b"%PDF", errors=errors)
        self.assertEqual([e.code for e in errors], [404])


class Trreb(Server):
    """community.csv ends at 2025 Q3 and "today" is February 2026: the one quarter to ask for is 2025 Q4."""

    def run_trreb(self, path):
        done = self.dir / "community.csv"
        done.write_text("year,q\n2025,3\n")
        today = mock.Mock(tm_year=2026, tm_mon=2)  # the last finished quarter is 2025 Q4
        with mock.patch.object(download, "TRREB_DONE", done), mock.patch.object(download, "TRREB_DIR", self.dir / "reports"), \
                mock.patch.object(download, "TRREB_URL", f"{self.base}/{path}?{{y}}{{q}}{{r}}"), \
                mock.patch.object(download.time, "localtime", return_value=today), mock.patch.object(download.time, "sleep"):
            return quiet(download.trreb)

    def test_a_404_is_a_quarter_not_posted_yet(self):
        self.assertEqual(self.run_trreb("absent"), ([], []))

    def test_any_other_failure_is_reported(self):
        got, failed = self.run_trreb("moved")
        self.assertEqual(got, [])
        self.assertEqual([name for name, _ in failed], ["TRREB 2025 Q4"])

    def test_a_posted_quarter_is_fetched(self):
        got, failed = self.run_trreb("whole")
        self.assertEqual((got, failed), (["2025 Q4"], []))
        self.assertEqual(len(list((self.dir / "reports").glob("*.pdf"))), 3)


class BikeShareRollover(unittest.TestCase):
    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))

    def test_current_year_zip_waits_when_not_posted_yet_but_older_or_renamed_fails(self):
        self.assertIn("toronto_bikeshare_2027.zip", download.TORONTO)
        self.assertIn("toronto_bikeshare_2027.zip", download.ON_REQUEST)
        res_early_2027 = {"bikeshare-ridership-2026.zip": "https://example.test/2026.zip"}
        with mock.patch.object(download, "RAW", self.dir), \
                mock.patch.object(download, "ckan_resources", return_value=res_early_2027), \
                mock.patch.object(download.time, "localtime", return_value=mock.Mock(tm_year=2027)):
            self.assertEqual(quiet(download.toronto_file, "toronto_bikeshare_2027.zip", fresh=True), (True, ""))
            # A prior year missing, or a renamed resource pattern, still stops the run.
            ok, _ = quiet(download.toronto_file, "toronto_bikeshare_2025.zip", fresh=True)
            self.assertFalse(ok)
        with mock.patch.object(download, "RAW", self.dir), \
                mock.patch.object(download, "ckan_resources", return_value={"Some New Name 2026.zip": "https://example.test/x"}), \
                mock.patch.object(download.time, "localtime", return_value=mock.Mock(tm_year=2027)):
            ok, _ = quiet(download.toronto_file, "toronto_bikeshare_2027.zip", fresh=True)
            self.assertFalse(ok)

    def test_bike_years_keeps_prior_year_through_april_and_until_december_is_committed(self):
        import datetime as dt
        import data_refresh

        cm = self.dir / "city_month.csv"
        cm.write_text("month,trips\n2025-12,100\n2026-09,200\n")
        self.assertEqual(data_refresh.bike_years(dt.date(2026, 12, 18), cm), [2026])
        self.assertEqual(data_refresh.bike_years(dt.date(2027, 1, 18), cm), [2026, 2027])
        self.assertEqual(data_refresh.bike_years(dt.date(2027, 4, 18), cm), [2026, 2027])
        # Even in May, if 2026-12 hasn't landed yet, 2026 stays in the refresh list.
        self.assertEqual(data_refresh.bike_years(dt.date(2027, 5, 18), cm), [2026, 2027])
        cm.write_text("month,trips\n2025-12,100\n2026-12,200\n2027-03,300\n")
        self.assertEqual(data_refresh.bike_years(dt.date(2027, 5, 18), cm), [2027])


if __name__ == "__main__":
    unittest.main()
