"""Build the editable office around the existing laptop introduction.

Run with Blender in background mode, opening developer-intro.blend first.
Rocketbox source FBX/textures are read from TEMP/portfolio-rig-source.
"""
import bpy, math, os
from pathlib import Path
from mathutils import Matrix, Vector, Quaternion

scene = bpy.context.scene
scene.frame_set(1)
source = Path(os.environ['TEMP']) / 'portfolio-rig-source'
for obj in list(scene.objects):
    if obj.name.startswith('Office ') or obj.name in {'Book', 'Notebook'}:
        bpy.data.objects.remove(obj, do_unlink=True)

def load_avatar(model, size):
    before = set(scene.objects)
    bpy.ops.import_scene.fbx(filepath=str(source / (model + '.fbx')), use_anim=False)
    imported = set(scene.objects) - before
    body, = [o for o in imported if o.type == 'MESH']
    # Keep each FBX's slot order, including separate hair and glasses materials.
    for i, slot in enumerate(body.data.materials):
        part = slot.name.split('.')[0]
        if part.endswith('_glasses'):
            part += '_opacity'
        mat = bpy.data.materials.new(model + ' ' + part)
        mat.use_nodes = True
        nodes = mat.node_tree.nodes
        shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
        tex = nodes.new('ShaderNodeTexImage')
        tex.location = (-480, 0)
        img = bpy.data.images.load(str(source / (part + '_color.tga')))
        assert img.size[0] > 0, part
        img.scale(size, size)
        img.pack()
        tex.image = img
        links = mat.node_tree.links
        links.new(tex.outputs['Color'], shader.inputs['Base Color'])
        if 'opacity' in part:
            links.new(tex.outputs['Alpha'], shader.inputs['Alpha'])
        shader.inputs['Roughness'].default_value = .78
        body.data.materials[i] = mat
    return imported, body

def dress_developer():
    # The business model uses the same rest pose and vertex groups as the walk rig.
    old = scene.objects['Developer']
    imported, developer = load_avatar('Business_Male_06', 1024)
    developer.parent = old.parent
    developer.matrix_parent_inverse = old.matrix_parent_inverse.copy()
    developer.matrix_basis = old.matrix_basis.copy()
    for mod in developer.modifiers:
        if mod.type == 'ARMATURE':
            mod.object = old.parent
    for obj in imported - {developer}:
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.objects.remove(old, do_unlink=True)
    developer.name = 'Developer'

dress_developer()

def material(hexcode):
    name = 'Office ' + hexcode
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    rgb = tuple(int(hexcode[i:i+2], 16) / 255 for i in (0, 2, 4))
    linear = tuple(((v + .055) / 1.055) ** 2.4 if v > .04045 else v / 12.92 for v in rgb)
    mat.diffuse_color = (*linear, 1)
    mat.use_nodes = True
    bs = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bs.inputs['Base Color'].default_value = (*linear, 1)
    bs.inputs['Roughness'].default_value = .72
    return mat

def box(name, p, size, color, bevel=.015):
    bpy.ops.mesh.primitive_cube_add(size=1, location=p)
    obj = bpy.context.object
    obj.name = 'Office ' + name
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material(color))
    if bevel:
        mod = obj.modifiers.new('Soft edges', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        obj.modifiers.new('Normals', 'WEIGHTED_NORMAL')
    return obj

def ellipsoid(name, p, scale, color):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, location=p)
    obj = bpy.context.object
    obj.name = 'Office ' + name
    obj.scale = scale
    obj.data.materials.append(material(color))
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj

for name in ('Studio floor', 'Studio backdrop'):
    obj = bpy.data.objects.get(name)
    if obj:
        obj.hide_render = True
        obj.hide_set(True)
