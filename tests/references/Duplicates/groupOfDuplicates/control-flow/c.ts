    const toggleWholeWord = () => {
        const newVal = !wholeWord;
        const isCurrentLevel = levelIndex === global.values.searchInResults;
        if (isRoot || isCurrentLevel) global.postValuesChange({ wholeWord: newVal });
        else {
            // Nested update
            // ... similar to matchCase
            global.setSearchLevels(prev => {
                const newLevels = [...prev];
                if (newLevels[levelIndex]) {
                    const nextValues = { ...newLevels[levelIndex].values, wholeWord: newVal };
                    newLevels[levelIndex] = { ...newLevels[levelIndex], values: nextValues };
                    global.vscode.postMessage({ type: 'values', values: { ...nextValues, searchInResults: levelIndex } });
                    global.vscode.postMessage({ type: 'search', ...nextValues, searchInResults: levelIndex });
                }
                return newLevels;
            });
        }
    };
