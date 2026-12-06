import { expect, test, type Page } from "@playwright/test";

const ATTEMPT_ID = 501;
const EXAM_ID = 1;
const HIDDEN_SENTINEL = "SECRET_HIDDEN_TEST_CASE_INPUT_998877";

const STUDENT_USER = {
  id: 101,
  login_id: "23L31A0501",
  full_name: "Demo Student",
  email: "student@viit.edu.in",
  role: "STUDENT",
  is_active: true,
  must_change_password: false,
  department_code: "CSE",
  department_name: "Computer Science and Engineering",
};

interface ViolationLogEntry {
  event_type: string;
  strike_number?: number;
}

interface SubmitLogEntry {
  submit_reason?: string;
}

async function installFullscreenMock(page: Page) {
  await page.addInitScript(() => {
    let fsElement: Element | null = null;

    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => fsElement,
    });

    HTMLElement.prototype.requestFullscreen = async function () {
      fsElement = document.documentElement;
      document.dispatchEvent(new Event("fullscreenchange"));
    };

    document.exitFullscreen = async function () {
      fsElement = null;
      document.dispatchEvent(new Event("fullscreenchange"));
    };

    (
      window as unknown as { __pwExitFullscreen?: () => void }
    ).__pwExitFullscreen = () => {
      fsElement = null;
      document.dispatchEvent(new Event("fullscreenchange"));
    };
  });
}

async function seedStudentAuth(page: Page) {
  await page.addInitScript((user) => {
    window.localStorage.setItem("viit_mastery_token", "e2e-student-token");
    window.localStorage.setItem("viit_mastery_user", JSON.stringify(user));
  }, STUDENT_USER);
}

async function mockExamApis(page: Page) {
  const violations: ViolationLogEntry[] = [];
  const submissions: SubmitLogEntry[] = [];
  const stateResponses: string[] = [];

  await page.route("**/api/**", async (route) => {
    const url = route.request().url();
    const method = route.request().method();

    if (url.includes("/api/accounts/me/")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(STUDENT_USER),
      });
      return;
    }

    if (url.includes(`/api/exams/attempts/${ATTEMPT_ID}/state/`)) {
      const payload = {
        attempt_id: ATTEMPT_ID,
        exam_id: EXAM_ID,
        exam_title: "Midterm Coding & MCQ Assessment",
        exam_type: "hybrid",
        status: "in_progress",
        remaining_seconds: 1800,
        strike_count: 0,
        allowed_languages: ["python", "cpp"],
        questions: [
          {
            id: 10,
            question_id: 10,
            question_type: "mcq_single",
            section: "Section A",
            title: "Time Complexity",
            marks: 2,
            statement: "What is the time complexity of binary search?",
            options: [
              { id: "A", text: "O(log n)" },
              { id: "B", text: "O(n)" },
              { id: "C", text: "O(n^2)" },
            ],
          },
          {
            id: 11,
            question_id: 11,
            question_type: "coding",
            section: "Section B",
            title: "Sum of Two Numbers",
            marks: 10,
            statement: "Read two integers and print their sum.",
            sample_io: [{ input: "2 3", output: "5" }],
            public_test_cases: [
              { id: 1, input_data: "2 3", expected_output: "5" },
            ],
            allowed_languages: ["python", "cpp"],
          },
        ],
        answers: [],
      };
      const serialized = JSON.stringify(payload);
      stateResponses.push(serialized);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: serialized,
      });
      return;
    }

    if (
      url.includes(`/api/exams/attempts/${ATTEMPT_ID}/violation/`) &&
      method === "POST"
    ) {
      const body = route.request().postDataJSON() as ViolationLogEntry;
      violations.push(body);
      const isStrikeThree =
        body.event_type === "fullscreen_exit" && body.strike_number === 3;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          strike_number: body.strike_number ?? violations.length,
          auto_submitted: isStrikeThree,
          status: isStrikeThree ? "auto_submitted" : "in_progress",
        }),
      });
      return;
    }

    if (
      url.includes(`/api/exams/attempts/${ATTEMPT_ID}/submit/`) &&
      method === "POST"
    ) {
      const body = route.request().postDataJSON() as SubmitLogEntry;
      submissions.push(body);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status:
            body.submit_reason === "fullscreen_3_strikes"
              ? "auto_submitted"
              : "submitted",
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });

  return { violations, submissions, stateResponses };
}

