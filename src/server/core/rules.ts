import { eq } from "drizzle-orm"
import { db } from "@/server/db"
import { pointRules, settings } from "@/server/db/schema"

// 启动时补齐模块的自动规则；老师可手动加分和扣分，常用原因只在初始化时提供一次。

export type AutoRuleSeed = { name: string; delta: number; autoTrigger: string }

const manualSeedKey = "points.manual_rules_seeded"

export function seedRules(autoRules: AutoRuleSeed[]) {
  db.transaction(
    (tx) => {
      const existing = tx.select().from(pointRules).all()
      let sort = existing.reduce((m, r) => Math.max(m, r.sort), 0)
      const names = new Set(existing.map((r) => r.name))
      const seeded = tx.select().from(settings).where(eq(settings.key, manualSeedKey)).get()
      if (!seeded) {
        if (!existing.some((r) => !r.autoTrigger)) {
          for (const name of ["未交作业", "上课讲话", "迟到"]) {
            let label = name
            while (names.has(label)) label += "（常用）"
            tx.insert(pointRules).values({ name: label, delta: -1, sort: ++sort }).run()
            names.add(label)
          }
        }
        tx.insert(settings).values({ key: manualSeedKey, value: "true" }).run()
      }
      for (const r of autoRules) {
        if (existing.some((e) => e.autoTrigger === r.autoTrigger)) continue
        let name = r.name
        while (names.has(name)) name += "（自动）"
        tx.insert(pointRules)
          .values({ ...r, name, sort: ++sort })
          .run()
        names.add(name)
      }
    },
    { behavior: "immediate" },
  )
}
