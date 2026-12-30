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

async function review(page: Page, button = "Get the questions") {
  await page.goto("/");
  await page.getByLabel("Paste one message").fill(MESSAGE);
  await page.getByRole("button", { name: button }).click();
  await expect(page.getByRole("heading", { name: "Ask your client", level: 1 })).toBeFocused();
}

/** The clear words, marked in the client's message. */
const clear = (page: Page) => page.getByLabel("Full message").locator("mark");
/** What the brief says. The sheet for the PDF is on every screen, and it is only seen on paper. */
const paper = (page: Page) => page.locator("[data-print-sheet]");
const asked = (page: Page) => page.getByRole("region", { name: /^Questions/ });

/** Writes an answer under the question that has these words, and presses Enter. */
async function answer(page: Page, question: RegExp, text: string) {
  const box = page.getByRole("textbox", { name: question });
  await box.fill(text);
  await box.press("Enter");
  await expect(box).toBeHidden();
}
const DEADLINE = /^Answer: When do you need/;

test("from message to brief to questions", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  const sent = page.waitForRequest("**/api/review");
  await review(page);
  expect((await sent).postData()).not.toContain("owner@bakery.com");

  // "modern" is not marked: it is one of the questions.
  await expect(clear(page)).toHaveText(["website", "5 pages"]);
  await expect(page.getByLabel("Full message")).toHaveText(MESSAGE.replace("owner@bakery.com", "[email removed]"));

  await expect(asked(page).getByRole("listitem")).toHaveCount(7);
  await answer(page, DEADLINE, "1 March");
  await expect(paper(page)).toContainText("1 March");
  // The keyboard goes on to the next question.
  await expect(page.getByRole("textbox", { name: /^Answer: What is the main thing/ })).toBeFocused();

  await page.getByRole("link", { name: "Open the brief" }).click();
  await expect(page.getByRole("heading", { name: "Your brief", level: 1 })).toBeFocused();
  // The point that is not in the message is not used, and the page says so.
  await page.getByText("Left out: 1").click();
  await expect(page.getByText("One point of the AI is not in the message")).toBeVisible();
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

  await page.getByRole("link", { name: "Ask your client", exact: true }).click();
  await expect(asked(page)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Your brief", level: 1 })).toBeVisible();

  await page.getByRole("button", { name: "New message" }).click();
  await page.getByRole("button", { name: "Delete it and start new" }).click();
  await expect(page.getByLabel("Paste one message")).toHaveValue("");
  expect(await page.evaluate(() => localStorage.getItem("briefready.draft"))).toBeNull();
  expect(problems).toEqual([]);
});

test("falls back to the basic check when the AI fails", async ({ page }) => {
  await answerWith(page, 502, { error: { code: "ai_failed", message: "The AI could not read this message." } });
  await review(page);
  await expect(page.getByText("The AI could not read this message. Only the basic check ran.")).toBeVisible();
  await expect(clear(page)).toHaveCount(0);

  // Trying again keeps what the user already added.
  await answer(page, DEADLINE, "1 March");
  await answerWith(page, 200, { extraction: EXTRACTION });
  await page.getByRole("button", { name: "Try the AI again" }).click();
  await expect(clear(page).last()).toHaveText("5 pages");
  await expect(paper(page)).toContainText("1 March");
});

test("the kind of project decides the questions, and its list opens downwards", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  const kind = page.getByLabel("Questions for", { exact: true });
  await expect(kind).toHaveValue("website");
  await page.getByRole("button", { name: "Show 2 more" }).click();
  await expect(asked(page)).toContainText("sign up and log in");
  await kind.selectOption({ label: "Design" });
  await expect(asked(page)).not.toContainText("sign up and log in");
  await page.reload();
  await expect(kind).toHaveValue("design");
  await kind.click();
  const [box, option] = [await kind.boundingBox(), await page.getByRole("option", { name: "Something else" }).boundingBox()];
  // Touch screens use their own list, which the page cannot measure.
  if (option) expect(option.y).toBeGreaterThan(box!.y + box!.height - 1);
  expect(problems).toEqual([]);
});

