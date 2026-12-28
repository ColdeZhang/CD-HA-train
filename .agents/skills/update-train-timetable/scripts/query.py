"""Read public 12306 intervals for review. Never saves cookies or booking tokens."""
import argparse
import json
import re
import time
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import requests

BASE = "https://kyfw.12306.cn/otn/"


def lookup(session, url, **params):
    response = session.get(BASE + url, params=params, timeout=20)
    response.raise_for_status()
    return response


def query(start, days, origin, target):
    with requests.Session() as session:
        page = lookup(session, "leftTicket/init").text
        endpoint = re.search(r"CLeftTicketUrl\s*=\s*['\"](leftTicket/query\w*)", page)
        if not endpoint:
            raise ValueError("无法读取查询入口，请在 12306 网页核对")
        stations = lookup(session, "resources/js/framework/station_name.js").text
        codes = dict(re.findall(r"@[^|]+\|([^|]+)\|([A-Z]{3})\|", stations))
        a, b = codes[origin], codes[target]
        session.headers.update({"Referer": BASE + "leftTicket/init", "X-Requested-With": "XMLHttpRequest"})
        for offset in range(days):
            day = (start + timedelta(days=offset)).isoformat()
            time.sleep(1)
            result = lookup(session, endpoint[1], **{
                "leftTicketDTO.train_date": day, "leftTicketDTO.from_station": a,
                "leftTicketDTO.to_station": b, "purpose_codes": "ADULT"
            }).json()
            if not result.get("status") or not isinstance(result["data"]["result"], list):
                raise ValueError(f"{day} 查询失败，请人工复查")
            trips = []
            for row in result["data"]["result"]:
                fields = row.split("|")
                if fields[6:8] == [a, b]:
                    trips.append(dict(train=fields[3], depart=fields[8], arrive=fields[9],
                                      duration=fields[10], startDate=fields[13], seatTypes=fields[35]))
            print(json.dumps(dict(date=day, origin=origin, target=target, trips=trips), ensure_ascii=False),
                  flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin")
    parser.add_argument("target")
    parser.add_argument("--start", type=date.fromisoformat, default=datetime.now(ZoneInfo("Asia/Shanghai")).date())
    parser.add_argument("--days", type=int, choices=range(1, 16), default=14)
    args = parser.parse_args()
    query(args.start, args.days, args.origin, args.target)
