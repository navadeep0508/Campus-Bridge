// End-to-end journeys for admin, faculty, and student roles.
const { test, expect } = require("@playwright/test");
const { ACCOUNTS, DEMO_PASSWORD, watchConsole, login, logout, unique, addPerson } = require("../helpers");

test.describe("Campus Bridge journeys", () => {
  test("admin creates faculty, faculty creates assignment, student submits, faculty reviews", async ({ page }) => {
    test.setTimeout(120_000);
    const errors = watchConsole(page);
    const suffix = unique("f");
    const faculty = {
      name: `E2E Faculty ${suffix}`,
      email: `e2e.faculty.${suffix}@example.test`,
      password: "E2eFacultyPass2026!",
      roll_number: `FAC-${suffix}`,
      branch: "CSE",
      subject: "Data Structures",
      sections: "A",
    };
    const subject = `E2E Assignment ${suffix}`;

    await test.step("admin adds a faculty account", async () => {
      await login(page, ACCOUNTS.admin);
      await page.goto("/dashboard/admin");
      await expect(page.locator("h1")).toContainText("Campus overview");
      await addPerson(page, "faculty", faculty);
      await expect(page.locator("#peopleBody")).toContainText(faculty.name);
    });

    await test.step("new faculty signs in and creates an assignment", async () => {
      await logout(page);
      await login(page, faculty.email, faculty.password);
      await page.goto("/faculty/assignments");
      await page.click("#newAssignmentButton");
      await page.fill("#assignmentSubject", subject);
      await page.selectOption("#assignmentYear", "1");
      await page.fill("#assignmentBranch", "CSE");
      await page.fill("#assignmentDeadline", "2027-01-15T12:00");
      await page.fill("#assignmentDescription", "Write a short report and share a viewable link.");
      await page.click("#assignmentSave");
      await expect(page.locator("#assignmentsList")).toContainText(subject);
    });

    await test.step("student sees the assignment and submits a link", async () => {
      await logout(page);
      await login(page, ACCOUNTS.student);
      await page.goto("/student/assignments");
      const card = page.locator("article", { hasText: subject });
      await expect(card).toBeVisible();
      await expect(card).toContainText("Not submitted");
      await card.getByRole("button", { name: /Submit work/ }).click();
      await page.fill("#driveLink", "https://example.com/e2e-submission-" + suffix);
      await page.fill("#comments", "Submitted from the E2E journey.");
      await page.click("#submissionSubmit");
      await expect(page.locator("article", { hasText: subject })).toContainText("Submitted", { timeout: 15_000 });
    });

    await test.step("faculty reviews the submission", async () => {
      await logout(page);
      await login(page, faculty.email, faculty.password);
      await page.goto("/faculty/assignments");
      const card = page.locator("article", { hasText: subject });
      await card.getByRole("button", { name: "Submit", exact: true }).click();
      await expect(page.locator("#submissionsModal")).toBeVisible();
      await expect(page.locator("#submissionsSummary")).toContainText("1 of 2 students");
      await expect(page.locator("#submissionsList")).toContainText("https://example.com/e2e-submission-" + suffix);
      await expect(page.locator("#submissionsList")).toContainText("Submitted from the E2E journey.");
      await page.keyboard.press("Escape");
      await expect(page.locator("#submissionsModal")).toBeHidden();
    });

    expect(errors).toEqual([]);
  });

  test("admin creates a student and the student sees their cohort workspace", async ({ page }) => {
    test.setTimeout(120_000);
    const errors = watchConsole(page);
    const suffix = unique("s");
    const student = {
      name: `E2E Student ${suffix}`,
      email: `e2e.student.${suffix}@example.test`,
      password: "E2eStudentPass2026!",
      roll_number: `E2E-${suffix}`,
      branch: "CSE",
      section: "A",
      semester: "1",
    };

    await login(page, ACCOUNTS.admin);
    await addPerson(page, "student", student);
    await expect(page.locator("#peopleBody")).toContainText(student.name);

    await logout(page);
    await login(page, student.email, student.password);
    await expect(page.locator("h1")).toContainText(`Welcome back, ${student.name}`);
    await expect(page.locator(".faculty-profile")).toContainText("CSE");
    await expect(page.locator(".faculty-profile")).toContainText("Semester 1");

    await page.goto("/mycourse");
    await expect(page.locator("main")).toContainText("Programming Fundamentals");
    await expect(page.locator("main")).toContainText("CSE101");

    await page.goto("/attendance");
    await expect(page.locator("main")).toContainText("No attendance recorded yet");

    await page.goto("/timetable");
    await expect(page.locator("h1")).toBeVisible();

    await page.goto("/profile");
    await expect(page.locator("main")).toContainText(student.email);
    await expect(page.locator("main")).toContainText(student.roll_number);

    await page.goto("/student%20leaderboard");
    await expect(page.locator("h1")).toContainText("Coding leaderboard");

    expect(errors).toEqual([]);
  });

  test("student uses code room, chat, and a faculty coding assessment", async ({ page }) => {
    test.setTimeout(180_000);
    const errors = watchConsole(page);
    const suffix = unique("c");

    await test.step("student creates a code room, shares code and chats", async () => {
      await login(page, ACCOUNTS.student);
      await page.goto("/code_room");
      await page.fill("#roomName", `E2E Room ${suffix}`);
      await page.selectOption("#roomLanguage", "python");
      await page.click("#createRoomButton");
      await page.waitForURL(/\/code_room_page\/\d+/);
      await expect(page.locator("#codeRoomPage")).toBeVisible();

      await page.fill("#roomCode", 'print("hello from e2e")');
      await page.locator("#roomCode").blur();
      await expect(page.locator("#saveState")).toHaveText("Saved");
      await page.reload();
      await expect(page.locator("#roomCode")).toHaveValue('print("hello from e2e")');

      await page.fill("#roomMessageInput", "Hello code room");
      await page.click("#roomMessageSend");
      await expect(page.locator("#roomMessages")).toContainText("Hello code room");
      await expect(page.locator("#roomParticipants, #participantList")).toContainText("sunny");

      page.once("dialog", (dialog) => dialog.accept());
      await page.click("#leaveRoomButton");
      await page.waitForURL(/\/code_room$/);
    });

    await test.step("student starts a faculty chat and sends a message", async () => {
      await page.goto("/chat");
      await page.fill("#userSearch", "john");
      await page.click("#userSearchButton");
      const result = page.locator("#userSearchResults .chat-user-row", { hasText: "john" });
      await expect(result).toBeVisible();
      await result.getByRole("button", { name: "Start chat" }).click();
      await expect(page.locator("#chatComposer")).toBeVisible();
      await page.fill("#chatInput", `Hello faculty ${suffix}`);
      await page.click("#chatSend");
      await expect(page.locator("#chatMessages .chat-message.is-mine")).toContainText(`Hello faculty ${suffix}`);
    });

    await test.step("faculty publishes a coding assessment", async () => {
      await logout(page);
      await login(page, ACCOUNTS.faculty);
      await page.goto("/faculty/coding_assessment");
      await page.fill("#title", `E2E Coding ${suffix}`);
      await page.fill("#description", "Read an integer and print its value. Print the input unchanged.");
      await page.fill("#input_format", "One integer");
      await page.fill("#output_format", "The same integer");
      await page.fill('textarea[name="test_inputs[]"]', "7");
      await page.fill('textarea[name="test_outputs[]"]', "7");
      await page.click("#assessmentSubmit");
      await expect(page.locator(".alert-success")).toContainText("Assessment created successfully");
    });

    await test.step("student opens the assessment and sees graceful execution error", async () => {
      await logout(page);
      await login(page, ACCOUNTS.student);
      await page.goto("/student_coding_assesment");
      const card = page.locator("article", { hasText: `E2E Coding ${suffix}` });
      await expect(card).toBeVisible();
      await card.locator("[data-open-assessment]").click();
      await expect(page.locator("#assessmentWorkspace")).toBeVisible();
      await expect(page.locator("#problemTitle")).toHaveText(`E2E Coding ${suffix}`);
      await page.fill("#editor", "print(input())");
      await page.click("#submitButton");
      await expect(page.locator("#output")).toContainText("not configured");
      await page.click("#closeAssessment");
      await expect(page.locator("#assessmentList")).toBeVisible();
    });

    // The coding assessment submit intentionally returns 503 while Judge0 is
    // unconfigured; the page handles it. Chromium logs the failed request.
    expect(errors.filter((message) => !message.includes("503"))).toEqual([]);
  });

  test("access control, error pages, and security headers hold in the browser", async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto("/home");
    await expect(page).toHaveURL(/\/login$/);

    const landing = await page.request.get("/");
    expect(landing.status()).toBe(200);
    expect(landing.headers()["content-security-policy"]).toContain("script-src 'self' https://unpkg.com");
    expect(landing.headers()["x-content-type-options"]).toBe("nosniff");
    expect(landing.headers()["x-frame-options"]).toBe("SAMEORIGIN");

    await page.goto("/login");
    const loginText = await page.locator("body").innerText();
    expect(loginText).not.toContain("CampusBridgeStudent2026");
    expect(loginText).not.toContain("admin@gmail.com");

    await login(page, ACCOUNTS.student);
    await page.goto("/dashboard/admin");
    await expect(page).toHaveURL(/\/home$/);
    await page.goto("/admin/system");
    await expect(page).toHaveURL(/\/home$/);

    const sections = await page.request.get("/get_sections");
    expect(sections.status()).toBe(403);
    const tampered = await page.request.post("/create_code_room", { data: { name: "x", language: "python" } });
    expect(tampered.status()).toBe(403);
    expect(errors).toEqual([]);

    const missing = await page.goto("/definitely-not-a-page");
    expect(missing.status()).toBe(404);
    await expect(page.locator("h1")).toHaveText("Page not found");
  });
});
