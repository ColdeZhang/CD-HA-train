#!/usr/bin/env python3
"""按实际乘车日查询 12306 区间。仅缓存白名单字段，不保存原始响应、Cookie 或订票令牌。"""
import argparse
import json
import re
import sys
import time
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

sys.dont_write_bytecode = True
from validate import check, minutes, parse_calls, read

BASE = "https://kyfw.12306.cn/otn/"
ZONE = ZoneInfo("Asia/Shanghai")


def lookup(session, url, **params):
    response = session.get(BASE + url, params=params, timeout=20)
    response.raise_for_status()
    return response


def payload(response):
    try:
        result = response.json()
    except ValueError as exc:
        raise ValueError("12306 返回非 JSON，请在官网复查") from exc
    check(isinstance(result, dict) and result.get("status") is True and "data" in result,
          "12306 返回查询异常，请人工复查")
    return result["data"]


def ticket_rows(data, a, b):
    check(isinstance(data, dict) and isinstance(data.get("result"), list), "车票查询结构异常")
    for raw in data["result"]:
        fields = raw.split("|")
        check(len(fields) >= 36, "车票字段缺失")
        if fields[6:8] == [a, b]:
            yield dict(train=fields[3], num=fields[2], depart=fields[8], arrive=fields[9],
                       duration=fields[10], startDate=fields[13], seats=fields[35],
                       seatInfo=fields[34], availability=fields[1])


def price_rows(data, a, b):
    check(isinstance(data, list), "票价查询结构异常")
    for item in data:
        t = item["queryLeftNewDTO"]
        if (t["from_station_telecode"], t["to_station_telecode"]) != (a, b):
            continue
        yield dict(train=t["station_train_code"], num=t["train_no"], depart=t["start_time"],
                   arrive=t["arrive_time"], duration=t["lishi"], startDate=t["start_train_date"],
                   seats=t["yp_ex"][::2], seatInfo=t["yp_ex"], flag=t["controlled_train_flag"],
                   status=item.get("buttonTextInfo", ""))


def duration(trip):
    clock = trip["duration"]
    check(re.fullmatch(r"\d+:[0-5]\d", clock), "缺少有效历时")
    return int(clock[:-3]) * 60 + int(clock[-2:])


def confirmed(trip):
    # An advertised berth type says nothing about unsold inventory.
    if "availability" in trip:
        return trip["availability"] == "预订"
    return trip["flag"] == "0" and trip["status"] in ("", "预订")


def sleeper(trip):
    return "F" in trip["seatInfo"][::2] and "F" in trip["seats"]


def check_interval(record, origin, target, day):
    check((record["origin"], record["target"], record["date"]) == (origin, target, day.isoformat()),
          "区间的站名或乘车日期不符")
    check(record["checked"] and isinstance(record["trips"], list), "缺少查询时间或区间结果")
    for t in record["trips"]:
        check(t["num"] and t["train"] and isinstance(t["seatInfo"], str)
              and isinstance(t["seats"], str), "车次或席别字段不完整")
        check(datetime.strptime(t["startDate"], "%Y%m%d").date() <= day, "列车始发日迟于乘车日")
        check(t.get("a", origin) == origin and t.get("b", target) == target, "同城异站")
        check(duration(t) > 0 and (minutes(t["depart"]) + duration(t)) % 1440 == minutes(t["arrive"]),
              f"{t['train']} 历时与发到时刻不符")
        confirmed(t)  # Check status fields even on rows rejected by the time filter.
    return record


