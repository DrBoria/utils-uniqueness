    const setFind = (val: string) => {
        if (global.status.running) global.vscode.postMessage({ type: 'stop' });
        // Use postValuesChange for both root and nested levels
        // This ensures valuesRef is updated synchronously
        global.postValuesChange({ find: val });
    };
