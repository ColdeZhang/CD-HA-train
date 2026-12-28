#!/usr/bin/env python3
"""Create one day of candidate JSON from verified stop tables. Never writes files."""
import argparse
import json
import sys
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "update-train-timetable" / "scripts"))
from validate import check, parse_calls, read, validate_plan


def clock(t):
    return f"{(t // 60) % 24:02d}:{t % 60:02d}"


def draft(args, tables, existing):
    via = args.via
    keys = args.trains
    names = args.codes or keys
    check(len(keys) == len(via) + 1 == len(names), "每个区间都要对应一个车次和停站表")
    check(1 <= args.sleeper <= len(keys), "动卧段从 1 开始编号")
    check(all(1 <= i <= len(via) for i in args.tight), "换乘从 1 开始编号")
    check(all(p["id"] != args.id for p in existing), "方案 id 已存在")
    stations = ["成都东", *via, "海安"] if args.direction == "成都-海安" else ["海安", *via, "成都东"]
    check(len(set(stations)) == len(stations), "重复换乘站，请复核路径")
    legs = []
    previous = 0
    for i, (key, code, start, end) in enumerate(zip(keys, names, stations, stations[1:])):
        table = tables[key]
        dep, arr = table[start][1], table[end][0]
        check(dep is not None and arr is not None and dep < arr, f"{key} 无此方向区间")
        # Never silently roll an already missed morning connection into tomorrow.
        begin = (previous // 1440) * 1440 + dep % 1440
        finish = begin + arr - dep
        if i:
            wait = begin - previous
            check(wait > 0, f"{start} 无法衔接。跨午夜换乘需手工核实日期")
            legs.append(dict(transferAt=start, waitMinutes=wait, tight=i in args.tight))
        ride = {"train": code, "from": start, "to": end,
                "depart": clock(begin), "arrive": clock(finish),
                "departDayOffset": begin // 1440, "arriveDayOffset": finish // 1440,
                "sleeper": i + 1 == args.sleeper}
        if key != code.split("/")[0]:
            ride["stopsKey"] = key
        if ride["sleeper"]:
            check(begin < 1440 <= finish, "动卧段未跨夜")
        legs.append(ride)
        previous = finish
    day = args.date.isoformat()
    candidate = dict(id=args.id, direction=args.direction,
                     name=f"经{'、'.join(via)} · {len(via)}次换乘",
                     validFrom=day, validTo=day, candidateWeekdays=[args.date.isoweekday()],
                     depart=dict(station=stations[0], time=legs[0]["depart"], dayOffset=0),
                     arrive=dict(station=stations[-1], time=legs[-1]["arrive"], dayOffset=1),
                     segments=legs)
    validate_plan(candidate, tables)

    def signature(p):
        return [(s["train"].split("/")[0], s["from"], s["to"]) for s in p["segments"][::2]]
    for p in existing:
        if (p.get("validFrom", "") <= day <= p.get("validTo", "9999-12-31")
                and args.date.isoweekday() in (p.get("weekdays") or p.get("candidateWeekdays"))
                and signature(p) == signature(candidate)):
            raise ValueError(f"与 {p['id']} 重复，请按现有车次维护流程处理")
    return candidate


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", type=date.fromisoformat, required=True)
    parser.add_argument("--id", required=True)
    parser.add_argument("--direction", choices=["成都-海安", "海安-成都"], required=True)
    parser.add_argument("--trains", nargs="+", required=True, help="全程停站表键，按乘车顺序填写")
    parser.add_argument("--codes", nargs="+", help="显示车次，使用独立版本键时填写")
    parser.add_argument("--via", nargs="+", required=True, help="依次填写一至两个换乘站")
    parser.add_argument("--sleeper", type=int, required=True, help="确认是动卧的乘车段序号，从 1 开始")
    parser.add_argument("--tight", nargs="+", type=int, default=[], help="偏紧换乘的序号，从 1 开始")
    args = parser.parse_args()
    tables = {k: parse_calls(v) for k, v in read("train-stops.json").items()}
    print(json.dumps(draft(args, tables, read("train-plans.json")["plans"]), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError) as exc:
        sys.exit(f"未生成草案：{exc}")
