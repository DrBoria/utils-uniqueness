function buildFileTree(
    resultsByFile: Record<string, SerializedTransformResultEvent[]>,
    workspacePathUri: string,
    customOrder?: { [key: string]: number },
): FolderNode {
    // Root's absolute path is the workspace path
    const root: FolderNode = {
        name: '',
        relativePath: '',
        absolutePath: uriToPath(workspacePathUri),
        type: 'folder',
        children: [],
        results: [],
        stats: { numMatches: 0, numFilesWithMatches: 0 }
    };
    const workspacePath = uriToPath(workspacePathUri);

    const findOrCreateFolder = (
        parent: FolderNode,
        segment: string,
        currentRelativePath: string
    ): FolderNode => {
        const found = parent.children?.find(
            (entry) => entry.type === 'folder' && entry.name === segment
        ) as FolderNode | undefined;
        if (found) {
            return found;
        }

        // Construct absolute path for the folder
        const folderAbsolutePath = path.join(parent.absolutePath, segment); // Assuming simple join works for our internal structure, or we calculate from workspace
        // Actually, safer to join relative path to workspace path
        const safeAbsolutePath = !workspacePath ? currentRelativePath : path.join(workspacePath, currentRelativePath);

        const newFolder: FolderNode = {
            name: segment,
            relativePath: currentRelativePath,
            type: 'folder',
            children: [],
            results: [],
            stats: { numMatches: 0, numFilesWithMatches: 0 },
            absolutePath: safeAbsolutePath, // Store absolute path
        };
        parent.children.push(newFolder);
        return newFolder;
    };

    Object.entries(resultsByFile).forEach(([absoluteFilePathOrUri, fileResults]) => {
        const absoluteFilePath = uriToPath(absoluteFilePathOrUri);
        const displayPath = workspacePath
            ? path.relative(workspacePath, absoluteFilePath)
            : absoluteFilePath;

        const posixDisplayPath = displayPath.replace(/\\/g, '/');
        const segments = posixDisplayPath.split('/').filter(Boolean);
        let currentNode = root;
        let currentRelativePath = '';

        const fileMatches = fileResults?.length > 0 && fileResults[0]?.matches
            ? fileResults.reduce((sum, r) => sum + (r.matches?.length || 0), 0)
            : 0;
        const hasMatches = fileMatches > 0;

        if (hasMatches) {
            root.stats!.numMatches += fileMatches;
            root.stats!.numFilesWithMatches += 1;
        }

        segments.forEach((segment, index) => {
            currentRelativePath = currentRelativePath ? path.posix.join(currentRelativePath, segment) : segment;
            if (index === segments.length - 1) {
                const fileNode: any = {
                    name: path.basename(absoluteFilePath),
                    relativePath: posixDisplayPath,
                    absolutePath: absoluteFilePathOrUri,
                    type: 'file',
                    results: fileResults
                };
                currentNode.children.push(fileNode);
            } else {
                currentNode = findOrCreateFolder(currentNode, segment, currentRelativePath);
                if (hasMatches) {
                    currentNode.stats!.numMatches += fileMatches;
                    currentNode.stats!.numFilesWithMatches += 1;
                }
            }
        });
    });

    // Sorting logic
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
    sortNodeChildren(root);

    return root;
}
