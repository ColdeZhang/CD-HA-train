#!/usr/bin/env python3
"""只读预览已登记模板在新窗口中的证据交集。缺少区间记录时停止，不替换日历。"""
import argparse
import json
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

sys.dont_write_bytecode = True
from query import Intervals, ZONE, verify_plan
from validate import check, read


def report(doc, store, start, days=14):
    results = []
    for p in doc["plans"]:
        key = p["id"]
        matched, additions, review = [], [], {}
        for i in range(days):
            day = start + timedelta(days=i)
            iso = day.isoformat()
            registered = key in doc["calendar"].get(iso, [])
            # Even if one train is absent, missing evidence for other legs must be reported.
            for leg in p["segments"][::2]:
                boarding = day + timedelta(days=leg["departDayOffset"])
                store.get(leg["from"], leg["to"], boarding)
            try:
                verify_plan(p, day, store)
            except ValueError as exc:
                if registered:
                    review[iso] = str(exc)
                continue
            matched.append(iso)
            if not registered:
                additions.append(iso)
        results.append(dict(id=key, matched=matched, additions=additions, review=review))
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path, help="已完成逐日区间核对的临时目录")
    parser.add_argument("--start", type=date.fromisoformat, default=datetime.now(ZONE).date())
    parser.add_argument("--days", type=int, choices=range(1, 15), default=14)
    parser.add_argument("--id", help="只核对一个方案 id")
    args = parser.parse_args()
    doc = read("train-plans.json")
    if args.id:
        doc["plans"] = [p for p in doc["plans"] if p["id"] == args.id]
        check(len(doc["plans"]) == 1, "方案 id 不存在或重复")
    rows = report(doc, Intervals(args.cache, offline=True), args.start, args.days)
    for item in rows:
        print(json.dumps(item, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError) as exc:
        sys.exit(f"不能生成日期预览，请补查。{exc}")
