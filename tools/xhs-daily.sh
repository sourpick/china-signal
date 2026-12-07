#!/bin/bash
# 매일 아침 예약 실행용: 최신 데일리를 받아 샤오홍슈 이미지·글을 만든다.
# 맥 예약(launchd) 파일: ~/Library/LaunchAgents/kr.chinasignal.xhs.plist
export PATH="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin"
cd "$(dirname "$0")/.." || exit 1
mkdir -p newsletter/xhs
{
  echo "=== $(date '+%F %T')"
  git fetch -q origin && git merge -q --ff-only origin/main || echo "(git 최신 받기 실패: 지금 있는 데일리로 만듭니다)"
  TODAY=$(date +%F)
  if [ -f "src/daily/$TODAY.json" ]; then
    node tools/make-xhs.js "$TODAY" && MSG="오늘($TODAY) 샤오홍슈 이미지가 준비됐어요"
  else
    MSG="오늘($TODAY) 데일리가 아직 없어서 만들지 않았어요"
    echo "$MSG"
  fi
} >> newsletter/xhs/auto.log 2>&1
osascript -e "display notification \"${MSG:-샤오홍슈 이미지 만들기에 실패했어요. newsletter/xhs/auto.log 확인}\" with title \"中SIGNAL 샤오홍슈\"" 2>/dev/null
exit 0
