    const setInclude = (val: string) => {
        const isCurrentLevel = levelIndex === global.values.searchInResults;
        if (isRoot || isCurrentLevel) {
            global.postValuesChange({ include: val });
        } else {
            global.setSearchLevels(prev => {
                const newLevels = [...prev];
                if (levelIndex < newLevels.length) {
                    newLevels[levelIndex] = {
                        ...newLevels[levelIndex],
                        values: { ...newLevels[levelIndex].values, include: val }
                    };
                }
                return newLevels;
            });
        }
    };
