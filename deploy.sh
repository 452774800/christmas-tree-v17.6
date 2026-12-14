#!/usr/bin/env bash
# 一键把 christmas-tree-v17.6 部署到 GitHub Pages
# 用法：GITHUB_TOKEN=ghp_xxx GITHUB_USER=你的用户名 bash deploy.sh
# token 需要 repo + workflow 权限（classic PAT）。
set -euo pipefail

: "${GITHUB_TOKEN:?请先设置 GITHUB_TOKEN（有 repo + workflow 权限的 classic PAT）}"
: "${GITHUB_USER:?请先设置 GITHUB_USER（你的 GitHub 用户名）}"

REPO="christmas-tree-v17.6"
cd "$(dirname "$0")"

AUTH=(-H "Authorization: Bearer ${GITHUB_TOKEN}" -H "Accept: application/vnd.github+json" -H "X-GitHub-Api-Version: 2022-11-28")
CURL=(curl -sS --ssl-no-revoke --max-time 90)  # Windows Schannel 需跳过吊销检查

echo "==> 检查/创建仓库 ${GITHUB_USER}/${REPO}"
STATUS=$("${CURL[@]}" -o /dev/null -w '%{http_code}' "${AUTH[@]}" "https://api.github.com/repos/${GITHUB_USER}/${REPO}")
if [ "$STATUS" = "200" ]; then
  echo "    仓库已存在，复用"
else
  RESP=$("${CURL[@]}" -X POST "${AUTH[@]}" -H "Content-Type: application/json" \
    -d "{\"name\":\"${REPO}\",\"description\":\"Grand Luxury Pink Tree v17.6 - single-file pink particle Christmas tree\",\"homepage\":\"https://${GITHUB_USER}.github.io/${REPO}/\",\"public\":true}" \
    "https://api.github.com/user/repos")
  echo "$RESP" | grep -q '"full_name"' || { echo "创建仓库失败: $RESP"; exit 1; }
  echo "    已创建"
fi

echo "==> 初始化并推送"
if [ ! -d .git ]; then git init -q -b main; fi
git add -A
git -c user.name="${GITHUB_USER}" -c user.email="${GITHUB_USER}@users.noreply.github.com" \
  commit -q -m "Grand Luxury Pink Tree v17.6 - single-file pink particle Christmas tree" || echo "    无新改动"
git branch -M main
REMOTE="https://${GITHUB_USER}:${GITHUB_TOKEN}@github.com/${GITHUB_USER}/${REPO}.git"
if git remote get-url origin >/dev/null 2>&1; then
  git remote set-url origin "$REMOTE"
else
  git remote add origin "$REMOTE"
fi
git -c http.sslBackend=openssl push -u origin main -q
git remote set-url origin "https://github.com/${GITHUB_USER}/${REPO}.git"

echo "==> 开启 GitHub Pages"
PAGES="/repos/${GITHUB_USER}/${REPO}/pages"
CHECK=$("${CURL[@]}" -o /dev/null -w '%{http_code}' "${AUTH[@]}" "https://api.github.com${PAGES}")
if [ "$CHECK" = "200" ]; then
  "${CURL[@]}" -X PUT "${AUTH[@]}" -H "Content-Type: application/json" \
    -d '{"source":{"branch":"main","path":"/"}}' "https://api.github.com${PAGES}" >/dev/null
  echo "    Pages 源已设为 main / root"
else
  RESP=$("${CURL[@]}" -X POST "${AUTH[@]}" -H "Content-Type: application/json" \
    -d '{"source":{"branch":"main","path":"/"}}' "https://api.github.com${PAGES}")
  if echo "$RESP" | grep -q '"url"'; then
    echo "    Pages 已开启"
  else
    echo "    自动开启失败（token 可能缺少 Pages 权限），请到 Settings -> Pages 手动选 main / root"
    echo "    返回：$RESP"
  fi
fi

echo ""
echo "✅ 完成！约 1 分钟后访问：https://${GITHUB_USER}.github.io/${REPO}/"
