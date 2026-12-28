"""Remove expired departure dates and unreferenced routes after refreshing the calendar."""
import argparse
import json
import sys
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

sys.dont_write_bytecode = True
from validate import DATA, check, read


def prune(doc, tables, today):
    calendar = {d: ids for d, ids in sorted(doc["calendar"].items()) if d >= today.isoformat()}
    expected = [(today + timedelta(days=i)).isoformat() for i in range(14)]
    check(all(d in calendar for d in expected), "请先补齐未来 14 天，再清理过期数据")
    used = {key for ids in calendar.values() for key in ids}
    plans = [p for p in doc["plans"] if p["id"] in used]
    check(used and used == {p["id"] for p in plans}, "日历为空或引用未知方案")
    keys = {s.get("stopsKey", s["train"].split("/")[0]) for p in plans for s in p["segments"][::2]}
    check(keys <= tables.keys(), "缺少停站表")
    return {**doc, "calendar": calendar, "plans": plans}, {k: v for k, v in tables.items() if k in keys}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="写入清理结果，默认只预览")
    args = parser.parse_args()
    doc, tables = read("train-plans.json"), read("train-stops.json")
    today = datetime.now(ZoneInfo("Asia/Shanghai")).date()
    new, stops = prune(doc, tables, today)
    print("删除日期", sorted(doc["calendar"].keys() - new["calendar"].keys()))
    print("删除方案", sorted({p["id"] for p in doc["plans"]} - {p["id"] for p in new["plans"]}))
    print("删除停站表", sorted(tables.keys() - stops.keys()))
    if args.write:
        for name, data in [("train-plans.json", new), ("train-stops.json", stops)]:
            path = DATA / name
            tmp = path.with_suffix(".tmp")
            tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            tmp.replace(path)
