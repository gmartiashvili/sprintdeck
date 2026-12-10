import { expect, test, type Page } from "@playwright/test";
import { initialData } from "../src/lib/kanban";

const columns = (page: Page) => page.locator('[data-testid^="column-"]');

const signIn = async (page: Page, username = "user", password = "password") => {
  await page.goto("/");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(columns(page)).toHaveCount(5);
};

const resetBoard = async (page: Page) => {
  const res = await page.request.put("/api/board", { data: initialData });
  expect(res.ok()).toBeTruthy();
  await page.reload();
  await expect(columns(page)).toHaveCount(5);
};

// Board changes are saved shortly after they happen; wait for the save request.
const waitForSave = (page: Page) =>
  page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/board") &&
      response.request().method() === "PUT" &&
      response.ok()
  );

test("requires sign in before showing the kanban board and supports sign out", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^sign in$/i })).toBeVisible();
  await expect(columns(page)).toHaveCount(0);

  await page.getByLabel("Username").fill("wrong");
  await page.getByLabel("Password", { exact: true }).fill("wrong");
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page.getByText("Invalid username or password.")).toBeVisible();

  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password", { exact: true }).fill("password");
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(columns(page)).toHaveCount(5);

  await page.getByRole("button", { name: /sign out/i }).click();
  await expect(page.getByRole("button", { name: /^sign in$/i })).toBeVisible();
});

test("supports creating a new account with its own isolated board", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /create account/i }).click();
  await page.getByLabel("Username").fill("newmember");
  await page.getByLabel("Password", { exact: true }).fill("secret123");
  await page.getByLabel("Confirm password").fill("secret123");
  await page.getByRole("button", { name: /^create account$/i }).click();

  await expect(columns(page)).toHaveCount(5);
  await expect(page.getByText("Signed in as newmember")).toBeVisible();

  const saved = waitForSave(page);
  await columns(page).first().getByLabel(/column title/i).fill("New User Col");
  await saved;

  await page.reload();
  await expect(columns(page).first().getByLabel(/column title/i)).toHaveValue(
    "New User Col"
  );

  await page.getByRole("button", { name: /sign out/i }).click();
  await signIn(page, "user", "password");
  await expect(columns(page).first().getByLabel(/column title/i)).toHaveValue(
    "Backlog"
  );
});

test("stays signed in after a page reload", async ({ page }) => {
  await signIn(page);
  await page.reload();
  await expect(columns(page)).toHaveCount(5);
});

test("adds and edits a card in a column", async ({ page }) => {
  await signIn(page);
  await resetBoard(page);

  const firstColumn = columns(page).first();
  await firstColumn.getByRole("button", { name: /add a card/i }).click();
  await firstColumn.getByPlaceholder("Card title").fill("Playwright card");
  await firstColumn.getByPlaceholder("Details").fill("Added via e2e.");
  const added = waitForSave(page);
  await firstColumn.getByRole("button", { name: /add card/i }).click();
  await expect(firstColumn.getByText("Playwright card")).toBeVisible();
  await added;

  await firstColumn
    .getByRole("button", { name: "Edit Playwright card", exact: true })
    .click();
  await firstColumn.getByLabel("Edit card title").fill("Updated Playwright card");
  const saved = waitForSave(page);
  await firstColumn.getByRole("button", { name: /^save$/i }).click();
  await expect(firstColumn.getByText("Updated Playwright card")).toBeVisible();
  await saved;

  await page.reload();
  await expect(
    columns(page).first().getByText("Updated Playwright card")
  ).toBeVisible();
});

test("moves a card between columns and keeps it there after reload", async ({
  page,
}) => {
  await signIn(page);
  await resetBoard(page);

  const card = page.getByTestId("card-card-1");
  const targetColumn = page.getByTestId("column-col-review");
  const cardBox = await card.boundingBox();
  const columnBox = await targetColumn.boundingBox();
  if (!cardBox || !columnBox) {
    throw new Error("Unable to resolve drag coordinates.");
  }

  const saved = waitForSave(page);
  await page.mouse.move(
    cardBox.x + cardBox.width / 2,
    cardBox.y + cardBox.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    columnBox.x + columnBox.width / 2,
    columnBox.y + 120,
    { steps: 12 }
  );
  await page.mouse.up();
  await expect(targetColumn.getByTestId("card-card-1")).toBeVisible();
  await saved;

  await page.reload();
  await expect(
    page.getByTestId("column-col-review").getByTestId("card-card-1")
  ).toBeVisible();
});

test("renamed column survives sign out and sign in", async ({ page }) => {
  await signIn(page);
  await resetBoard(page);

  const input = columns(page).nth(1).getByLabel(/column title/i);
  const saved = waitForSave(page);
  await input.fill("Research");
  await saved;

  await page.getByRole("button", { name: /sign out/i }).click();
  await expect(page.getByRole("button", { name: /^sign in$/i })).toBeVisible();

  await signIn(page);
  await expect(columns(page).nth(1).getByLabel(/column title/i)).toHaveValue(
    "Research"
  );
});

test("ai sidebar updates the kanban board and preserves history across hide/show", async ({
  page,
}) => {
  await signIn(page);
  await resetBoard(page);

  await page.route("**/api/ai/chat", async (route) => {
    const current = await page.request.get("/api/board");
    const board = await current.json();
    board.cards["card-ai-1"] = {
      id: "card-ai-1",
      title: "AI created card",
      details: "Generated by the assistant.",
    };
    board.columns[0].cardIds.push("card-ai-1");
    await page.request.put("/api/board", { data: board });

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        reply: "Added AI created card to Backlog.",
        board_updated: true,
        board,
      }),
    });
  });

  await page.getByLabel("Message AI assistant").fill("Add AI created card");
  await page.getByRole("button", { name: /^send$/i }).click();

  await expect(page.getByText("Added AI created card to Backlog.")).toBeVisible();
  await expect(columns(page).first().getByText("AI created card")).toBeVisible();

  // Hide and reopen AI sidebar; history remains intact
  await page.getByRole("button", { name: /hide ai/i }).click();
  await page.getByRole("button", { name: /ai assistant/i }).click();
  await expect(page.getByText("Added AI created card to Backlog.")).toBeVisible();

  await page.reload();
  await expect(columns(page).first().getByText("AI created card")).toBeVisible();
});
