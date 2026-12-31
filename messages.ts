// The plugin's texts people read: the floating Quote action, comment popover, and controls.

import { quoteCommentPlugin } from "./plugin.ts";

export const messages = quoteCommentPlugin.messages({
	en: {
		quote: "Quote",
		quoteAria: "Quote selected text",
		commentPlaceholder: "Add a comment…",
		commentLabel: "Comment on quoted text",
		add: "Add",
		insertQuote: "Insert quote",
		cancel: "Cancel",
		close: "Close",
		hint: "Enter to add · Shift+Enter for newline",
	},
	de: {
		quote: "Zitieren",
		quoteAria: "Ausgewählten Text zitieren",
		commentPlaceholder: "Kommentar hinzufügen…",
		commentLabel: "Kommentar zum zitierten Text",
		add: "Hinzufügen",
		insertQuote: "Zitat einfügen",
		cancel: "Abbrechen",
		close: "Schließen",
		hint: "Enter zum Hinzufügen · Shift+Enter für Zeilenumbruch",
	},
});
