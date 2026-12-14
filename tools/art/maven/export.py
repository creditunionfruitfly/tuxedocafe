"""Export exact Y-up bind frames and sparse shape targets without importer-specific bone roll."""
from pathlib import Path
import json, struct, sys
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[3]/"art/maven"))
import studio as S
from paint import atlas

def provenance(file):
    file.with_name(file.name+'.prov.yaml').write_text("""source: art/maven/studio.py and art/maven/paint.py, original sculpt and materials guided by owner-supplied Barista.jpeg
tool: Blender studio, NumPy, Pillow and tools/art/maven/export.py
date: '2026-12-14'
license: original
author_role: artist
notes: Revised facial sculpture after visual review. Reference image is not redistributed.
""")

def build(level):
    S.lod=level
    S.face=S.Surface('Face');S.body=S.Surface('Body')
    S.sculpt();S.hair()
    if hasattr(S,'wardrobe'):S.wardrobe()
    return [S.face,S.body]

def tangent_space(uv,faces,normal,a,b,c):
    # Preserve chirality across mirrored lid and garment islands.
    u,v,w=uv[faces].transpose(1,0,2)
    d,e=v-u,w-u
    det=d[:,0]*e[:,1]-e[:,0]*d[:,1]
    inv=np.divide(1,det,out=np.zeros_like(det),where=np.abs(det)>1e-12)
    U=((b-a)*e[:,1:2]-(c-a)*d[:,1:2])*inv[:,None]
    V=((c-a)*d[:,:1]-(b-a)*e[:,:1])*inv[:,None]
    tangent=np.zeros_like(normal)
    bitangent=np.zeros_like(normal)
    for i in range(3):
        np.add.at(tangent,faces[:,i],U)
        np.add.at(bitangent,faces[:,i],V)
    tangent-=normal*(normal*tangent).sum(axis=1)[:,None]
    missing=np.linalg.norm(tangent,axis=1)<1e-8
    fallback=np.eye(3)[np.argmin(abs(normal[missing]),axis=1)]
    tangent[missing]=np.cross(normal[missing],fallback)
    tangent/=np.linalg.norm(tangent,axis=1)[:,None]
    handed=(np.cross(normal,tangent)*bitangent).sum(axis=1)
    return np.column_stack([tangent,np.where(handed<0,-1.,1.)])

