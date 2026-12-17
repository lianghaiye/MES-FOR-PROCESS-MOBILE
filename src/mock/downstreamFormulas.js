/** 下游配方。与 Web「氟渣洗涤」同一张演示配方，现场只用来开子令，不在小程序里改配方。 */

export const DOWNSTREAM_FORMULAS = [
  {
    id: 'formula-f-slag-wash',
    formulaNo: 'PF-FSW-001',
    name: '氟渣洗涤（支线）',
    version: 'V1.0',
    status: 'active',
    itemId: 'pi-f-slag-wash',
    productName: '洗涤氟渣',
    productCode: 'F-SLAG-WASH',
    unit: 'kg',
    baseBatchQty: 2800,
    workCenter: '反应车间',
    steps: [
      {
        stepNo: 1,
        name: '氟渣投料',
        releaseMode: 'record',
        positionNames: ['储运岗', '分离岗'],
        equipmentIds: ['eq-d-3'],
        targets: [],
        assaySchemes: [],
        outputs: [],
      },
      {
        stepNo: 2,
        name: '洗涤出料',
        releaseMode: 'record',
        positionNames: ['储运岗', '分离岗'],
        equipmentIds: ['eq-d-3'],
        targets: [],
        assaySchemes: [],
        outputs: [
          {
            id: 'out-wash-main',
            role: 'main',
            itemId: 'pi-f-slag',
            itemName: '洗涤氟渣',
            unit: 'kg',
            baseQty: 2660,
            calcMode: 'scale',
            destination: '渣场',
          },
          {
            id: 'out-wash-water',
            role: 'recycle',
            itemId: 'pi-wash-water',
            itemName: '洗渣水',
            unit: 'kg',
            baseQty: 800,
            calcMode: 'scale',
            destination: '中转罐',
          },
        ],
      },
    ],
    feedLines: [
      {
        itemId: 'pi-f-slag',
        itemName: '氟钙镁渣',
        unit: 'kg',
        calcMode: 'qty',
        baseQty: 2800,
        stepNo: 1,
      },
    ],
  },
]

export function getDownstreamFormula(id) {
  const key = String(id || '').trim()
  return DOWNSTREAM_FORMULAS.find((row) => row.id === key) || null
}