box('Floor', (0, 0, -.04), (40, 40, .06), '9B9D99', 0)
box('Back wall', (0, 5.6, 2.1), (14, .16, 4.2), 'D4D7D0', 0)
box('Side wall', (-5.6, 1.5, 2.1), (.12, 8.2, 4.2), 'B6C4BC', 0)
box('Skirting', (0, 5.48, .08), (14, .04, .16), '535F5B', 0)
for x in [-6, -3, 0, 3, 6]:
    box('Window daylight', (x, 5.49, 2.35), (2.7, .025, 2.7), 'B6D7DE', 0)
    for dx in [-1.38, 0, 1.38]:
        box('Window mullion', (x+dx, 5.40, 2.35), (.045, .09, 2.8), '45595A', .004)
    for z in [1, 2.35, 3.73]:
        box('Window frame', (x, 5.4, z), (2.8, .09, .045), '45595A', .004)
    box('Window sill', (x, 5.32, .97), (2.9, .30, .06), 'E7E4D9')
    for k in range(5):
        h = .35 + ((k*3 + int(x)) % 5) * .12
        box('Distant skyline', (x-1.1+k*.52, 5.465, 1.06+h/2), (.35, .012, h), '93B4BF', 0)
for x in range(-8, 9, 2):
    box('Floor seam', (x, 2, -.007), (.008, 18, .002), '858F8A', 0)
for y in range(-6, 9, 2):
    box('Floor seam', (0, y, -.007), (20, .008, .002), '858F8A', 0)

def plant(x, y, height=1.2):
    box('Planter', (x, y, .22), (.36, .36, .44), 'DDD7C8', .05)
    box('Soil', (x, y, .445), (.29, .29, .012), '514A3A', 0)
    for k in range(7):
        a=k*2.4
        leaf=ellipsoid('Foliage', (x+.15*math.cos(a), y+.15*math.sin(a), .55+height*.38+k*.035), (.09,.07,height*.43), ['436855','668564','527A5E'][k%3])
        leaf.rotation_euler=(.25*math.cos(a), .33*math.sin(a), a)
plant(-4.5, 1.4)
plant(4.6, 2.0, 1.55)
plant(-.1, 4.8)
box('Acoustic panel', (-5.5, 3.4, 1.65), (.12, 3.9, 3.3), '566B64')
for y in [1.6+i*.2 for i in range(19)]:
    box('Timber slat', (-5.42, y, 1.65), (.08, .055, 3.3), 'B99773', .004)

def workstation(x, y, color):
    # The seated colleague faces the camera, toward negative Y.
    box('Worktop', (x, y-.50, .77), (1.45, .72, .055), 'CFB48D')
    for dx in [-.62,.62]:
        for dy in [-.78,-.23]:
            box('Desk frame', (x+dx,y+dy,.38), (.035,.035,.75), '3D4B4D', .004)
    box('Laptop base', (x,y-.50,.811), (.40,.29,.018), '78858C', .006)
    box('Laptop keyboard', (x,y-.47,.824), (.33,.15,.003), '273C48', .002)
    for row in range(3):
        for col in range(9):
            box('Laptop key', (x-.14+col*.035,y-.51+row*.04,.827), (.025,.025,.002), '87979F', 0)
    lid=box('Laptop lid', (x,y-.655,.955), (.40,.016,.28), '455561', .006)
    lid.rotation_euler.x=-.16
    display=box('Laptop screen', (x,y-.642,.955), (.366,.004,.245), '182D3D', .002)
    display.rotation_euler.x=-.16
    for k in range(4):
        box('Screen code', (x-.04+(k%2)*.02,y-.616,1.03-k*.04), (.17+(k%2)*.06,.003,.007), ['A4D9CD','DBB68A'][k%2], 0)
    box('Notebook', (x+.46,y-.48,.815), (.19,.26,.025), color, .005)
    ellipsoid('Coffee cup', (x-.48,y-.51,.86), (.045,.045,.055), 'E5E0D5')
    box('Chair seat', (x,y+.04,.47), (.44,.43,.07), color, .035)
    box('Chair back', (x,y+.28,.77), (.46,.06,.52), color, .04)
    box('Chair stem', (x,y,.25), (.055,.055,.44), '3F4C50')
    for a in range(5):
        theta=a*2*math.pi/5
        bar=box('Chair base', (x+.13*math.cos(theta),y+.13*math.sin(theta),.07), (.30,.035,.035), '3F4C50', .009)
        bar.rotation_euler.z=theta
        ellipsoid('Chair wheel',(x+.27*math.cos(theta),y+.27*math.sin(theta),.04),(.04,.04,.04),'303A3E')

