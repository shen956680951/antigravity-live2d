#!/bin/bash
# Antigravity 鲸鱼娘桌宠 · macOS 首次打开一键修复工具
# 作用：自动移除浏览器下载附加的隔离标记（com.apple.quarantine），解决 macOS 提示「已损坏，无法打开」或「无法验证开发者」。

clear
echo "=================================================="
echo "  🐋 Antigravity 鲸鱼娘桌宠 · macOS 首次打开助手"
echo "=================================================="
echo ""

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_IN_APPLICATIONS="/Applications/Antigravity 鲸鱼娘桌宠.app"
APP_IN_USER_APPS="$HOME/Applications/Antigravity 鲸鱼娘桌宠.app"
APP_IN_DMG="$SCRIPT_DIR/Antigravity 鲸鱼娘桌宠.app"

TARGET_APP=""

if [ -d "$APP_IN_APPLICATIONS" ]; then
  TARGET_APP="$APP_IN_APPLICATIONS"
elif [ -d "$APP_IN_USER_APPS" ]; then
  TARGET_APP="$APP_IN_USER_APPS"
elif [ -d "$APP_IN_DMG" ]; then
  echo "📦 检测到您尚未将桌宠拖入「应用程序」，正在自动为您复制到 /Applications …"
  cp -R "$APP_IN_DMG" "$APP_IN_APPLICATIONS" 2>/dev/null || sudo cp -R "$APP_IN_DMG" "$APP_IN_APPLICATIONS"
  if [ -d "$APP_IN_APPLICATIONS" ]; then
    TARGET_APP="$APP_IN_APPLICATIONS"
  fi
fi

if [ -z "$TARGET_APP" ] || [ ! -d "$TARGET_APP" ]; then
  echo "⚠️ 未在「应用程序 (/Applications)」中找到「Antigravity 鲸鱼娘桌宠.app」。"
  echo "👉 请先将安装包窗口中的鲸鱼娘图标拖入右侧的「Applications」文件夹，然后再双击本脚本！"
  echo ""
  read -n 1 -s -r -p "按任意键退出…"
  exit 1
fi

echo "🔧 正在为桌宠解除 macOS 下载隔离限制…"
echo "   路径: $TARGET_APP"
xattr -cr "$TARGET_APP" 2>/dev/null || sudo xattr -cr "$TARGET_APP"

echo "✅ 修复完成！正在为您唤醒鲸鱼娘桌宠…"
open "$TARGET_APP"
sleep 1
exit 0
