#!/usr/bin/env python3
"""Validate CD-HA schedules offline using Python 3.9+ (standard library)."""
import argparse
import json
import re
import sys
from datetime import date, timedelta
from pathlib import Path

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[4]
DATA = ROOT / "data"
ENDPOINTS = {"成都-海安": ("成都东", "海安"), "海安-成都": ("海安", "成都东")}
TIGHT_MINUTES = 20


def check(ok, message):
    if not ok:
        raise ValueError(message)


def unique(pairs):
    result = {}
    for key, value in pairs:
        check(key not in result, f"重复的 JSON 键 {key}")
        result[key] = value
    return result


def read(name):
    text = (DATA / name).read_text(encoding="utf-8")
    check("<" not in text, f"{name} 不允许嵌入 HTML")
    return json.loads(text, object_pairs_hook=unique)


def minutes(clock, offset=0):
    check(re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", clock), f"时刻错误 {clock}")
    check(type(offset) is int and offset >= 0, f"日期偏移错误 {offset}")
    return offset * 1440 + int(clock[:2]) * 60 + int(clock[3:])


def review_sleep(start, end):
    """Prompt a human review near the edges of the night, without hard clock cutoffs."""
    return start > minutes("23:00") or end < minutes("06:00", 1)


def signature(plan):
    return tuple((s["train"], s["from"], s["to"], s["depart"], s["arrive"],
                  s["departDayOffset"], s["arriveDayOffset"]) for s in plan["segments"][::2])


def parse_calls(train):
    rows = train["stops"]
    check(len(rows) >= 2, "全程至少两站")
    check(train["source"].startswith("https://"), "缺少 HTTPS 来源")
    calls, last = {}, None
    for i, line in enumerate(rows):
        name, arr, dep = line.split(" ")
        check(name and name not in calls, f"空站名或重复站 {name}，检查首个匹配逻辑")
        check((arr == "—") == (i == 0) and (dep == "—") == (i == len(rows)-1),
              f"{name} 始发或终到时刻格式错误")
        times = []
        for raw in (arr, dep):
            if raw == "—":
                times.append(None)
                continue
            t = minutes(raw)
            while last is not None and t < last:
                t += 1440
            if not times and last is not None:
                check(t > last, f"到达 {name} 的区间时长为零")
            last = t
            times.append(t)
        calls[name] = times
    return calls


def validate_plan(p, tables):
    check(not {"weekdays", "candidateWeekdays", "validFrom", "validTo"}.intersection(p), "只允许日历指定日期")
    legs = p["segments"]
    check(len(legs) in (3, 5), "当前地图支持一至两次换乘")
    origin, target = ENDPOINTS[p["direction"]]
    check(p["depart"]["station"] == origin and p["arrive"]["station"] == target, "方向不符")
    check(p["depart"]["dayOffset"] == 0 and p["arrive"]["dayOffset"] == 1, "需核对跨夜日期")
    previous = minutes(p["depart"]["time"])
    station = origin
    sleepers = 0
    for i, leg in enumerate(legs):
        if i % 2:
            check("train" not in leg and leg["transferAt"] == station, f"换乘站不符 {station}")
            wait = leg["waitMinutes"]
            check(type(wait) is int and wait > 0, f"{station} 换乘时间无效")
            check(type(leg.get("tight", False)) is bool, "tight 必须为布尔值")
            check(wait >= TIGHT_MINUTES or leg.get("tight"), f"{station} 换乘不足 {TIGHT_MINUTES} 分钟，需标记 tight")
            previous += wait
            continue
        code = leg["train"]
        key = leg.get("stopsKey", code.split("/")[0])
        check("transferAt" not in leg and leg["from"] == station, f"{code} 上车站与前段不符")
        a = minutes(leg["depart"], leg["departDayOffset"])
        b = minutes(leg["arrive"], leg["arriveDayOffset"])
        check(a == previous and b > a, f"{code} 发到时刻、偏移或前段换乘分钟数不符")
        check(type(leg["sleeper"]) is bool, f"{code} sleeper 必须为布尔值")
        if leg["sleeper"]:
            check(a < 1440 <= b, "动卧必须跨夜")
        sleepers += leg["sleeper"]
        calls = tables[key]
        board, alight = calls[station][1], calls[leg["to"]][0]
        check(board is not None and alight is not None and (a-board) % 1440 == 0
              and b-a == alight-board, f"{code} 与 {key} 全程停站表不符")
        station, previous = leg["to"], b
    check(sleepers == 1, "需有一段夜间动卧")
    check(station == target and previous == minutes(p["arrive"]["time"], 1), "末站或到达时刻不符")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, help="额外按实际乘车日比对本轮 12306 区间记录，不联网")
    args = parser.parse_args()
    doc = read("train-plans.json")
    meta = doc["meta"]
    check(meta["timezone"] == "Asia/Shanghai", "时区应为 Asia/Shanghai")
    start = date.fromisoformat(meta["version"])
    check(meta["source"].startswith("https://kyfw.12306.cn/"), "请记录铁路查询来源")
    expected = [(start + timedelta(days=i)).isoformat() for i in range(14)]
    check(list(doc["calendar"]) == expected, "日历必须从更新日开始按顺序覆盖连续 14 天")
    tables, plans, errors = {}, {}, []
    for key, train in read("train-stops.json").items():
        try:
            tables[key] = parse_calls(train)
        except (KeyError, ValueError, TypeError, AttributeError) as exc:
            errors.append(f"{key} 停站表错误 {exc}")
    for p in doc["plans"]:
        name = p.get("id", "")
        try:
            check(name and name not in plans, "缺少或重复 id")
            plans[name] = p
            validate_plan(p, tables)
            night = next(s for s in p["segments"][::2] if s["sleeper"])
            if review_sleep(minutes(night["depart"]), minutes(night["arrive"], 1)):
                print(f"请复核 {name} 的睡眠时间，动卧 {night['depart']} 至次日 {night['arrive']}。", file=sys.stderr)
        except (KeyError, ValueError, TypeError, AttributeError) as exc:
            errors.append(f"{name} {type(exc).__name__} {exc}")
    check(doc["plans"] and not errors, "\n".join(errors) or "无方案")
    ids = set(plans)
    if args.cache:
        from query import Intervals, verify_plan
        store = Intervals(args.cache, offline=True)
    referenced = set()
    for day, routes in doc["calendar"].items():
        check(isinstance(routes, list) and len(routes) == len(set(routes)), f"{day} 方案重复或格式错误")
        check(set(routes) <= ids, f"{day} 未知方案 {set(routes)-ids}")
        check(len({signature(plans[key]) for key in routes}) == len(routes), f"{day} 相同行程重复登记")
        if args.cache:
            for key in routes:
                try:
                    verify_plan(plans[key], date.fromisoformat(day), store)
                except ValueError as exc:
                    errors.append(f"{day} {key} {exc}")
        referenced.update(routes)
    check(not errors, "\n".join(errors))
    check(ids == referenced, f"未使用方案 {ids-referenced}")
    used = {s.get("stopsKey", s["train"].split("/")[0]) for p in doc["plans"] for s in p["segments"][::2]}
    check(used == set(tables), f"未使用停站表 {set(tables)-used}")
    if args.cache:
        print(f"已与本轮区间记录比对 {sum(map(len, doc['calendar'].values()))} 条日历行程。")
    print(f"通过：{len(ids)} 套方案，{len(tables)} 份停站表，{sum(map(len, tables.values()))} 条停站记录。")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError) as exc:
        sys.exit(f"数据校验失败：{exc}")
