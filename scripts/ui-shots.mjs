#!/usr/bin/env node
// 用法：scripts/ui-shots.mjs [输出目录] [Git 版本 …]
// 依赖：已运行 pnpm install，ego-browser 已连接。默认截图写入 /tmp/banji-ui-shots。
// 自动启动本机临时服务和假名单数据库，拍完退出。带 Git 版本时给每个版本写入相同假数据，再生成对比页。
import { execFileSync, spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"

const root = fileURLToPath(new URL("..", import.meta.url))
const { positionals } = parseArgs({ allowPositionals: true })
const [directory = "/tmp/banji-ui-shots", ...refs] = positionals
const output = resolve(directory)
const temp = await mkdtemp(join(await realpath(tmpdir()), "banji-ui-"))
const children = []

async function freePort() {
  const server = createServer()
  await new Promise((done, reject) => server.once("error", reject).listen(0, "127.0.0.1", done))
  const { port } = server.address()
  await new Promise((done, reject) => server.close((error) => (error ? reject(error) : done())))
  return port
}

function start(bin, args, cwd, env) {
  const child = spawn(bin, args, { cwd, env, stdio: ["ignore", "inherit", "inherit"] })
  children.push(child)
  return child
}

async function ready(url, child) {
  for (let tries = 0; tries < 100 && child.exitCode === null; tries++) {
    if (
      await fetch(url)
        .then((r) => r.ok)
        .catch(() => false)
    )
      return
    await new Promise((done) => setTimeout(done, 200))
  }
  throw new Error(`服务未启动：${url}`)
}

async function loadFixture(url, credentials) {
  const calendar = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" })
  const date = calendar.format(new Date())
  const earlier = calendar.format(new Date(Date.now() - 7 * 86400000))
  const headers = { origin: url, "content-type": "application/json" }
  const auth = await fetch(`${url}/api/auth/sign-up/email`, {
    method: "POST",
    headers,
    body: JSON.stringify({ ...credentials, name: "演示老师" }),
  })
  const cookie = auth.headers
    .getSetCookie()
    .map((part) => part.split(";", 1)[0])
    .join("; ")
  if (!auth.ok || !cookie) throw new Error(`创建演示账号失败：${auth.status}`)

  async function op(name, input) {
    const response = await fetch(`${url}/api/ops/${name}`, {
      method: "POST",
      headers: { ...headers, cookie },
      body: JSON.stringify(input),
    })
    const result = await response.json()
    if (!response.ok) throw new Error(`${name}：${JSON.stringify(result)}`)
    return result
  }

  const names = [
    "赵子涵",
    "钱思雨",
    "孙一诺",
    "李明远",
    "周梓轩",
    "吴思妍",
    "郑明哲",
    "王安然",
    "冯嘉言",
    "陈俊杰",
    "褚语桐",
    "卫书宁",
    ...["沈", "韩", "蒋", "许", "何", "吕", "施"].flatMap((surname) =>
      ["欣然", "星宇", "梓彤", "思齐"].map((given) => surname + given),
    ),
  ]
  const classes = ["705", "707"].map((code, classIndex) => ({
    code,
    name: `七${code.at(-1)}班`,
    students: names.map((name, i) => ({
      name: classIndex ? `${name[0]}晓${name.at(-1)}` : name,
      studentNo: `${code}${String(i + 1).padStart(2, "0")}`,
      gender: i % 2 ? "女" : "男",
      group: String(Math.floor(i / 5) + 1),
    })),
  }))
  const { confirm } = await op("roster.import", { classes })
  await op("roster.import", { classes, confirm })
  const { data: check } = await op("checks.create", {
    class: "705",
    kind: "dictation",
    mode: "score",
    title: "U3 单词默写",
    date,
    requirePass: true,
    passLine: 80,
    fullScore: 100,
    deductIfMissing: false,
  })
  await op("checks.record", {
    check: check.id,
    results: [100, 95, 72, 82, 60, 90, 85, 88, 97, 78, "请假"].map((value, i) => ({
      student: classes[0].students[i].studentNo,
      value,
    })),
  })
  const { data: recite } = await op("checks.create", {
    class: "705",
    kind: "recite",
    mode: "level",
    title: "U3 课文背诵",
    date,
    deductIfMissing: false,
  })
  await op("checks.record", { check: recite.id, results: [{ student: "70501", value: "全背" }] })
  for (const cls of classes) {
    const { data: math } = await op("checks.create", {
      class: cls.code,
      subject: "数学",
      title: "有理数运算订正",
      kind: "homework",
      mode: "mark",
      requirePass: true,
      date,
    })
    await op("checks.record", {
      check: math.id,
      results: [
        { student: cls.students[0].studentNo, value: "未过" },
        { student: cls.students[1].studentNo, value: "过" },
      ],
    })
  }
  const { data: secondClassCheck } = await op("checks.create", {
    class: "707",
    subject: "英语",
    title: "U3 词语听写",
    date,
    requirePass: true,
    deductIfMissing: false,
  })
  await op("checks.record", {
    check: secondClassCheck.id,
    results: [
      { student: "70701", value: 92 },
      { student: "70702", value: 73 },
    ],
  })
  const examInput = {
    class: ["705", "707"],
    type: "unit",
    subjects: [
      { name: "英语", full: 100 },
      { name: "数学", full: 120 },
    ],
  }
  const { data: previous } = await op("exams.create", { ...examInput, title: "单元测试 U2", date: earlier })
  const { data: exams } = await op("exams.create", { ...examInput, title: "单元测试 U3", date })
  for (const [index, cls] of classes.entries()) {
    const results = cls.students.flatMap(({ studentNo }, i) => [
      { student: studentNo, subject: "英语", value: 65 + ((i * 13) % 35) },
      { student: studentNo, subject: "数学", value: 76 + ((i * 11) % 35) },
    ])
    await op("exams.record", { exam: previous[index].id, results })
    await op("exams.record", {
      exam: exams[index].id,
      results: results.map((r, i) => {
        const evenStudent = Math.floor(i / 2) % 2 === 0
        const change = r.subject === "英语" ? (evenStudent ? 2 : -3) : evenStudent ? 6 : -6
        return { ...r, value: Math.min(r.subject === "英语" ? 100 : 120, r.value + change) }
      }),
    })
  }
  await op("rules.save", { name: "课堂表现好", delta: 2 })
  await op("rules.save", { name: "默写未订正", delta: -1 })
  await op("points.add", { class: "705", students: ["70501"], delta: 2, note: "主动回答问题" })
  await op("points.add", { class: "705", students: ["70503"], delta: -1, note: "未交作业" })
  await op("notes.add", { student: "70501", text: "课后确认了本周的单词复习计划。" })
  const { data: students } = await op("students.list", { class: "705" })
  return {
    check: check.id,
    recite: recite.id,
    exam: exams[0].id,
    student: students.rows.find(({ studentNo }) => studentNo === "70501").id,
  }
}

// 由 ego-browser 执行。使用真实登录页面，等待各页的假数据出现再拍照。
async function capture({ taskName, views, output, credentials }) {
  const fs = await import("node:fs/promises")
  const path = await import("node:path")
  const task = await taskSpace(taskName)
  const page = task.page("p1")
  const sizes = [
    ["d", 1280, 900],
    ["m", 390, 844],
  ]
  const issues = []
  async function viewport(width, height) {
    await page.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false })
  }
  async function open(url) {
    await page.goto(url)
  }
  async function shoot(dir, name, width, view) {
    const layout = await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        document
          .getAnimations()
          .filter((animation) => animation instanceof CSSTransition)
          .map((animation) => animation.finished.catch(() => {})),
      )
      return {
        width: innerWidth,
        scroll: document.documentElement.scrollWidth,
        scrollableTables: [...document.querySelectorAll('[data-slot="table-container"]')].filter(
          (node) => node.scrollWidth > node.clientWidth && node.clientWidth > 0,
        ).length,
      }
    })
    if (layout.width !== width) throw new Error(`${name} 截图宽度 ${layout.width}，预期 ${width}`)
    if (view.current && layout.scroll > width) issues.push(`${view.name}/${name} 横向溢出 ${layout.scroll - width}px`)
    await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true })
    console.log(`${view.name}/${name}.png${layout.scrollableTables ? `，${layout.scrollableTables} 张表格可横滚` : ""}`)
  }

  try {
    for (const view of views) {
      const dir = path.join(output, view.name)
      await fs.mkdir(dir, { recursive: true })
      await open(`${view.url}/login`)
      await page.waitForSelector('input[type="email"]', { state: "visible" })
      for (const [prefix, width, height] of sizes) {
        await viewport(width, height)
        await shoot(dir, `${prefix}-login`, width, view)
      }
      await page.fill('input[type="email"]', credentials.email)
      await page.fill('input[type="password"]', credentials.password)
      await page.click('loc=role:button[name="登录"]')
      await page.waitForURL(`${view.url}/`)
      const { fixture } = view
      const classPath = "/classes/705"
      const pages = [
        ["home", "/", "U3 单词默写"],
        ["checks", view.current ? `${classPath}?tab=checks` : "/checks", "U3 单词默写"],
        ["checks-1", `/checks/${fixture.check}`, "赵子涵"],
        ["checks-overview", `/checks/${fixture.check}`, "赵子涵", "整班总览"],
        ["checks-recite", `/checks/${fixture.recite}`, "赵子涵"],
        ["pending", view.current ? `${classPath}?tab=checks&view=pending` : "/pending?class=%22705%22", "孙一诺"],
        ["points", view.current ? `${classPath}?tab=points` : "/points", "主动回答问题"],
        ["exams", view.current ? `${classPath}?tab=exams` : "/exams", "单元测试 U3"],
        ["exams-1", `/exams/${fixture.exam}`, "赵子涵"],
        ["exams-analysis", `/exams/${fixture.exam}?tab=analysis`, "临界生"],
        ["students", "/students", "赵子涵"],
        ["students-1", `/students/${fixture.student}`, "主动回答问题"],
        ["settings", "/settings", "导入名册"],
        ...(view.guide ? [["guide", "/guide", "每天怎么用"]] : []),
        ...(view.current
          ? [
              ["class-overview", `${classPath}?tab=overview`, "学科概况"],
              ["seats", classPath, "座位看板"],
              ["seats-707", "/classes/707", "座位看板"],
              ["class-students", `${classPath}?tab=students`, "数学 1"],
              ["class-707", "/classes/707?tab=checks", "有理数运算订正"],
            ]
          : []),
      ]
      for (const [prefix, width, height] of sizes) {
        await viewport(width, height)
        for (const [name, url, text, click] of pages) {
          await open(`${view.url}${url}`)
          await page.waitForFunction(
            (content) =>
              (document.querySelector("main")?.innerText ?? document.body.innerText).includes(content) &&
              !document.querySelector('[data-slot="skeleton"]'),
            text,
            { timeout: 12000 },
          )
          if (click) {
            const role = await page.evaluate(
              (label) =>
                [...document.querySelectorAll('[role="radio"]')].some((node) => node.textContent.trim() === label)
                  ? "radio"
                  : "button",
              click,
            )
            await page.click(`loc=role:${role}[name="${click}"]`)
          }
          await shoot(dir, `${prefix}-${name}`, width, view)
        }
      }
      if (view.current) {
        const firstSeat = '[data-seat="1:1"]'
        const secondSeat = '[data-seat="1:2"]'
        const expectSeat = async (selector, expected) => {
          await page.waitForFunction(
            ({ selector, expected }) => document.querySelector(selector)?.textContent.includes(expected),
            { selector, expected },
          )
        }
        await open(`${view.url}/`)
        await page.click('main a[href="/classes/705"]')
        await page.waitForURL(`${view.url}${classPath}`)
        await expectSeat(firstSeat, "赵子涵")
        const layout = await page.evaluate(() => {
          const grid = document.querySelector("[data-seat-grid]")
          grid.scrollLeft = 100
          const result = {
            gridMoved: grid.scrollLeft > 0,
            pageFits: document.documentElement.scrollWidth === innerWidth,
          }
          grid.scrollLeft = 0
          return result
        })
        if (!layout.gridMoved || !layout.pageFits) throw new Error("390 宽时座位网格应独立横滚")
        await page.click('loc=role:radio[name="待过关"]')
        await expectSeat(firstSeat, "待过关 1 条")
        await page.click('loc=role:radio[name="积分"]')
        await expectSeat(firstSeat, "本周净分 +4")
        await page.click('loc=role:radio[name="成绩"]')
        await page.click('[aria-label="看板学科"]')
        await page.click('loc=role:option[name="数学"]')
        await expectSeat(firstSeat, "82 / 120 分")
        for (const [prefix, width, height] of sizes) {
          await viewport(width, height)
          await shoot(dir, `${prefix}-seats-scores`, width, view)
        }
        await page.click(firstSeat)
        await page.waitForSelector('[data-slot="sheet-content"] [data-slot="chart"] svg')
        await page.waitForFunction(() => {
          const sheet = document.querySelector('[data-slot="sheet-content"]')
          return (
            sheet?.textContent.includes("赵子涵") &&
            sheet?.textContent.includes("1组") &&
            sheet?.textContent.includes("有理数运算订正") &&
            sheet?.textContent.includes("主动回答问题") &&
            sheet?.textContent.includes("课后确认了本周的单词复习计划。")
          )
        })
        await page.click('[aria-label="成绩走势学科"]')
        await page.click('loc=role:option[name="数学"]')
        await page.waitForSelector('[aria-label="数学得分率走势"] svg')
        for (const [prefix, width, height] of sizes) {
          await viewport(width, height)
          await shoot(dir, `${prefix}-seats-sheet`, width, view)
        }
        const point = await page.evaluate(() => {
          const dot = document.querySelector('[aria-label="数学得分率走势"] .recharts-line-dots circle:last-child')
          const rect = dot.getBoundingClientRect()
          return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
        })
        await page.mouse.move(point.x, point.y, { label: "查看最近数学成绩" })
        await page.waitForFunction(() => {
          const chart = document.querySelector('[aria-label="数学得分率走势"]')
          const tooltip = chart?.querySelector(".recharts-tooltip-wrapper")
          if (!tooltip || getComputedStyle(tooltip).visibility !== "visible") return false
          const card = chart.getBoundingClientRect()
          const label = tooltip.getBoundingClientRect()
          return label.width > 0 && label.left >= card.left && label.right <= card.right
        })
        const mobileSheet = await page.evaluate(
          () => document.querySelector('[data-slot="sheet-content"]').getBoundingClientRect().width,
        )
        if (mobileSheet !== 390) throw new Error(`390 宽时学生档案应是全屏，实测 ${mobileSheet}`)
        await page.keyboard.press("Escape")
        await page.waitForFunction(() => !document.querySelector('[data-slot="sheet-content"]'))
        await page.waitForFunction(() => document.activeElement?.getAttribute("data-seat") === "1:1")
        await page.click('loc=role:button[name="调整座位"]')
        await page.click(firstSeat)
        await page.click(secondSeat)
        await expectSeat(firstSeat, "钱思雨")
        await page.click('loc=role:button[name="保存座位"]')
        await page.waitForFunction(() => !document.querySelector("#seat-rows"))
        await expectSeat(firstSeat, "钱思雨")
        await page.click('loc=role:button[name="撤销"]')
        await expectSeat(firstSeat, "赵子涵")
        await page.click(firstSeat)
        await page.click('loc=role:button[name="加分 / 扣分"]')
        await page.fill('input[name="reason"]', "座位看板实测记分")
        await page.click('loc=role:button[name="保存记分"]')
        await page.waitForFunction(() =>
          document.querySelector('[data-slot="sheet-content"]')?.textContent.includes("座位看板实测记分"),
        )
        await page.click('loc=role:link[name="打开完整档案"]')
        await page.waitForURL(`${view.url}/students/${fixture.student}`)
        await page.waitForFunction(() => document.querySelector("main")?.textContent.includes("各科成绩走势"))
        console.log(
          "current：两班各 40 名学生，座位默认入口、四视角、成绩折线、全屏 Sheet、Esc 还焦点、点选交换及撤销、快捷记分和完整档案均通过",
        )
        const checksUrl = `${view.url}${classPath}?tab=checks`
        await open(checksUrl)
        await page.waitForSelector('[aria-label="筛选学科"]')
        await page.click('[aria-label="筛选学科"]')
        await page.click('loc=role:option[name="数学"]')
        await page.waitForFunction(
          () =>
            document.querySelector("main").innerText.includes("有理数运算订正") &&
            !document.querySelector("main").innerText.includes("U3 单词默写"),
        )
        for (const [prefix, width, height] of sizes) {
          await viewport(width, height)
          await shoot(dir, `${prefix}-checks-math`, width, view)
        }
        await page.click('loc=role:button[name="新建检查"]')
        await page.waitForFunction(() => document.querySelector('input[name="subject"]')?.value === "数学")
        for (const [prefix, width, height] of sizes) {
          await viewport(width, height)
          await shoot(dir, `${prefix}-create-math`, width, view)
        }
        await page.keyboard.press("Escape")
        await page.waitForFunction(() => !document.querySelector('input[name="subject"]'))
        await open(`${view.url}/classes/707?tab=checks`)
        await page.waitForFunction(() => document.querySelector('[aria-label="筛选学科"]')?.textContent === "全部学科")
        await open(checksUrl)
        await page.waitForFunction(() => document.querySelector('[aria-label="筛选学科"]')?.textContent === "数学")
        await page.click('loc=role:button[name="新建检查"]')
        await page.fill('input[id="title"]', "浏览器验收检查")
        await page.click('loc=role:button[name="创建并开始登记"]')
        await page.waitForFunction(
          () =>
            document.querySelector("h1")?.textContent === "浏览器验收检查" &&
            document.querySelector("main [data-slot=badge]")?.textContent === "数学",
        )
        await page.click('loc=role:button[name="编辑检查"]')
        await page.fill('input[name="subject"]', "英")
        await page.click('loc=role:button[name="保存修改"]')
        await page.waitForFunction(
          () =>
            !document.querySelector('input[name="subject"]') &&
            document.querySelector("main [data-slot=badge]")?.textContent === "英语",
        )
        for (const tab of ["checks", "exams", "points"]) {
          await open(`${view.url}/${tab}`)
          await page.waitForURL(`${view.url}${classPath}?tab=${tab}`)
        }
        await open(checksUrl)
        await page.click('loc=role:tab[name="学生"]')
        await page.waitForFunction(() => document.querySelector("main").innerText.includes("班级名册"))
        await open(`${view.url}/pending?class=705`)
        await page.waitForURL(`${checksUrl}&view=pending`)
        await page.waitForFunction(() => document.querySelector("main").innerText.includes("有理数运算订正"))
        await page.waitForFunction(() => !document.querySelector("main").innerText.includes("U3 单词默写"))
        await open(`${view.url}/`)
        await page.click('loc=role:button[name="七5班"]')
        const classIsCollapsed = () => {
          const heading = document.querySelector('h2 button[aria-expanded="false"]')?.getAttribute("aria-labelledby")
          return heading != null && document.getElementById(heading)?.textContent === "七5班"
        }
        await page.waitForFunction(classIsCollapsed)
        await open(`${view.url}/`)
        await page.waitForFunction(classIsCollapsed)
        console.log("current：两班独立记忆学科、新建和编辑学科、学生标签、四个旧入口、首页折叠记忆均通过")
      }
      const signOut = await page.fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      })
      if (!signOut.ok) throw new Error(`结束演示登录失败：${signOut.status}`)
    }
    if (issues.length) throw new Error(issues.join("\n"))
  } finally {
    await page.cdp("Emulation.clearDeviceMetricsOverride")
    await task.finish({ keep: [] })
  }
}

