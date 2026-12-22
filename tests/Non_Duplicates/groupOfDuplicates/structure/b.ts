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

        // Construct absolute path for the folder
        const folderAbsolutePath = path.join(parent.absolutePath, segment); // Assuming simple join works for our internal structure, or we calculate from workspace
        // Actually, safer to join relative path to workspace path
        const safeAbsolutePath = workspacePath ? path.join(workspacePath, currentRelativePath) : currentRelativePath;

        const newFolder: FolderNode = {
            name: segment,
            relativePath: currentRelativePath,
            absolutePath: safeAbsolutePath, // Store absolute path
            type: 'folder',
            children: [],
            results: [],
            stats: { numMatches: 0, numFilesWithMatches: 0 }
        };
        parent.children.push(newFolder);
        return newFolder;
    };
