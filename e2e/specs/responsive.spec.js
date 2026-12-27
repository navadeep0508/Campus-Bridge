// Responsive screenshots, overflow checks, and console-error capture.
const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const { ACCOUNTS, watchConsole, login, logout } = require("../helpers");

const OUTPUT_DIR = path.join(__dirname, "..", "artifacts", "screenshots");

const PAGES = [
  { group: "public", name: "landing", url: "/" },
  { group: "public", name: "login", url: "/login" },
  { group: "public", name: "error-404", url: "/missing-page-for-visual-check", allow404: true },
  { group: "student", name: "student-dashboard", url: "/home" },
  { group: "student", name: "courses", url: "/mycourse" },
  { group: "student", name: "compiler", url: "/compiler?problem_id=1", wait: "#compilerApp" },
  { group: "student", name: "practice", url: "/myverse" },
  { group: "student", name: "tracks", url: "/coding_tracks" },
  { group: "student", name: "python-track", url: "/python" },
  { group: "student", name: "student-attendance", url: "/attendance" },
  { group: "student", name: "student-assignments", url: "/student/assignments" },
  { group: "student", name: "timetable", url: "/timetable" },
  { group: "student", name: "coding-assessments", url: "/student_coding_assesment" },
  { group: "student", name: "code-room", url: "/code_room" },
  { group: "student", name: "student-chat", url: "/chat" },
  { group: "student", name: "leaderboard", url: "/student%20leaderboard" },
  { group: "student", name: "profile", url: "/profile" },
  { group: "student", name: "ai-assistant", url: "/ai_code_assistant" },
  { group: "student", name: "code-review", url: "/code-review" },
  { group: "student", name: "career-match", url: "/job_match_recomender" },
  { group: "student", name: "institution", url: "/institution" },
  { group: "faculty", name: "faculty-dashboard", url: "/faculty" },
  { group: "faculty", name: "faculty-attendance", url: "/faculty/attendance" },
  { group: "faculty", name: "faculty-assignments", url: "/faculty/assignments", wait: "#assignmentsList:not([hidden]), #assignmentsEmpty:not([hidden])" },
  { group: "faculty", name: "coding-assessment", url: "/faculty/coding_assessment" },
  { group: "faculty", name: "faculty-chat", url: "/faculty_chat" },
  { group: "admin", name: "admin-dashboard", url: "/dashboard/admin" },
  { group: "admin", name: "admin-faculty", url: "/faculty/admin", wait: "#peopleBody tr" },
  { group: "admin", name: "admin-students", url: "/students/admin", wait: "#peopleBody tr" },
  { group: "admin", name: "admin-system", url: "/admin/system" },
];

const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 1366, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
];

for (const viewport of WIDTHS) {
  test.describe(`viewport ${viewport.width}px`, () => {
    test(`pages render without overflow or console errors at ${viewport.width}px`, async ({ page }) => {
      test.setTimeout(240_000);
      await page.setViewportSize(viewport);
      const dir = path.join(OUTPUT_DIR, String(viewport.width));
      fs.mkdirSync(dir, { recursive: true });
      const problems = [];
      const errors = watchConsole(page);
      let current = "startup";
      page.on("response", (response) => {
        if (response.status() >= 400) problems.push(`${current}: HTTP ${response.status()} for ${response.url()}`);
      });

      let session = "none";
      const ensureSession = async (group) => {
        if (group === "public" || group === session) return;
        if (session !== "none") {
          await page.context().clearCookies();
          session = "none";
        }
        const email = group === "student" ? ACCOUNTS.student : group === "faculty" ? ACCOUNTS.faculty : ACCOUNTS.admin;
        await login(page, email);
        session = group;
      };

      for (const entry of PAGES) {
        current = entry.name;
        errors.length = 0;
        problems.length = 0;
        await ensureSession(entry.group);
        const response = await page.goto(entry.url, { waitUntil: "networkidle" });
        const status = response ? response.status() : 0;
        if (entry.allow404) {
          expect(status).toBe(404);
        } else if (status !== 200) {
          problems.push(`${entry.name}: unexpected status ${status}`);
        }
        if (entry.wait) {
          await page.locator(entry.wait).first().waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
        }
        await page.waitForTimeout(250);

        const metrics = await page.evaluate(() => {
          const doc = document.documentElement;
          const overflowing = [];
          const viewportWidth = window.innerWidth;
          document.querySelectorAll("body *").forEach((el) => {
            const rect = el.getBoundingClientRect();
            if (rect.width > 0 && rect.right > viewportWidth + 2 && getComputedStyle(el).position !== "fixed") {
              const style = getComputedStyle(el);
              // Ignore elements inside a scroll container that clips them deliberately.
              let parent = el.parentElement;
              let clipped = false;
              while (parent) {
                const parentStyle = getComputedStyle(parent);
                if (["auto", "scroll", "hidden"].includes(parentStyle.overflowX)) { clipped = true; break; }
                parent = parent.parentElement;
              }
              if (!clipped && style.visibility !== "hidden") {
                overflowing.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 2).join(".")} right=${Math.round(rect.right)}`);
              }
            }
          });
          return {
            docOverflow: doc.scrollWidth - viewportWidth,
            overflowing: overflowing.slice(0, 5),
            title: document.title,
          };
        });

        const file = path.join(dir, `${entry.name}.png`);
        await page.screenshot({ path: file, fullPage: true });

        if (metrics.docOverflow > 2 || metrics.overflowing.length) {
          problems.push(`${entry.name}: horizontal overflow ${metrics.docOverflow}px ${metrics.overflowing.join(" | ")}`);
        }
        const relevantErrors = errors.filter((message) => !(entry.allow404 && /404/.test(message)));
        if (relevantErrors.length) problems.push(`${entry.name}: console errors ${JSON.stringify(relevantErrors.slice(0, 3))}`);
        const finalProblems = problems.filter((message) => !(entry.allow404 && /HTTP 404/.test(message)));

        expect(finalProblems, `Problems on ${entry.name} at ${viewport.width}px:\n${finalProblems.join("\n")}`).toEqual([]);
      }

      await page.context().clearCookies();
      await logout(page).catch(() => {});
    });
  });
}
