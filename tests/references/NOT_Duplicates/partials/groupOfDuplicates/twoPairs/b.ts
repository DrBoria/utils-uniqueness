    const replaceAll = () => {
        // Logic depends on Root vs Nested
        const filePaths = Object.keys(currentLevel.resultsByFile || {});
        if (filePaths.length === 0) return;

        if (isRoot) {
            global.vscode.postMessage({ type: 'replace', filePaths });
        } else {
            // Nested Replace Logic
            const originalValues = { ...global.values };

            // 1. Set global values to match nested values temporarily
            global.vscode.postMessage({
                type: 'values',
                values: {
                    ...global.values,
                    isReplacement: true,
                    find: values.find,
                    replace: values.replace,
                    matchCase,
                    wholeWord,
                    searchMode
                }
            });

            // 2. Trigger replace
            global.vscode.postMessage({ type: 'replace', filePaths });

            // Wait for replace completion to restore state and close nested level
            const handleReplaceDone = (event: MessageEvent) => {
                const incoming = event.data;
                if (incoming.type === 'replaceDone' || incoming.type === 'stop') {
                    global.vscode.postMessage({ type: 'values', values: originalValues });
                    global.setIsSearchRequested(true);
                    global.setSearchLevels(prev => prev.slice(0, levelIndex));
                    window.removeEventListener('message', handleReplaceDone);
                }
            };
            window.addEventListener('message', handleReplaceDone);
        }
    };
