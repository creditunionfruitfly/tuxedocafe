"""Build the editable quad model in Blender and export the four calibrated game meshes.
Run with Blender 4.5's bpy module. No authoring dependency is imported by the game build.
"""
import sys
from pathlib import Path
import tempfile

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import bpy
from export import S,build,atlas,save,provenance

def blender_vec(p):
    x,y,z=p
    return x/1000,-z/1000,y/1000

def skeleton():
    rig=bpy.data.armatures.new('Maven')
    obj=bpy.data.objects.new('Maven • control rig',rig)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active=obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    joints=S.bones()
    for name,(parent,p) in joints.items():
        b=rig.edit_bones.new(name)
        b.head=blender_vec(p)
        children=[q for n,(root,q) in joints.items() if root==name]
        b.tail=blender_vec(children[0]) if children else (b.head.x,b.head.y,b.head.z+.015)
        if parent:b.parent=rig.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    rig.display_type='OCTAHEDRAL'
    obj.hide_render=True
    return obj

def material(textures):
    mat=bpy.data.materials.new('Maven • linen, skin and crimson')
    mat.use_nodes=True
    tree=mat.node_tree
    bsdf=tree.nodes.get('Principled BSDF')
    with tempfile.TemporaryDirectory() as tmp:
        for i,name in enumerate(['Base colour','Normal','Occlusion roughness metal']):
            path=Path(tmp)/(name+'.jpg')
            path.write_bytes(textures[i])
            n=tree.nodes.new('ShaderNodeTexImage')
            n.image=bpy.data.images.load(str(path))
            if i:n.image.colorspace_settings.name='Non-Color'
            n.image.pack()
            n.image.filepath='//'+name+'.jpg'
            n.location=(-1040,480-i*360)
            output=n.outputs['Color']
            if i==0:tree.links.new(output,bsdf.inputs['Base Color'])
            if i==1:
                shade=tree.nodes.new('ShaderNodeNormalMap')
                shade.location=(-550,60)
                shade.inputs['Strength'].default_value=.64
                tree.links.new(output,shade.inputs['Color'])
                tree.links.new(shade.outputs['Normal'],bsdf.inputs['Normal'])
            if i==2:
                sep=tree.nodes.new('ShaderNodeSeparateColor')
                sep.location=(-550,-310)
                tree.links.new(output,sep.inputs[0])
                tree.links.new(sep.outputs[1],bsdf.inputs['Roughness'])
                tree.links.new(sep.outputs[2],bsdf.inputs['Metallic'])
    return mat

def model(src,rig,mat):
    mesh=bpy.data.meshes.new(src.name)
    mesh.from_pydata([blender_vec(p) for p in src.p],[],src.faces)
    mesh.update()
    mesh.materials.append(mat)
    uv=mesh.uv_layers.new(name='Atlas')
    for q in mesh.polygons:
        q.use_smooth=True
        for j in q.loop_indices:
            uv.data[j].uv=src.uv[mesh.loops[j].vertex_index]
    if src.custom:
        normals=[(0,0,0)]*len(src.p)
        for k,(x,y,z) in src.custom.items():normals[k]=(x,-z,y)
        mesh.normals_split_custom_set_from_vertices(normals)
    obj=bpy.data.objects.new(src.name,mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent=rig
    vg={k:obj.vertex_groups.new(name=k) for k in S.bones()}
    for i,row in enumerate(src.w):
        for k,w in row.items():vg[k].add([i],float(w),'REPLACE')
    mod=obj.modifiers.new('Maven • skin','ARMATURE')
    mod.object=rig
    if src is S.face:
        obj.shape_key_add(name='Basis')
        for name in S.MORPHS:
            key=obj.shape_key_add(name=name,from_mix=False)
            for i,d in enumerate(src.d):
                if name in d:
                    x,y,z=blender_vec(d[name])
                    key.data[i].co.x+=x
                    key.data[i].co.y+=y
                    key.data[i].co.z+=z
    return obj

def check_blender_mesh(obj,src):
    assert len(obj.data.vertices)==len(src.p)
    assert len(obj.data.polygons)==len(src.faces)
    assert len(obj.vertex_groups)==len(S.bones())
    for vertex in obj.data.vertices:
        assert abs(sum(g.weight for g in vertex.groups)-1)<1e-5
    if src is S.face:
        assert len(obj.data.shape_keys.key_blocks)==1+len(S.MORPHS)

def build_studio():
    for level,n in enumerate((512,384,256,192)):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        meshes=build(level)
        textures=atlas(n)
        rig=skeleton()
        mat=material(textures)
        for src in meshes:
            obj=model(src,rig,mat)
            check_blender_mesh(obj,src)
        bpy.context.scene.unit_settings.system='METRIC'
        if level==0:
            path=S.ORIGIN/'art/maven/Maven.blend'
            bpy.context.preferences.filepaths.save_version=0
            bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True)
            provenance(path)
        count=save(level,meshes,textures)
        assert count<=[59820,31820,15820,7820][level]

if __name__=='__main__':build_studio()
