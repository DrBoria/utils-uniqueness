    const toggleMatchCase = () => {
        const newVal = !matchCase;
        const isActiveLevel = global.values.searchInResults === levelIndex;
        if (isRoot || isActiveLevel) global.postValuesChange({ matchCase: newVal });
        else {
            // Nested update
            global.setSearchLevels(prev => {
                const newLevels = [...prev];
                if (newLevels[levelIndex]) {
                    const nextValues = { ...newLevels[levelIndex].values, matchCase: newVal };
                    newLevels[levelIndex] = { ...newLevels[levelIndex], values: nextValues };
                    global.vscode.postMessage({ type: 'values', values: { ...nextValues, searchInResults: levelIndex } });
                    // Trigger search
                    global.vscode.postMessage({ type: 'search', ...nextValues, searchInResults: levelIndex });
                }
                return newLevels;
            });
        }
    };
