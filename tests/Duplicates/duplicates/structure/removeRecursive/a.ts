    const removeRecursive = (node: SearchCacheNode) => {
      // Remove file from results
      node.results.delete(filePath)
      node.processedFiles.delete(filePath)
      node.excludedFiles.delete(filePath)

      // Clear for all child nodes
      for (const childNode of node.children.values()) {
        removeRecursive(childNode)
      }
    }
