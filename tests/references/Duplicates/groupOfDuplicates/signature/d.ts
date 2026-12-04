    const setExclude = (val: string) => {
        const isSelectedLevel = (global.values.searchInResults === levelIndex);
        if (isRoot || isSelectedLevel) {
            global.postValuesChange({ exclude: val });
        } else {
            global.setSearchLevels(prev => {
                const newLevels = [...prev];
                if (levelIndex < newLevels.length) {
                    newLevels[levelIndex] = {
                        ...newLevels[levelIndex],
                        values: { ...newLevels[levelIndex].values, exclude: val }
                    };
                }
                return newLevels;
            });
        }
    };