try {
  await mkdir(output, { recursive: true })
  const credentials = { email: "demo@example.com", password: randomBytes(16).toString("hex") }
  const views = []
  for (const ref of [...refs, null]) {
    const name = ref
      ? execFileSync("git", ["rev-parse", "--verify", "--short=7", `${ref}^{commit}`], {
          cwd: root,
          encoding: "utf8",
        }).trim()
      : "current"
    const cwd = ref ? join(temp, name) : root
    if (ref) {
      await mkdir(cwd)
      const archive = join(temp, `${name}.tar`)
      execFileSync("git", ["archive", "--output", archive, name], { cwd: root })
      execFileSync("tar", ["-xf", archive, "-C", cwd])
      await symlink(join(root, "node_modules"), join(cwd, "node_modules"), "dir")
    }
    const port = await freePort()
    const hostname = `banji-ui-${randomBytes(4).toString("hex")}.localhost`
    const apiUrl = `http://127.0.0.1:${port}`
    const env = {
      ...process.env,
      NODE_ENV: "development",
      HOST: "127.0.0.1",
      PORT: String(port),
      DATABASE_URL: join(temp, `${name}.db`),
      BACKUP_DIR: join(temp, `${name}-backups`),
      BETTER_AUTH_URL: apiUrl,
      BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
      TRUSTED_ORIGINS: `http://${hostname}:*`,
    }
    const api = start(join(root, "node_modules/.bin/tsx"), ["src/server/index.ts"], cwd, env)
    await ready(`${apiUrl}/api/setup`, api)
    const fixture = await loadFixture(apiUrl, credentials)
    const webPort = await freePort()
    const viteConfig = join(temp, `${name}.vite.config.mts`)
    const originalConfig = join(cwd, "vite.config.ts")
    const cacheDir = join(temp, `${name}-vite-cache`)
    const allow = [cwd, join(root, "node_modules")]
    await writeFile(
      viteConfig,
      `import original from ${JSON.stringify(originalConfig)}
export default async (context) => {
  const config = await original(context)
  return {
    ...config,
    cacheDir: ${JSON.stringify(cacheDir)},
    server: { ...config.server, fs: { allow: ${JSON.stringify(allow)} } },
  }
}
`,
    )
    const vite = start(
      join(root, "node_modules/.bin/vite"),
      ["--config", viteConfig, "--port", String(webPort), "--strictPort"],
      cwd,
      env,
    )
    const url = `http://${hostname}:${webPort}`
    await ready(`http://127.0.0.1:${webPort}/api/setup`, vite)
    const guide = existsSync(join(cwd, "src/web/routes/guide.tsx"))
    views.push({ name, url, guide, current: !ref, fixture })
  }
  const args = { taskName: `班级工作台截图 ${Date.now()}`, views, output, credentials }
  const browser = spawn("ego-browser", ["nodejs"], { stdio: ["pipe", "inherit", "inherit"] })
  browser.stdin.end(`const run = ${capture.toString()};\nawait run(${JSON.stringify(args)});`)
  const status = await new Promise((done, reject) => {
    browser.once("error", reject).once("exit", done)
  })
  if (status !== 0) process.exitCode = 1
  else if (refs.length) {
    const labels = {
      seats: "七5班座位看板",
      "seats-707": "七7班座位看板",
      "seats-scores": "座位成绩视角",
      "seats-sheet": "学生档案侧栏",
      home: "今天",
      checks: "检查列表",
      "checks-1": "检查详情",
      pending: "待过关",
      exams: "考试列表",
      points: "积分",
      students: "跨班学生列表",
      "students-1": "学生档案",
      guide: "使用说明",
      "class-overview": "班级概览",
      "class-students": "班级名册",
      "class-707": "七7班检查",
      "checks-math": "数学检查筛选",
      "create-math": "筛选数学后新建检查",
    }
    const rows = []
    for (const [id, label] of Object.entries(labels)) {
      for (const [size, width] of [
        ["d", 1280],
        ["m", 390],
      ]) {
        const file = `${size}-${id}.png`
        const figures = views
          .filter(({ name }) => existsSync(join(output, name, file)))
          .map(
            ({ name, current }) =>
              `<figure><figcaption>${current ? "改后" : `改前 ${name}`}</figcaption><a href="${name}/${file}"><img loading="lazy" width="${width}" src="${name}/${file}" alt="${label}"></a></figure>`,
          )
        if (figures.length)
          rows.push(
            `<section id="${id}-${size}"><h2>${label} <small>${width}px</small></h2><div class="pair">${figures.join("")}</div></section>`,
          )
      }
    }
    await writeFile(
      join(output, "comparison.html"),
      `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>班主任工作台第一期 · 界面对比</title>
<style>
body{margin:0 auto;max-width:1440px;padding:24px;font:15px/1.6 system-ui,sans-serif;color:#222;background:#f7f6f2}
section{margin:2rem 0}h2{font-size:1.15rem}small{font-weight:400;color:#555}
.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:12px;align-items:start}
figure{margin:0;border:1px solid #d9d7d1;background:#fff;padding:8px}figcaption{margin-bottom:8px}img{display:block;max-width:100%;height:auto}
</style>
<h1>班主任工作台第一期 · 界面对比</h1>
<p>两班各 40 名演示学生。座位与侧栏为新页面。点击截图可看原尺寸。</p>
<nav>${Object.entries(labels)
        .map(([id, label]) => `<a href="#${id}-d">${label}</a>`)
        .join("　")}</nav>
${rows.join("\n")}
</html>`,
    )
  }
} finally {
  await Promise.all(
    children.map(async (child) => {
      if (child.exitCode !== null || child.signalCode !== null) return
      const exited = new Promise((done) => child.once("exit", done))
      child.kill()
      await exited
    }),
  )
  await rm(temp, { recursive: true, force: true })
}
