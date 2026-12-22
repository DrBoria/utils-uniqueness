            const handleReplaceDone = (event: MessageEvent) => {
                const message = event.data;
                if (message.type === 'replaceDone' || message.type === 'stop') {
                    global.vscode.postMessage({ type: 'values', values: originalValues });
                    global.setIsSearchRequested(true);
                    global.setSearchLevels(prev => prev.slice(0, levelIndex));
                    window.removeEventListener('message', handleReplaceDone);
                }
            };
