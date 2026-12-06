import { expect, test, type Page } from "@playwright/test";

type UserRole = "STUDENT" | "TEACHER" | "HOD" | "PRINCIPAL" | "ADMIN";

interface RoleTestCase {
  role: UserRole;
  queryKey: string;
  label: string;
  loginId: string;
  portalPath: string;
  navChecks: Array<{ linkName: string; expectedPath: string }>;
}

const DEMO_BANNER_TEXT = "DEMO DATA — Vignan Mastery 2.0 (Demo Environment)";

const ROLE_CASES: RoleTestCase[] = [
  {
    role: "STUDENT",
    queryKey: "student",
    label: "Student",
    loginId: "23L31A0501",
    portalPath: "/portal/student",
    navChecks: [
      { linkName: "Timetable", expectedPath: "/portal/student/timetable" },
      { linkName: "Calendar", expectedPath: "/portal/student/calendar" },
      { linkName: "Materials", expectedPath: "/portal/student/materials" },
      { linkName: "Feedback", expectedPath: "/portal/student/feedback" },
    ],
  },
  {
    role: "TEACHER",
    queryKey: "teacher",
    label: "Teacher",
    loginId: "TCH-CSE-01",
    portalPath: "/portal/teacher",
    navChecks: [
      { linkName: "Timetable", expectedPath: "/portal/teacher/timetable" },
      { linkName: "Materials", expectedPath: "/portal/teacher/materials" },
      { linkName: "Reports", expectedPath: "/portal/teacher/reports" },
    ],
  },
  {
    role: "HOD",
    queryKey: "hod",
    label: "HOD",
    loginId: "HOD-CSE",
    portalPath: "/portal/hod",
    navChecks: [
      { linkName: "Timetable", expectedPath: "/portal/hod/timetable" },
      { linkName: "Calendar", expectedPath: "/portal/hod/calendar" },
      { linkName: "Feedback", expectedPath: "/portal/hod/feedback" },
      { linkName: "Reports", expectedPath: "/portal/hod/reports" },
    ],
  },
  {
    role: "PRINCIPAL",
    queryKey: "principal",
    label: "Principal",
    loginId: "PRIN001",
    portalPath: "/portal/principal",
    navChecks: [
      { linkName: "Timetable", expectedPath: "/portal/principal/timetable" },
      { linkName: "Calendar", expectedPath: "/portal/principal/calendar" },
      { linkName: "Feedback", expectedPath: "/portal/principal/feedback" },
      { linkName: "Reports", expectedPath: "/portal/principal/reports" },
    ],
  },
  {
    role: "ADMIN",
    queryKey: "admin",
    label: "Admin",
    loginId: "ADMIN001",
    portalPath: "/portal/admin",
    navChecks: [
      { linkName: "Timetable", expectedPath: "/portal/admin/timetable" },
      { linkName: "Calendar", expectedPath: "/portal/admin/calendar" },
      { linkName: "Feedback", expectedPath: "/portal/admin/feedback" },
      { linkName: "Reports", expectedPath: "/portal/admin/reports" },
    ],
  },
];

async function mockPortalApis(page: Page, roleCase: RoleTestCase) {
  const userPayload = {
    id: 101,
    login_id: roleCase.loginId,
    full_name: `Demo ${roleCase.label}`,
    email: `${roleCase.queryKey}@viit.edu.in`,
    role: roleCase.role,
    is_active: true,
    must_change_password: false,
    department_code: "CSE",
    department_name: "Computer Science and Engineering",
  };

  await page.route("**/api/**", async (route) => {
    const url = route.request().url();

    if (url.includes("/api/accounts/login/")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          token: `e2e-token-${roleCase.queryKey}`,
          user: userPayload,
        }),
      });
      return;
    }

    if (url.includes("/api/accounts/me/")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(userPayload),
      });
      return;
    }

    if (url.includes("/api/notifications/unread-count/")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ unread_count: 0 }),
      });
      return;
    }

    if (url.includes("/api/attendance/me/")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          reg_no: roleCase.loginId,
          provider: "demo_simulated",
          is_demo: true,
          overall_pct: 84.5,
          attended: 169,
          held: 200,
          skippable: 25,
          subject_wise: [
            {
              code: "CS301",
              subject: "Data Structures & Algorithms",
              attended: 44,
              held: 50,
              pct: 88.0,
              skippable: 8,
              needed_for_75: 0,
            },
          ],
          daily_history: [
            {
              date: "2026-02-10",
              attended: 5,
              held: 6,
              pct: 83.3,
              status: "Present",
            },
          ],
          synced_at: "2026-02-10T10:00:00Z",
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ results: [], items: [] }),
    });
  });
}

test.describe("Role Portals Login & Navigation", () => {
  for (const roleCase of ROLE_CASES) {
    test(`${roleCase.label} logs in, sees DemoBanner, and navigates portal sections`, async ({
      page,
    }) => {
      await mockPortalApis(page, roleCase);

      await page.goto(`/login?role=${roleCase.queryKey}`);

      const demoBanner = page.getByRole("status", {
        name: "Demo environment notice",
      });
      await expect(demoBanner).toBeVisible();
      await expect(demoBanner).toContainText(DEMO_BANNER_TEXT);

      await page.locator("#login-id").fill(roleCase.loginId);
      await page.locator("#password").fill("Demo@1234");
      await page.getByRole("button", { name: `Sign In as ${roleCase.label}` }).click();

      await page.waitForURL(`**${roleCase.portalPath}`);
      await expect(demoBanner).toBeVisible();

      for (const nav of roleCase.navChecks) {
        await page
          .locator("aside nav")
          .getByRole("link", { name: nav.linkName, exact: true })
          .click();
        await page.waitForURL(`**${nav.expectedPath}`);
        await expect(demoBanner).toBeVisible();
      }
    });
  }

  test("Student Attendance page displays Demo Mode label", async ({ page }) => {
    const studentCase = ROLE_CASES[0];
    await mockPortalApis(page, studentCase);

    await page.goto("/login?role=student");
    await page.locator("#login-id").fill(studentCase.loginId);
    await page.locator("#password").fill("Demo@1234");
    await page.getByRole("button", { name: "Sign In as Student" }).click();
    await page.waitForURL("**/portal/student");

    await page
      .locator("aside nav")
      .getByRole("link", { name: "Attendance", exact: true })
      .click();
    await page.waitForURL("**/portal/student/attendance");

    await expect(
      page.getByText("Demo Mode — Simulated Attendance Provider")
    ).toBeVisible();
    await expect(page.getByText("Data Structures & Algorithms")).toBeVisible();
  });
});
