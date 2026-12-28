import { expect, test, type Page } from "@playwright/test";

const MESSAGE = "We need a modern website with 5 pages. Not sure about colours. Mail me at owner@bakery.com";
const EXTRACTION = {
  isProjectRequest: true,
  projectType: "website",
  points: [
    { topic: "deliverable", stance: "included", text: "a website", quote: "modern website", check: "agreed" },
    { topic: "pages", stance: "included", text: "5 pages", quote: "5 pages", check: "agreed" },
    { topic: "feature", stance: "unknown", text: "colours", quote: "Not sure about colours", check: "agreed" },
    { topic: "deadline", stance: "included", text: "done in 2 weeks", quote: "in 2 weeks", check: "agreed" },
  ],
};

let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  page.on("pageerror", (error) => problems.push(error.message));
});

const answerWith = (page: Page, status: number, body: object) =>
  page.route("**/api/review", (route) => route.fulfill({ status, json: { requestId: "r1", ...body } }));

async function review(page: Page, button = "Review message") {
  await page.goto("/");
  await page.getByLabel("Paste one message").fill(MESSAGE);
  await page.getByRole("button", { name: button }).click();
  await expect(page.getByRole("heading", { name: "Review", level: 1 })).toBeFocused();
}

test("from message to brief to questions", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  const sent = page.waitForRequest("**/api/review");
  await review(page);
  expect((await sent).postData()).not.toContain("owner@bakery.com");

  const confirmed = page.getByRole("region", { name: /^Confirmed/ });
  await expect(confirmed.getByRole("listitem")).toHaveCount(2);
  await expect(confirmed).toContainText("One point was left out");
  await confirmed.getByRole("button", { name: /^5 pages/ }).click();
  await expect(page.locator("mark")).toHaveText("5 pages");
  await expect(page.locator("mark")).toBeInViewport();

  // Add an answer the user already knows.
  await page.getByRole("button", { name: "Add answer for Deadline" }).click();
  await page.getByLabel("Your answer").fill("1 March");
  await page.keyboard.press("Enter");
  await expect(confirmed).toContainText("Deadline: 1 March");

  await page.getByRole("link", { name: "Open the brief" }).click();
  await expect(page.getByRole("heading", { name: "Brief", level: 1 })).toBeFocused();
  await page.locator("textarea").nth(1).fill("Five pages");
  await page.getByRole("button", { name: "Copy brief" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("- Five pages");
  expect(copied).toContain("- 1 March");
  expect(copied).not.toContain("2 weeks");
  expect(copied).not.toContain("Two rounds");

  // The draft is still there after a reload.
  await page.reload();
  await expect(page.locator("textarea").nth(1)).toHaveValue("Five pages");

  await page.getByRole("link", { name: "Questions" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(7);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Brief", level: 1 })).toBeVisible();

  await page.getByRole("button", { name: "New message" }).click();
  await page.getByRole("button", { name: "Delete and start new" }).click();
  await expect(page.getByLabel("Paste one message")).toHaveValue("");
  expect(await page.evaluate(() => localStorage.getItem("briefready.draft"))).toBeNull();
  expect(problems).toEqual([]);
});

test("falls back to the basic check when the AI fails", async ({ page }) => {
  await answerWith(page, 502, { error: { code: "ai_failed", message: "The AI could not read this message." } });
  await review(page);
  await expect(page.getByText("The AI could not read this message. Only the basic check ran.")).toBeVisible();
  await expect(page.getByRole("region", { name: /^Confirmed/ })).toContainText("Nothing is confirmed yet");

  // Trying again keeps what the user already added.
  await page.getByRole("button", { name: "Add answer for Deadline" }).click();
  await page.getByLabel("Your answer").fill("1 March");
  await page.keyboard.press("Enter");
  await answerWith(page, 200, { extraction: EXTRACTION });
  await page.getByRole("button", { name: "Try the AI again" }).click();
  await expect(page.getByRole("region", { name: /^Confirmed/ })).toContainText("5 pages");
  await expect(page.getByRole("region", { name: /^Confirmed/ })).toContainText("Deadline: 1 March");
});

test("cancelling keeps the message", async ({ page }) => {
  await page.route("**/api/review", () => {});
  await page.goto("/");
  await page.getByLabel("Paste one message").fill(MESSAGE);
  await page.getByRole("button", { name: "Review message" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByLabel("Paste one message")).toHaveValue(MESSAGE);
});

test("checking without the AI sends nothing", async ({ page }) => {
  let requests = 0;
  await page.route("**/api/review", (route) => {
    requests++;
    return route.abort();
  });
  await review(page, "Check without AI");
  await expect(page.getByRole("region", { name: /^Unclear/ })).toContainText("modern");
  expect(requests).toBe(0);
});

test("explains an empty message and moves to the box", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Review message" }).click();
  await expect(page.getByText("Paste your client's message first.")).toBeVisible();
  await expect(page.getByLabel("Paste one message")).toBeFocused();
});

test("shows a message with HTML in it as plain text", async ({ page }) => {
  await answerWith(page, 200, { extraction: { ...EXTRACTION, points: [] } });
  await page.goto("/");
  await page.getByLabel("Paste one message").fill('We need a site <img src=x onerror="window.hacked=1"> now');
  await page.getByRole("button", { name: "Review message" }).click();
  await expect(page.getByText("<img src=x")).toBeVisible();
  expect(await page.evaluate(() => "hacked" in window)).toBe(false);
});

test("nothing is wider than the screen", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await page.setViewportSize({ width: 360, height: 740 });
  await review(page);
  for (const hash of ["#review", "#brief", "#questions"]) {
    await page.evaluate((next) => (location.hash = next), hash);
    await expect(page.locator(`a[href="${hash}"][aria-current]`)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
});

test("a retry never brings back or overwrites work from another tab", async ({ page, context }) => {
  await answerWith(page, 502, { error: { code: "ai_failed", message: "The AI could not read this message." } });
  await review(page);
  const other = await context.newPage();
  await other.goto("/");

  // The user adds an answer in the other tab while the AI works.
  let answer = () => {};
  const waitForAnswer = async () => {
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.unroute("**/api/review");
    await page.route("**/api/review", async (route) => {
      await held;
      await route.fulfill({ status: 502, json: { requestId: "r", error: { code: "ai_failed", message: "Still no answer." } } });
    });
    await page.getByRole("button", { name: "Try the AI again" }).click();
  };
  await waitForAnswer();
  await other.getByRole("button", { name: "Add answer for Deadline" }).click();
  await other.getByLabel("Your answer").fill("1 March");
  await other.keyboard.press("Enter");
  answer();
  await expect(page.getByRole("main").getByText("Still no answer.")).toBeVisible();
  await expect(page.getByText("Deadline: 1 March")).toBeVisible();

  // The user deletes everything in the other tab while the AI works.
  await waitForAnswer();
  await other.getByRole("button", { name: "New message" }).click();
  await other.getByRole("button", { name: "Delete and start new" }).click();
  answer();
  await expect(page.getByLabel("Paste one message")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("briefready.draft"))).toBeNull();
});

test("offers a new try when the second check did not run", async ({ page }) => {
  const points = EXTRACTION.points.map((point) => ({ ...point, check: undefined }));
  await answerWith(page, 200, { extraction: { ...EXTRACTION, points } });
  await review(page);
  await expect(page.getByText("The second check did not finish")).toBeVisible();
  await expect(page.getByRole("region", { name: /^Confirmed/ })).toContainText("Nothing is confirmed yet");
  // A failed try says why and keeps the points.
  await answerWith(page, 429, { error: { code: "rate_limited", message: "You have used all AI reviews for now." } });
  await page.getByRole("button", { name: "Try the AI again" }).click();
  await expect(page.getByRole("main").getByText("You have used all AI reviews for now. The second check did not finish")).toBeVisible();
  await expect(page.getByRole("region", { name: /^Unclear/ })).toContainText("5 pages");
  await answerWith(page, 200, { extraction: EXTRACTION });
  await page.getByRole("button", { name: "Try the AI again" }).click();
  await expect(page.getByRole("region", { name: /^Confirmed/ })).toContainText("5 pages");
});

test("a reload while waiting saves nothing", async ({ page }) => {
  await page.route("**/api/review", () => {});
  await page.goto("/");
  await page.getByLabel("Paste one message").fill(MESSAGE);
  await page.getByRole("button", { name: "Review message" }).click();
  await expect(page.getByRole("heading", { name: "Reading the message" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Paste one message")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("briefready.draft"))).toBeNull();
});

test("an error page from the host is not called a connection problem", async ({ page }) => {
  await page.route("**/api/review", (route) => route.fulfill({ status: 502, contentType: "text/html", body: "<h1>Bad gateway</h1>" }));
  await review(page);
  await expect(page.getByRole("main").getByText("The server sent an answer this page cannot read.")).toBeVisible();
});

test("the example never replaces the user's text, and a long link does not widen the page", async ({ page }) => {
  await page.goto("/");
  const text = `Please build https://example.com/${"a".repeat(400)}`;
  await page.getByLabel("Paste one message").fill(text);
  await page.getByRole("button", { name: "Use an example" }).click();
  await expect(page.getByLabel("Paste one message")).toHaveValue(text);
  await expect(page.getByText("Clear the box first")).toBeVisible();
  const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(content).toBeLessThanOrEqual(screen!);
});

test("keyboard users keep their place, and another tab's edit shows in the brief", async ({ page, context }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  await page.getByRole("button", { name: "Mark as unclear: 5 pages" }).press("Enter");
  await expect(page.getByRole("heading", { name: /^Confirmed/ })).toBeFocused();
  await page.getByRole("button", { name: "Mark as confirmed: 5 pages" }).press("Enter");

  await page.getByRole("link", { name: "Brief", exact: true }).click();
  const other = await context.newPage();
  await other.goto("/#brief");
  await other.locator("textarea").nth(1).fill("Ten pages");
  await expect(page.locator("textarea").nth(1)).toHaveValue("Ten pages");
  await page.getByRole("button", { name: "Remove: Ten pages" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Project brief" })).toBeFocused();
});

test("a stored draft this page cannot read can be deleted", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.getItem("done") ?? (localStorage.setItem("briefready.draft", "{bad"), sessionStorage.setItem("done", "1")));
  await page.goto("/");
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(page.getByText("could not be opened")).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("briefready.draft"))).toBeNull();
});
