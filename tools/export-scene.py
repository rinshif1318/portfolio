import bpy, json, base64, gzip, tempfile, sys
import numpy as np
from pathlib import Path
from mathutils import Matrix
s=bpy.context.scene;s.frame_set(1)
sys.path.insert(0,str(Path(__file__).resolve().parent))
from office_details import add_details, floor_light
add_details(s)
rig=next(o for o in s.objects if o.type=='ARMATURE')
body=next(o for o in s.objects if o.type=='MESH' and any(m.type=='ARMATURE' for m in o.modifiers))
hinge=bpy.data.objects['Hinge'];cam=s.camera
base_rig=rig.matrix_world.copy()
keys=sorted([o for o in s.objects if o.name=="Key" or o.name.startswith("Key.")],key=lambda o:o.name);key_rest=[o.matrix_world.inverted() for o in keys]
base_lid=hinge.matrix_world.copy()
carry=bpy.data.objects["Carried laptop"];carry_rest=carry.matrix_world.inverted()
names=[g.name for g in body.vertex_groups if g.name in rig.pose.bones]
# Joint 0 is static geometry, followed by the hinge, rig, keys and laptop base.
rig_start = 2
key_start = rig_start + len(names)
carry_joint = key_start + len(keys)
rig_indices = {name: rig_start + i for i, name in enumerate(names)}
def member(o,ancestor):
 while o.parent:
  o=o.parent
  if o==ancestor:return True
 return False
# Reserve the first two maps for the developer, then assign a layer per coworker material.
materials=list(body.data.materials)
assert len(materials)==2
motion=[];uvs=[];p=[];n=[];colors=[];joints=[];weights=[];indices=[]
occluders=[]
surfaces={'Office Floor':-2,'Office Window daylight':-3,'Office Back wall':-4,
          'Office Timber slat':-5,'Office Worktop':-6,'Standing desk':-7,
          'Leaves':-8,'Office Chair back':-9,'Office Chair seat':-9,
          'Laptop':-10,'Lid':-10,'Office Laptop lid':-10,'Office Acoustic panel':-11,
          'Display':-12,'Key':-13,'Office Window frame':-14,'Office Window mullion':-14,
          'Trim':-14,'Office Desk frame':-14,'Desk leg':-14,'Diffuser':-15,
          'Oak panel':-16,'Felt':-11,'Ceiling':-17,'Office Laptop screen':-18}
for o in list(s.objects):
 if o.type not in ('MESH','CURVE') or o.hide_render:continue
 if o.name.startswith(('Office Distant skyline','Office Foliage','Office Floor seam','Code')):continue
 surface=surfaces.get(o.name.split('.')[0],-1)
 first_index=len(indices)
 is_body=o==body
 textured=is_body or "office_motion" in o
 if textured:
  eyes={g.index for g in o.vertex_groups if g.name.endswith(('LEye','REye'))}
  hands={g.index for g in o.vertex_groups if 'Finger' in g.name or ' Hand' in g.name}
 offset=0
 if textured and not is_body:
  blink_weights={g.index:(.003 if 'Bottom' in g.name else -.009) for g in o.vertex_groups if 'Blink' in g.name}
  expression={g.index:(-1 if any(word in g.name for word in ('Jaw','BottomLip','MouthBottom','Tongue'))
              else .56 if 'Eyebrow' in g.name else .28 if 'MouthCorner' in g.name else 0)
              for g in o.vertex_groups}
  fingers={g.index:1+int(g.name.split('Finger')[1][0]) for g in o.vertex_groups if 'Finger' in g.name}
  offset=len(materials)
  materials.extend(o.data.materials)
  motion.extend(list(o["office_motion"]) for _ in o.data.materials)
 if is_body:
  for m in o.modifiers:
   if m.type=='ARMATURE':m.show_viewport=False
 dg=bpy.context.evaluated_depsgraph_get();obj=o.evaluated_get(dg)
 mesh=obj.to_mesh();mesh.calc_loop_triangles();world=obj.matrix_world;normal=world.to_3x3().inverted().transposed()
 group=key_start+keys.index(o) if o in keys else 1 if member(o,hinge) else carry_joint if member(o,carry) else 0
 cache={}
 for tri in mesh.loop_triangles:
  poly=mesh.polygons[tri.polygon_index];mat=mesh.materials[poly.material_index]
  rgb=mat.diffuse_color[:3] if mat else (.5,.5,.5)
  for idx,loop in zip(tri.vertices,tri.loops):
   uv=tuple(mesh.uv_layers.active.data[loop].uv) if textured else (-1.,-1.)
   k=(idx,uv,poly.material_index,-1 if poly.use_smooth else poly.index)
   if k not in cache:
    uvs.append((*uv,poly.material_index+offset if textured else surface))
    v=mesh.vertices[idx];cache[k]=len(p);p.append(tuple(world@v.co));n.append(tuple((normal@(v.normal if poly.use_smooth else poly.normal)).normalized()))
    colors.append(tuple(round(max(0,min(1,c))**(1/2.2)*255) for c in rgb))
    if textured:
     # Textured meshes have no diffuse vertex tint. Reuse its channels for
     # cornea, skin and hair masks instead of adding another texture lookup.
     eye=min(1.,sum(g.weight for g in v.groups if g.group in eyes))
     skin_mask=1. if '_head' in mat.name else min(1.,sum(g.weight for g in v.groups if g.group in hands))
     hair=1. if '_opacity' in mat.name and 'glasses' not in mat.name else 0.
     colors[-1]=tuple(round(c*255) for c in (eye,skin_mask,hair))
    skin=[(group,1.)]
    if is_body:
     skin=sorted([(rig_indices[o.vertex_groups[g.group].name],g.weight) for g in v.groups if g.weight>.00001 and o.vertex_groups[g.group].name in rig_indices],key=lambda x:-x[1])[:4] or skin
    total=sum(w for j,w in skin);skin=skin+[(0,0)]*(4-len(skin))
    joints.append([j for j,w in skin]);weights.append([w/total for j,w in skin])
    if textured and not is_body:
     # Static pose leaves three spare joint bytes for lid, expression and finger weights.
     joints[-1][1]=128+round(12000*sum(blink_weights.get(g.group,0)*g.weight for g in v.groups))
     joints[-1][2]=128+round(120*sum(expression[g.group]*g.weight for g in v.groups))
     joints[-1][3]=round(45*sum(fingers.get(g.group,0)*g.weight for g in v.groups))
   indices.append(cache[k])
 obj.to_mesh_clear()
 if not is_body and group==0 and surface not in (-2,-3,-4,-15,-16,-17) and not o.name.startswith(('Office Window','Trim')):
  occluders.extend(zip(*[iter(indices[first_index:])]*3))
 if is_body:
  for m in o.modifiers:
   if m.type=='ARMATURE':m.show_viewport=True
