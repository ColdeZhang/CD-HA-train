# 成都-海安 夜间动卧方案

静态网页，收录成都东与海安之间傍晚出发、次日上午到达的行程。深夜留在同一趟动卧上连续休息，避免半夜换车。出发和到达时刻可灵活选择，换乘偏紧的行程可在页面上隐藏。

## 目录

- `index.html`：页面入口
- `assets/app.js`：按出发日筛选、行程卡片渲染与交互
- `assets/styles.css`：样式
- `data/train-plans.json` 保存双向行程模板和逐日核实的出发日历
- `data/train-stops.json` 保存完整停站表及来源

## 更新车次

使用唯一的[两周时刻表维护技能](.agents/skills/update-train-timetable/SKILL.md)。每次运行从北京时间当天开始查询 14 个出发日，并查到第 15 天的接驳。逐日核实现有方案、发现新组合、补齐新窗口后清理过期数据。网页仅展示最近一次更新的静态快照。

- `data/train-plans.json` 的 `calendar` 以首段出发日期 YYYY-MM-DD 为键，值为当日两个方向已核实的方案 id 数组。空数组表示当日未查到合适方案，缺少日期表示未覆盖。禁止按星期外推。
- `plans` 保存复用的完整行程。每个方案包含方向、首末站与时刻、交替排列的乘车和换乘段。日期偏移相对首段出发日。跨夜动卧标记 `sleeper`，换乘记录 `waitMinutes`，少于 20 分钟或现场条件偏紧时标记 `tight`。这只是本站的风险提示，购票前仍须核对换乘条件。
- `data/train-stops.json` 以车次或 `stopsKey` 为键，记录公开来源和完整站序。同号时刻变化时分开保存。
- `meta.version` 是两周窗口首日。查询使用 Python 3.9+ 和 requests。清理和校验只用标准库。

```sh
S=.agents/skills/update-train-timetable/scripts
python3 "$S/find.py" --direction 海安-成都 --via 上海虹桥  # 查今天的单条路径
python3 "$S/test_timetable.py" # 离线回归测试
python3 "$S/prune.py"          # 预览过期记录与失去引用的方案和停站表
python3 "$S/prune.py" --write  # 确认新窗口已补齐后清理
python3 "$S/validate.py"
```

按技能说明保留本轮临时查询记录后，可用 `find.py --discover --direction 成都-海安 --cache "$CACHE"` 从已查区间发现新组合，用 `validate.py --cache "$CACHE"` 核对已登记行程的每一段。普通离线校验只验证数据内部的一致性。

## 本地查看

GitHub Pages 发布时通过 Jekyll 的 include_relative 将样式、脚本与时刻表编入同一份首页。直接访问 https://cd-ha.lunadeer.cn/ 即可，无需版本参数。更新后如仍见旧页面，请检查该子域名的首页节点缓存与浏览器缓存策略。

本地预览可在仓库根目录执行 `python3 preview.py`，再访问 http://localhost:8000/ 。
## 行程详情

视口宽度达到 900px 时，时刻表和地图同时展示。窄屏两种模式共用底部播放器，切换时保留进度、倍速及播放状态。每段的“查看途经”打开全车停站表，并突出上车到下车区间。若全程表与方案起止时间不匹配，则降级为仅展示该段起止站。

`assets/route-map.js` 使用不等比例的单幅路线示意图。新增乘坐区段时需在 layoutFor 中检查站点、时间与车次标签位置。放大后可拖动查看乘坐区间内的停站，支持滚轮、双指缩放及方向键。

`assets/journey.js` 以浏览器当前时间和北京时间的出发日计算行程分钟数。播放器仅在出发时刻至抵达时刻前显示“实时”按钮，位于倍速左侧，启用后每秒根据停站时刻推算进度。到站后停留至发车，站间按时间线性插值。未接入定位、晚点或临时停运数据。常规演示按各段压缩时间。进度条以青绿色表示乘车，琥珀色表示换乘。拖动进度条或点击上一段、下一段会退出实时模式，停在所选位置。