def person(name, model, seated, position, yaw):
    female = 'Female' in model
    imported, body = load_avatar(model, 512)
    rig=next(o for o in imported if o.type=='ARMATURE')
    for obj in imported:
        obj.name='Office '+name+' '+obj.name
        obj.animation_data_clear()
    # Turn the original -Y facing avatar toward +X for posing.
    root=bpy.data.objects.new('Office '+name+' placement',None)
    scene.collection.objects.link(root)
    rig.parent=root
    root.rotation_euler.z=math.pi/2
    bpy.context.view_layer.update()
    bones=rig.pose.bones
    def update():bpy.context.view_layer.update()
    def head(n):return rig.matrix_world@bones['Bip01 '+n].head
    def rotate(n,q):
        b=bones['Bip01 '+n]
        p,r,s=(rig.matrix_world@b.matrix).decompose()
        b.matrix=rig.matrix_world.inverted()@Matrix.LocRotScale(p,q@r,s)
        update()
    def orient(n,c,target):rotate(n,(head(c)-head(n)).rotation_difference(Vector(target)-head(n)))
    def limb(side,chain,target,pole):
        a,b,c=[side+' '+n for n in chain]
        start=head(a);joint=head(b);end=head(c)
        l1=(joint-start).length;l2=(end-joint).length
        axis=(target-start).normalized();d=min((target-start).length,l1+l2-.0001)
        v=(l1*l1-l2*l2+d*d)/(2*d)
        normal=(pole-axis*pole.dot(axis)).normalized()
        mid=start+axis*v+normal*math.sqrt(max(0,l1*l1-v*v))
        orient(a,b,mid);orient(b,c,start+axis*d)
    if seated:
        root.location.z=-.40 if female else -.39
        update()
    for side,sign in [('L',1),('R',-1)]:
        if seated:
            limb(side,['Thigh','Calf','Foot'],Vector((.32,.105*sign,.11)),Vector((1,0,.15)))
            # Knees forward, feet flat on the floor.
            orient(side+' Foot',side+' Toe0',head(side+' Foot')+Vector((.16,0,-.015)))
            target=Vector((.40,.13*sign,.855))
        else:
            target=Vector((.20 if sign==1 else .32,.24*sign,1.11 if sign==1 else 1.20))
        limb(side,['UpperArm','Forearm','Hand'],target,Vector((-.4,.5*sign,-1)))
        orient(side+' Hand',side+' Finger2',head(side+' Hand')+Vector((.16,-.03*sign,-.04 if seated else .035)))
    rotate('Head',Quaternion((0,1,0),.13 if seated else -.015))
    # Bake the background pose; the main character keeps the full animation rig.
    dg=bpy.context.evaluated_depsgraph_get()
    mesh=bpy.data.meshes.new_from_object(body.evaluated_get(dg))
    world=body.matrix_world.copy()
    baked=bpy.data.objects.new('Office '+name,mesh)
    scene.collection.objects.link(baked)
    mesh.transform(world)
    transform=Matrix.Translation(Vector(position))@Matrix.Rotation(yaw,4,'Z')
    mesh.transform(transform)
    baked['office_motion']=[position[0],position[1],yaw,1 if seated else 2]
    for obj in imported|{root}:
        bpy.data.objects.remove(obj,do_unlink=True)

seated_models = ['Business_Male_04', 'Business_Female_01', 'Business_Male_02', 'Business_Female_02']
for i,x in enumerate([-3.65,-1.8,.4,3.1]):
    y=3.15 if i<2 else 4.0
    workstation(x,y,['536F74','99775E','667B69','6C7786'][i])
    person('Colleague '+str(i+1),seated_models[i],True,(x,y,0),-math.pi/2)
person('Conversation man','Business_Male_05',False,(.95,2.5,0),.20)
person('Conversation woman','Business_Female_03',False,(1.95,2.7,0),math.pi+.20)
box('Meeting shelf',(3.8,5.0,.65),(1.5,.4,1.3),'B69B79')
for i in range(8):
    box('Book',(3.3+i*.13,4.76,1.05),(.08,.17,.32),['567A75','D5C4A7','9D735D'][i%3])
scene.frame_set(1)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(Path.cwd()/'developer-intro.blend'))
print('OFFICE BUILT',sum(o.name.startswith('Office ') for o in scene.objects),'objects')