test("cancelling keeps the message", async ({ page }) => {
  await page.route("**/api/review", () => {});
  await page.goto("/");
  await page.getByLabel("Paste one message").fill(MESSAGE);
  await page.getByRole("button", { name: "Get the questions" }).click();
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
  await expect(asked(page)).toContainText("modern");
  expect(requests).toBe(0);
});

test("explains an empty message and moves to the box", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Get the questions" }).click();
  await expect(page.getByText("Paste your client's message first.")).toBeVisible();
  await expect(page.getByLabel("Paste one message")).toBeFocused();
});

test("shows a message with HTML in it as plain text", async ({ page }) => {
  await answerWith(page, 200, { extraction: { ...EXTRACTION, points: [] } });
  await page.goto("/");
  await page.getByLabel("Paste one message").fill('We need a site <img src=x onerror="window.hacked=1"> now');
  await page.getByRole("button", { name: "Get the questions" }).click();
  await expect(page.getByText("<img src=x")).toBeVisible();
  expect(await page.evaluate(() => "hacked" in window)).toBe(false);
});

test("the first screen fits the window, so nobody has to scroll", async ({ page }) => {
  await page.goto("/");
  for (const [width, height] of [[1705, 896], [1920, 1080], [1366, 650], [1024, 768], [390, 664]] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollHeight), `${width}x${height}`).toBeLessThanOrEqual(height);
    await expect(page.getByRole("button", { name: "Get the questions" })).toBeInViewport({ ratio: 1 });
  }
});

test("a laptop shows the message, seven questions and their boxes without scrolling", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  for (const [width, height] of [[1366, 768], [1440, 800], [1680, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => scrollTo(0, 0));
    await expect(asked(page).getByRole("textbox")).toHaveCount(7);
    await expect(asked(page).getByRole("textbox").last(), `${width}x${height}`).toBeInViewport({ ratio: 1 });
    await expect(page.getByLabel("Full message")).toBeInViewport({ ratio: 1 });
  }
});

test("nothing is wider than the screen", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  // Small phone, phone, phone on its side, tablet, laptop, large monitor. Then a phone with text at 200%.
  const sizes: [number, number, number?][] = [[320, 568], [375, 812], [667, 375], [768, 1024], [1240, 800], [1920, 1080], [375, 812, 200]];
  for (const [width, height, text = 100] of sizes) {
    await page.setViewportSize({ width, height });
    await page.evaluate((percent) => (document.documentElement.style.fontSize = `${percent}%`), text);
    for (const hash of ["#questions", "#brief"]) {
      await page.evaluate((next) => (location.hash = next), hash);
      await expect(page.locator(`a[href="${hash}"][aria-current]`)).toBeVisible();
      const found = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, header: document.querySelector("header")!.offsetHeight }));
      expect(found.width, `${width}px, text ${text}%, ${hash}`).toBeLessThanOrEqual(width);
      // Two rows on phones, one row on everything wider.
      if (text === 100) expect(found.header, `header at ${width}px, ${hash}`).toBeLessThanOrEqual(width < 640 ? 125 : 72);
    }
  }
});

test("a retry never brings back or overwrites work from another tab", async ({ page, context }) => {
  await answerWith(page, 502, { error: { code: "ai_failed", message: "The AI could not read this message." } });
  await review(page);
  const other = await context.newPage();
  await other.goto("/");

  // The user adds an answer in the other tab while the AI works.
  let finish = () => {};
  const waitForAnswer = async () => {
    const held = new Promise<void>((resolve) => (finish = resolve));
    await page.unroute("**/api/review");
    await page.route("**/api/review", async (route) => {
      await held;
      await route.fulfill({ status: 502, json: { requestId: "r", error: { code: "ai_failed", message: "Still no answer." } } });
    });
    await page.getByRole("button", { name: "Try the AI again" }).click();
  };
  await waitForAnswer();
  await answer(other, DEADLINE, "1 March");
  finish();
  await expect(page.getByRole("main").getByText("Still no answer.")).toBeVisible();
  await expect(paper(page)).toContainText("1 March");

  // The user deletes everything in the other tab while the AI works.
  await waitForAnswer();
  await other.getByRole("button", { name: "New message" }).click();
  await other.getByRole("button", { name: "Delete it and start new" }).click();
  await expect(other.getByLabel("Paste one message")).toBeVisible();
  finish();
  await expect(page.getByLabel("Paste one message")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("briefready.draft"))).toBeNull();
});

