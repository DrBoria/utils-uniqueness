    const toggleViewMode = () => {
        const newMode = viewMode === 'tree' ? 'list' : 'tree';
        if (isRoot) global.setViewMode(newMode); // Root uses specific state?
        // Actually `useSearchState` has `viewMode`. 
        // But nested levels also have `viewMode`.

        // Unified:
        global.setSearchLevels(prev => {
            const newLevels = [...prev];
            if (newLevels[levelIndex]) {
                newLevels[levelIndex] = { ...newLevels[levelIndex], viewMode: newMode };
            }
            return newLevels;
        });

        if (isRoot) global.setViewMode(newMode); // Sync for root
    };
