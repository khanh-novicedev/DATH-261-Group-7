import { test, expect, Page, APIRequestContext } from '@playwright/test';

const API = 'http://127.0.0.1:8080/api';
// Seeded local test accounts (same as backend-regression-test.ps1); override with environment variables
const INSTRUCTOR = { email: process.env.INSTRUCTOR_EMAIL ?? 'instructor@class2life.com', password: process.env.INSTRUCTOR_PASSWORD ?? 'instructor123' };
const ADMIN = { email: process.env.ADMIN_EMAIL ?? 'admin@class2life.com', password: process.env.ADMIN_PASSWORD ?? 'admin123' };
const LEARNER_PASSWORD = 'E2eLearner123!';

const run = Date.now().toString().slice(-8);

// ---------- helpers: data setup through the API ----------

async function apiLogin(request: APIRequestContext, email: string, password: string) {
    const res = await request.post(`${API}/auth/login`, { data: { email, password } });
    expect(res.ok(), `API login as ${email}`).toBeTruthy();
    return (await res.json()).data.accessToken as string;
}

async function registerLearner(request: APIRequestContext, label: string) {
    const fullName = `E2E ${label} ${run}`;
    const email = `e2e.${label.toLowerCase()}.${run}@class2life.test`;
    const res = await request.post(`${API}/auth/register`, {
        data: { fullName, email, password: LEARNER_PASSWORD, role: 'LEARNER' },
    });
    expect(res.ok(), 'register learner').toBeTruthy();
    return { fullName, email };
}

async function createPublishedCourse(request: APIRequestContext, title: string) {
    const token = await apiLogin(request, INSTRUCTOR.email, INSTRUCTOR.password);
    const headers = { Authorization: `Bearer ${token}` };
    const created = await request.post(`${API}/courses`, {
        headers,
        data: {
            title,
            description: 'End-to-end test course',
            category: 'Testing',
            lessons: [
                { sequenceNumber: 1, title: 'Lesson one', type: 'TEXT', contentUrl: null },
                { sequenceNumber: 2, title: 'Lesson two', type: 'TEXT', contentUrl: null },
            ],
        },
    });
    expect(created.ok(), 'create course').toBeTruthy();
    const course = (await created.json()).data;
    const published = await request.patch(`${API}/courses/${course.id}/status`, { headers, data: { status: 'PUBLISHED' } });
    expect(published.ok(), 'publish course').toBeTruthy();
    return { id: course.id as string, firstLessonId: course.lessons[0].id as string };
}

// ---------- helper: log in through the real login page ----------

async function uiLogin(page: Page, email: string, password: string) {
    await page.goto('/login');
    await page.getByPlaceholder('@example.com').fill(email);
    await page.getByPlaceholder('Enter your password').fill(password);
    await page.getByRole('button', { name: 'Log in' }).click();
}

const shot = (page: Page, name: string) => page.screenshot({ path: `screenshots/${name}.png`, fullPage: true });

// ---------- E2E-1: learner ----------

test('E2E-1 learner: find a course, enrol, complete a lesson', async ({ page, request }) => {
    const title = `E2E Course ${run}`;
    const course = await createPublishedCourse(request, title);
    const learner = await registerLearner(request, 'Learner');

    await test.step('log in as learner', async () => {
        await uiLogin(page, learner.email, LEARNER_PASSWORD);
        await expect(page).toHaveURL(/\/student\/dashboard/);
        await shot(page, 'e2e1-1-dashboard');
    });

    await test.step('find the course in the catalogue', async () => {
        await page.goto('/student/catalog');
        await page.getByPlaceholder('Search by course title...').fill(title);
        await page.getByText(title).first().click();
        await expect(page).toHaveURL(new RegExp(`/student/catalog/${course.id}`));
        await shot(page, 'e2e1-2-course-detail');
    });

    await test.step('enrol', async () => {
        await page.getByRole('button', { name: 'Enrol in course' }).click();
        await expect(page.getByText("You're enrolled!")).toBeVisible();
        await shot(page, 'e2e1-3-enrolled');
        await page.getByRole('button', { name: 'Start learning' }).click();
        await expect(page).toHaveURL(new RegExp(`/student/courses/${course.id}`));
    });

    await test.step('open the first lesson and mark it complete', async () => {
        await page.goto(`/student/courses/${course.id}/lessons/${course.firstLessonId}`);
        await page.getByRole('button', { name: 'Mark as complete' }).click();
        await expect(page.getByRole('button', { name: 'Completed' })).toBeVisible();
        await shot(page, 'e2e1-4-lesson-completed');
    });

    await test.step('progress is kept after reload', async () => {
        await page.reload();
        await expect(page.getByRole('button', { name: 'Completed' })).toBeVisible();
    });
});

// ---------- E2E-2: instructor ----------

test('E2E-2 instructor: create a new course', async ({ page }) => {
    const title = `E2E Instructor Course ${run}`;

    await test.step('log in as instructor', async () => {
        await uiLogin(page, INSTRUCTOR.email, INSTRUCTOR.password);
        await expect(page).toHaveURL(/\/teacher/);
        await shot(page, 'e2e2-1-teacher-dashboard');
    });

    await test.step('create a course from My Courses', async () => {
        await page.getByText('My Courses', { exact: true }).first().click();
        await page.getByRole('button', { name: '+ New course' }).click();
        await page.getByPlaceholder('Enter the name...').fill(title);
        await page.getByPlaceholder('About this course...').fill('Created by the end-to-end test');
        await page.getByPlaceholder('e.g. Teamwork').fill('Testing');
        await shot(page, 'e2e2-2-create-form');
        await page.getByRole('button', { name: 'Create', exact: true }).click();
    });

    await test.step('the new course is listed', async () => {
        await expect(page.getByText(title).first()).toBeVisible();
        await shot(page, 'e2e2-3-course-created');
    });
});

// ---------- E2E-3: admin ----------

test('E2E-3 admin: suspend a user, who can then no longer log in', async ({ page, request }) => {
    const learner = await registerLearner(request, 'Suspend');

    await test.step('log in as admin', async () => {
        await uiLogin(page, ADMIN.email, ADMIN.password);
        await expect(page).toHaveURL(/\/admin/);
        await expect(page.getByRole('heading', { name: 'User Management' })).toBeVisible();
    });

    await test.step('find the learner and suspend the account', async () => {
        await page.getByPlaceholder('Search users...').fill(learner.fullName);
        const row = page.getByRole('row').filter({ hasText: learner.fullName });
        await expect(row).toBeVisible();
        await row.getByRole('button').last().click(); // open the row's actions menu
        await page.getByText('Suspend Account').click();
        // wait until the server has saved the new status, not just until the page shows it
        const saved = page.waitForResponse((r) => r.url().includes('/status') && r.request().method() === 'PATCH');
        await page.getByRole('button', { name: 'Confirm Suspend' }).click();
        expect((await saved).ok(), 'server saved the suspension').toBeTruthy();
        await expect(row.getByText('SUSPENDED')).toBeVisible();
        await shot(page, 'e2e3-1-user-suspended');
    });

    await test.step('the suspended learner can no longer log in', async () => {
        const res = await request.post(`${API}/auth/login`, { data: { email: learner.email, password: LEARNER_PASSWORD } });
        expect(res.status()).toBe(403);
        expect((await res.json()).errorCode).toBe('ACCOUNT_SUSPENDED');
    });
});
