import { expect, it } from 'vitest';
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { batchRoom } from '../../src/render/batch-room.ts';

it('batches shared baked receivers in world coordinates and preserves independent props',()=>{
  const room=new Group(), surface=new MeshStandardMaterial();
  for(const x of [-2,2]){
    const table=new Group();table.position.x=x;
    const geometry=new BoxGeometry();
    geometry.setAttribute('uv1',geometry.getAttribute('uv').clone());
    geometry.userData.bakedDaylight=true;
    table.add(new Mesh(geometry,surface));room.add(table);
  }
  const bowl=new Mesh(new BoxGeometry(),surface);room.add(bowl);
  batchRoom(room);
  const combined=room.getObjectByName('static-') as Mesh;
  expect(new Box3().setFromObject(combined).getSize(new Vector3()).toArray()).toEqual([5,1,1]);
  expect(combined.geometry.getAttribute('uv1').count).toBe(48);
  expect(combined.geometry.userData.bakedDaylight).toBe(true);
  expect(bowl.parent).toBe(room);
});
