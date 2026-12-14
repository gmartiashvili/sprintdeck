import { expect, test, type Page } from "@playwright/test";
import { initialData } from "../src/lib/kanban";

const columns = (page: Page) => page.locator('[data-testid^="column-"]');

const signIn = async (
  page: Page,
  username = "user",
  password = "password"
) => {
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

const waitForSave = (page: Page) =>
  page.waitForResponse(
    (response) =>
      /\/api\/boards?(\/\d+)?$/.test(new URL(response.url()).pathname) &&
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
  await page.getByLabel("Display name").fill("New Member");
  await page.getByLabel("Email").fill("newmember@example.com");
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
  await firstColumn
    .getByLabel("Edit card title")
    .fill("Updated Playwright card");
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

test("supports multiple boards per user, templates, board switching, duplication, and archiving", async ({
  page,
}) => {
  await signIn(page);
  await resetBoard(page);

  // Open Boards modal and create a new board from Agile Sprint template
  await page.getByRole("button", { name: /^boards \(/i }).click();
  const dialog = page.getByRole("dialog", { name: "Workspace Boards" });
  await dialog.getByLabel("New board name").fill("Sprint 42");
  await dialog.getByLabel("New board description").fill("Q4 core sprint");
  await dialog.getByLabel("Board template").selectOption("sprint");
  await dialog.getByRole("button", { name: /create board/i }).click();

  await expect(
    columns(page).first().getByLabel(/column title/i)
  ).toHaveValue("Sprint Backlog");

  // Add a sprint-specific card
  const firstCol = columns(page).first();
  await firstCol.getByRole("button", { name: /add a card/i }).click();
  await firstCol.getByPlaceholder("Card title").fill("Sprint 42 Exclusive");
  const saved = waitForSave(page);
  await firstCol.getByRole("button", { name: /add card/i }).click();
  await saved;

  // Switch back to Product Launch via header selector -> Sprint 42 card is isolated
  await page
    .getByLabel("Select active board")
    .selectOption({ label: "Product Launch" });
  await expect(
    columns(page).first().getByLabel(/column title/i)
  ).toHaveValue("Backlog");
  await expect(page.getByText("Sprint 42 Exclusive")).toHaveCount(0);

  // Duplicate and archive Sprint 42 via Boards modal
  await page.getByRole("button", { name: /^boards \(/i }).click();
  const dialogAgain = page.getByRole("dialog", { name: "Workspace Boards" });
  await dialogAgain
    .getByRole("button", { name: "Duplicate Sprint 42" })
    .click();
  await expect(page.getByText("Sprint 42 Exclusive")).toBeVisible();

  await page.getByRole("button", { name: /^boards \(/i }).click();
  const dialogArchive = page.getByRole("dialog", { name: "Workspace Boards" });
  await dialogArchive
    .getByRole("button", { name: "Archive Sprint 42 (Copy)" })
    .click();
  await expect(dialogArchive).toBeHidden();
});

test("supports rich card details, subtasks, comments, filtering, and analytics panel", async ({
  page,
}) => {
  await signIn(page);
  await page
    .getByLabel("Select active board")
    .selectOption({ label: "Product Launch" });
  await resetBoard(page);

  await page
    .getByRole("button", { name: "Open Align roadmap themes", exact: true })
    .click();
  const modal = page.getByRole("dialog", { name: "Card Details" });

  await modal.getByLabel("Priority").selectOption("urgent");
  await modal.getByLabel("Assignee").selectOption("user");
  await modal.getByLabel("Due Date").fill("2027-06-01");
  await modal.getByLabel("New label").fill("q3-goal");
  await modal.getByRole("button", { name: "Add label" }).click();
  await modal.getByLabel("New subtask").fill("Approve executive brief");
  await modal.getByRole("button", { name: "Add item" }).click();
  await modal.getByLabel("New comment").fill("Aligned with product leadership.");
  await modal.getByRole("button", { name: "Post" }).click();

  const saved = waitForSave(page);
  await modal.getByRole("button", { name: "Save changes" }).click();
  await saved;

  // Filter board by Urgent priority
  await page.getByLabel("Filter by priority").selectOption("urgent");
  await expect(page.getByText("Align roadmap themes")).toBeVisible();
  await expect(page.getByText("Gather customer signals")).toHaveCount(0);

  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByText("Gather customer signals")).toBeVisible();

  // Open analytics panel
  await page.getByRole("button", { name: /^analytics$/i }).click();
  await expect(
    page.getByRole("region", { name: "Board Analytics" })
  ).toContainText("Urgent: 1");
});

test("supports admin user management, profile updates, and multi-user board sharing permissions", async ({
  page,
}) => {
  await signIn(page, "user", "password");
  await page
    .getByLabel("Select active board")
    .selectOption({ label: "Product Launch" });

  // Admin creates editor and viewer users
  await page.getByRole("button", { name: /^users$/i }).click();
  const usersDialog = page.getByRole("dialog", { name: "User Management" });

  await usersDialog.getByLabel("New user username").fill("teammate");
  await usersDialog.getByLabel("New user display name").fill("Team Mate");
  await usersDialog.getByLabel("New user password").fill("team1234");
  await usersDialog.getByRole("button", { name: /^add$/i }).click();
  await expect(usersDialog.getByTestId("admin-user-row-teammate")).toBeVisible();

  await usersDialog.getByLabel("New user username").fill("observer");
  await usersDialog.getByLabel("New user password").fill("view1234");
  await usersDialog.getByRole("button", { name: /^add$/i }).click();
  await expect(usersDialog.getByTestId("admin-user-row-observer")).toBeVisible();
  await usersDialog
    .getByRole("button", { name: "Close user management" })
    .click();

  // Share Product Launch with teammate (editor) and observer (viewer)
  await page.getByRole("button", { name: /^share \(/i }).click();
  const shareDialog = page.getByRole("dialog", { name: "Board Collaboration" });
  await shareDialog.getByLabel("Invite Workspace User").selectOption("teammate");
  await shareDialog.getByLabel("Member role").selectOption("editor");
  await shareDialog.getByRole("button", { name: /^share$/i }).click();
  await expect(shareDialog.getByText("(@teammate)")).toBeVisible();

  await shareDialog.getByLabel("Invite Workspace User").selectOption("observer");
  await shareDialog.getByLabel("Member role").selectOption("viewer");
  await shareDialog.getByRole("button", { name: /^share$/i }).click();
  await expect(shareDialog.getByText("(@observer)")).toBeVisible();
  await shareDialog
    .getByRole("button", { name: "Close board sharing" })
    .click();

  // Teammate signs in, updates profile, switches to shared Product Launch, and adds a card
  await page.getByRole("button", { name: /sign out/i }).click();
  await signIn(page, "teammate", "team1234");

  await page.getByRole("button", { name: /signed in as teammate/i }).click();
  const profileDialog = page.getByRole("dialog", { name: "Account Settings" });
  await profileDialog.getByLabel("Display name").fill("Senior Teammate");
  await profileDialog.getByRole("button", { name: /save profile/i }).click();
  await expect(profileDialog.getByText("Profile updated.")).toBeVisible();
  await profileDialog
    .getByRole("button", { name: "Close account settings" })
    .click();

  const boardSelect = page.getByLabel("Select active board");
  const optionsText = await boardSelect.locator("option").allTextContents();
  expect(optionsText.filter((t) => t === "Product Launch").length).toBe(2);
  // Select the shared Product Launch board (first ID = 1)
  await boardSelect.selectOption("1");

  const firstCol = columns(page).first();
  await firstCol.getByRole("button", { name: /add a card/i }).click();
  await firstCol.getByPlaceholder("Card title").fill("Shared Editor Card");
  const saved = waitForSave(page);
  await firstCol.getByRole("button", { name: /add card/i }).click();
  await saved;

  // Observer signs in, switches to shared board 1, and sees read-only view with Teammate's card
  await page.getByRole("button", { name: /sign out/i }).click();
  await signIn(page, "observer", "view1234");
  await page.getByLabel("Select active board").selectOption("1");
  await expect(page.getByText("Shared Editor Card")).toBeVisible();
  await expect(page.getByText(/read-only viewer access/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /add a card/i })).toHaveCount(
    0
  );

  // Admin deactivates observer -> observer can no longer sign in
  await page.getByRole("button", { name: /sign out/i }).click();
  await signIn(page, "user", "password");
  await page.getByRole("button", { name: /^users$/i }).click();
  const adminModal = page.getByRole("dialog", { name: "User Management" });
  await adminModal
    .getByTestId("admin-user-row-observer")
    .getByRole("button", { name: "Deactivate observer" })
    .click();
  await expect(adminModal.getByText("Deactivated @observer.")).toBeVisible();
  await adminModal
    .getByRole("button", { name: "Close user management" })
    .click();

  await page.getByRole("button", { name: /sign out/i }).click();
  await page.getByLabel("Username").fill("observer");
  await page.getByLabel("Password", { exact: true }).fill("view1234");
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page.getByText(/deactivated/i)).toBeVisible();
});

test("ai sidebar updates the active kanban board and preserves history across hide/show", async ({
  page,
}) => {
  await signIn(page);
  await page.getByLabel("Select active board").selectOption("1");
  await resetBoard(page);

  await page.route(/\/api\/(boards\/\d+\/)?ai\/chat$/, async (route) => {
    const current = await page.request.get("/api/boards/1");
    const detail = await current.json();
    const board = detail.data;
    board.cards["card-ai-1"] = {
      id: "card-ai-1",
      title: "AI created card",
      details: "Generated by the assistant.",
      priority: "high",
      due_date: null,
      assignee: "user",
      labels: ["ai"],
      subtasks: [],
      comments: [],
    };
    board.columns[0].cardIds.push("card-ai-1");
    await page.request.put("/api/boards/1", { data: board });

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

  await expect(
    page.getByText("Added AI created card to Backlog.")
  ).toBeVisible();
  await expect(columns(page).first().getByText("AI created card")).toBeVisible();

  await page.getByRole("button", { name: /hide ai/i }).click();
  await page.getByRole("button", { name: /ai assistant/i }).click();
  await expect(
    page.getByText("Added AI created card to Backlog.")
  ).toBeVisible();

  await page.reload();
  await page.getByLabel("Select active board").selectOption("1");
  await expect(columns(page).first().getByText("AI created card")).toBeVisible();
});
