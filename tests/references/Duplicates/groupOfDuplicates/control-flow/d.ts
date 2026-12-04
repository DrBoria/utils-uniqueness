    const toggleRegex = () => {
        const newVal: "text" | "regex" = searchMode === 'regex' ? 'text' : 'regex';
        const isSelectedLevel = (global.values.searchInResults === levelIndex);
        if (isRoot || isSelectedLevel) global.postValuesChange({ searchMode: newVal });
        else {
            // ... similar
            global.setSearchLevels(prev => {
                const newLevels = [...prev];
                if (newLevels[levelIndex]) {
                    const nextValues = { ...newLevels[levelIndex].values, searchMode: newVal };
                    newLevels[levelIndex] = { ...newLevels[levelIndex], values: nextValues };
                    global.vscode.postMessage({ type: 'values', values: { ...nextValues, searchInResults: levelIndex } });
                    global.vscode.postMessage({ type: 'search', ...nextValues, searchInResults: levelIndex });
                }
                return newLevels;
            });
        }
    };
