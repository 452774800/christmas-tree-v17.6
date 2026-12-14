# 🎄 christmas-tree-v17.6 · Grand Luxury Pink Tree

**单文件 HTML**：把 [jaycheng1118/christmas-tree-v17.6](https://github.com/jaycheng1118/christmas-tree-v17.6) 的交互中控与场景定制能力，融合进参考视频风格的粉色粒子圣诞树。

## 在线预览

- GitHub Pages：`https://<你的用户名>.github.io/christmas-tree-v17.6/`
- 或直接双击 `index.html`（**零外部依赖**，Three.js 0.160.0 已内联，离线可用）

## 视觉与动画（参考视频风格）

- 9 层 3D 树枝骨架（含细小分叉），粒子沿骨架表面 / 周围 / 内部 / 枝尖分布，形成蓬松立体的树体
- 浅粉白 / 樱花粉 / 柔和粉 / 玫瑰粉 / 亮粉渐变，白粉高光点缀，线性空间着色避免泛白
- 六阶段连续动画：星光启动 → S 形粒子流动 → 底部旋转粒子云 → 由底向上沿骨架成树 → 3D 螺旋光带由树顶向下缠绕 → 粒子爱心与右侧祝福文字依次渐显
- 树顶粒子爱心、底部柔和地面反光与环形光效、深色星空、持续闪烁流动与拖尾
- 无礼盒、雪人、房屋等视频外的装饰

## 交互中控（v17.6 融合）

| 操作 | 效果 |
|---|---|
| `⚙ 定制` | 展开/收起场景定制面板 |
| 祝福语录 / 字号 / 颜色 | 实时修改右侧两行文字 |
| 粒子亮度 / 光带亮度 | 实时调节发光强度 |
| `聚合 (Space)` / `散开 (Z)` | 粒子树形态与球形星云形态平滑切换 |
| `X` | 重播整段聚合动画 |
| `H` | 隐藏/显示界面 |
| `⛶ 全屏` | 全屏展示 |
| 双击画面 | 重播 |

面板默认折叠，因此初始画面保持纯净；所有功能都在 `window.__TREE__` 上留有接口。

## GitHub Pages 部署

本仓库为纯静态单页，无需构建。

**一键部署**（需要 `repo` 权限的 GitHub Personal Access Token）：

```bash
export GITHUB_TOKEN=ghp_xxxxxxxxxxxx
export GITHUB_USER=你的GitHub用户名
bash deploy.sh
```

脚本会创建仓库 `christmas-tree-v17.6`、推送全部文件、开启 Pages（main / root），最后输出访问地址。

**手动部署**：

1. 在 GitHub 新建仓库 `christmas-tree-v17.6`
2. 把本目录文件推上去（`index.html`、`.nojekyll`、`README.md`、`.github/`）
3. Settings → Pages → Build and deployment → **Deploy from a branch** → `main` / `root`
4. 稍等片刻即可访问 `https://<用户名>.github.io/christmas-tree-v17.6/`

也可使用仓库自带的 `.github/workflows/pages.yml` 走官方 Pages Actions 流程（此时 Settings → Pages 的 Source 需选 **GitHub Actions**）。

## 本地运行

```bash
python -m http.server 8000
# 打开 http://localhost:8000
```

## 技术说明

- Three.js 0.160.0（`EffectComposer` / `RenderPass` / `UnrealBloomPass` / `OutputPass`）已内联
- `BufferGeometry` + `ShaderMaterial` 粒子系统，`AdditiveBlending`，`CatmullRomCurve3` 螺旋光带
- 桌面 60000 / 手机 24000 粒子，手机端自动降 pixelRatio；祝福文字在竖屏自动移到树下方避免遮挡

> 原项目功能：金色粒子树、MediaPipe 手势控制、照片管理、背景音乐、雪花、可拖拽标题。本项目保留其「形态切换 / 场景定制 / 全屏 / 隐藏界面 / 快捷键」交互思路，并按参考视频要求改用粉色粒子视觉，未引入摄像头、照片、音乐与雪花等视频外元素。
