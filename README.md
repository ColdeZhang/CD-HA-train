# 成都-海安 夜间动卧方案

静态网页，用于长期查看成都 ↔ 海安之间适合“夜间在动卧完整睡一晚”的换乘方案。

## 目录

- `index.html`：页面入口
- `assets/app.js`：按出发日筛选、行程卡片渲染与交互
- `assets/styles.css`：样式
- `data/train-plans.json`：全部车次、换乘、开行星期数据

## 更新车次

正常情况下只修改 `data/train-plans.json` 即可，无需改前端。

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

浏览器直接打开 HTML 时，部分浏览器会禁止 `fetch()` 本地 JSON。建议在仓库根目录运行任意静态 HTTP 服务，例如：

```bash
python3 -m http.server 8000
```

然后访问 `http://localhost:8000/`。


## 行程详情

原生 dialog 包含时刻表和地图。assets/journey.js 用站点经纬度投影全程及江苏局部，连线不代表实际线路。新增站点时同步维护 stations 中的经纬度，检查地图标签布局。播放器按车次与换乘分段压缩时长，时间按各段真实分钟数插值。
视口宽度达到 900px 时，时刻表和地图同时展示。播放阶段与左栏高亮同步。
