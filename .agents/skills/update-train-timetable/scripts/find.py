#!/usr/bin/env python3
"""按一至两个同站换乘点拼接过夜行程。只输出候选，绝不改动日历。"""
import argparse
import itertools
import json
import sys
from datetime import timedelta

sys.dont_write_bytecode = True
from query import Intervals, confirmed, duration, options, sleeper
from validate import ENDPOINTS, TIGHT_MINUTES, check, minutes, read, review_sleep


def cached_paths(cache, day, direction):
    """Find one- and two-change paths using only intervals actually collected for this trip."""
    origin, target = ENDPOINTS[direction]

    def pairs(boarding):
        suffix = f"-{boarding}.json"
        return {tuple(p.name.removesuffix(suffix).split("-", 1)) for p in cache.glob(f"*-*{suffix}")}

    first = pairs(day)
    feeders = pairs(day + timedelta(days=1)) if origin == "成都东" else first
    starts = {b for a, b in first if a == origin} - {target, origin}
    ends = {a for a, b in feeders if b == target} - {target, origin}
    direct = [(a,) for a in sorted(starts & ends)]
    links = [(a, b) for a, b in sorted(feeders) if a in starts and b in ends and a != b]
    return direct + links


def find(store, day, direction, via, wide=False):
    origin, target = ENDPOINTS[direction]
    names = [origin, *via, target]
    check(len(via) in (1, 2) and len(names) == len(set(names)), "需要一至两个不同的换乘站")
    # The Chengdu leg is overnight. Every leg on the Hai'an side is a daytime feeder.
    night = 0 if origin == "成都东" else len(via)
    groups, warnings = [], []
    for i, (a, b) in enumerate(zip(names, names[1:])):
        offset = int(i > night)
        boarding = day + timedelta(days=offset)
        record = store.get(a, b, boarding)
        if not record["trips"]:
            warnings.append(f"{boarding} {a}→{b} 精确区间为空，须复查")
        choices = []
        for t in record["trips"]:
            start = minutes(t["depart"], offset)
            end = start + duration(t)
            if end // 1440 != int(i >= night):
                continue
            if i == night and not sleeper(t):
                continue
            if not wide and ((i == 0 and start < minutes("15:00")) or
                             (i == len(via) and end >= minutes("12:00", 1))):
                continue
            if not confirmed(t):
                warnings.append(f"{boarding} {a}→{b} {t['train']} 开行状态待核")
                continue
            choices.append((t, start, end))
        groups.append(choices)

    matches = []
    for rides in itertools.product(*groups):
        if len({t["num"] for t, _, _ in rides}) != len(rides):
            continue  # A train may change its displayed code en route.
        waits = [nxt[1] - prev[2] for prev, nxt in zip(rides, rides[1:])]
        if min(waits) <= 0:
            continue
        matches.append(dict(
            trains=[t["train"] for t, _, _ in rides],
            times=[[t["depart"], t["arrive"]] for t, _, _ in rides],
            sleeper=night + 1, waits=waits,
            tight=[i for i, w in enumerate(waits, 1) if w < TIGHT_MINUTES],
            reviewSleep=review_sleep(*rides[night][1:])))
    matches.sort(key=lambda m: (m["reviewSleep"], bool(m["tight"]), m["times"][-1][1],
                                -minutes(m["times"][0][0]), -min(m["waits"])))
    return dict(date=day.isoformat(), direction=direction, via=list(via), warnings=warnings, matches=matches)


def display(group):
    print(group["date"], group["direction"], "经" + "、".join(group["via"]), len(group["matches"]), "条候选")
    for warn in group["warnings"]:
        print("  待核", warn)
    for m in group["matches"]:
        parts = []
        for i, (code, times) in enumerate(zip(m["trains"], m["times"]), 1):
            if i > 1:
                risk = " 紧张" if i - 1 in m["tight"] else ""
                parts.append(f"{group['via'][i-2]}换乘{m['waits'][i-2]}分{risk}")
            mark = "动卧" if i == m["sleeper"] else ""
            start = ("次日" if i > m["sleeper"] else "") + times[0]
            end = ("次日" if mark else "") + times[1]
            parts.append(f"{code}{mark} {start}–{end}")
        print("  " + " → ".join(parts) + ("  需复核睡眠" if m["reviewSleep"] else ""))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--direction", choices=ENDPOINTS, required=True)
    paths_arg = parser.add_mutually_exclusive_group()
    paths_arg.add_argument("--via", nargs="+", action="append", help="按乘车顺序给出换乘站，可重复。省略则查已有路径")
    paths_arg.add_argument("--discover", action="store_true", help="仅在本轮缓存中自动寻找一至二次同站换乘路径")
    parser.add_argument("--wide", action="store_true", help="放宽初筛的 15 时至次日中午范围，保留跨夜及正等待要求")
    parser.add_argument("--json", action="store_true", help="每个日期和路径输出一行 JSON")
    options(parser, 1)
    args = parser.parse_args()
    paths = args.via
    if not paths and not args.discover:
        paths = [tuple(s["transferAt"] for s in p["segments"][1::2])
                 for p in read("train-plans.json")["plans"] if p["direction"] == args.direction]
        check(paths, "缺少已知路径，请指定 --via")
    check(not args.discover or args.cache, "--discover 必须提供 --cache")
    store = Intervals(args.cache, args.offline or args.discover, args.source)
    for offset in range(args.days):
        day = args.start + timedelta(days=offset)
        if args.discover:
            paths = cached_paths(args.cache, day, args.direction)
            check(paths, f"{day} 缓存不足以组成路径，请补查区间")
        for via in dict.fromkeys(map(tuple, paths)):
            result = find(store, day, args.direction, via, args.wide)
            if args.json:
                print(json.dumps(result, ensure_ascii=False), flush=True)
            else:
                display(result)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError, AttributeError) as exc:
        sys.exit(f"查找未完成，不能登记为空日。{exc}")
