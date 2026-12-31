import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	computeOverlayPosition,
	excerpt,
	fenceCode,
	formatBlockquote,
	formatQuoteEntry,
	separatorBeforeQuote,
} from "../format.ts";

describe("formatBlockquote", () => {
	it("prefixes each line and uses bare > for blank lines", () => {
		assert.equal(formatBlockquote("First line\n\nSecond line"), "> First line\n>\n> Second line");
	});

	it("trims leading and trailing blank space", () => {
		assert.equal(formatBlockquote("  hello world  \n"), "> hello world");
	});
});

describe("fenceCode", () => {
	it("wraps code in triple backticks while preserving indentation", () => {
		assert.equal(fenceCode("\n  const x = 1;\n  return x;\n"), "```\n  const x = 1;\n  return x;\n```");
	});

	it("uses a longer fence when code contains triple backticks", () => {
		assert.equal(fenceCode("const md = ```ts\n1\n```;"), "````\nconst md = ```ts\n1\n```;\n````");
	});

	it("returns empty string for whitespace-only code", () => {
		assert.equal(fenceCode("   \n  \n"), "");
	});
});

describe("formatQuoteEntry", () => {
	it("formats quote with comment separated by a blank line", () => {
		assert.equal(formatQuoteEntry("use SQLite", "Let's use Postgres"), "> use SQLite\n\nLet's use Postgres");
	});

	it("formats quote without comment with trailing blank line for immediate typing", () => {
		assert.equal(formatQuoteEntry("use SQLite", "   "), "> use SQLite\n\n");
	});
});

describe("separatorBeforeQuote", () => {
	it("returns empty string when draft is empty or whitespace-only", () => {
		assert.equal(separatorBeforeQuote([]), "");
		assert.equal(separatorBeforeQuote(["   \n "]), "");
	});

	it("returns double newline after plain text or chip", () => {
		assert.equal(separatorBeforeQuote(["First comment"]), "\n\n");
		assert.equal(separatorBeforeQuote([{ id: "1", label: "file.ts" }]), "\n\n");
	});

	it("avoids extra blank lines when draft already ends with newlines", () => {
		assert.equal(separatorBeforeQuote(["First comment\n"]), "\n");
		assert.equal(separatorBeforeQuote(["First comment\n\n"]), "");
	});
});

describe("excerpt", () => {
	it("strips fence lines and collapses whitespace", () => {
		assert.equal(excerpt("```\nconst a = 1;\nconst b = 2;\n```"), "const a = 1; const b = 2;");
	});

	it("truncates long strings with ellipsis without splitting surrogate pairs", () => {
		const emoji = "😀".repeat(10);
		assert.equal(excerpt(emoji, 4), "😀😀😀😀…");
	});
});

describe("computeOverlayPosition", () => {
	const viewport = { width: 1000, height: 800 };

	it("places overlay above selection by default when there is room", () => {
		const pos = computeOverlayPosition({
			anchor: { top: 300, bottom: 324, left: 400, right: 600, width: 200, height: 24 },
			size: { width: 100, height: 40 },
			viewport,
		});
		assert.equal(pos.placement, "above");
		assert.equal(pos.top, 252);
		assert.equal(pos.left, 450);
	});

	it("flips below when selection is near top of viewport", () => {
		const pos = computeOverlayPosition({
			anchor: { top: 20, bottom: 44, left: 400, right: 600, width: 200, height: 24 },
			size: { width: 100, height: 40 },
			viewport,
		});
		assert.equal(pos.placement, "below");
		assert.equal(pos.top, 52);
	});

	it("clamps horizontal position inside viewport margins", () => {
		const pos = computeOverlayPosition({
			anchor: { top: 300, bottom: 324, left: 950, right: 990, width: 40, height: 24 },
			size: { width: 300, height: 40 },
			viewport,
		});
		assert.equal(pos.left, 688);
	});
});
