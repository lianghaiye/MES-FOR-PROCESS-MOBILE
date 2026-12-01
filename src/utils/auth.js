import { DEMO_ACCOUNT_TIP, findDemoUser } from '@/mock/mobileUsers'

const TOKEN_KEY = 'i_doms_mobile_token'
const USER_KEY = 'i_doms_mobile_user'

export { DEMO_ACCOUNT_TIP }

export function isLoggedIn() {
  return Boolean(uni.getStorageSync(TOKEN_KEY))
}

export function getUser() {
  try {
    const raw = uni.getStorageSync(USER_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function login(username, password) {
  if (!username?.trim()) return { ok: false, message: '请输入账号' }
  if (!password?.trim()) return { ok: false, message: '请输入密码' }

  const demo = findDemoUser(username)
  const user = demo
    ? {
        username: demo.username,
        displayName: demo.displayName,
        factory: demo.factory,
        seeAll: Boolean(demo.seeAll),
        positions: [...(demo.positions || [])],
        workCenters: [...(demo.workCenters || [])],
      }
    : {
        username: username.trim(),
        displayName: username.trim(),
        factory: '锂盐一厂',
        seeAll: false,
        positions: [],
        workCenters: [],
      }

  if (!user.seeAll && !user.positions.length) {
    return {
      ok: false,
      message: '该账号未配置岗位，请用演示账号登录',
    }
  }

  uni.setStorageSync(TOKEN_KEY, `mock-token-${Date.now()}`)
  uni.setStorageSync(USER_KEY, JSON.stringify(user))
  return { ok: true, user }
}

export function logout() {
  uni.removeStorageSync(TOKEN_KEY)
  uni.removeStorageSync(USER_KEY)
}
