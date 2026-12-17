/** 人员主数据（演示）：对齐 Web mockEmployees，并带上小程序演示账号 */

export const MOCK_EMPLOYEES = [
  { id: 'emp-admin', name: '管理员', employeeNo: 'A0001', position: '全岗' },
  { id: 'emp-peiliao', name: '配料员', employeeNo: 'A0002', position: '配料岗' },
  { id: 'emp-fanying', name: '反应岗', employeeNo: 'A0003', position: '反应岗' },
  { id: 'emp-chuyun', name: '储运岗', employeeNo: 'A0004', position: '储运岗' },
  { id: 'emp-1', name: '孙琴丽', employeeNo: '65436456', position: '班组长' },
  { id: 'emp-2', name: '张三', employeeNo: 'E2025001', position: '反应岗' },
  { id: 'emp-3', name: '李四', employeeNo: 'E2025002', position: '配料岗' },
  { id: 'emp-4', name: '王五', employeeNo: 'E2025003', position: '分离岗' },
  { id: 'emp-5', name: '赵六', employeeNo: 'E2025004', position: '灌装岗' },
  { id: 'emp-6', name: '陈七', employeeNo: 'E2025005', position: '质检岗' },
]

export function listEmployees() {
  return MOCK_EMPLOYEES.map((row) => ({ ...row }))
}

export function findEmployeesByNames(names = []) {
  const set = new Set((names || []).map((n) => String(n || '').trim()).filter(Boolean))
  return MOCK_EMPLOYEES.filter((row) => set.has(row.name))
}
