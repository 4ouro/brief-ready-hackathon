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

/** Phones fold the confirmed points. */
async function unfold(page: Page) {
  const button = page.getByRole("button", { name: /^Show .*confirmed point/ });
  if (await button.isVisible()) await button.click();
}

test("from message to brief to questions", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  const sent = page.waitForRequest("**/api/review");
  await review(page);
  expect((await sent).postData()).not.toContain("owner@bakery.com");

  await unfold(page);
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

  await page.getByRole("link", { name: "Questions", exact: true }).click();
  await expect(page.getByRole("listitem")).toHaveCount(7);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Brief", level: 1 })).toBeVisible();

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

test("the first screen fits the window, so nobody has to scroll", async ({ page }) => {
  await page.goto("/");
  for (const [width, height] of [[1705, 896], [1920, 1080], [1366, 650], [1024, 768], [390, 664]] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollHeight), `${width}x${height}`).toBeLessThanOrEqual(height);
    await expect(page.getByRole("button", { name: "Review message" })).toBeInViewport({ ratio: 1 });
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
    for (const hash of ["#review", "#brief", "#questions"]) {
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
  await unfold(page);
  await expect(page.getByText("Deadline: 1 March")).toBeVisible();

  // The user deletes everything in the other tab while the AI works.
  await waitForAnswer();
  await other.getByRole("button", { name: "New message" }).click();
  await other.getByRole("button", { name: "Delete it and start new" }).click();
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

test("a reload while waiting saves no review and keeps the message", async ({ page }) => {
  await page.route("**/api/review", () => {});
  await page.goto("/");
  await page.getByLabel("Paste one message").fill(MESSAGE);
  await page.getByRole("button", { name: "Review message" }).click();
  await expect(page.getByRole("heading", { name: "Reading the message" })).toBeVisible();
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
  await unfold(page);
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

test("the counts filter the groups, and a guess stands beside its missing item", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  const region = (name: RegExp) => page.getByRole("region", { name });
  await expect(region(/^Missing/)).toContainText("Usual guess, not said by the client: Two rounds of changes");
  const missing = page.getByRole("button", { name: /^Missing/ });
  await missing.click();
  await expect(region(/^Missing/)).toBeVisible();
  await expect(region(/^Confirmed/)).toBeHidden();
  await missing.click();
  await expect(region(/^Confirmed/)).toBeVisible();

  const settled = page.getByRole("progressbar");
  await expect(settled).toHaveAttribute("aria-valuenow", "1");
  await page.getByRole("button", { name: "Add answer for Deadline" }).click();
  await page.getByLabel("Your answer").fill("1 March");
  await page.keyboard.press("Enter");
  await expect(settled).toHaveAttribute("aria-valuenow", "2");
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
  const paper = page.locator("[data-print-sheet]");
  await expect(paper).toBeVisible();
  await expect(paper).toContainText("5 pages");
  await expect(paper).toContainText("DeadlineTo be confirmed");
  await expect(page.getByRole("banner")).toBeHidden();
  await expect(page.getByRole("main")).toBeHidden();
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

test("an unclear point can be answered in the review and in the brief, and reaches the client", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  await page.getByRole("button", { name: /^Copy 7 questions/ }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  await page.getByRole("link", { name: "Questions", exact: true }).click();
  await expect(page.getByRole("region", { name: "Message to your client" })).toContainText(copied.split("\n").at(-1)!);
  await page.goBack();

  await page.getByRole("button", { name: "Add answer for colours" }).click();
  await page.getByLabel("Your answer").fill("Green and white");
  await page.keyboard.press("Enter");
  await unfold(page);
  await expect(page.getByRole("region", { name: /^Confirmed/ })).toContainText("Green and white");
  await expect(page.getByRole("region", { name: /^Confirmed/ })).toContainText("In your words.");

  await page.getByRole("link", { name: "Open the brief" }).click();
  const brief = page.getByRole("region", { name: "Project brief" });
  await expect(brief.locator("textarea", { hasText: "Green and white" })).toBeVisible();
  await brief.getByRole("button", { name: "Add answer for Deadline" }).click();
  await page.getByLabel("Your answer").fill("1 March");
  await page.keyboard.press("Enter");
  await expect(brief.locator("textarea", { hasText: "1 March" })).toBeVisible();
  await expect(brief.getByRole("button", { name: "Add answer for Deadline" })).toBeHidden();
  expect(problems).toEqual([]);
});

test("fits the questions to the project, and goes back", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  await page.getByRole("link", { name: "Questions", exact: true }).click();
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
  await expect(other.getByRole("region", { name: /^Confirmed/ })).toContainText("5 pages");
  await expect(other).toHaveURL(/\/#review$/);

  // This device has the same project open, so it does not become a second one.
  await page.goto(link);
  await expect(page).toHaveURL(/\/#review$/);
  await page.getByRole("link", { name: "Brief", exact: true }).click();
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
  await expect(other.getByRole("region", { name: /^Confirmed/ })).toContainText("5 pages");
});

test("keeps a review, starts a new one, and opens or deletes the old one", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  await unfold(page);
  await page.getByRole("button", { name: "Mark as unclear: 5 pages" }).click();
  const start = async (choice: string) => {
    await page.getByRole("button", { name: "New message" }).click();
    await page.getByRole("button", { name: choice }).click();
  };
  await page.getByRole("button", { name: "New message" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Review", level: 1 })).toBeVisible();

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
  await expect(page.getByRole("region", { name: /^Unclear/ })).toContainText("5 pages");
  await expect(page.getByRole("region", { name: /^Unclear/ })).toContainText("You marked this as unclear.");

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
  await expect(page.getByRole("region", { name: /^Confirmed/ })).toContainText("5 pages");
});

test("a removed word comes back, and a link keeps the open review", async ({ page }) => {
  await answerWith(page, 200, { extraction: EXTRACTION });
  await review(page);
  const word = page.getByRole("button", { name: 'Mark "modern" as clear' });
  await word.click();
  await expect(word).toBeHidden();
  await page.getByRole("button", { name: "Bring back the removed word" }).click();
  await expect(word).toBeVisible();

  const draft = { version: 1, message: "A poster for our school fair", extraction: null, aiNote: null, type: null, labels: {}, answers: {}, clearWords: [], edits: {}, added: [], wording: {} };
  await page.route("**/api/projects", (route) => route.fulfill({ json: { requestId: "r", draft, expiresAt: "2027-01-29T00:00:00.000Z" } }));
  await page.goto(`/#open=${"s".repeat(43)}`);
  await expect(page.getByLabel("Full message")).toHaveText("A poster for our school fair");
  await page.getByRole("button", { name: "New message" }).click();
  await page.getByRole("button", { name: "Delete it and start new" }).click();
  await page.getByRole("button", { name: /^Your reviews/ }).click();
  await expect(page.getByRole("region", { name: /^Your reviews/ })).toContainText("We need a modern website");
});
