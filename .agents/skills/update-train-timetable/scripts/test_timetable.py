"""Offline regression tests for the timetable skill. Synthetic public interval fields only."""
import sys
import unittest
from datetime import date, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

sys.dont_write_bytecode = True
from dates import report
from draft import draft
from find import cached_paths, find
from query import (Intervals, check_interval, confirmed, payload, price_rows, sleeper,
                   ticket_rows, verify_plan)
from validate import minutes, parse_calls, review_sleep, validate_plan

D = date(2030, 12, 31)
NEXT = D + timedelta(days=1)


def trip(code, dep, arr, elapsed, bed=False, first=D):
    return dict(train=code, num=code + "00", depart=dep, arrive=arr, duration=elapsed,
                startDate=first.strftime("%Y%m%d"), seats="OFW" if bed else "34",
                seatInfo="O0F0W0" if bed else "3040", availability="预订")


def saved(*items):
    store = Intervals("unused", offline=True)
    for a, b, day, rows in items:
        rec = dict(origin=a, target=b, date=day.isoformat(), checked="test", trips=rows)
        store.records[a, b, day] = check_interval(rec, a, b, day)
    return store


class TimetableTests(unittest.TestCase):
    def setUp(self):
        self.bed = trip("K1", "19:00", "06:00", "11:00", True)
        self.feeder = trip("T2", "06:19", "08:35", "02:16", first=NEXT)
        self.store = saved(("成都东", "甲", D, [self.bed]), ("甲", "海安", NEXT, [self.feeder]))
        self.tables = {
            "K1": parse_calls(dict(source="https://example.org", stops=["成都东 — 19:00", "甲 06:00 —"])),
            "T2": parse_calls(dict(source="https://example.org", stops=["甲 — 06:19", "海安 08:35 —"]))}
        self.args = SimpleNamespace(date=D, direction="成都-海安", id="x", via=["甲"],
                                    trains=["K1", "T2"], codes=None, sleeper=1, tight=[])

    def test_next_day_and_flexible_arrival(self):
        result = find(self.store, D, "成都-海安", ["甲"])
        self.assertEqual(len(result["matches"]), 1)
        match = result["matches"][0]
        self.assertEqual((match["waits"], match["tight"], match["reviewSleep"]), ([19], [1], False))
        plan = draft(self.args, self.tables, [])["plan"]
        self.assertEqual(plan["segments"][2]["departDayOffset"], 1)
        self.assertTrue(plan["segments"][1]["tight"])
        verify_plan(plan, D, self.store)
        plan["segments"][1]["tight"] = False
        with self.assertRaises(ValueError):
            validate_plan(plan, self.tables)

    def test_start_station_date_can_precede_boarding(self):
        self.feeder["startDate"] = "20301231"
        result = find(self.store, D, "成都-海安", ["甲"])
        self.assertTrue(result["matches"])
        self.feeder.update(depart="05:59", duration="02:36")
        self.assertFalse(find(self.store, D, "成都-海安", ["甲"])["matches"])

    def test_reverse_two_transfers_and_same_train(self):
        store = saved(("海安", "乙", D, [trip("T3", "16:05", "17:00", "00:55")]),
                      ("乙", "甲", D, [trip("T4", "17:20", "18:25", "01:05")]),
                      ("甲", "成都东", D, [self.bed]))
        match = find(store, D, "海安-成都", ["乙", "甲"])["matches"][0]
        self.assertEqual((match["sleeper"], match["waits"], match["tight"]), (3, [20, 35], []))
        self.bed["num"] = "T400"
        self.assertFalse(find(store, D, "海安-成都", ["乙", "甲"])["matches"])

    def test_stop_table_does_not_prove_service(self):
        plan = draft(self.args, self.tables, [])["plan"]
        self.bed["availability"] = "列车停运"
        self.assertFalse(find(self.store, D, "成都-海安", ["甲"])["matches"])
        with self.assertRaises(ValueError):
            verify_plan(plan, D, self.store)
        self.store.records["成都东", "甲", D]["trips"] = []
        self.assertTrue(find(self.store, D, "成都-海安", ["甲"])["warnings"])
        with self.assertRaisesRegex(ValueError, "缓存缺失"):
            find(self.store, NEXT, "成都-海安", ["甲"])

    def test_wrong_station_and_raw_tokens(self):
        raw = [""] * 36
        raw[0], raw[12] = "not-public", "booking-data"
        raw[6:8] = ["AAA", "BBB"]
        data = {"result": ["|".join(raw)]}
        self.assertEqual(list(ticket_rows(data, "AAA", "CCC")), [])
        self.assertNotIn("not-public", str(list(ticket_rows(data, "AAA", "BBB"))))
        self.assertNotIn("booking-data", str(list(ticket_rows(data, "AAA", "BBB"))))
        price = [{"queryLeftNewDTO": dict(from_station_telecode="AAA", to_station_telecode="BBB")}]
        self.assertEqual(list(price_rows(price, "AAA", "CCC")), [])
        with self.assertRaises(ValueError):
            list(ticket_rows({"result": ["short"]}, "AAA", "BBB"))
        with self.assertRaises(ValueError):
            payload(SimpleNamespace(json=lambda: {"status": False, "data": {}}))

    def test_discover_requires_correct_boarding_dates(self):
        with TemporaryDirectory() as directory:
            cache = Path(directory)
            for a, b, day in [("成都东", "甲", D), ("甲", "海安", D), ("甲", "乙", NEXT),
                              ("乙", "海安", NEXT), ("海安", "乙", D), ("乙", "成都东", D)]:
                (cache / f"{a}-{b}-{day}.json").touch()
            self.assertEqual(cached_paths(cache, D, "成都-海安"), [("甲", "乙")])
            self.assertEqual(cached_paths(cache, D, "海安-成都"), [("乙",)])

    def test_review_instead_of_hard_cutoff(self):
        self.assertFalse(review_sleep(minutes("23:00"), minutes("06:00", 1)))
        self.assertTrue(review_sleep(minutes("23:01"), minutes("06:00", 1)))
        self.assertTrue(review_sleep(minutes("21:15"), minutes("05:59", 1)))
        self.bed.update(depart="23:01", duration="06:59")
        self.assertTrue(find(self.store, D, "成都-海安", ["甲"])["matches"][0]["reviewSleep"])

    def test_calendar_preview_does_not_convert_missing_records_to_empty_days(self):
        plan = draft(self.args, self.tables, [])["plan"]
        doc = dict(plans=[plan], calendar={})
        preview = report(doc, self.store, D, 1)[0]
        self.assertEqual(preview["additions"], [D.isoformat()])
        self.assertEqual(doc["calendar"], {})
        doc["calendar"][D.isoformat()] = ["x"]
        self.bed["availability"] = "列车停运"
        preview = report(doc, self.store, D, 1)[0]
        self.assertIn(D.isoformat(), preview["review"])
        self.assertEqual(preview["matched"], [])
        del self.store.records["甲", "海安", NEXT]
        with self.assertRaisesRegex(ValueError, "缓存缺失"):
            report(doc, self.store, D, 1)

    def test_inventory_and_seat_type_are_different(self):
        self.bed["bed"] = "无"
        self.assertTrue(confirmed(self.bed) and sleeper(self.bed))
        self.assertFalse(sleeper(self.feeder))
        self.bed.update(seats="34", seatInfo="3040")
        self.assertFalse(find(self.store, D, "成都-海安", ["甲"])["matches"])
        self.assertFalse(confirmed(dict(flag="1", status="")))
        self.assertFalse(confirmed(dict(availability="明日起售")))


if __name__ == "__main__":
    unittest.main()
