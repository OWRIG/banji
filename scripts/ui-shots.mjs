#!/usr/bin/env node
// 用法：scripts/ui-shots.mjs [输出目录] [Git 版本 …]
// 依赖：已运行 pnpm install，ego-browser 已连接。默认截图写入 /tmp/banji-ui-shots。
// 自动启动本机临时服务和假名单数据库，拍完退出。带 Git 版本时复用同一份假数据拍历史界面。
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
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date())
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
  ]
  const classes = ["705", "707"].map((code, classIndex) => ({
    code,
    name: `七${code.at(-1)}班`,
    students: names.map((name, i) => ({
      name: classIndex ? `${name[0]}晓${name.at(-1)}` : name,
      studentNo: `${code}${String(i + 1).padStart(2, "0")}`,
      gender: i % 2 ? "女" : "男",
      group: String(Math.floor(i / 4) + 1),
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
  const examInput = { class: ["705", "707"], type: "unit", date }
  const { data: previous } = await op("exams.create", { ...examInput, title: "英语单元测试 U2" })
  const { data: exams } = await op("exams.create", { ...examInput, title: "英语单元测试 U3" })
  for (const [index, cls] of classes.entries()) {
    const results = cls.students.map(({ studentNo }, i) => ({ student: studentNo, value: 65 + ((i * 13) % 35) }))
    await op("exams.record", { exam: previous[index].id, results })
    await op("exams.record", {
      exam: exams[index].id,
      results: results.map((r, i) => ({ ...r, value: Math.min(100, r.value + (i % 2 ? -3 : 2)) })),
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
async function capture({ taskName, views, output, credentials, fixture }) {
  const fs = await import("node:fs/promises")
  const path = await import("node:path")
  const task = await taskSpace(taskName)
  const page = task.page("p1")
  const pages = [
    ["home", "/", "U3 单词默写"],
    ["checks", "/checks", "U3 单词默写"],
    ["checks-1", `/checks/${fixture.check}`, "赵子涵"],
    ["checks-overview", `/checks/${fixture.check}`, "赵子涵", "整班总览"],
    ["checks-recite", `/checks/${fixture.recite}`, "赵子涵"],
    ["pending", "/pending", "孙一诺"],
    ["points", "/points", "主动回答问题"],
    ["exams", "/exams", "英语单元测试 U3"],
    ["exams-1", `/exams/${fixture.exam}`, "赵子涵"],
    ["exams-analysis", `/exams/${fixture.exam}?tab=analysis`, "临界生"],
    ["students", "/students", "赵子涵"],
    ["students-1", `/students/${fixture.student}`, "主动回答问题"],
    ["settings", "/settings", "导入名册"],
    ["guide", "/guide", "每天怎么用"],
  ]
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
      for (const [prefix, width, height] of sizes) {
        await viewport(width, height)
        for (const [name, url, text, click] of pages) {
          if (name === "guide" && !view.guide) continue
          await open(`${view.url}${url}`)
          await page.waitForFunction(
            (content) =>
              (document.querySelector("main")?.innerText ?? document.body.innerText).includes(content) &&
              !document.querySelector('[data-slot="skeleton"]'),
            text,
            { timeout: 12000 },
          )
          if (click) await page.click(`loc=role:${view.current ? "radio" : "button"}[name="${click}"]`)
          await shoot(dir, `${prefix}-${name}`, width, view)
        }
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
  const port = await freePort()
  const hostname = `banji-ui-${randomBytes(4).toString("hex")}.localhost`
  const env = {
    ...process.env,
    NODE_ENV: "development",
    HOST: "127.0.0.1",
    PORT: String(port),
    DATABASE_URL: join(temp, "app.db"),
    BACKUP_DIR: join(temp, "backups"),
    BETTER_AUTH_URL: `http://127.0.0.1:${port}`,
    BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
    TRUSTED_ORIGINS: `http://${hostname}:*`,
  }
  const api = start(join(root, "node_modules/.bin/tsx"), ["src/server/index.ts"], root, env)
  const apiUrl = env.BETTER_AUTH_URL
  await ready(`${apiUrl}/api/setup`, api)
  const credentials = { email: "demo@example.com", password: randomBytes(16).toString("hex") }
  const fixture = await loadFixture(apiUrl, credentials)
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
    views.push({ name, url, guide, current: !ref })
  }
  const args = { taskName: `班级工作台截图 ${Date.now()}`, views, output, credentials, fixture }
  const browser = spawn("ego-browser", ["nodejs"], { stdio: ["pipe", "inherit", "inherit"] })
  browser.stdin.end(`const run = ${capture.toString()};\nawait run(${JSON.stringify(args)});`)
  const status = await new Promise((done, reject) => {
    browser.once("error", reject).once("exit", done)
  })
  if (status !== 0) process.exitCode = 1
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
