    const setReplace = (val: string) => {
        const isActiveLevel = global.values.searchInResults === levelIndex;
        if (isRoot || isActiveLevel) {
            global.postValuesChange({ replace: val });
        } else {
            global.setSearchLevels(prev => {
                const newLevels = [...prev];
                if (levelIndex < newLevels.length) {
                    newLevels[levelIndex] = {
                        ...newLevels[levelIndex],
                        values: { ...newLevels[levelIndex].values, replace: val }
                    };
                }
                return newLevels;
            });
        }
    };
