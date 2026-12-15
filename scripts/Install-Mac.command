#!/bin/zsh
cd "$(dirname "$0")" || exit 1
export DSH_APP="${DSH_APP:-/Applications/DeepSeek Harness.app/Contents}"
if [[ ! -d "$DSH_APP" && -d "$HOME/Applications/DeepSeek Harness.app/Contents" ]]; then
  export DSH_APP="$HOME/Applications/DeepSeek Harness.app/Contents"
fi
unset NODE_OPTIONS NODE_PATH ELECTRON_RUN_AS_NODE
NODE="$DSH_APP/Resources/runtime/primary-runtime/dependencies/node/bin/node"
if [[ -x "$NODE" ]]; then
  "$NODE" setup.mjs
  result=$?
else
  echo '找不到 DSH 桌面版，请先安装并启动一次。'
  result=1
fi
if [[ -t 0 ]]; then read -k 1 '?按任意键关闭'; fi
exit $result
