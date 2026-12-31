// DOM selection inspection for assistant answers and CSS custom highlight for the active quote range.

import { useLayoutEffect } from "react";
import type { AnchorRect } from "./format.ts";
import { rangeMarkdown } from "./range-markdown.ts";

/** A valid, non-empty text selection inside an assistant answer of the current conversation. */
export type AnswerSelection = {
	readonly text: string;
	readonly range: Range;
	readonly rect: AnchorRect;
	readonly transcript: HTMLElement;
};

/** CSS Custom Highlight name styled in `quote-comment.module.css`. */
const HIGHLIGHT_NAME = "local-quote-comment-active";

/** Nearest element matching `selector` from `node` (which may be a text node). */
function closestElement(node: Node | null, selector: string): HTMLElement | null {
	if (node === null) return null;
	const element = node instanceof Element ? node : node.parentElement;
	return element?.closest<HTMLElement>(selector) ?? null;
}

/** True when `node` sits inside an editable surface, composer, or this plugin's own popover. */
function isIgnoredTarget(node: Node | null): boolean {
	return closestElement(node, "[data-quote-comment-ui], [data-composer], input, textarea, [contenteditable]") !== null;
}

/**
 * Computes a viewport-relative bounding box for `range`, preferring the union of non-empty client rects
 * so wrapped inline selections stay accurately anchored.
 */
export function rangeAnchorRect(range: Range): AnchorRect | undefined {
	const rects = [...range.getClientRects()].filter((rect) => rect.width > 0 || rect.height > 0);
	if (rects.length > 0) {
		let top = Number.POSITIVE_INFINITY;
		let bottom = Number.NEGATIVE_INFINITY;
		let left = Number.POSITIVE_INFINITY;
		let right = Number.NEGATIVE_INFINITY;
		for (const rect of rects) {
			if (rect.top < top) top = rect.top;
			if (rect.bottom > bottom) bottom = rect.bottom;
			if (rect.left < left) left = rect.left;
			if (rect.right > right) right = rect.right;
		}
		return { top, bottom, left, right, width: right - left, height: bottom - top };
	}
	const box = range.getBoundingClientRect();
	if (box.width === 0 && box.height === 0) return undefined;
	return {
		top: box.top,
		bottom: box.bottom,
		left: box.left,
		right: box.right,
		width: box.width,
		height: box.height,
	};
}

/**
 * Reads the document's current selection inside an assistant response of `conversation` in `session`; `undefined` where
 * there is none. A selection running past the response it starts in is cut at that response's end.
 */
export function readAnswerSelection(
	doc: Document,
	session: string | undefined,
	conversation: string,
): AnswerSelection | undefined {
	const selection = doc.getSelection();
	if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) return undefined;
	const range = selection.getRangeAt(0).cloneRange();
	if (isIgnoredTarget(range.startContainer) || isIgnoredTarget(range.endContainer)) return undefined;

	const startAnswer = closestElement(range.startContainer, "[data-transcript-answer]");
	const answer = startAnswer ?? closestElement(range.endContainer, "[data-transcript-answer]");
	const transcript = closestElement(answer, "[data-transcript]");
	if (answer === null || transcript?.getAttribute("data-transcript") !== conversation) return undefined;
	// A conversation's key is unique only within its session, and two sessions can show side by side.
	const frame = closestElement(transcript, "[data-coding-session], [data-transcript-session]");
	const shown = frame?.getAttribute("data-coding-session") ?? frame?.getAttribute("data-transcript-session");
	if (shown !== undefined && shown !== null && shown !== session) return undefined;

	if (!answer.contains(range.startContainer)) range.setStart(answer, 0);
	if (!answer.contains(range.endContainer)) range.setEnd(answer, answer.childNodes.length);
	const foot = answer.querySelector("[data-transcript-answer-foot]");
	if (foot !== null) {
		if (foot.contains(range.startContainer)) return undefined;
		if (range.intersectsNode(foot)) range.setEndBefore(foot);
	}
	const text = rangeMarkdown(range);
	const rect = text === "" ? undefined : rangeAnchorRect(range);
	return rect === undefined ? undefined : { text, range, rect, transcript };
}

/**
 * Keeps `range` visibly highlighted via the CSS Custom Highlight API while the comment popover is open
 * (since focusing the comment textarea clears the browser's native selection).
 */
export function useSelectionHighlight(range: Range | null): void {
	useLayoutEffect(() => {
		if (range === null) return;
		if (typeof CSS === "undefined" || !("highlights" in CSS) || typeof Highlight === "undefined") return;
		const highlight = CSS.highlights.get(HIGHLIGHT_NAME) ?? new Highlight();
		CSS.highlights.set(HIGHLIGHT_NAME, highlight);
		highlight.add(range);
		return () => {
			highlight.delete(range);
			if (highlight.size === 0 && CSS.highlights.get(HIGHLIGHT_NAME) === highlight) {
				CSS.highlights.delete(HIGHLIGHT_NAME);
			}
		};
	}, [range]);
}
