function buildFileTree(
    resultsByFile: Record<string, SerializedTransformResultEvent[]>,
    workspacePathUri: string,
    customOrder?: { [key: string]: number },
): FolderNode {
    const workspacePath = uriToPath(workspacePathUri);
    const root: FolderNode = { name: '', relativePath: '', type: 'folder', absolutePath: workspacePath || '', children: [], stats: { numMatches: 0, numFilesWithMatches: 0 } };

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

        const safeAbsolutePath = !parent.absolutePath || parent.absolutePath.endsWith('/')
            ? `${parent.absolutePath}${segment}`
            : `${parent.absolutePath}/${segment}`;

        const newFolder: any = {
            name: segment,
            relativePath: currentRelativePath,
            type: 'folder',
            children: [],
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

    if (customOrder) {
        const sortNodeChildren = (node: FolderNode) => {
            node.children.sort((a: any, b: any) => {
                const aPath = (a as any).absolutePath || a.relativePath;
                const bPath = (b as any).absolutePath || b.relativePath;
                const aOrder = customOrder[aPath] ?? 999999;
                const bOrder = customOrder[bPath] ?? 999999;

                if (aOrder !== bOrder) {
                    return aOrder - bOrder;
                }
                if (a.type !== b.type) {
                    return a.type === 'folder' ? -1 : 1;
                }
                return a.name.localeCompare(b.name);
            });
            node.children.forEach((child: any) => {
                if (child.type === 'folder') {
                    sortNodeChildren(child);
                }
            });
        };
        sortNodeChildren(root);
    } else {
        const sortNodeChildren = (node: FolderNode) => {
            node.children.sort((a: any, b: any) => {
                if (a.type !== b.type) {
                    return a.type === 'folder' ? -1 : 1;
                }
                return a.name.localeCompare(b.name);
            });
            node.children.forEach((child: any) => {
                if (child.type === 'folder') {
                    sortNodeChildren(child);
                }
            });
        };
        sortNodeChildren(root);
    }

    return root;
}