poses=[];cameras=[]
for f in range(1,s.frame_end+1):
 s.frame_set(f)
 matrices=[Matrix.Identity(4),hinge.matrix_world@base_lid.inverted()]
 matrices += [rig.matrix_world@rig.pose.bones[name].matrix@rig.data.bones[name].matrix_local.inverted()@base_rig.inverted() for name in names]
 matrices.extend(o.matrix_world@inv for o,inv in zip(keys,key_rest))
 matrices.append(carry.matrix_world@carry_rest)
 poses.append([list(row) for m in matrices for row in list(m)[:3]])
 cameras.append([*cam.matrix_world.translation,*cam.matrix_world.to_quaternion(),cam.data.lens])
def encode(values,t):
 raw=np.asarray(values,dtype=t).tobytes()
 return base64.b64encode(gzip.compress(raw,compresslevel=6,mtime=0)).decode()
print("Export vertices",len(p))
ground=floor_light(p,occluders)
textures=[]
# Export from packed Blender images so the editable source is self-contained.
with tempfile.TemporaryDirectory() as folder:
 for i,mat in enumerate(materials):
  packed=next(node.image for node in mat.node_tree.nodes if node.type=='TEX_IMAGE' and node.image)
  original=Path(tempfile.gettempdir())/'portfolio-rig-source'/packed.name
  use_original=i<2 and '--original-maps' in sys.argv and original.is_file()
  image=bpy.data.images.load(str(original)) if use_original else packed.copy()
  size=1536 if use_original else 1024 if i<2 else 512
  image.scale(size,size)
  image.file_format='WEBP';image.filepath_raw=str(Path(folder)/(str(i)+'.webp'));image.save()
  textures.append(base64.b64encode(Path(image.filepath_raw).read_bytes()).decode())
  bpy.data.images.remove(image)
data=dict(
 textures=textures, lids=[idx for name,idx in rig_indices.items() if 'Blink' in name],
 uv=encode(uvs,'<f4'), position=encode(p,'<f4'), normal=encode(n,'<f4'),
 color=encode(colors,'u1'), joints=encode(joints,'u1'), weights=encode(weights,'<f4'),
 indices=encode(indices,'<u4'), officeMotion=motion, poses=encode(poses,'<f4'),
 camera=encode(cameras,'<f4'), jointCount=carry_joint+1, frameCount=s.frame_end,
 rigStart=rig_start, ground=encode(ground,'u1'), groundSize=ground.shape[0],
 skyline=base64.b64encode(Path('skyline.webp').read_bytes()).decode(),
 oak=base64.b64encode(Path('oak.jpg').read_bytes()).decode()
)
Path('developer-scene.js').write_text('const developerScene = '+json.dumps(data,indent=2)+';\n',encoding='utf-8')
