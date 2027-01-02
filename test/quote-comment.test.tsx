// Real Chromium page test verifying selection -> Quote -> Add comment -> repeat -> composer input accumulation.

import assert from "node:assert/strict";
import { it } from "node:test";
import { Markdown } from "@earendil-works/elanor-markdown/react";
import { sessionOf } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { Composer } from "@earendil-works/pi-roam/v1/web/transcript";
import { waitFor } from "@testing-library/dom";
import { readAnswerSelection } from "../selection.ts";

const CONVERSATION = "main" as ConversationKey;

function selectText(element: Element, startOffset: number, endOffset: number): void {
	const textNode = element.firstChild;
	assert.ok(textNode !== null && textNode.nodeType === Node.TEXT_NODE, "expected text node");
	const range = document.createRange();
	range.setStart(textNode, startOffset);
	range.setEnd(textNode, endOffset);
	const selection = window.getSelection();
	assert.ok(selection !== null);
	selection.removeAllRanges();
	selection.addRange(range);
	document.dispatchEvent(new Event("selectionchange"));
}

it("quotes multiple selected response parts with comments into the composer", async () => {
	const page = await componentPage({ as: "editor" });
	const session = sessionOf(page.team);
	page.render(
		<div style={{ padding: "48px 24px", display: "flex", flexDirection: "column", gap: "24px" }}>
			<section data-transcript={CONVERSATION}>
				<article data-transcript-answer="final">
					<div data-transcript-markdown="">
						<p data-testid="p1">We should store drafts in SQLite for fast queries.</p>
						<pre>
							<code data-testid="code1">{"const retries = 5;\nconst delay = 1000;"}</code>
						</pre>
					</div>
					<div data-transcript-answer-foot="">
						<time data-testid="foot-time">12:00</time>
					</div>
				</article>
			</section>
			<Composer
				draft={`test-${CONVERSATION}`}
				send={async () => {}}
				where={{ workspace: page.team, session, conversation: CONVERSATION }}
			/>
		</div>,
	);

	// Wait for the real Composer to mount.
	const prompt = await waitFor(() => {
		const el = document.querySelector<HTMLElement>("[data-message]");
		assert.ok(el !== null, "composer prompt mounted");
		return el;
	});

	// 1. Selecting inside the answer footer must NOT show the Quote pill.
	selectText(page.screen.getByTestId("foot-time"), 0, 5);
	await new Promise((resolve) => setTimeout(resolve, 60));
	assert.equal(document.querySelector("[data-quote-comment-pill]"), null, "no pill on answer footer");

	// 2. Select first excerpt in response -> click Quote -> add first comment with Enter.
	selectText(page.screen.getByTestId("p1"), 10, 32); // "store drafts in SQLite"
	const quoteButton1 = await waitFor(() => {
		const btn = document.querySelector<HTMLButtonElement>("[data-quote-comment-trigger]");
		assert.ok(btn !== null, "floating Quote pill appears");
		return btn;
	});
	await page.user.click(quoteButton1);

	const input1 = await waitFor(() => {
		const area = document.querySelector<HTMLTextAreaElement>("[data-quote-comment-input]");
		assert.ok(area !== null, "comment popover opens");
		return area;
	});
	assert.match(document.querySelector("[data-quote-comment-excerpt]")?.textContent ?? "", /store drafts in SQLite/);

	await page.user.type(input1, "Let's use Postgres instead.");
	await page.user.keyboard("{Enter}");
	await waitFor(() => assert.ok(document.querySelector("[data-quote-comment-popover]") === null));

	// Verify first quote + comment landed in the composer prompt and focus moved to it.
	await waitFor(() => {
		assert.equal(prompt.textContent?.trim(), "> store drafts in SQLite\n\nLet's use Postgres instead.");
		assert.equal(document.activeElement, prompt, "focus moves to composer after Enter");
	});

	// 3. Select code block excerpt -> click Quote -> add second comment with Add button.
	const codeEl = page.screen.getByTestId("code1");
	selectText(codeEl, 0, codeEl.textContent?.length ?? 0);
	const quoteButton2 = await waitFor(() => {
		const btn = document.querySelector<HTMLButtonElement>("[data-quote-comment-trigger]");
		assert.ok(btn !== null, "floating Quote pill appears for second selection");
		return btn;
	});
	await page.user.click(quoteButton2);

	const input2 = await waitFor(() => {
		const area = document.querySelector<HTMLTextAreaElement>("[data-quote-comment-input]");
		assert.ok(area !== null, "second comment popover opens");
		return area;
	});
	await page.user.type(input2, "Use exponential backoff, max 3 retries.");
	await page.user.click(document.querySelector<HTMLButtonElement>("[data-quote-comment-add]")!);
	await waitFor(() => assert.ok(document.querySelector("[data-quote-comment-popover]") === null));

	// Both cited excerpts with comments are visible in the composer input, with focus/caret at the end.
	await waitFor(() => {
		assert.equal(
			prompt.textContent?.trim(),
			[
				"> store drafts in SQLite",
				"",
				"Let's use Postgres instead.",
				"",
				"> ```",
				"> const retries = 5;",
				"> const delay = 1000;",
				"> ```",
				"",
				"Use exponential backoff, max 3 retries.",
			].join("\n"),
		);
		assert.equal(document.activeElement, prompt, "focus moves to composer after clicking Add");
	});

	// Typing immediately appends at the end of the composer.
	await page.user.keyboard(" Thanks!");
	await waitFor(() => {
		assert.ok(
			prompt.textContent?.trim().endsWith("Use exponential backoff, max 3 retries. Thanks!"),
			"caret is placed at the end of the composer",
		);
	});
});

