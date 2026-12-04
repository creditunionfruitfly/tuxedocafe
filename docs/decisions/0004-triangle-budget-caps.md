# ADR 0004 · Double triangle caps

Double the triangle caps to allow larger future meshes. Keep the current assets
and tier-to-LOD mapping. The asset build counts triangles across every mesh in
each GLB. The browser smoke test checks the selected resident mesh against its
tier ceiling. Per-frame triangle counts also include renderer work such as
shadow passes, so they are tracked separately from these asset caps.

Before this change the café, hand and placeholder cat had build checks. The
resident LODs, sidewalk and near-cat tier ceilings had documented budgets.
The asset build now checks the resident GLBs after archive restoration and checks
the sidewalk GLB if one is supplied. Near-cat ceilings are checked in smoke.
Low Phone's ceiling matches Phone's, and its selected mesh is still LOD2.

The 30-minute CI build job, 60-second browser startup allowances and 90-second
smoke test budget provide headroom for these checks. The revised caps do not
increase the size of today's build or startup workload beyond reading the GLBs
for validation.
