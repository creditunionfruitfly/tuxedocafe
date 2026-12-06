# M3 full-frame rendering ceiling

Set the project-wide ceiling at **900,000 submitted triangles and 400 draws per frame**. Desktop Ultra rendered the café entry with the hand and eight residents at 747,789 triangles and 339 draws. The ceiling leaves 152,211 triangles and 61 draws for camera and pose variation. The frame counters include shadow and output passes. [Measured frames](../../review/m3-lighting/phase1-metrics.json)

Ultra is the only tier budgeted up to that ceiling. Desktop High and Default keep their 300,000-triangle and 300-draw targets. Mobile High, Medium and Low keep their 80-draw target. The measured full-cast Desktop Default frame used 518,197 triangles and Phone used 138 draws. Those lower-tier overruns remain visible against their own targets. [Lighting measurements](0006-ultra-cafe-lighting.md)

The full-cast browser smoke reads the global values from the budget file and checks the submitted frame counts. This decision changes the acceptance ceiling. Each tier keeps its existing geometry, LOD selection, resolution, lighting and shadow settings. Authored GLBs and the static triangle set used to build the Ultra lighting worker retain their separate limits. [Budget values](../../data/render-budgets.json) · [Asset limits](0004-triangle-budget-caps.md)
