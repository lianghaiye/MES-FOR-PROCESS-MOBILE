/**
 * 全局功能开关（前端常量配置）。
 * 与 Web `FEATURE_FLAGS` 对齐；关闭后对应入口隐藏。
 */

export const FEATURE_FLAGS = Object.freeze({
  /**
   * 产出拉子批（生成下游指令）。
   * 暂关：开下游、下游指令总览及相关说明一律隐藏。
   */
  outputDownstreamSpawn: false,
})

export function isFeatureEnabled(key) {
  return Boolean(FEATURE_FLAGS[key])
}

export function isSpawnBranchOrderEnabled() {
  return isFeatureEnabled('outputDownstreamSpawn')
}