class Intervals:
    def __init__(self, cache=None, offline=False, source="tickets"):
        check(not offline or cache, "--offline 必须提供 --cache")
        self.cache = Path(cache) if cache else None
        self.offline = offline
        self.source = source
        self.session = None
        self.records = {}

    def connect(self):
        if self.session is not None:
            return
        try:
            import requests
        except ImportError as exc:
            raise ValueError("联网查询需要 requests，请使用已安装它的 Python 3.9+ 环境") from exc
        self.session = requests.Session()
        page = "leftTicketPrice/init" if self.source == "prices" else "leftTicket/init"
        html = lookup(self.session, page).text
        if self.source == "prices":
            check(re.search(r"openRandCodeCheck\s*=\s*['\"]N", html), "请在官网完成票价查询验证")
            self.endpoint = "leftTicketPrice/query"
        else:
            endpoint = re.search(r"CLeftTicketUrl\s*=\s*['\"](leftTicket/query\w*)", html)
            check(endpoint, "无法读取车票查询入口，请在 12306 网页核对")
            self.endpoint = endpoint[1]
        stations = lookup(self.session, "resources/js/framework/station_name.js").text
        self.codes = dict(re.findall(r"@[^|]+\|([^|]+)\|([A-Z]{3})\|", stations))
        self.session.headers.update({"Referer": BASE + page, "X-Requested-With": "XMLHttpRequest"})

    def fetch(self, origin, target, day):
        self.connect()
        a, b = self.codes[origin], self.codes[target]
        args = {"leftTicketDTO.train_date": day.isoformat(), "leftTicketDTO.from_station": a,
                "leftTicketDTO.to_station": b}
        if self.source == "prices":
            args.update({"leftTicketDTO.ticket_type": "1", "randCode": ""})
            parse = price_rows
        else:
            args["purpose_codes"] = "ADULT"
            parse = ticket_rows
        time.sleep(2)
        data = payload(lookup(self.session, self.endpoint, **args))
        return dict(date=day.isoformat(), origin=origin, target=target, source=self.source,
                    checked=datetime.now(ZONE).isoformat(timespec="seconds"), trips=list(parse(data, a, b)))

    def get(self, origin, target, day):
        key = (origin, target, day)
        if key in self.records:
            return self.records[key]
        check(all(name and not set("/\\.").intersection(name) for name in (origin, target)), "无效站名")
        path = self.cache / f"{origin}-{target}-{day}.json" if self.cache else None
        try:
            if path and path.exists():
                record = check_interval(json.loads(path.read_text(encoding="utf-8")), *key)
            else:
                check(not self.offline, "缓存缺失，未核实")
                record = check_interval(self.fetch(*key), *key)
                if path:
                    path.parent.mkdir(parents=True, exist_ok=True)
                    tmp = path.with_suffix(".tmp")
                    tmp.write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
                    tmp.replace(path)
        except (OSError, TypeError, ValueError, KeyError, AttributeError) as exc:
            raise ValueError(f"{day} {origin}→{target} 查询未完成，{exc}") from exc
        self.records[key] = record
        return record

    def stops(self, record, code):
        check(not self.offline, "--stops 需要联网核实全程站序")
        trips = [t for t in record["trips"] if t["train"] == code and confirmed(t)]
        check(len(trips) == 1, "当日该区间未找到唯一已核实车次，不可用静态站序代替")
        trip = trips[0]
        first = datetime.strptime(trip["startDate"], "%Y%m%d").date()
        self.connect()
        page = "queryTrainInfo/init"
        lookup(self.session, page)
        time.sleep(2)
        data = payload(lookup(self.session, "queryTrainInfo/query", **{
            "leftTicketDTO.train_no": trip["num"], "leftTicketDTO.train_date": first.isoformat(),
            "rand_code": ""}))
        rows = data["data"]
        check(isinstance(rows, list) and len(rows) >= 2 and rows[0]["station_name"] == rows[0]["start_station_name"]
              and rows[-1]["station_name"] == rows[0]["end_station_name"], "未取得完整始发至终到站序")
        lines = [" ".join([r["station_name"], r["arrive_time"] if i else "—",
                           r["start_time"] if i + 1 < len(rows) else "—"]) for i, r in enumerate(rows)]
        table = dict(source=BASE + page, stops=lines)
        calls = parse_calls(table)
        on = record["origin"]
        dep, arr = calls[on][1], calls[record["target"]][0]
        offset = (date.fromisoformat(record["date"]) - first).days
        check(next(r["station_train_code"] for r in rows if r["station_name"] == on) == code
              and dep == minutes(trip["depart"], offset) and arr - dep == duration(trip),
              "实际乘车日、上车车次或时刻与站序不符")
        return {code: table}


def verify_plan(plan, day, store):
    nums = set()
    for leg in plan["segments"][::2]:
        boarding = day + timedelta(days=leg["departDayOffset"])
        record = store.get(leg["from"], leg["to"], boarding)
        elapsed = minutes(leg["arrive"], leg["arriveDayOffset"]) - minutes(leg["depart"], leg["departDayOffset"])
        rows = [t for t in record["trips"] if t["train"] == leg["train"] and confirmed(t)
                and t["depart"] == leg["depart"] and t["arrive"] == leg["arrive"]
                and duration(t) == elapsed and (not leg["sleeper"] or sleeper(t))]
        check(len(rows) == 1, f"{boarding} {leg['from']}→{leg['to']} {leg['train']} 缺少唯一匹配的开行、时刻或席别证据")
        check(rows[0]["num"] not in nums, "同一实体列车重复换乘，请核对途中改号")
        nums.add(rows[0]["num"])


def options(parser, days):
    parser.add_argument("--start", "--date", type=date.fromisoformat, default=datetime.now(ZONE).date())
    parser.add_argument("--days", type=int, choices=range(1, 16), default=days)
    parser.add_argument("--cache", type=Path, help="本轮专用临时目录，复用已查的精确区间")
    parser.add_argument("--offline", action="store_true", help="只读已查区间，缺失则报错")
    parser.add_argument("--source", choices=["tickets", "prices"], default="tickets", help="车票或票价查询")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin", nargs="?")
    parser.add_argument("target", nargs="?")
    parser.add_argument("--stops", metavar="车次", help="查一日一个区间，输出可复核的完整停站表")
    parser.add_argument("--registered", action="store_true", help="按原有方案枚举每个出发日需要查询的区间")
    options(parser, 14)
    args = parser.parse_args()
    if args.registered:
        check(not (args.origin or args.target or args.stops), "--registered 不需指定站名或车次")
        pairs = dict.fromkeys((s["from"], s["to"], s["departDayOffset"])
                              for p in read("train-plans.json")["plans"] for s in p["segments"][::2])
    else:
        check(args.origin and args.target, "请指定出发站和到达站，或用 --registered")
        check(not args.stops or args.days == 1, "--stops 需要 --days 1")
        pairs = [(args.origin, args.target, 0)]
    store = Intervals(args.cache, args.offline, args.source)
    for i in range(args.days):
        for a, b, offset in pairs:
            record = store.get(a, b, args.start + timedelta(days=i + offset))
            out = store.stops(record, args.stops) if args.stops else record
            print(json.dumps(out, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError, AttributeError) as exc:
        sys.exit(f"未完成核实，不能登记为空日。{exc}")
