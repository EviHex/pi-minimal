import type { SessionEntry, SessionTreeNode } from "@earendil-works/pi-coding-agent";

/**
 * Turns a linear branch (root → leaf) into a single-chain SessionTreeNode[]
 * for TreeSelectorComponent, preserving resolved label and labelTimestamp
 * metadata from `sessionManager.getTree()`.
 */
export function buildBranchTree(
	entries: readonly SessionEntry[],
	roots: readonly SessionTreeNode[] = [],
): SessionTreeNode[] {
	if (entries.length === 0) return [];

	const meta = new Map<string, { label?: string; labelTimestamp?: string }>();
	const stack: SessionTreeNode[] = [...roots];
	while (stack.length > 0) {
		const node = stack.pop()!;
		if (node.label !== undefined || node.labelTimestamp !== undefined) {
			meta.set(node.entry.id, {
				label: node.label,
				labelTimestamp: node.labelTimestamp,
			});
		}
		for (const child of node.children) stack.push(child);
	}

	const nodes: SessionTreeNode[] = entries.map((entry) => {
		const m = meta.get(entry.id);
		const node: SessionTreeNode = { entry, children: [] };
		if (m?.label !== undefined) node.label = m.label;
		if (m?.labelTimestamp !== undefined) node.labelTimestamp = m.labelTimestamp;
		return node;
	});

	for (let i = 0; i < nodes.length - 1; i++) {
		nodes[i].children.push(nodes[i + 1]);
	}

	return [nodes[0]];
}

/**
 * Selecting the current leaf is a no-op unless it is a user or custom message
 * (for those, Pi navigates to its parent and restores the text to the editor).
 */
export function isNoOpTarget(
	targetId: string,
	leafId: string | null,
	entry: SessionEntry | undefined,
): boolean {
	if (targetId !== leafId || !entry) return false;
	if (entry.type === "custom_message") return false;
	if (entry.type === "message" && entry.message.role === "user") return false;
	return true;
}
