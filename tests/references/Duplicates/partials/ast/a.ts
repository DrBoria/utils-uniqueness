    const findOrCreateFolder = (
        parent: FolderNode,
        segment: string,
        currentRelativePath: string
    ): FolderNode => {
        const existing = parent.children?.find(
            (child) => child.type === 'folder' && child.name === segment
        ) as FolderNode | undefined;
        if (existing) {
            return existing;
        }

        const safeAbsolutePath = parent.absolutePath && !parent.absolutePath.endsWith('/')
            ? `${parent.absolutePath}/${segment}`
            : `${parent.absolutePath}${segment}`;

        const newFolder: any = {
            name: segment,
            relativePath: currentRelativePath,
            type: 'folder',
            absolutePath: safeAbsolutePath, // Store absolute path
            children: [],
            stats: { numMatches: 0, numFilesWithMatches: 0 }
        };
        parent.children.push(newFolder);
        return newFolder;
    };