def save(level,meshes,textures):
    data=bytearray()
    d={"asset":{"version":"2.0","generator":"Tuxedo Cafe • Maven studio"},
       "scene":0,"scenes":[{"nodes":[0,1,2]}],"nodes":[{"name":mesh.name,"mesh":i,"skin":0} for i,mesh in enumerate(meshes)],
       "meshes":[],"bufferViews":[],"accessors":[],"images":[],"textures":[]}
    def view(buf):
        data.extend(bytes((-len(data))%4))
        d['bufferViews'].append({"buffer":0,"byteOffset":len(data),"byteLength":len(buf)})
        data.extend(buf)
        return len(d['bufferViews'])-1
    def accessor(array,kind,dtype='f',bounds=False,sparse=False):
        a=np.array(array,dtype=dtype)
        acc={"componentType":{'f':5126,'H':5123,'B':5121}[dtype],"count":len(a),"type":kind}
        if bounds:
            acc.update(min=a.min(axis=0).tolist(),max=a.max(axis=0).tolist())
        if sparse:
            ids=np.flatnonzero(np.any(a,axis=1)).astype('H')
            if len(ids):
                acc["sparse"]={"count":len(ids),"indices":{"componentType":5123,"bufferView":view(ids.tobytes())},
                               "values":{"bufferView":view(a[ids].tobytes())}}
        else:
            acc["bufferView"]=view(a.tobytes())
            if kind!="MAT4":
                d['bufferViews'][acc["bufferView"]]['target']=34963 if kind=='SCALAR' else 34962
        d['accessors'].append(acc)
        return len(d['accessors'])-1
    B=S.bones()
    ids={name:i for i,name in enumerate(B)}
    ibm=[]
    for name,(parent,p) in B.items():
        local=(np.array(p)-np.array(B[parent][1] if parent else (0,0,0)))/1000
        node={"name":name,"translation":local.tolist()}
        if parent:d['nodes'][2+ids[parent]].setdefault('children',[]).append(len(d['nodes']))
        d['nodes'].append(node)
        mat=np.identity(4)
        mat[3,:3]=-np.array(p)/1000
        ibm.append(mat)
    d['skins']=[{"skeleton":2,"joints":list(range(2,2+len(B))),"inverseBindMatrices":accessor(ibm,"MAT4")}]
    tris=0
    for mesh in meshes:
        pos=np.array(mesh.p)/1000
        quads=np.array(mesh.faces)
        faces=quads[:,[0,1,2,2,3,0]].reshape(-1,3)
        tris+=len(faces)
        normal=np.zeros_like(pos)
        a,b,c=pos[faces].transpose(1,0,2)
        n=np.cross(b-a,c-a)
        for i in range(3):np.add.at(normal,faces[:,i],n)
        # Share normals across the UV seam without detaching the painted islands.
        _,group=np.unique(np.round(pos,7),axis=0,return_inverse=True)
        group=group.ravel()
        combined=np.zeros_like(pos)
        np.add.at(combined,group,normal)
        normal=combined[group]
        normal[np.linalg.norm(normal,axis=1)<1e-13]=(0,0,1)
        normal=normal/np.linalg.norm(normal,axis=1)[:,None]
        for key,val in mesh.custom.items():normal[key]=val
        joints=np.zeros((len(pos),4),dtype='B');weights=np.zeros((len(pos),4))
        for i,row in enumerate(mesh.w):
            for j,(name,w) in enumerate(row.items()):
                joints[i,j]=ids[name] if w else 0;weights[i,j]=w
        uv=np.array(mesh.uv);uv[:,1]=1-uv[:,1]
        attrs={'POSITION':accessor(pos,'VEC3',bounds=True),'NORMAL':accessor(normal,'VEC3'),
               'TANGENT':accessor(tangent_space(uv,faces,normal,a,b,c),'VEC4'),
               'TEXCOORD_0':accessor(uv,'VEC2'),'JOINTS_0':accessor(joints,'VEC4','B'),
               'WEIGHTS_0':accessor(weights,'VEC4')}
        prim={"material":0,"attributes":attrs,"indices":accessor(faces.ravel(),'SCALAR','H')}
        row={"name":mesh.name,"primitives":[prim]}
        if mesh is S.face:
            row['extras']={'targetNames':S.MORPHS}
            row['weights']=[0]*len(S.MORPHS)
            prim['targets']=[{'POSITION':accessor(np.array([x.get(key,(0,0,0)) for x in mesh.d])/1000,
                            'VEC3',bounds=True,sparse=True)} for key in S.MORPHS]
        d['meshes'].append(row)
    for i,b in enumerate(textures):
        d['images'].append({"bufferView":view(b),"mimeType":"image/jpeg"})
        d['textures'].append({"source":i})
    d['materials']=[{'name':'Maven • painted linen','doubleSided':True,
                    'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicRoughnessTexture':{'index':2}},
                    'normalTexture':{'index':1,'scale':.64},'occlusionTexture':{'index':2,'strength':.82}}]
    data.extend(bytes((-len(data))%4))
    d['buffers']=[{"byteLength":len(data)}]
    header=json.dumps(d,separators=(',',':')).encode()
    header+=b' '*((-len(header))%4)
    out=S.OUT/f'maven_lod{level}.glb'
    out.write_bytes(struct.pack('<4sIII4s',b'glTF',2,len(data)+len(header)+28,len(header),b'JSON')+header+struct.pack('<I4s',len(data),b'BIN\0')+data)
    provenance(out)
    print(f'{out.name} {tris} triangles, {len(data)+len(header)+28} bytes',flush=True)
    return tris

if __name__=='__main__':
    S.OUT.mkdir(exist_ok=True,parents=True)
    for level in map(int,sys.argv[1:] or (0,1,2,3)):
        save(level,build(level),atlas([512,384,256,192][level]))
