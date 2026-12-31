// Pure formatting and geometry helpers for quoting selected response excerpts with comments.

import type { ComposerChip, ComposerValue } from "@earendil-works/elanor-react";

/** Viewport-relative bounding box for anchoring the floating Quote pill and comment popover. */
export type AnchorRect = {
	readonly top: number;
	readonly bottom: number;
	readonly left: number;
	readonly right: number;
	readonly width: number;
	readonly height: number;
};

/** Computed fixed coordinates for a floating overlay. */
export type OverlayPosition = {
	readonly top: number;
	readonly left: number;
	readonly placement: "above" | "below";
};

/**
 * Formats `markdown` as a Markdown blockquote (every line prefixed with `> `, empty lines as `>`),
 * matching Pi Roam's built-in quote syntax so multiple quotes and comments render natively in sent messages.
 */
export function formatBlockquote(markdown: string): string {
	return markdown
		.trim()
		.split("\n")
		.map((line) => (line === "" ? ">" : `> ${line}`))
		.join("\n");
}

/**
 * Wraps `code` in a Markdown code fence longer than any backtick run inside it, preserving inner indentation
 * while trimming leading and trailing blank lines.
 */
export function fenceCode(code: string): string {
	const normalized = code.replace(/\r\n?/g, "\n");
	const lines = normalized.split("\n");
	let start = 0;
	while (start < lines.length && (lines[start] ?? "").trim() === "") start += 1;
	let end = lines.length;
	while (end > start && (lines[end - 1] ?? "").trim() === "") end -= 1;
	const body = lines.slice(start, end).join("\n");
	if (body === "") return "";
	let longest = 0;
	for (const match of body.matchAll(/`+/g)) {
		if (match[0].length > longest) longest = match[0].length;
	}
	const fence = "`".repeat(Math.max(3, longest + 1));
	return `${fence}\n${body}\n${fence}`;
}

/**
 * Formats a quoted passage and optional comment for insertion into the composer.
 * With a comment: blockquote, blank line, then the trimmed comment.
 * Without a comment: blockquote followed by a blank line so the user can type right below it.
 */
export function formatQuoteEntry(quotedMarkdown: string, comment: string): string {
	const quoted = formatBlockquote(quotedMarkdown);
	const note = comment.trim();
	return note === "" ? `${quoted}\n\n` : `${quoted}\n\n${note}`;
}

/**
 * Returns the separator needed before appending a new quote entry at the end of `existing`,
 * ensuring a clean blank line after previous text or chips without piling up extra empty lines.
 */
export function separatorBeforeQuote(existing: ComposerValue<ComposerChip>): string {
	const hasContent = existing.some((segment) => typeof segment !== "string" || segment.trim() !== "");
	if (!hasContent) return "";
	const last = existing.at(-1);
	if (typeof last !== "string") return "\n\n";
	if (last.endsWith("\n\n")) return "";
	if (last.endsWith("\n")) return "\n";
	return "\n\n";
}

const FENCE_LINE = /^\s*(`{3,}|~{3,})/;

/**
 * Builds a concise single-line preview of `quotedMarkdown` for the comment popover header,
 * stripping code fence lines and never splitting a UTF-16 surrogate pair.
 */
export function excerpt(quotedMarkdown: string, maxChars = 220): string {
	const plain = quotedMarkdown
		.split("\n")
		.filter((line) => !FENCE_LINE.test(line))
		.join(" ")
		.replace(/\s+/g, " ")
		.trim();
	if (plain.length <= maxChars) return plain;
	let end = 0;
	let count = 0;
	for (const point of plain) {
		if (count === maxChars) return `${plain.slice(0, end).trimEnd()}…`;
		end += point.length;
		count += 1;
	}
	return plain;
}

const VIEWPORT_MARGIN = 12;
const ANCHOR_GAP = 8;

/**
 * Positions a floating overlay (`size`) relative to `anchor` within `viewport`, flipping between above and
 * below when room runs out and clamping cleanly inside the viewport margins.
 */
export function computeOverlayPosition(params: {
	readonly anchor: AnchorRect;
	readonly size: { readonly width: number; readonly height: number };
	readonly viewport: { readonly width: number; readonly height: number };
	readonly preferBelow?: boolean;
}): OverlayPosition {
	const { anchor, size, viewport, preferBelow = false } = params;
	const maxLeft = Math.max(VIEWPORT_MARGIN, viewport.width - size.width - VIEWPORT_MARGIN);
	const centeredLeft = anchor.left + anchor.width / 2 - size.width / 2;
	const left = Math.min(Math.max(centeredLeft, VIEWPORT_MARGIN), maxLeft);

	const aboveTop = anchor.top - size.height - ANCHOR_GAP;
	const belowTop = anchor.bottom + ANCHOR_GAP;
	const fitsAbove = aboveTop >= VIEWPORT_MARGIN;
	const fitsBelow = belowTop + size.height <= viewport.height - VIEWPORT_MARGIN;

	let placement: "above" | "below";
	let rawTop: number;
	if (preferBelow) {
		if (fitsBelow || !fitsAbove) {
			placement = "below";
			rawTop = belowTop;
		} else {
			placement = "above";
			rawTop = aboveTop;
		}
	} else if (fitsAbove || !fitsBelow) {
		placement = "above";
		rawTop = aboveTop;
	} else {
		placement = "below";
		rawTop = belowTop;
	}

	const maxTop = Math.max(VIEWPORT_MARGIN, viewport.height - size.height - VIEWPORT_MARGIN);
	const top = Math.min(Math.max(rawTop, VIEWPORT_MARGIN), maxTop);
	return { top, left, placement };
}
