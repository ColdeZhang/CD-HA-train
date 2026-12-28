#!/usr/bin/env python3
"""Validate CD-HA schedules offline using Python 3.9+ (standard library)."""
import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
DATA = ROOT / "data"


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
    start = date.fromisoformat(p.get("validFrom", "0001-01-01"))
    end = date.fromisoformat(p.get("validTo", "9999-12-31"))
    check(start <= end, "生效日迟于截止日")
    check(("weekdays" in p) != ("candidateWeekdays" in p), "开行星期和候选星期必须二选一")
    days = p.get("weekdays", p.get("candidateWeekdays"))
    check(isinstance(days, list) and days and len(days) == len(set(days)) and
          all(type(d) is int and 1 <= d <= 7 for d in days), "开行星期错误")
    legs = p["segments"]
    check(len(legs) in (3, 5), "当前地图支持一至两次换乘")
    endpoints = {"成都-海安": ("成都东", "海安"), "海安-成都": ("海安", "成都东")}
    origin, target = endpoints[p["direction"]]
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
            previous += wait
            continue
        code = leg["train"]
        key = leg.get("stopsKey", code.split("/")[0])
        check("transferAt" not in leg and leg["from"] == station, f"{code} 上车站与前段不符")
        a = minutes(leg["depart"], leg["departDayOffset"])
        b = minutes(leg["arrive"], leg["arriveDayOffset"])
        check(a == previous and b > a, f"{code} 发到时刻、偏移或前段换乘分钟数不符")
        check(type(leg["sleeper"]) is bool, f"{code} sleeper 必须为布尔值")
        sleepers += leg["sleeper"]
        calls = tables[key]
        board, alight = calls[station][1], calls[leg["to"]][0]
        check(board is not None and alight is not None and (a-board) % 1440 == 0
              and b-a == alight-board, f"{code} 与 {key} 全程停站表不符")
        station, previous = leg["to"], b
    check(sleepers == 1, "需有一段夜间动卧")
    check(station == target and previous == minutes(p["arrive"]["time"], 1), "末站或到达时刻不符")


def main():
    doc = read("train-plans.json")
    meta = doc["meta"]
    check(meta["timezone"] == "Asia/Shanghai", "时区应为 Asia/Shanghai")
    date.fromisoformat(meta["version"])
    check(date.fromisoformat(meta["legacyLastDeparture"]) < date.fromisoformat(meta["newTimetableFrom"])
          <= date.fromisoformat(meta["sampleThrough"]), "运行图或采样日期顺序错误")
    tables, ids, errors = {}, set(), []
    for key, train in read("train-stops.json").items():
        try:
            tables[key] = parse_calls(train)
        except (KeyError, ValueError, TypeError, AttributeError) as exc:
            errors.append(f"{key} 停站表错误 {exc}")
    for p in doc["plans"]:
        name = p.get("id", "")
        try:
            check(name and name not in ids, "缺少或重复 id")
            ids.add(name)
            validate_plan(p, tables)
        except (KeyError, ValueError, TypeError, AttributeError) as exc:
            errors.append(f"{name} {type(exc).__name__} {exc}")
    check(doc["plans"] and not errors, "\n".join(errors) or "无方案")
    print(f"通过：{len(ids)} 套方案，{len(tables)} 份停站表，{sum(map(len, tables.values()))} 条停站记录。")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError) as exc:
        sys.exit(f"数据校验失败：{exc}")