const ANSWER = [
	"First paragraph with `code` and **bold** words.",
	"Second paragraph.",
	"3. Three\n4. Four\n   - Nested",
	"```ts\nif (a) {\n  b();\n}\n```",
	"| Name | Size |\n| --- | --- |\n| a | 1 |",
	"Last paragraph.",
].join("\n\n");

it("keeps the blocks of a selection, its session and an unfinished comment", async () => {
	const page = await componentPage({ as: "editor" });
	const session = sessionOf(page.team);
	page.render(
		<div data-coding-session={session} style={{ padding: "48px 24px", userSelect: "text" }}>
			<section data-transcript={CONVERSATION}>
				<article data-transcript-answer="final">
					<Markdown text={ANSWER} />
					<div data-transcript-answer-foot="">12:00</div>
				</article>
				<p data-testid="after">Another message</p>
			</section>
			<Composer
				draft="test-blocks"
				send={async () => {}}
				where={{ workspace: page.team, session, conversation: CONVERSATION }}
			/>
		</div>,
	);
	await waitFor(() => assert.ok(document.querySelector("[data-message]") !== null));
	const answer = document.querySelector("article")!;
	await waitFor(() => assert.ok(answer.querySelector("pre") !== null));

	// Past the answer's end: cut there, its footer and Copy buttons left out.
	const selection = window.getSelection()!;
	selection.setBaseAndExtent(answer, 0, page.screen.getByTestId("after").firstChild!, 5);
	assert.equal(
		readAnswerSelection(document, session, CONVERSATION)?.text,
		ANSWER.replace("**bold**", "bold").replace("```ts", "```"),
	);
	assert.equal(readAnswerSelection(document, "another-session", CONVERSATION), undefined, "another session's");

	// A real mouse drag across two paragraphs.
	selection.removeAllRanges();
	const [first, second] = [...answer.querySelectorAll("p")];
	const from = first!.getBoundingClientRect();
	const to = second!.getBoundingClientRect();
	await page.user.mouse.move({ x: from.left + 1, y: from.top + from.height / 2 });
	await page.user.mouse.down();
	await page.user.mouse.move({ x: to.right - 2, y: to.top + to.height / 2 });
	await page.user.mouse.up();
	const trigger = await waitFor(() => {
		const button = document.querySelector("[data-quote-comment-trigger]");
		assert.ok(button !== null);
		return button;
	});
	await page.user.click(trigger);
	const input = await waitFor(() => {
		const area = document.querySelector<HTMLTextAreaElement>("[data-quote-comment-input]");
		assert.ok(area !== null);
		return area;
	});
	await page.user.type(input, "Why?");
	// A press elsewhere keeps the comment being written.
	await page.user.click(page.screen.getByTestId("after"));
	assert.equal(document.querySelector<HTMLTextAreaElement>("[data-quote-comment-input]")?.value, "Why?");
	await page.user.click(document.querySelector("[data-quote-comment-add]")!);
	await waitFor(() =>
		assert.equal(
			document.querySelector("[data-message]")?.textContent?.trim(),
			"> First paragraph with `code` and bold words.\n>\n> Second paragraph.\n\nWhy?",
		),
	);
});