test("offers a new try when the second check did not run", async ({ page }) => {
  const points = EXTRACTION.points.map((point) => ({ ...point, check: undefined }));
  await answerWith(page, 200, { extraction: { ...EXTRACTION, points } });
  await review(page);
  await expect(page.getByText("The second check did not finish")).toBeVisible();
  await expect(clear(page)).toHaveCount(0);
  // A failed try says why and keeps the points.
  await answerWith(page, 429, { error: { code: "rate_limited", message: "You have used all AI reviews for now." } });
  await page.getByRole("button", { name: "Try the AI again" }).click();
  await expect(page.getByRole("main").getByText("You have used all AI reviews for now. The second check did not finish")).toBeVisible();
  await expect(asked(page)).toContainText("5 pages");
  await page.getByRole("button", { name: "This is clear: 5 pages" }).click();
  await expect(clear(page)).toHaveText(["5 pages"]);
  await answerWith(page, 200, { extraction: EXTRACTION });
  await page.getByRole("button", { name: "Try the AI again" }).click();
  await expect(clear(page).last()).toHaveText("5 pages");
});

test("a reload while waiting saves no review and keeps the message", async ({ page }) => {
  await page.route("**/api/review", () => {});
  await page.goto("/");
  await page.getByLabel("Paste one message").fill(MESSAGE);
  await page.getByRole("button", { name: "Get the questions" }).click();
  await expect(page.getByRole("heading", { name: "Reading the message" })).toBeVisible();
  await expect(page.getByText("The AI is reading this text now.")).toBeVisible();
  await page.reload();
  // The message comes back, without the hidden parts, so the user can start again.
  await expect(page.getByLabel("Paste one message")).toHaveValue(MESSAGE.replace("owner@bakery.com", "[email removed]"));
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
  await page.getByRole("link", { name: "Your brief", exact: true }).click();
  await page.getByRole("button", { name: "Remove: 5 pages" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Project brief" })).toBeFocused();
  // A line that was wrong is a question again, and its words are not marked any more.
  await page.getByRole("link", { name: "Ask your client", exact: true }).click();
  await expect(clear(page)).toHaveText(["website"]);
  await page.getByRole("button", { name: "This is clear: 5 pages" }).press("Enter");
  await expect(clear(page)).toHaveText(["website", "5 pages"]);

  await page.getByRole("link", { name: "Your brief", exact: true }).click();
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

test("an answer is kept when the user leaves its box, but not while they look something up", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  const box = page.getByRole("textbox", { name: DEADLINE });
  await box.fill("1 M");
  // Another window: the box loses the keyboard, but it stays the active part of this page.
  await box.evaluate((input) => input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
  await page.waitForTimeout(400);
  await expect(box).toHaveValue("1 M");
  await box.fill("1 March");
  await page.getByRole("link", { name: "Your brief", exact: true }).click();
  await expect(page.locator("textarea", { hasText: "1 March" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Still to confirm 8" })).toBeVisible();
  // Taking the answer out asks again.
  await page.getByRole("button", { name: "Remove: 1 March" }).click();
  await page.getByRole("link", { name: "Ask your client", exact: true }).click();
  await expect(box).toHaveValue("");
  expect(problems).toEqual([]);
});

test("quick clicks and key presses on the theme button never crash the tab", async ({ page }) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Switch between light and dark" });
  const box = (await button.boundingBox())!;
  const click = () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const press = () => page.keyboard.press("Enter");
  await button.focus();
  for (const act of [click, press]) {
    for (const gap of [80, 200, 350]) {
      await act();
      await page.waitForTimeout(gap);
      await act();
      // Long enough for the second circle to end.
      await page.waitForTimeout(800);
      await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
    }
  }
  expect(problems).toEqual([]);
});

test("the theme changes and is remembered", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Switch between light and dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  // Holds the circle still from its first moment, so the last click lands in the middle of it on a slow computer too.
  await page.evaluate(() => {
    const start = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const circle = start.apply(this, args);
      if ((circle.effect as KeyframeEffect).pseudoElement === "::view-transition-new(root)") {
        circle.pause();
        document.body.dataset.circle = "held";
      }
      return circle;
    };
  });
  // A second click while the circle still grows counts too.
  await page.getByRole("button", { name: "Switch between light and dark" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-circle", "held");
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
  // A plain mouse click, because Playwright's own click waits until the button can be reached.
  const box = (await page.getByRole("button", { name: "Switch between light and dark" }).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(problems).toEqual([]);
});

test("prints only the brief, with the name of the file", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  await page.getByRole("link", { name: "Open the brief" }).click();
  await page.evaluate(() => (window.print = () => (document.documentElement.dataset.printed = document.title)));
  await page.getByRole("button", { name: "Save as PDF" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-printed", "Project brief");
  await page.emulateMedia({ media: "print" });
  await expect(paper(page)).toBeVisible();
  await expect(paper(page)).toContainText("5 pages");
  await expect(paper(page)).toContainText("DeadlineTo be confirmed");
  await expect(page.getByRole("banner")).toBeHidden();
  await expect(page.getByRole("main")).toBeHidden();
});

test("an answer typed in the brief replaces its open line, on the page, in the PDF and in the copy", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  await page.getByRole("link", { name: "Open the brief" }).click();
  const brief = page.getByRole("region", { name: "Project brief" });
  const missing = page.getByRole("region", { name: /^Still to confirm/ });
  // The heading itself is open here, so there is no second way to add a deadline that would leave it open.
  await expect(brief.getByRole("button", { name: "Add a line to Deadline" })).toHaveCount(0);
  await expect(missing.getByRole("textbox")).toHaveCount(9);
  await expect(missing.getByLabel('Answer: Look ("modern")', { exact: true })).toBeVisible();
  await missing.getByLabel("Answer: Deadline", { exact: true }).fill("23 January 2027");
  await missing.getByLabel("Answer: Deadline", { exact: true }).press("Enter");
  await missing.getByLabel("Answer: Languages", { exact: true }).fill("Hindi and English");
  // Leaving the box saves it too.
  await page.getByLabel("Project name").click();
  await expect(brief.locator("textarea", { hasText: "Languages: Hindi and English" })).toBeVisible();
  await expect(missing.getByLabel("Answer: Deadline", { exact: true })).toHaveCount(0);
  await expect(missing.getByLabel("Answer: Languages", { exact: true })).toHaveCount(0);
  await expect(missing.getByRole("textbox")).toHaveCount(7);
  await expect(brief.getByRole("button", { name: "Add a line to Deadline" })).toBeVisible();
  await expect(paper(page)).toContainText("23 January 2027");
  await expect(paper(page)).not.toContainText("Languages: To be confirmed");
  await expect(paper(page)).not.toContainText("DeadlineTo be confirmed");
  await page.getByRole("button", { name: "Copy brief" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.replaceAll("\r\n", "\n")).toContain("Deadline\n- 23 January 2027");
  expect(copied).not.toContain("Languages: To be confirmed");
  // Taking the answer out opens the line again.
  await brief.getByRole("button", { name: "Remove: 23 January 2027" }).click();
  await expect(missing.getByLabel("Answer: Deadline", { exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});

test("the PDF has the project's name, and no room for the web address", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  await page.getByRole("link", { name: "Open the brief" }).click();
  await page.getByLabel("Project name").fill("Rosa Bakery");
  await page.evaluate(() => (window.print = () => (document.documentElement.dataset.printed = document.title)));
  await page.getByRole("button", { name: "Save as PDF" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-printed", "Project brief: Rosa Bakery");
  await page.reload();
  await expect(page.getByLabel("Project name")).toHaveValue("Rosa Bakery");
  await expect(page.locator("[data-print-sheet] h1")).toHaveText("Rosa Bakery");
  const margins = await page.evaluate(() =>
    [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).flatMap((rule) => (rule instanceof CSSMediaRule ? [...rule.cssRules] : [])).filter((rule) => rule instanceof CSSPageRule).map((rule) => rule.style.margin));
  expect(margins).toEqual(["0px"]);
  expect(problems).toEqual([]);
});

test("an unclear wish is asked, answered and in the brief", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  await page.getByRole("button", { name: "Show 2 more" }).click();
  await page.getByRole("button", { name: "Copy 9 questions" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('9. You wrote "modern".');
  await answer(page, /Not sure about colours/, "Green and white");
  await answer(page, /You wrote "modern"/, "Like the site of our city museum");
  await expect(clear(page).first()).toHaveText("modern website");
  await page.getByRole("link", { name: "Open the brief" }).click();
  const brief = page.getByRole("region", { name: "Project brief" });
  await expect(brief.locator("textarea", { hasText: "Green and white" })).toBeVisible();
  await expect(brief.locator("textarea", { hasText: 'Look ("modern"): Like the site' })).toBeVisible();
  await expect(page.getByLabel("Answer: Languages", { exact: true })).toHaveAttribute("placeholder", "To be confirmed");
  expect(problems).toEqual([]);
});

test("fits the questions to the project, and goes back", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  await page.getByRole("link", { name: "Ask your client", exact: true }).click();
  await page.route("**/api/questions", async (route) => {
    const { questions } = route.request().postDataJSON() as { questions: { id: string }[] };
    expect(questions.map(({ id }) => id)).toContain("content");
    await route.fulfill({ json: { requestId: "r", questions: [{ id: "content", text: "Who sends the photos of your cakes?" }] } });
  });
  await page.getByRole("button", { name: "Fit the words to this project" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "photos of your cakes" })).toBeVisible();
  await page.getByRole("button", { name: "Copy 7 questions" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("photos of your cakes");
  await page.getByRole("button", { name: "Back to the standard words" }).click();
  await expect(page.getByText("photos of your cakes")).toBeHidden();
  expect(problems).toEqual([]);
});

test("saves with a link, opens it on another device and deletes it", async ({ page, browser }) => {
  const secret = "s".repeat(43);
  const stored: { draft?: unknown } = {};
  const server = async (target: Page) =>
    target.route("**/api/projects", (route) => {
      const request = route.request();
      if (request.method() === "POST") {
        stored.draft = (request.postDataJSON() as { draft: unknown }).draft;
        return route.fulfill({ status: 201, json: { requestId: "r", secret, expiresAt: "2027-01-29T00:00:00.000Z" } });
      }
      expect(request.headers()["x-project-secret"]).toBe(secret);
      expect(request.url()).not.toContain(secret);
      if (!stored.draft) return route.fulfill({ status: 404, json: { requestId: "r", error: { code: "not_found", message: "There is no project for this link." } } });
      if (request.method() === "DELETE") {
        delete stored.draft;
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ json: { requestId: "r", draft: stored.draft, expiresAt: "2027-01-29T00:00:00.000Z" } });
    });
  await server(page);
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  await page.getByRole("link", { name: "Open the brief" }).click();
  await page.getByRole("button", { name: "Save with a link" }).click();
  expect(stored.draft).toBeUndefined();
  await page.getByRole("button", { name: "Save and get a link" }).click();
  const link = await page.getByLabel("Newest link").inputValue();
  expect(link).toContain(`/#open=${secret}`);
  await expect(page.getByText("opens only on this computer")).toBeVisible();
  await expect(page.getByText("not with the client")).toBeVisible();
  await expect(page.getByText("This link has your latest changes.")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();

  // Another device has no draft, so the link opens at once. The secret leaves the address.
  const other = await (await browser.newContext()).newPage();
  await server(other);
  await other.goto(link);
  await expect(clear(other).last()).toHaveText("5 pages");
  await expect(other).toHaveURL(/\/#questions$/);

  // This device has the same project open, so it does not become a second one.
  await page.goto(link);
  await expect(page).toHaveURL(/\/#questions$/);
  await page.getByRole("link", { name: "Your brief", exact: true }).click();
  await page.locator("textarea").first().fill("A shop");
  await page.getByRole("button", { name: "Saved link" }).click();
  await expect(page.getByText("You changed something since the newest link.")).toBeVisible();
  await page.getByRole("button", { name: "Delete copy" }).click();
  await expect(page.getByLabel("Newest link")).toBeHidden();

  // The link is dead for everyone.
  await other.goto("about:blank");
  await other.goto(link);
  await expect(other.getByText("There is no project for this link.")).toBeVisible();
  await other.getByRole("button", { name: "Close", exact: true }).click();
  await expect(clear(other).last()).toHaveText("5 pages");
});

test("keeps a review, starts a new one, and opens or deletes the old one", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  await page.getByRole("link", { name: "Your brief", exact: true }).click();
  await page.getByRole("button", { name: "Remove: 5 pages" }).click();
  await page.getByRole("link", { name: "Ask your client", exact: true }).click();
  const start = async (choice: string) => {
    await page.getByRole("button", { name: "New message" }).click();
    await page.getByRole("button", { name: choice }).click();
  };
  await page.getByRole("button", { name: "New message" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Ask your client", level: 1 })).toBeVisible();

  await start("Keep it and start new");
  await expect(page.getByLabel("Paste one message")).toBeFocused();
  await expect(page.getByLabel("Paste one message")).toHaveValue("");
  const list = page.getByRole("region", { name: /^Your reviews/ });
  const openList = () => page.getByRole("button", { name: /^Your reviews/ }).click();
  await page.reload();
  await openList();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Close", exact: true }).click();

  // A second review does not touch the first.
  await page.getByLabel("Paste one message").fill("Please design a logo for our bike shop");
  await page.getByRole("button", { name: "Check without AI" }).click();
  await start("Keep it and start new");
  await openList();
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await list.getByRole("button", { name: /^We need a modern website/ }).click();
  await expect(page.getByRole("button", { name: "This is clear: 5 pages" })).toBeVisible();

  await start("Keep it and start new");
  await openList();
  await list.getByRole("button", { name: /^Delete review: Please design a logo/ }).click();
  await page.getByRole("button", { name: "Delete it", exact: true }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  // The list and its button go away with the last review.
  await list.getByRole("button", { name: /^Delete review/ }).click();
  await page.getByRole("button", { name: "Delete it", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Your reviews/ })).toBeHidden();
  await expect(page.getByLabel("Paste one message")).toBeFocused();
  expect(problems).toEqual([]);
});

test("a full browser says so and loses nothing", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  await page.evaluate(() => {
    const store = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "briefready.kept") throw new DOMException("full", "QuotaExceededError");
      store.call(this, key, value);
    };
  });
  await page.getByRole("button", { name: "New message" }).click();
  await page.getByRole("button", { name: "Keep it and start new" }).click();
  await expect(page.getByText("no room to keep another review")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(clear(page).last()).toHaveText("5 pages");
});

test("a link keeps the open review", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  const draft = { version: 1, message: "A poster for our school fair", extraction: null, aiNote: null, type: null, labels: {}, answers: {}, clearWords: [], edits: {}, added: [], wording: {} };
  await page.route("**/api/projects", (route) => route.fulfill({ json: { requestId: "r", draft, expiresAt: "2027-01-29T00:00:00.000Z" } }));
  await page.goto(`/#open=${"s".repeat(43)}`);
  await expect(page.getByLabel("Full message")).toHaveText("A poster for our school fair");
  await page.getByRole("button", { name: "New message" }).click();
  await page.getByRole("button", { name: "Delete it and start new" }).click();
  await page.getByRole("button", { name: /^Your reviews/ }).click();
  await expect(page.getByRole("region", { name: /^Your reviews/ })).toContainText("We need a modern website");
});
