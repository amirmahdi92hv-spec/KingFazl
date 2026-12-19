import { Sandbox } from "@vercel/sandbox";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const API =
  process.env.NEXT_PUBLIC_KF_API_URL ||
  "https://kingfazl-platform-api.amirmahdi92hv.workers.dev";

type SourceFile = { path: string; content: string };

function safeFiles(value: unknown): SourceFile[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 40) {
    throw new Error("بسته سورس پروژه معتبر نیست.");
  }
  const seen = new Set<string>();
  let total = 0;
  const files: SourceFile[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const path = (item as SourceFile).path;
    const content = (item as SourceFile).content;
    if (typeof path !== "string" || typeof content !== "string") continue;
    const normalized = path.replace(/\\/g, "/").trim();
    const parts = normalized.split("/");
    const base = parts[parts.length - 1]?.toLowerCase() || "";
    if (
      !normalized ||
      normalized.startsWith("/") ||
      normalized.length > 140 ||
      parts.some((part) => !part || part === "." || part === "..") ||
      !/^[a-zA-Z0-9._/-]+$/.test(normalized) ||
      base === ".env" ||
      (base.startsWith(".env.") && base !== ".env.example") ||
      /(^|\/)(secrets?|credentials?)(\/|$)/i.test(normalized) ||
      seen.has(normalized)
    ) continue;
    total += Buffer.byteLength(content, "utf8");
    if (total > 320_000) throw new Error("حجم سورس پروژه بیش از حد مجاز است.");
    seen.add(normalized);
    files.push({ path: normalized, content });
  }
  if (!files.some((file) => file.path === "package.json")) {
    throw new Error("فایل package.json در پروژه وجود ندارد.");
  }
  return files;
}

async function commandOutput(result: Awaited<ReturnType<Sandbox["runCommand"]>>) {
  const [stdout, stderr] = await Promise.all([
    result.stdout().catch(() => ""),
    result.stderr().catch(() => ""),
  ]);
  return { exitCode: result.exitCode, stdout: stdout.slice(-12_000), stderr: stderr.slice(-12_000) };
}

export async function POST(request: NextRequest) {
  const initData = request.headers.get("X-Telegram-Init-Data") || "";
  if (!initData) return NextResponse.json({ error: "ورود تلگرام معتبر نیست." }, { status: 401 });

  const body = await request.json().catch(() => null) as { projectId?: string } | null;
  const projectId = body?.projectId || "";
  if (!/^[a-f0-9-]{36}$/i.test(projectId)) {
    return NextResponse.json({ error: "شناسه پروژه معتبر نیست." }, { status: 400 });
  }

  let sandbox: Sandbox | null = null;
  try {
    const sourceResponse = await fetch(API + "/api/projects/" + projectId + "/files", {
      headers: { "X-Telegram-Init-Data": initData },
      cache: "no-store",
    });
    const sourceData = await sourceResponse.json().catch(() => ({})) as {
      files?: unknown;
      error?: string;
    };
    if (!sourceResponse.ok) {
      return NextResponse.json(
        { error: sourceData.error || "دریافت سورس پروژه ممکن نشد." },
        { status: sourceResponse.status },
      );
    }

    const files = safeFiles(sourceData.files);
    const pkgFile = files.find((file) => file.path === "package.json")!;
    const packageJson = JSON.parse(pkgFile.content) as {
      scripts?: Record<string, string>;
    };
    const scripts = packageJson.scripts || {};
    const hasBuild = typeof scripts.build === "string";
    const hasTest = typeof scripts.test === "string";
    if (!hasBuild && !hasTest) {
      return NextResponse.json(
        { error: "این پروژه اسکریپت build یا test ندارد؛ سورس باید اصلاح شود." },
        { status: 422 },
      );
    }

    sandbox = await Sandbox.create({
      timeout: 55_000,
      persistent: false,
      resources: { vcpus: 1 },
    });

    await sandbox.writeFiles(
      files.map((file) => ({
        path: "/vercel/app/" + file.path,
        content: Buffer.from(file.content, "utf8"),
      })),
    );

    const install = await sandbox.runCommand({
      cmd: "npm",
      args: ["install", "--no-audit", "--no-fund"],
      cwd: "/vercel/app",
    });
    const installResult = await commandOutput(install);
    if (install.exitCode !== 0) {
      return NextResponse.json(
        { ok: false, stage: "install", ...installResult, error: "نصب وابستگی‌های پروژه ناموفق بود." },
        { status: 422 },
      );
    }

    let buildResult: Awaited<ReturnType<typeof commandOutput>> | null = null;
    if (hasBuild) {
      const build = await sandbox.runCommand({
        cmd: "npm",
        args: ["run", "build"],
        cwd: "/vercel/app",
      });
      buildResult = await commandOutput(build);
      if (build.exitCode !== 0) {
        return NextResponse.json(
          { ok: false, stage: "build", install: installResult, ...buildResult, error: "Build پروژه با خطا روبه‌رو شد." },
          { status: 422 },
        );
      }
    }

    let testResult: Awaited<ReturnType<typeof commandOutput>> | null = null;
    if (hasTest) {
      const test = await sandbox.runCommand({
        cmd: "npm",
        args: ["test", "--", "--run"],
        cwd: "/vercel/app",
      });
      testResult = await commandOutput(test);
      if (test.exitCode !== 0) {
        return NextResponse.json(
          { ok: false, stage: "test", install: installResult, build: buildResult, ...testResult, error: "آزمون‌های پروژه موفق نبودند." },
          { status: 422 },
        );
      }
    }

    return NextResponse.json({
      ok: true,
      status: "passed",
      files: files.length,
      checks: {
        dependencies: "passed",
        build: hasBuild ? "passed" : "not-defined",
        tests: hasTest ? "passed" : "not-defined",
      },
      build: buildResult,
      tests: testResult,
      message: "نصب وابستگی‌ها و بررسی‌های تعریف‌شده با موفقیت انجام شد.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "خطای اجرای محیط ایزوله.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  } finally {
    if (sandbox) {
      await sandbox.stop().catch(() => undefined);
    }
  }
}
