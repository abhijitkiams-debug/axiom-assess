/* eslint-disable no-console */
import type { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { buildBank, CATEGORIES } from "../src/lib/bank";
import { BALANCED_MIX, DEFAULT_DIFFICULTY_MIX, DEFAULT_PROCTORING } from "../src/lib/engine/config";
import { categoryBreakdown, estimateAbility, normCdf, thetaToIq, type ScoredItem } from "../src/lib/engine/scoring";
import { apportion } from "../src/lib/engine/select";
import { makeLoginId } from "../src/lib/students";
import { seedPlan } from "../src/lib/seed-mode";
import { DSA_LLD_QUESTIONS } from "../src/lib/bank/dsa-lld-questions";
import { buildDsaBank, DSA_GEN_PREFIX, DSA_GEN_TOTAL } from "../src/lib/bank/dsa";
import { closeIdle, prisma, runAs } from "../src/lib/db";
import { OUR_COMPANY } from "../src/lib/session";

const DEMO_PASSWORD = process.env.SEED_PASSWORD || "Passw0rd!";

const FIRST = ["Aarav", "Diya", "Vihaan", "Ananya", "Ishaan", "Saanvi", "Kabir", "Myra", "Reyansh", "Aadhya", "Arjun", "Kiara", "Rohan", "Anika", "Dhruv", "Meera", "Aditya", "Riya", "Kunal", "Sneha", "Nikhil", "Pooja", "Siddharth", "Tanvi", "Yash", "Zara", "Farhan", "Isha", "Manav", "Naina"];
const LAST = ["Sharma", "Iyer", "Patel", "Reddy", "Khan", "Das", "Menon", "Gupta", "Nair", "Singh", "Bose", "Kulkarni", "Joshi", "Rao", "Chopra"];

async function main() {
  const reset = process.argv.includes("--reset");
  if (reset) {
    console.log("Resetting database…");
    await prisma.$transaction([
      prisma.proctorEvent.deleteMany(),
      prisma.attempt.deleteMany(),
      prisma.assessmentAssignment.deleteMany(),
      prisma.assessment.deleteMany(),
      prisma.question.deleteMany(),
      prisma.subject.deleteMany(),
      prisma.emailLog.deleteMany(),
      prisma.user.deleteMany(),
      prisma.college.deleteMany(),
      prisma.auditLog.deleteMany(),
      prisma.setting.deleteMany(),
    ]);
  }

  /* ---------------- Question bank ---------------- */
  const existing = await prisma.question.count();
  if (existing === 0) {
    console.log("Generating 3,000-question bank…");
    const bank = buildBank(undefined, (c, n) => console.log(`  ${c.padEnd(22)} ${n}`));
    for (let i = 0; i < bank.length; i += 500) {
      await prisma.question.createMany({
        data: bank.slice(i, i + 500).map((q) => ({
          code: q.code,
          category: q.category,
          difficulty: q.difficulty,
          stem: q.stem,
          figure: (q.figure ?? undefined) as Prisma.InputJsonValue | undefined,
          options: q.options as unknown as Prisma.InputJsonValue,
          answer: q.answer,
          explanation: q.explanation,
          tags: q.tags,
          source: "GENERATED",
        })),
      });
    }
    console.log(`Inserted ${bank.length} questions.`);
  } else console.log(`Question bank already has ${existing} questions — skipping.`);

  /* ---------------- Demo subject "Aptitude" (idempotent: upsert + skipDuplicates on code) ---------------- */
  const aptitude = await prisma.subject.upsert({
    where: { companyId_name: { companyId: OUR_COMPANY, name: "Aptitude" } },
    update: {},
    create: { name: "Aptitude", description: "Demo subject: 20 quick aptitude questions.", marksCorrect: 1, marksWrong: 0.25, passPercent: 40 },
  });
  const APT: [string, string[], number, number][] = [
    ["What is 15% of 200?", ["20", "25", "30", "35", "40"], 2, 1],
    ["Next number: 2, 4, 8, 16, ?", ["24", "30", "32", "36", "64"], 2, 1],
    ["A train covers 120 km in 2 hours. Its speed in km/h is", ["40", "50", "60", "70", "80"], 2, 1],
    ["If 3x + 5 = 20, then x =", ["3", "4", "5", "6", "7"], 2, 1],
    ["The average of 10, 20 and 30 is", ["15", "20", "25", "30", "60"], 1, 1],
    ["A shirt costs 800 after a 20% discount. Its marked price is", ["900", "960", "1000", "1050", "1200"], 2, 2],
    ["Simple interest on 5000 at 10% per year for 2 years is", ["500", "750", "1000", "1100", "1500"], 2, 2],
    ["The ratio 3:5 expressed as a percentage of the second term is", ["40%", "50%", "60%", "70%", "80%"], 2, 2],
    ["Two pipes fill a tank in 6 and 12 hours. Together they fill it in", ["3 h", "4 h", "5 h", "6 h", "9 h"], 1, 3],
    ["If A is twice as old as B and their ages total 36, B is", ["10", "12", "14", "16", "18"], 1, 2],
    ["Next number: 1, 1, 2, 3, 5, 8, ?", ["11", "12", "13", "14", "15"], 2, 2],
    ["The LCM of 12 and 18 is", ["6", "24", "36", "72", "216"], 2, 3],
    ["A man walks 3 km north then 4 km east. Distance from the start is", ["5 km", "6 km", "7 km", "8 km", "12 km"], 0, 3],
    ["If 5 workers finish a job in 12 days, 10 workers finish it in", ["4", "5", "6", "8", "24"], 2, 3],
    ["The probability of getting a head in one fair coin toss is", ["1/4", "1/3", "1/2", "2/3", "1"], 2, 2],
    ["What is the square root of 1764?", ["32", "38", "42", "48", "52"], 2, 4],
    ["A sum doubles in 5 years at simple interest. The rate per year is", ["5%", "10%", "15%", "20%", "25%"], 3, 4],
    ["How many ways can 4 people stand in a line?", ["12", "16", "20", "24", "64"], 3, 4],
    ["A boat goes 15 km/h in still water; the stream is 5 km/h. Upstream speed is", ["5", "10", "15", "20", "25"], 1, 4],
    ["The sum of the first 20 natural numbers is", ["190", "200", "210", "220", "420"], 2, 5],
  ];
  const aptRes = await prisma.question.createMany({
    skipDuplicates: true,
    data: APT.map(([stem, opts, ans, difficulty], i) => ({
      code: `APT-${String(i + 1).padStart(3, "0")}`,
      subjectId: aptitude.id,
      difficulty,
      difficultySource: "AUTHOR" as const,
      stem,
      options: opts.map((text, j) => ({ id: "abcde"[j], text })) as unknown as Prisma.InputJsonValue,
      answer: "abcde"[ans],
      explanation: "",
      tags: ["demo"],
      source: "MANUAL" as const,
    })),
  });
  console.log(`Aptitude subject: ${aptRes.count} new questions (${APT.length} total in demo set).`);

  /* ---------------- DSA + LLD bank (specs/features/dsa-lld); idempotent on code, edits in the bank survive ---------------- */
  const dsaRes = await prisma.question.createMany({
    skipDuplicates: true,
    data: DSA_LLD_QUESTIONS.map((q) => ({
      code: q.code,
      dsaVariant: q.variant,
      dsaSection: q.section,
      difficulty: q.difficulty,
      difficultySource: "AUTHOR" as const,
      stem: q.stem,
      options: q.options as unknown as Prisma.InputJsonValue,
      answer: q.answer,
      explanation: q.explanation,
      tags: q.tags,
      source: "MANUAL" as const,
    })),
  });
  console.log(`DSA + LLD: ${dsaRes.count} new questions (${DSA_LLD_QUESTIONS.length} in the set).`);

  /* ---------------- DSA + LLD generated bank, 4,000 (specs/features/dsa-lld-bank, dsa-lld-25); insert-only, so HR edits survive ---------------- */
  const genHave = await prisma.question.count({ where: { code: { startsWith: DSA_GEN_PREFIX } } });
  const gen = genHave >= DSA_GEN_TOTAL ? [] : buildDsaBank();
  let genNew = 0;
  for (let i = 0; i < gen.length; i += 500) {
    const r = await prisma.question.createMany({
      skipDuplicates: true,
      data: gen.slice(i, i + 500).map((q) => ({
        code: q.code,
        dsaVariant: q.variant,
        dsaSection: q.section,
        difficulty: q.difficulty,
        difficultySource: "AUTHOR" as const,
        stem: q.stem,
        options: q.options as unknown as Prisma.InputJsonValue,
        answer: q.answer,
        explanation: q.explanation,
        tags: q.tags,
        source: "GENERATED" as const,
      })),
    });
    genNew += r.count;
  }
  console.log(genHave >= DSA_GEN_TOTAL ? `DSA + LLD generated bank already has ${genHave} — skipping.` : `DSA + LLD generated bank: ${genNew} new questions.`);

  // dsa-lld-25 FR-006: every DSA + LLD assessment is a 25-question paper (the split comes from dsaCount, default 20).
  const dsa25 = await prisma.assessment.updateMany({ where: { kind: "DSA_LLD", questionCount: { not: 25 } }, data: { questionCount: 25 } });
  if (dsa25.count) console.log(`DSA + LLD: ${dsa25.count} assessment(s) switched to 25 questions.`);

  const settings = [
    { key: "platform", value: { name: "Axiom Assess", supportEmail: "support@example.com", certificateSignatory: "Director of Assessments" } },
    { key: "defaults", value: { proctoring: { ...DEFAULT_PROCTORING }, difficultyMix: DEFAULT_DIFFICULTY_MIX } as unknown as Prisma.InputJsonValue },
  ];

  /* ---------------- Production (SEED_DEMO=0): settings + one bootstrap admin, never demo data ---------------- */
  const plan = seedPlan(process.env, await prisma.user.count());
  if (plan.kind !== "demo") {
    await prisma.setting.createMany({ data: settings, skipDuplicates: true });
    if (plan.kind === "admin") {
      await prisma.user.create({
        data: { email: plan.email, name: "Platform Administrator", role: "SUPER_ADMIN", passwordHash: await bcrypt.hash(plan.password, 10), mustChangePassword: true },
      });
      console.log(`Created Company Admin ${plan.email}; they must change the password at first sign-in.`);
    } else if (plan.kind === "no-admin") console.warn("No admin created: set ADMIN_EMAIL and ADMIN_PASSWORD and restart.");
    else console.log("Users already exist — no admin created.");
    return;
  }

  if ((await prisma.user.count()) > 0) {
    console.log("Users already exist — skipping demo data. Run with --reset to rebuild everything.");
    return;
  }

  /* ---------------- Settings ---------------- */
  await prisma.setting.createMany({ data: settings });

  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  /* ---------------- Colleges & admins ---------------- */
  const colleges = await Promise.all(
    [
      { name: "Northfield Institute of Technology", code: "NIT", city: "Pune", departments: ["CSE", "ECE", "MECH", "CIVIL"], batches: ["2025", "2026", "2027"] },
      { name: "Westbrook College of Arts & Science", code: "WCAS", city: "Bengaluru", departments: ["Physics", "Economics", "English", "Mathematics"], batches: ["2026", "2027"] },
      { name: "Riverside University", code: "RVU", city: "Chennai", departments: ["BBA", "BCA", "B.Com"], batches: ["2025", "2026"] },
    ].map((c) => prisma.college.create({ data: c })),
  );

  const superAdmin = await prisma.user.create({ data: { email: "admin@axiom.test", name: "Platform Administrator", role: "SUPER_ADMIN", passwordHash: hash } });
  for (const c of colleges) {
    await prisma.user.create({ data: { email: `admin@${c.code.toLowerCase()}.test`, name: `${c.code} Placement Cell`, role: "COLLEGE_ADMIN", collegeId: c.id, passwordHash: hash } });
  }

  /* ---------------- Candidates ---------------- */
  const candidates: { id: string; collegeId: string; skill: number }[] = [];
  let k = 0;
  for (const c of colleges) {
    for (let i = 0; i < 24; i++) {
      const name = `${FIRST[(k * 7) % FIRST.length]} ${LAST[(k * 11) % LAST.length]}`;
      const rollNumber = `${c.code}${String(1000 + i)}`;
      const u = await prisma.user.create({
        data: {
          loginId: makeLoginId(c.code, rollNumber),
          email: i === 0 ? `student@${c.code.toLowerCase()}.test` : `${name.toLowerCase().replace(/\s+/g, ".")}.${k}@${c.code.toLowerCase()}.test`,
          name,
          role: "CANDIDATE",
          collegeId: c.id,
          department: c.departments[i % c.departments.length],
          batch: c.batches[i % c.batches.length],
          rollNumber,
          passwordHash: hash,
        },
      });
      // demo "true ability" for simulated historic results
      const z = Math.sqrt(-2 * Math.log(Math.random() + 1e-9)) * Math.cos(2 * Math.PI * Math.random());
      candidates.push({ id: u.id, collegeId: c.id, skill: z });
      k++;
    }
  }

  /* ---------------- Assessments ---------------- */
  const now = Date.now();
  const day = 86_400_000;
  const live = await prisma.assessment.create({
    data: {
      title: "National Reasoning Aptitude Test — Winter 2026",
      description: "A 40-question, multi-domain assessment of fluid and crystallised reasoning.",
      instructions:
        "Answer every question; there is no negative marking. You may move freely between questions and flag items to revisit. The timer cannot be paused. Keep your face visible to the camera and stay in full-screen mode throughout.",
      createdById: superAdmin.id,
      durationMinutes: 45,
      questionCount: 40,
      categoryMix: BALANCED_MIX as Prisma.InputJsonValue,
      difficultyMix: DEFAULT_DIFFICULTY_MIX,
      startsAt: new Date(now - day),
      endsAt: new Date(now + 14 * day),
      published: true,
      resultsPublished: true,
      proctoring: DEFAULT_PROCTORING as unknown as Prisma.InputJsonValue,
    },
  });
  const quick = await prisma.assessment.create({
    data: {
      title: "Quick Cognitive Screener",
      description: "A short 20-question screener with lighter proctoring — ideal for a first try.",
      instructions: "20 questions, 20 minutes. Webcam is required; microphone monitoring is off.",
      createdById: superAdmin.id,
      durationMinutes: 20,
      questionCount: 20,
      categoryMix: BALANCED_MIX as Prisma.InputJsonValue,
      difficultyMix: { "1": 20, "2": 30, "3": 30, "4": 15, "5": 5 },
      startsAt: new Date(now - day),
      endsAt: new Date(now + 30 * day),
      published: true,
      resultsPublished: true,
      proctoring: { ...DEFAULT_PROCTORING, microphone: false, maxViolations: 0, fullscreen: false } as unknown as Prisma.InputJsonValue,
    },
  });
  const upcoming = await prisma.assessment.create({
    data: {
      title: "Placement Readiness — Advanced Reasoning",
      description: "High-difficulty assessment for final-year placement shortlisting.",
      instructions: "Strict proctoring. Negative marking of 0.25 per wrong answer applies to the raw score.",
      createdById: superAdmin.id,
      durationMinutes: 60,
      questionCount: 50,
      categoryMix: { ...BALANCED_MIX, LOGICAL_DEDUCTION: 2, ABSTRACT_MATRIX: 2 } as Prisma.InputJsonValue,
      difficultyMix: { "1": 0, "2": 10, "3": 30, "4": 35, "5": 25 },
      startsAt: new Date(now + 7 * day),
      endsAt: new Date(now + 8 * day),
      published: true,
      negativeMarking: 0.25,
      proctoring: { ...DEFAULT_PROCTORING, maxViolations: 8, noiseSensitivity: 4 } as unknown as Prisma.InputJsonValue,
    },
  });
  const pastAssessment = await prisma.assessment.create({
    data: {
      title: "Orientation Reasoning Benchmark — Autumn 2026",
      description: "Completed benchmark used for cohort analytics.",
      createdById: superAdmin.id,
      durationMinutes: 40,
      questionCount: 32,
      categoryMix: BALANCED_MIX as Prisma.InputJsonValue,
      difficultyMix: DEFAULT_DIFFICULTY_MIX,
      startsAt: new Date(now - 40 * day),
      endsAt: new Date(now - 30 * day),
      published: true,
      resultsPublished: true,
      proctoring: DEFAULT_PROCTORING as unknown as Prisma.InputJsonValue,
    },
  });
  for (const a of [live, quick, upcoming, pastAssessment])
    for (const c of colleges) await prisma.assessmentAssignment.create({ data: { assessmentId: a.id, collegeId: c.id } });

  /* ---------------- Simulated historical results (for analytics demo) ---------------- */
  console.log("Simulating historical attempts for analytics…");
  const qs = await prisma.question.findMany({ select: { id: true, category: true, difficulty: true, options: true, answer: true } });
  const byCatLvl = new Map<string, typeof qs>();
  for (const q of qs) byCatLvl.set(`${q.category}:${q.difficulty}`, [...(byCatLvl.get(`${q.category}:${q.difficulty}`) ?? []), q]);
  const cats = apportion(32, BALANCED_MIX as Record<string, number>);
  for (const cand of candidates.slice(0, 60)) {
    const items: { q: string; o: string[] }[] = [];
    const answers: Record<string, { a: string; f: boolean; t: number }> = {};
    const scored: ScoredItem[] = [];
    for (const cat of CATEGORIES) {
      const per = apportion(cats[cat], DEFAULT_DIFFICULTY_MIX);
      for (const [lvl, n] of Object.entries(per)) {
        const pool = byCatLvl.get(`${cat}:${lvl}`) ?? [];
        for (let i = 0; i < n; i++) {
          const q = pool[Math.floor(Math.random() * pool.length)];
          if (!q || items.some((x) => x.q === q.id)) continue;
          const opts = (q.options as { id: string }[]).map((o) => o.id);
          const b = Number(lvl) - 3;
          const p = 0.2 + 0.8 / (1 + Math.exp(-1.2 * (cand.skill - b)));
          const correct = Math.random() < p;
          const pick = correct ? q.answer : opts.filter((o) => o !== q.answer)[Math.floor(Math.random() * (opts.length - 1))];
          items.push({ q: q.id, o: opts });
          answers[q.id] = { a: pick, f: false, t: 20000 + Math.floor(Math.random() * 60000) };
          scored.push({ difficulty: q.difficulty, timesServed: 0, timesCorrect: 0, nOptions: opts.length, correct, category: q.category });
        }
      }
    }
    const { theta } = estimateAbility(scored);
    const iq = thetaToIq(theta);
    const correctCount = scored.filter((s) => s.correct).length;
    const started = new Date(now - 35 * day + Math.random() * 3 * day);
    const integrity = Math.random() < 0.85 ? 100 - Math.floor(Math.random() * 12) : 40 + Math.floor(Math.random() * 30);
    const at = await prisma.attempt.create({
      data: {
        assessmentId: pastAssessment.id,
        candidateId: cand.id,
        status: "SUBMITTED",
        startedAt: started,
        deadlineAt: new Date(started.getTime() + 40 * 60_000),
        submittedAt: new Date(started.getTime() + (25 + Math.random() * 14) * 60_000),
        items,
        answers,
        correctCount,
        accuracy: correctCount / items.length,
        ability: theta,
        iq,
        normPercentile: Math.round(normCdf((iq - 100) / 15) * 1000) / 10,
        categoryScores: categoryBreakdown(scored) as unknown as Prisma.InputJsonValue,
        integrityScore: integrity,
        violationCount: integrity < 80 ? Math.floor((100 - integrity) / 6) : 0,
        identityConfirmed: true,
        certificateCode: randomBytes(6).toString("hex").toUpperCase(),
      },
    });
    if (integrity < 80) {
      await prisma.proctorEvent.createMany({
        data: [
          { attemptId: at.id, type: "TAB_HIDDEN", severity: "MEDIUM", message: "Switched tab or minimised window", createdAt: new Date(started.getTime() + 8 * 60_000) },
          { attemptId: at.id, type: "MULTIPLE_FACES", severity: "HIGH", message: "More than one face detected", createdAt: new Date(started.getTime() + 15 * 60_000) },
          { attemptId: at.id, type: "NOISE", severity: "LOW", message: "Sustained speech or noise detected", createdAt: new Date(started.getTime() + 16 * 60_000) },
        ],
      });
    }
    for (const s of items) await prisma.question.update({ where: { id: s.q }, data: { timesServed: { increment: 1 }, timesCorrect: { increment: answers[s.q].a === qs.find((q) => q.id === s.q)!.answer ? 1 : 0 } } });
  }

  console.log("\nSeed complete. Demo accounts (password: %s)", DEMO_PASSWORD);
  console.log("  Company Admin admin@axiom.test");
  for (const c of colleges) console.log(`  Organisation Admin admin@${c.code.toLowerCase()}.test`);
  for (const c of colleges) console.log(`  Candidate     student@${c.code.toLowerCase()}.test`);
  await seedStaff();
}

const DEMO_ASSESSMENT = "National Reasoning Aptitude Test — Winter 2026";

/* Phase 2 staff demo users. Only runs with the rest of the demo data (never adds known-password accounts to a live database); upserts keep it idempotent. */
async function seedStaff() {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const staff = [
    { email: "hr@axiom.test", name: "Hiring Team (HR)", role: "HR" as const },
    { email: "interviewer@axiom.test", name: "Demo Interviewer", role: "INTERVIEWER" as const },
    { email: "viewer@axiom.test", name: "Demo Viewer", role: "VIEWER" as const },
  ];
  const users = [];
  for (const s of staff) users.push(await prisma.user.upsert({ where: { companyId_email: { companyId: OUR_COMPANY, email: s.email } }, update: {}, create: { ...s, passwordHash: hash } }));
  const demo = await prisma.assessment.findFirst({ where: { title: DEMO_ASSESSMENT }, select: { id: true } });
  if (demo) {
    const interviewer = users[1];
    await prisma.assessmentMember.upsert({
      where: { assessmentId_userId: { assessmentId: demo.id, userId: interviewer.id } },
      update: {},
      create: { assessmentId: demo.id, userId: interviewer.id },
    });
  }
  console.log("Staff demo accounts: hr@axiom.test, interviewer@axiom.test (team: %s), viewer@axiom.test", demo ? DEMO_ASSESSMENT : "none — demo assessment missing");
}

runAs(OUR_COMPANY, main)
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => closeIdle(Date.now(), true));
