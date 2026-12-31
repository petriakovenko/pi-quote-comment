// A selected range of an answer's rendered Markdown, written as Markdown again: paragraphs, lists, tables and code keep
// their shape, while buttons, footers and text hidden from the reader are left out. `Range.toString()` would run the
// blocks together.

import { fenceCode } from "./format.ts";

const BLOCKS = new Set(
	"ADDRESS ARTICLE ASIDE BLOCKQUOTE DETAILS DIV DL DD DT FIGURE FIGCAPTION H1 H2 H3 H4 H5 H6 HR LI MAIN OL P PRE SECTION SUMMARY TABLE UL".split(
		" ",
	),
);

/** A mention's or a path's chip, a button in an answer whose words are part of it. */
const CHIP = "[data-mention-copy]";
const SKIPPED = "button, svg, style, script, input, [aria-hidden='true'], [inert], [data-transcript-answer-foot]";

/** `range` as Markdown; empty where it holds no words. */
export function rangeMarkdown(range: Range): string {
	const common = range.commonAncestorContainer;
	const element = common instanceof Element ? common : common.parentElement;
	if (element === null) return "";
	if (element.closest("pre") !== null) return fenceCode(range.toString());
	const chip = element.closest(CHIP);
	if (chip !== null) return chipText(chip);
	// Part of a table's or a list's insides is drawn as that table or list.
	const root = element.closest("tr, thead, tbody") === element ? (element.closest("table") ?? element) : element;
	const written = /^(?:UL|OL|TABLE)$/.test(root.tagName) ? block(root, range) : blocks(root, range).join("\n\n");
	return written.trim();
}

/** The Markdown blocks among `parent`'s children, a run of inline ones as one. */
function blocks(parent: Element, range: Range): string[] {
	const out: string[] = [];
	let run = "";
	const flush = () => {
		const text = tidy(run);
		if (text !== "") out.push(text);
		run = "";
	};
	for (const child of parent.childNodes) {
		if (!range.intersectsNode(child)) continue;
		if (child instanceof Element && isBlock(child)) {
			flush();
			const text = skipped(child) ? "" : block(child, range);
			if (text !== "") out.push(text);
		} else run += inline(child, range);
	}
	flush();
	return out;
}

/** An inline wrapper around blocks (a span around a code block) counts as a block. */
function isBlock(element: Element): boolean {
	return (
		BLOCKS.has(element.tagName) || (!element.matches(CHIP) && element.querySelector("p, pre, ul, ol, table") !== null)
	);
}

function block(element: Element, range: Range): string {
	switch (element.tagName) {
		case "PRE":
			return fenceCode(clipped(element, range));
		case "UL":
		case "OL":
			return list(element, range);
		case "TABLE":
			return table(element, range);
		case "BLOCKQUOTE":
			return blocks(element, range)
				.join("\n\n")
				.split("\n")
				.map((line) => `> ${line}`.trimEnd())
				.join("\n");
		default:
			return blocks(element, range).join("\n\n");
	}
}

function list(element: Element, range: Range): string {
	const first = element instanceof HTMLOListElement ? element.start : undefined;
	const items = [...element.children].filter((child) => child.tagName === "LI");
	return items
		.flatMap((item, index) => {
			if (!range.intersectsNode(item)) return [];
			const text = blocks(item, range).join("\n");
			if (text === "") return [];
			const marker = first === undefined ? "- " : `${first + index}. `;
			return [marker + text.replaceAll("\n", `\n${" ".repeat(marker.length)}`)];
		})
		.join("\n");
}

function table(element: Element, range: Range): string {
	const rows = [...element.querySelectorAll("tr")]
		.filter((row) => range.intersectsNode(row))
		.map((row) => [...row.children].map((cell) => blocks(cell, range).join(" ").replaceAll("\n", " ")))
		.filter((cells) => cells.some((cell) => cell !== ""));
	return rows
		.flatMap((cells, index) => {
			const line = `| ${cells.join(" | ")} |`;
			return index === 0 ? [line, `|${" --- |".repeat(cells.length)}`] : [line];
		})
		.join("\n");
}

function inline(node: Node, range: Range): string {
	if (!range.intersectsNode(node)) return "";
	if (node instanceof Text) return clipped(node, range).replace(/\s+/g, " ");
	if (!(node instanceof Element)) return "";
	if (node.matches(CHIP)) return chipText(node);
	if (skipped(node)) return "";
	if (node.tagName === "BR") return "\n";
	if (node.tagName === "CODE") return codeSpan(clipped(node, range));
	return [...node.childNodes].map((child) => inline(child, range)).join("");
}

function skipped(element: Element): boolean {
	return element.matches(SKIPPED);
}

/** A file's chip as its path, any other as its words (`@Anna`), each once: a chip also holds words only read aloud. */
function chipText(chip: Element): string {
	const said = chip.querySelector("[data-file-chip='said']")?.textContent;
	return said === undefined || said === null ? (chip.textContent ?? "") : codeSpan(said.replace(/^@/, ""));
}

function codeSpan(code: string): string {
	if (code.trim() === "") return "";
	const ticks = code.includes("`") ? "``" : "`";
	return code.includes("`") ? `${ticks} ${code} ${ticks}` : `${ticks}${code}${ticks}`;
}

/** The text of `node` that lies in `range`. */
function clipped(node: Node, range: Range): string {
	const part = document.createRange();
	part.selectNodeContents(node);
	if (part.compareBoundaryPoints(Range.START_TO_START, range) < 0)
		part.setStart(range.startContainer, range.startOffset);
	if (part.compareBoundaryPoints(Range.END_TO_END, range) > 0) part.setEnd(range.endContainer, range.endOffset);
	return part.toString();
}

function tidy(text: string): string {
	return text
		.split("\n")
		.map((line) => line.replace(/ {2,}/g, " ").trim())
		.join("\n")
		.trim();
}
