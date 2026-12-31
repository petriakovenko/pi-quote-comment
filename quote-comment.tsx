// Floating "Quote" button and inline comment popover bound to each conversation's composer via `ComposerParts`.

import { Button, Composer, IconButton, TextArea } from "@earendil-works/elanor-react";
import { CloseIcon, ReplyIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import {
	type KeyboardEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { type AnchorRect, computeOverlayPosition, excerpt, formatQuoteEntry, separatorBeforeQuote } from "./format.ts";
import { messages } from "./messages.ts";
import styles from "./quote-comment.module.css";
import { type AnswerSelection, rangeAnchorRect, readAnswerSelection, useSelectionHighlight } from "./selection.ts";

/** Active UI state for one conversation's selection quote workflow. */
type QuoteMode =
	| { readonly kind: "idle" }
	| { readonly kind: "pill"; readonly selection: AnswerSelection }
	| { readonly kind: "comment"; readonly selection: AnswerSelection; readonly rect: AnchorRect };

const IDLE: QuoteMode = { kind: "idle" };

// Deduplicates floating overlays when the same conversation is mounted in more than one pane at once:
// both composers share one draft store, so only the first mounted owner renders the overlay.
const owners = new Map<string, Set<symbol>>();
const ownerListeners = new Set<() => void>();

function notifyOwners(): void {
	for (const listener of ownerListeners) listener();
}

function subscribeOwners(listener: () => void): () => void {
	ownerListeners.add(listener);
	return () => {
		ownerListeners.delete(listener);
	};
}

function useConversationOwner(conversation: string | undefined): boolean {
	const [token] = useState(() => Symbol("quote-comment-owner"));
	useEffect(() => {
		if (conversation === undefined) return;
		let set = owners.get(conversation);
		if (set === undefined) {
			set = new Set();
			owners.set(conversation, set);
		}
		set.add(token);
		notifyOwners();
		return () => {
			set.delete(token);
			if (set.size === 0) owners.delete(conversation);
			notifyOwners();
		};
	}, [conversation, token]);

	return useSyncExternalStore(
		subscribeOwners,
		() => {
			if (conversation === undefined) return false;
			const first = owners.get(conversation)?.values().next().value;
			return first === token;
		},
		() => false,
	);
}

/** True on touch-only pointers where native selection callouts sit above the selection. */
function prefersBelow(): boolean {
	return (
		typeof window !== "undefined" &&
		typeof window.matchMedia === "function" &&
		window.matchMedia("(pointer: coarse) and (not (any-pointer: fine))").matches
	);
}

/** Whether `rect` still overlaps `container` vertically enough to keep the pill anchored. */
function overlapsTranscript(rect: AnchorRect, container: HTMLElement): boolean {
	const bounds = container.getBoundingClientRect();
	return rect.bottom > bounds.top && rect.top < bounds.bottom;
}

/**
 * Composer part mounted in the `below` slot: renders nothing in place (so the slot stays collapsed) and portals
 * a floating Quote pill and comment popover when text is selected inside an assistant response.
 */
export function SelectionQuotePart({ where }: ComposerButtonProps) {
	const conversation = where.conversation;
	const status = Composer.useStatus();
	const actions = Composer.useActions();
	const isOwner = useConversationOwner(conversation === undefined ? undefined : `${where.session}/${conversation}`);
	const enabled = isOwner && conversation !== undefined && !status.disabled && !status.readOnly;

	if (!enabled) return null;
	return <ActiveSelectionQuote actions={actions} conversation={conversation} session={where.session} />;
}

function ActiveSelectionQuote(props: {
	readonly session: string | undefined;
	readonly conversation: string;
	readonly actions: ReturnType<typeof Composer.useActions>;
}) {
	const { session, conversation, actions } = props;
	const { t } = useMessages(messages);
	const [mode, setMode] = useState<QuoteMode>(IDLE);
	const [comment, setComment] = useState("");
	const draggingRef = useRef(false);
	const modeRef = useRef(mode);
	modeRef.current = mode;
	const commentRef = useRef(comment);
	commentRef.current = comment;

	const overlayRef = useRef<HTMLDivElement | null>(null);
	const [measuredSize, setMeasuredSize] = useState<{ readonly width: number; readonly height: number } | undefined>(
		undefined,
	);

	// Reset state if conversation changes.
	// biome-ignore lint/correctness/useExhaustiveDependencies: conversation identity is the reset trigger.
	useEffect(() => {
		setMode(IDLE);
		setComment("");
	}, [conversation]);

	// Keep the selected passage highlighted while the comment popover is open.
	useSelectionHighlight(mode.kind === "comment" ? mode.selection.range : null);

	const syncPill = useCallback(() => {
		if (draggingRef.current || modeRef.current.kind === "comment") return;
		const found = readAnswerSelection(document, session, conversation);
		if (found === undefined || !overlapsTranscript(found.rect, found.transcript)) {
			setMode((now) => (now.kind === "pill" ? IDLE : now));
			return;
		}
		setMode({ kind: "pill", selection: found });
	}, [session, conversation]);

	// Track pointer drags, selection changes, and outside clicks.
	useEffect(() => {
		let frame = 0;
		const scheduleSync = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(syncPill);
		};

		const onPointerDown = (event: PointerEvent) => {
			const target = event.target instanceof Element ? event.target : null;
			if (target?.closest("[data-quote-comment-ui]") !== null) return;
			if (modeRef.current.kind === "comment") {
				// A press elsewhere never loses a comment already being written.
				if (commentRef.current.trim() !== "") return;
				setMode(IDLE);
			} else if (modeRef.current.kind === "pill") {
				setMode(IDLE);
			}
			draggingRef.current = true;
		};

		const onPointerEnd = () => {
			if (!draggingRef.current) return;
			draggingRef.current = false;
			scheduleSync();
		};

		const onSelectionChange = () => {
			if (draggingRef.current || modeRef.current.kind === "comment") return;
			scheduleSync();
		};

		const onKeyUp = () => {
			if (modeRef.current.kind === "comment") return;
			scheduleSync();
		};

		document.addEventListener("pointerdown", onPointerDown, true);
		document.addEventListener("pointerup", onPointerEnd, true);
		document.addEventListener("pointercancel", onPointerEnd, true);
		document.addEventListener("selectionchange", onSelectionChange);
		document.addEventListener("keyup", onKeyUp);
		return () => {
			cancelAnimationFrame(frame);
			document.removeEventListener("pointerdown", onPointerDown, true);
			document.removeEventListener("pointerup", onPointerEnd, true);
			document.removeEventListener("pointercancel", onPointerEnd, true);
			document.removeEventListener("selectionchange", onSelectionChange);
			document.removeEventListener("keyup", onKeyUp);
		};
	}, [syncPill]);

	// Reposition overlay smoothly on scroll or viewport resize.
	useEffect(() => {
		if (mode.kind === "idle") return;
		const updateRect = () => {
			const now = modeRef.current;
			if (now.kind === "idle") return;
			const nextRect = rangeAnchorRect(now.selection.range);
			if (now.kind === "pill") {
				if (nextRect === undefined || !overlapsTranscript(nextRect, now.selection.transcript)) {
					setMode(IDLE);
				} else {
					setMode({ kind: "pill", selection: { ...now.selection, rect: nextRect } });
				}
			} else if (nextRect !== undefined) {
				setMode({ kind: "comment", selection: now.selection, rect: nextRect });
			}
		};
		window.addEventListener("scroll", updateRect, true);
		window.addEventListener("resize", updateRect);
		return () => {
			window.removeEventListener("scroll", updateRect, true);
			window.removeEventListener("resize", updateRect);
		};
	}, [mode.kind]);

	// Measure the overlay's actual rendered size so clamping stays exact.
	useLayoutEffect(() => {
		const el = overlayRef.current;
		if (el === null || mode.kind === "idle") {
			setMeasuredSize(undefined);
			return;
		}
		const measure = () => {
			const width = el.offsetWidth;
			const height = el.offsetHeight;
			if (width === 0 || height === 0) return;
			setMeasuredSize((prev) => (prev?.width === width && prev.height === height ? prev : { width, height }));
		};
		measure();
		if (typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(measure);
		observer.observe(el);
		return () => observer.disconnect();
	}, [mode.kind]);

	const openComment = useCallback(() => {
		const now = modeRef.current;
		if (now.kind !== "pill") return;
		setComment("");
		setMode({ kind: "comment", selection: now.selection, rect: now.selection.rect });
	}, []);

	const close = useCallback(() => {
		setMode(IDLE);
		setComment("");
	}, []);

	const commit = useCallback(() => {
		const now = modeRef.current;
		if (now.kind !== "comment") return;
		const existing = actions.getValue();
		const prefix = separatorBeforeQuote(existing);
		const entry = formatQuoteEntry(now.selection.text, comment);
		actions.insert(`${prefix}${entry}`, { at: "end" });
		window.getSelection()?.removeAllRanges();
		const hasComment = comment.trim() !== "";
		setMode(IDLE);
		setComment("");
		// Without a comment, move focus into the composer so the user can type directly beneath the quote;
		// with a comment, keep reading position and focus undisturbed so they can quote another part right away.
		if (!hasComment) actions.focus({ at: "end" });
	}, [actions, comment]);

	const onCommentKeyDown = useCallback(
		(event: KeyboardEvent<HTMLTextAreaElement>) => {
			const native = event.nativeEvent;
			if (native.isComposing || native.keyCode === 229) return;
			if (event.key === "Escape") {
				event.preventDefault();
				event.stopPropagation();
				close();
				return;
			}
			if (event.key === "Enter" && !event.shiftKey) {
				event.preventDefault();
				event.stopPropagation();
				commit();
			}
		},
		[close, commit],
	);

	if (mode.kind === "idle" || typeof document === "undefined") return null;

	const anchor = mode.kind === "pill" ? mode.selection.rect : mode.rect;
	const fallbackSize = mode.kind === "pill" ? { width: 74, height: 30 } : { width: 384, height: 184 };
	const size = measuredSize ?? fallbackSize;
	const position = computeOverlayPosition({
		anchor,
		size,
		viewport: { width: window.innerWidth, height: window.innerHeight },
		preferBelow: mode.kind === "pill" && prefersBelow(),
	});

	if (mode.kind === "pill") {
		return createPortal(
			<div
				className={styles.pill}
				data-placement={position.placement}
				data-quote-comment-pill=""
				data-quote-comment-ui=""
				ref={overlayRef}
				style={{ top: position.top, left: position.left }}
			>
				<button
					aria-label={t("quoteAria")}
					className={styles.pillButton}
					data-quote-comment-trigger=""
					onClick={openComment}
					onMouseDown={(event) => event.preventDefault()}
					type="button"
				>
					<ReplyIcon />
					<span>{t("quote")}</span>
				</button>
			</div>,
			document.body,
		);
	}

	const hasComment = comment.trim() !== "";
	return createPortal(
		<div
			aria-label={t("commentLabel")}
			className={styles.popover}
			data-placement={position.placement}
			data-quote-comment-popover=""
			data-quote-comment-ui=""
			ref={overlayRef}
			role="dialog"
			style={{ top: position.top, left: position.left }}
		>
			<div className={styles.header}>
				<blockquote className={styles.quote} data-quote-comment-excerpt="">
					{excerpt(mode.selection.text)}
				</blockquote>
				<IconButton
					aria-label={t("close")}
					data-quote-comment-close=""
					density="compact"
					hierarchy="tertiary"
					onClick={close}
				>
					<CloseIcon />
				</IconButton>
			</div>
			<TextArea
				aria-label={t("commentLabel")}
				autoFocus
				className={styles.textarea}
				data-quote-comment-input=""
				onKeyDown={onCommentKeyDown}
				onValueChange={(value: string) => setComment(value)}
				placeholder={t("commentPlaceholder")}
				rows={3}
				value={comment}
			/>
			<div className={styles.footer}>
				<span className={styles.hint}>{t("hint")}</span>
				<div className={styles.actions}>
					<Button data-quote-comment-cancel="" density="compact" hierarchy="tertiary" onClick={close}>
						{t("cancel")}
					</Button>
					<Button data-quote-comment-add="" density="compact" onClick={commit}>
						{hasComment ? t("add") : t("insertQuote")}
					</Button>
				</div>
			</div>
		</div>,
		document.body,
	);
}