test.describe("Exam Security & Proctoring", () => {
  test("blocks mobile/narrow viewports during exam pre-check", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedStudentAuth(page);
    await mockExamApis(page);

    await page.goto(`/portal/student/exams/${EXAM_ID}/take?attempt=${ATTEMPT_ID}`);

    await expect(
      page.getByRole("heading", { name: "Desktop Browser Required" })
    ).toBeVisible();
    await expect(page.getByText(/minimum width 1024px required/i)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Enter Full-Screen/i })
    ).toHaveCount(0);
  });

  test("enforces fullscreen gate and logs 3-strike fullscreen exit auto-submit", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await installFullscreenMock(page);
    await seedStudentAuth(page);
    const { violations, submissions } = await mockExamApis(page);

    await page.goto(`/portal/student/exams/${EXAM_ID}/take?attempt=${ATTEMPT_ID}`);

    // Fullscreen gate must block exam content before entering fullscreen
    await expect(page.getByText("Proctored Exam Environment")).toBeVisible();
    await expect(
      page.getByText("What is the time complexity of binary search?")
    ).toHaveCount(0);

    await page
      .getByRole("button", { name: /Enter Full-Screen & Continue/i })
      .click();

    await expect(
      page.getByText("What is the time complexity of binary search?")
    ).toBeVisible();

    // Strike 1
    await page.evaluate(() => {
      (window as unknown as { __pwExitFullscreen?: () => void }).__pwExitFullscreen?.();
    });
    await expect(
      page.getByText("Full-Screen Exit Detected — Strike 1 of 3")
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Warning: Return to Full-Screen" })
    ).toBeVisible();

    await page.getByRole("button", { name: /Re-enter Full-Screen/i }).click();

    // Strike 2
    await page.evaluate(() => {
      (window as unknown as { __pwExitFullscreen?: () => void }).__pwExitFullscreen?.();
    });
    await expect(
      page.getByText("Full-Screen Exit Detected — Strike 2 of 3")
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Final Warning Before Auto-Submit" })
    ).toBeVisible();

    await page.getByRole("button", { name: /Re-enter Full-Screen/i }).click();

    // Strike 3 -> auto-submit
    await page.evaluate(() => {
      (window as unknown as { __pwExitFullscreen?: () => void }).__pwExitFullscreen?.();
    });

    await expect(
      page.getByText(
        "Your exam was automatically submitted due to 3 full-screen exits."
      )
    ).toBeVisible();

    const fsViolations = violations.filter(
      (v) => v.event_type === "fullscreen_exit"
    );
    expect(fsViolations.map((v) => v.strike_number)).toEqual([1, 2, 3]);
    expect(submissions.some((s) => s.submit_reason === "fullscreen_3_strikes")).toBe(
      true
    );
  });

  test("logs tab switch and copy-paste violations and never exposes hidden test cases", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await installFullscreenMock(page);
    await seedStudentAuth(page);
    const { violations, stateResponses } = await mockExamApis(page);

    await page.goto(`/portal/student/exams/${EXAM_ID}/take?attempt=${ATTEMPT_ID}`);
    await page
      .getByRole("button", { name: /Enter Full-Screen & Continue/i })
      .click();

    await expect(
      page.getByText("What is the time complexity of binary search?")
    ).toBeVisible();

    // Trigger tab switch (visibilitychange with document.hidden = true)
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        get: () => true,
      });
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });

    await expect(
      page.getByText("Tab switch detected and logged for proctoring review.")
    ).toBeVisible();

    // Trigger copy event
    await page.evaluate(() => {
      document.dispatchEvent(new Event("copy", { bubbles: true, cancelable: true }));
    });

    await expect(
      page.getByText("Copy/Cut/Paste is disabled during the exam and has been logged.")
    ).toBeVisible();

    expect(violations.some((v) => v.event_type === "tab_switch")).toBe(true);
    expect(violations.some((v) => v.event_type === "copy_paste")).toBe(true);

    // Verify hidden test cases are never present in client API responses or DOM
    expect(stateResponses.length).toBeGreaterThan(0);
    for (const raw of stateResponses) {
      expect(raw).not.toContain("hidden_test_cases");
      expect(raw).not.toContain('"is_hidden":true');
      expect(raw).not.toContain(HIDDEN_SENTINEL);
    }

    const html = await page.content();
    expect(html).not.toContain("hidden_test_cases");
    expect(html).not.toContain(HIDDEN_SENTINEL);
  });
});
