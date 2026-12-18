"""download.fetch keeps a file only when all of it arrived, and download.trreb tells a report
that isn't posted yet (HTTP 404) from one it couldn't reach.

    python -m unittest discover -s pipeline/tests
"""
import contextlib
import http.server
import io
import json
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
        res_early = {"bikeshare-ridership-2026.zip": "https://example.test/2026.zip"}
        with mock.patch.object(download, "RAW", self.dir), \
                mock.patch.object(download, "ckan_resources", return_value=res_early), \
                mock.patch.object(download, "current_year", return_value=2027):
            # Both fresh=True (scheduled refresh) and fresh=False (make bikeshare) wait cleanly.
            self.assertEqual(quiet(download.toronto_file, "toronto_bikeshare_2027.zip", fresh=True), (True, ""))
            self.assertEqual(quiet(download.toronto_file, "toronto_bikeshare_2027.zip", fresh=False), (True, ""))
            ok, _ = quiet(download.toronto_file, "toronto_bikeshare_2025.zip", fresh=True)
            self.assertFalse(ok)
        res_renamed = {"Some New Name 2026.zip": "https://example.test/x"}
        with mock.patch.object(download, "RAW", self.dir), \
                mock.patch.object(download, "ckan_resources", return_value=res_renamed), \
                mock.patch.object(download, "current_year", return_value=2027):
            ok, _ = quiet(download.toronto_file, "toronto_bikeshare_2027.zip", fresh=True)
            self.assertFalse(ok)

    def test_ckan_resources_keeps_first_url_when_name_repeats(self):
        payload = b'{"result":{"resources":[{"name":"dup.csv","url":"https://a"},{"name":"dup.csv","url":"https://b"}]}}'
        fake_resp = contextlib.nullcontext(io.BytesIO(payload))
        with mock.patch.object(download.urllib.request, "urlopen", return_value=fake_resp):
            self.assertEqual(download.ckan_resources("pkg"), {"dup.csv": "https://a"})

    def test_bike_years_keeps_incomplete_prior_years_and_handles_missing_csv(self):
        import datetime as dt
        import data_refresh

        absent = self.dir / "absent.csv"
        self.assertEqual(data_refresh.bike_years(dt.date(2027, 2, 18), absent), [2026, 2027])
        self.assertEqual(data_refresh.bike_years(dt.date(2027, 6, 18), absent), [2027])

        cm = self.dir / "city_month.csv"
        months_2025 = [f"2025-{m:02d},100" for m in range(1, 13)]
        months_2026_to_09 = [f"2026-{m:02d},200" for m in range(1, 10)]
        cm.write_text("month,trips\n" + "\n".join(months_2025 + months_2026_to_09) + "\n")
        self.assertEqual(data_refresh.bike_years(dt.date(2026, 12, 18), cm), [2026])
        self.assertEqual(data_refresh.bike_years(dt.date(2027, 1, 18), cm), [2026, 2027])
        # Even in June 2027, if 2026 is missing any month (e.g. Oct-Dec), 2026 stays in the list.
        self.assertEqual(data_refresh.bike_years(dt.date(2027, 6, 18), cm), [2026, 2027])

        months_2026_full = [f"2026-{m:02d},200" for m in range(1, 13)]
        cm.write_text("month,trips\n" + "\n".join(months_2025 + months_2026_full + ["2027-03,300"]) + "\n")
        self.assertEqual(data_refresh.bike_years(dt.date(2027, 6, 18), cm), [2027])

    def test_bikeshare_allows_gap_in_read_year_but_stops_on_unread_year_gap(self):
        import bikeshare
        import pandas as pd

        city = pd.DataFrame({"month": ["2026-11", "2027-01"], "trips": [100, 120], "member": [80, 90],
                             "casual": [20, 30], "round": [2, 3], "ebike": [10, 12], "modelled": [100, 120], "minutes": [9, 9]})
        station = pd.DataFrame({"month": ["2026-11", "2027-01"], "station": [7000, 7000],
                                "starts": [100, 120], "ends": [100, 120], "member": [80, 90], "casual": [20, 30]})
        profile = pd.DataFrame({"year": [2026, 2027], "weekend": [0, 0], "hour": [8, 8],
                                "member": [10, 12], "casual": [2, 3], "days": [20, 20]})
        prev = pd.DataFrame({"station": [7000], "name": ["Bay / King"], "lat": [43.65], "lon": [-79.38],
                             "capacity": [20], "listed": ["2026-11-01"], "by": ["list"]})
        raw, out = self.dir / "raw", self.dir / "out"
        raw.mkdir()
        out.mkdir()
        (raw / "toronto_bikeshare_2026.zip").write_bytes(b"PK")
        (raw / "toronto_bikeshare_2027.zip").write_bytes(b"PK")

        # 2026 wasn't read: must stop rather than report a false gap.
        with mock.patch.object(bikeshare, "RAW", raw), mock.patch.object(bikeshare, "OUT", out):
            with self.assertRaises(SystemExit) as stop:
                quiet(bikeshare.stations, city, station, profile, prev, {}, {2027: mock.Mock(short=0, unread=0)}, [2027], 0)
            self.assertIn("2026-12", str(stop.exception))

        # Both 2026 and 2027 were read from source zips and 2026-12 genuinely isn't there: keep the gap.
        read_both = {2026: mock.Mock(short=0, unread=0), 2027: mock.Mock(short=0, unread=0)}
        empty_live = pd.DataFrame(columns=["station", "name", "lat", "lon", "capacity", "listed"])
        with mock.patch.object(bikeshare, "RAW", raw), mock.patch.object(bikeshare, "OUT", out), \
                mock.patch.object(bikeshare, "live_stations", return_value=empty_live), \
                mock.patch.object(bikeshare, "by_intersection", return_value=pd.DataFrame(columns=["lat", "lon"])), \
                mock.patch.object(bikeshare, "neighbourhood", return_value=pd.Series([1], index=[0], dtype="Int64")):
            rc = quiet(bikeshare.stations, city, station, profile, prev, {}, read_both, [2026, 2027], 0)
        self.assertEqual(rc, 0)
        manifest = json.loads((out / "manifest.json").read_text())
        self.assertEqual(manifest["missing_months"], ["2026-12"])
        self.assertEqual(sorted(manifest["files"]), ["toronto_bikeshare_2026.zip", "toronto_bikeshare_2027.zip"])

    def test_station_columns_fall_back_without_mixing_types(self):
        # With Bike Share's live list unreadable, every column comes from the committed table.
        # Filling a missing float column with text is deprecated in pandas 3 (an error in 4).
        import warnings
        import bikeshare
        import pandas as pd

        keys = pd.Series([7000, 7001, 7002])
        live = pd.DataFrame(columns=["station", "name", "lat", "listed"]).set_index("station")
        names = {7002: "Queen / Spadina"}
        prev = pd.DataFrame({"station": [7000, 7001], "name": ["Bay / King", "Front / Yonge"], "lat": [43.65, None],
                             "listed": ["2026-11-01", "2026-10-01"]}).set_index("station")
        with warnings.catch_warnings():
            warnings.simplefilter("error")
            name = bikeshare.first_known(keys, live.get("name"), names, prev.get("name"))
            lat = bikeshare.first_known(keys, live.get("lat"), prev.get("lat"))
            listed = bikeshare.first_known(keys, live.get("listed"), None, prev.get("listed"))
        self.assertEqual(name.tolist(), ["Bay / King", "Front / Yonge", "Queen / Spadina"])
        self.assertEqual(lat.dtype, "float64")
        self.assertEqual(lat.isna().tolist(), [False, True, True])
        self.assertEqual(listed.tolist()[:2], ["2026-11-01", "2026-10-01"])
        self.assertTrue(pd.isna(listed.iloc[2]))
        # The live list wins where it has a value.
        on_list = pd.DataFrame({"station": [7001], "name": ["Front St W / Yonge St"]}).set_index("station")
        self.assertEqual(bikeshare.first_known(keys, on_list.get("name"), names, prev.get("name")).tolist(),
                         ["Bay / King", "Front St W / Yonge St", "Queen / Spadina"])

    def test_bikeshare_main_waits_when_requested_year_zip_not_yet_on_disk(self):
        import bikeshare
        import pandas as pd

        raw, out = self.dir / "raw", self.dir / "out"
        raw.mkdir()
        out.mkdir()
        pd.DataFrame({"month": ["2026-11", "2026-12"], "trips": [100, 90], "member": [80, 70],
                      "casual": [20, 20], "round": [2, 2], "ebike": [10, 9], "modelled": [100, 90], "minutes": [9, 8]}).to_csv(out / "city_month.csv", index=False)
        pd.DataFrame({"month": ["2026-11", "2026-12"], "station": [7000, 7000],
                      "starts": [100, 90], "ends": [100, 90], "member": [80, 70], "casual": [20, 20]}).to_csv(out / "station_month.csv", index=False)
        pd.DataFrame({"year": [2026], "weekend": [0], "hour": [8], "member": [10], "casual": [2], "days": [40]}).to_csv(out / "profile.csv", index=False)
        pd.DataFrame({"station": [7000], "name": ["Bay / King"], "lat": [43.65], "lon": [-79.38],
                      "capacity": [20], "nbhd_id": [1], "first": ["2026-11"], "last": ["2026-12"],
                      "listed": ["2026-11-01"], "by": ["list"]}).to_csv(out / "stations.csv", index=False)

        empty_live = pd.DataFrame(columns=["station", "name", "lat", "lon", "capacity", "listed"])
        with mock.patch.object(bikeshare, "RAW", raw), mock.patch.object(bikeshare, "OUT", out), \
                mock.patch.object(bikeshare, "current_year", return_value=2027), \
                mock.patch.object(bikeshare, "live_stations", return_value=empty_live), \
                mock.patch.object(bikeshare, "by_intersection", return_value=pd.DataFrame(columns=["lat", "lon"])), \
                mock.patch.object(bikeshare, "neighbourhood", return_value=pd.Series([1], index=[0], dtype="Int64")):
            # May+: bike_years passes ["2027"], 2027.zip isn't on disk yet -> keeps committed trip tables and exits 0.
            self.assertEqual(quiet(bikeshare.main, ["2027"]), 0)
            self.assertEqual(list(pd.read_csv(out / "city_month.csv").month), ["2026-11", "2026-12"])
            # A past or mistyped year passed by hand without its zip still stops loudly.
            with self.assertRaises(SystemExit):
                quiet(bikeshare.main, ["2026"])
            # Cold run with no arguments and no zips still stops.
            with self.assertRaises(SystemExit):
                quiet(bikeshare.main, [])


if __name__ == "__main__":
    unittest.main()
