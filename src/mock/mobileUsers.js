/** 小程序演示账号：岗位 + 工作中心决定可见批次指令 */

export const DEMO_USERS = [
  {
    username: 'admin',
    displayName: '管理员',
    factory: '锂盐一厂',
    seeAll: true,
    positions: ['配料岗', '反应岗', '分离岗', '灌装岗', '储运岗', '质检岗'],
    workCenters: ['反应车间', '酸浸一线'],
  },
  {
    username: 'peiliao',
    displayName: '配料员',
    factory: '锂盐一厂',
    seeAll: false,
    positions: ['配料岗'],
    workCenters: ['反应车间', '酸浸一线'],
  },
  {
    username: 'fanying',
    displayName: '反应岗',
    factory: '锂盐一厂',
    seeAll: false,
    positions: ['反应岗'],
    workCenters: ['反应车间', '酸浸一线'],
  },
  {
    username: 'chuyun',
    displayName: '储运岗',
    factory: '锂盐一厂',
    seeAll: false,
    positions: ['储运岗'],
    workCenters: ['反应车间'],
  },
  {
    username: 'zhangsan',
    displayName: '张三',
    factory: '锂盐一厂',
    seeAll: false,
    positions: ['班长'],
    workCenters: ['反应车间', '酸浸一线'],
  },
]

/** 与 Web 工作中心主数据负责人一致，按姓名匹配登录人。 */
export const WORK_CENTER_MANAGERS = {
  反应车间: ['张三'],
  酸浸一线: ['张三', '王五'],
}

export function findDemoUser(username) {
  const key = String(username || '').trim().toLowerCase()
  return DEMO_USERS.find((row) => row.username === key) || null
}

export const DEMO_ACCOUNT_TIP =
  '演示：admin 全看；peiliao 配料岗；fanying 反应岗；chuyun 储运岗；zhangsan 工作中心负责人（密码任意）'
