import { beforeAll, describe, expect, it } from "vitest"
import { runOp } from "@/server/core/define"
import { initModules, ops } from "@/server/registry"

const actor = { actor: "test" }
const student = "测试甲"
const scope = { class: "705", student }
const log = async () => (await runOp(ops["points.log"], scope, actor)).data
const rules = async () => (await runOp(ops["rules.list"], {}, actor)).data

beforeAll(async () => {
  await initModules()
  const input = { classes: [{ code: "705", name: "测试班", students: [{ studentNo: "01", name: student }] }] }
  const { confirm } = await runOp(ops["roster.import"], input, actor)
  await runOp(ops["roster.import"], { ...input, confirm }, actor)
})

describe("常用原因", () => {
  it("新库首次提供三条默认原因，老师删完也不会重复初始化", async () => {
    const manual = (await rules()).filter((r) => !r.autoTrigger)
    expect(manual.map((r) => [r.name, r.delta])).toEqual([
      ["未交作业", -1],
      ["上课讲话", -1],
      ["迟到", -1],
    ])
    for (const { id } of manual) {
      const { confirm } = await runOp(ops["rules.delete"], { id }, actor)
      await runOp(ops["rules.delete"], { id, confirm }, actor)
    }
    await initModules()
    expect((await rules()).filter((r) => !r.autoTrigger)).toEqual([])
  })

  it("创建、改名和改分可撤销，删除保留生效及已删除流水的快照", async () => {
    const original = { name: "课堂表现好", delta: 3 }
    const created = await runOp(ops["rules.save"], original, actor)
    const id = created.data.id
    const used = await runOp(ops["points.add"], { students: [student], rule: id }, actor)
    const revoked = await runOp(ops["points.add"], { students: [student], rule: id }, actor)
    await runOp(ops["points.revoke"], { eventIds: revoked.data.eventIds }, actor)
    const edited = await runOp(ops["rules.save"], { id, name: "积极发言", delta: 2 }, actor)
    expect(edited.data).toMatchObject({ name: "积极发言", delta: 2 })
    expect((await log()).find((e) => e.id === used.data.eventIds[0])).toMatchObject({
      ruleName: original.name,
      delta: 3,
    })
    await runOp(ops.undo, { changesetId: edited.changesetId }, actor)
    expect((await rules()).find((r) => r.id === id)).toMatchObject(original)
    const preview = await runOp(ops["rules.delete"], { id }, actor)
    expect(preview.applied).toBe(false)
    expect((await rules()).some((r) => r.id === id)).toBe(true)
    const removed = await runOp(ops["rules.delete"], { id, confirm: preview.confirm }, actor)
    expect((await rules()).some((r) => r.id === id)).toBe(false)
    expect((await log()).find((e) => e.id === used.data.eventIds[0])).toMatchObject({
      ruleName: original.name,
      delta: 3,
    })
    const profile = async () => (await runOp(ops["students.profile"], scope, actor)).data.sections.points?.events
    expect((await profile())?.find((e) => e.id === used.data.eventIds[0])?.ruleId).toBeNull()
    await runOp(ops.undo, { changesetId: removed.changesetId }, actor)
    expect((await rules()).find((r) => r.id === id)).toMatchObject(original)
    expect((await profile())?.find((e) => e.id === used.data.eventIds[0])?.ruleId).toBe(id)
    const unused = await runOp(ops["rules.save"], { name: "临时原因", delta: -2 }, actor)
    await runOp(ops.undo, { changesetId: unused.changesetId }, actor)
    expect((await rules()).some((r) => r.id === unused.data.id)).toBe(false)
  })

  it("校验分值和编号，报告找不到，自动规则只能调整", async () => {
    const automatic = (await rules()).find((r) => r.autoTrigger)
    await expect(runOp(ops["rules.save"], { name: "作业", delta: 0 }, actor)).rejects.toMatchObject({ status: 400 })
    await expect(runOp(ops["rules.save"], { id: 99999, delta: -3 }, actor)).rejects.toMatchObject({ status: 404 })
    await expect(runOp(ops["rules.delete"], { id: -1 }, actor)).rejects.toMatchObject({ status: 400 })
    await expect(runOp(ops["rules.delete"], { id: 99999 }, actor)).rejects.toMatchObject({ status: 404 })
    await expect(runOp(ops["rules.delete"], { id: automatic?.id }, actor)).rejects.toMatchObject({ status: 409 })
  })
})

describe("手动积分", () => {
  it("可直接加分、修改原因和正负分值、删除，依次撤销恢复原样", async () => {
    const add = await runOp(ops["points.add"], { students: [student], delta: 1, note: "认真听讲" }, actor)
    const [eventId] = add.data.eventIds
    const edited = await runOp(ops["points.update"], { eventId, delta: -2, reason: "更正原因" }, actor)
    expect((await log()).find((e) => e.id === eventId)).toMatchObject({ delta: -2, note: "更正原因" })
    const revoked = await runOp(ops["points.revoke"], { eventIds: [eventId] }, actor)
    expect((await log()).some((e) => e.id === eventId)).toBe(false)
    await runOp(ops.undo, { changesetId: revoked.changesetId }, actor)
    await runOp(ops.undo, { changesetId: edited.changesetId }, actor)
    expect((await log()).find((e) => e.id === eventId)).toMatchObject({ delta: 1, note: "认真听讲" })
    await runOp(ops.undo, { changesetId: add.changesetId }, actor)
    expect((await log()).some((e) => e.id === eventId)).toBe(false)
  })

  it("校验输入并拒绝修改自动积分，档案显示完整流水和检查来源", async () => {
    await expect(runOp(ops["points.add"], { students: [student], delta: 0 }, actor)).rejects.toMatchObject({
      status: 400,
    })
    await expect(
      runOp(ops["points.add"], { students: ["不存在"], delta: 1, note: "表扬" }, actor),
    ).rejects.toMatchObject({ status: 409 })
    await expect(runOp(ops["points.add"], { students: [student], rule: 99999 }, actor)).rejects.toMatchObject({
      status: 404,
    })
    await expect(runOp(ops["points.update"], { eventId: 1, delta: 1, reason: " " }, actor)).rejects.toMatchObject({
      status: 400,
    })
    await expect(
      runOp(ops["points.update"], { eventId: 99999, delta: 1, reason: "表扬" }, actor),
    ).rejects.toMatchObject({ status: 404 })
    const { data: check } = await runOp(ops["checks.create"], { class: "705", title: "U3 默写 1" }, actor)
    await runOp(ops["checks.record"], { check: check.id, results: [{ student, value: 100 }] }, actor)
    const auto = (await log()).find((e) => e.auto)
    await expect(
      runOp(ops["points.update"], { eventId: auto?.id, delta: 2, reason: "表扬" }, actor),
    ).rejects.toMatchObject({ status: 409 })
    for (let i = 0; i < 31; i++) await runOp(ops["points.add"], { students: [student], delta: -1, note: "迟到" }, actor)
    const { data } = await runOp(ops["students.profile"], scope, actor)
    expect(data.sections.points?.events.length).toBeGreaterThan(30)
    expect(data.sections.points?.events.find((e) => e.id === auto?.id)?.source).toEqual({
      label: check.title,
      href: `/checks/${check.id}`,
    })
  })
})
