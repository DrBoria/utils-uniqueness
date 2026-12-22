    const findLeafNodes = (node: SearchCacheNode) => {
      if (node.children.size === 0) {
        leafNodes.push(node)
      } else {
        for (const descendant of node.children.values()) {
          findLeafNodes(descendant)
        }
      }
    }
