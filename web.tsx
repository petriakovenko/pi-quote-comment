// Web facet: attaches the selection Quote & comment overlay to every conversation's composer via `ComposerParts`.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { messages } from "./messages.ts";
import { quoteCommentPlugin } from "./plugin.ts";
import { SelectionQuotePart } from "./quote-comment.tsx";

export default defineFacet((_host, self) => {
	composerPart(self, {
		slot: "below",
		part: quoteCommentPlugin.id("selection"),
		component: SelectionQuotePart,
	});
	self.contribute(Translations, messages.translations);
});
