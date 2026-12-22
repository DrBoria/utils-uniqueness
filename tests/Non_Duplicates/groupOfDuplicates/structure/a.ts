    const sortNodeChildren = (node: FolderNode) => {
        node.children.sort((a, b) => {
            // ALWAYS sort folders before files
            if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;

            if (customOrder) {
                // Try both absolute path and relative path for lookup
                const aOrder = customOrder[a.absolutePath] ?? customOrder[a.relativePath] ?? 999999;
                const bOrder = customOrder[b.absolutePath] ?? customOrder[b.relativePath] ?? 999999;

                if (aOrder !== bOrder) return aOrder - bOrder;
            }
            return a.name.localeCompare(b.name);
        });
        node.children.forEach(child => {
            if (child.type === 'folder') sortNodeChildren(child);
        });
    };
