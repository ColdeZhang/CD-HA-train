# 成都-海安 夜间动卧方案

静态网页，用于长期查看成都 ↔ 海安之间适合“夜间在动卧完整睡一晚”的换乘方案。

## 目录

- `index.html`：页面入口
- `assets/app.js`：按出发日筛选、行程卡片渲染与交互
- `assets/styles.css`：样式
- `data/train-plans.json`：全部车次、换乘、开行星期数据

## 更新车次

| 任务 | 仓库技能 | 配套工具 |
| --- | --- | --- |
| 更新已收录车次、开行日、调图对应关系和换乘 | [维护现有方案](.agents/skills/update-train-timetable/SKILL.md) | [校验时刻与换乘](.agents/skills/update-train-timetable/scripts/validate.py) |
| 检索其他动卧和接驳、寻找新换乘站、补充方案 | [发现并新增方案](.agents/skills/discover-train-plans/SKILL.md) | [生成单日草案并检查重复](.agents/skills/discover-train-plans/scripts/draft.py) |

两项都做时，先维护现有数据，再查找增量。提交前在仓库根目录运行：

```sh
python3 .agents/skills/update-train-timetable/scripts/validate.py
```

同号列车跨运行图时刻发生变化时，在新乘车段用 `stopsKey` 指向独立的全程表，避免覆盖历史记录。

更新方案时同步核对 `data/train-stops.json` 中对应车次的全程停站表。每行依次为站名、到达、出发。始发站和终点站缺少的时刻用 — 标识。跨日由时刻先后顺序确定。

每个方案包含：
- validFrom / validTo 包含当天，按北京时间的首段出发日判断。2026-12-27 为过渡日，暂不排车。
- candidateWeekdays 仅用于待核验方案，与 weekdays 二选一。meta.sampleThrough 之后提示按星期推算。
- 旧图参考票价仅供回看。新图不沿用旧价。更新时同步检查首末时刻、换乘站、跨日偏移和换乘间隔。
- `weekdays`：1=周一 ... 7=周日
- `depart/arrive`：总行程首末站与时间
- `segments`：列车区段和站内换乘区段
- `sleeper: true`：标记夜间动卧区段
- `waitMinutes`：站内换乘等待分钟数
- `tight: true`：标记偏紧换乘

## 本地查看

GitHub Pages 发布时通过 Jekyll 的 include_relative 将样式、脚本与时刻表编入同一份首页。直接访问 https://cd-ha.lunadeer.cn/ 即可，无需版本参数。更新后如仍见旧页面，请检查该子域名的首页节点缓存与浏览器缓存策略。

本地预览可在仓库根目录执行 `python3 preview.py`，再访问 http://localhost:8000/ 。
## 行程详情

视口宽度达到 900px 时，时刻表和地图同时展示。窄屏两种模式共用底部播放器，切换时保留进度、倍速及播放状态。每段的“查看途经”打开全车停站表，并突出上车到下车区间。若全程表与方案起止时间不匹配，则降级为仅展示该段起止站。

`assets/route-map.js` 使用不等比例的单幅路线示意图。新增乘坐区段时需在 layoutFor 中检查站点、时间与车次标签位置。放大后可拖动查看乘坐区间内的停站，支持滚轮、双指缩放及方向键。

`assets/journey.js` 以浏览器当前时间和北京时间的出发日计算行程分钟数。播放器仅在出发时刻至抵达时刻前显示“实时”按钮，位于倍速左侧，启用后每秒根据停站时刻推算进度。到站后停留至发车，站间按时间线性插值。未接入定位、晚点或临时停运数据。常规演示按各段压缩时间。进度条以青绿色表示乘车，琥珀色表示换乘。拖动进度条或点击上一段、下一段会退出实时模式，停在所选位置。
