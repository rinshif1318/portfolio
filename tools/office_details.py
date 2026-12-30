"""Browser-only detail for the office. The source .blend stays editable."""
import bpy
import math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def add_details(scene):
    complete_room(scene)
    for obj in list(scene.objects):
        if 'office_motion' in obj:
            ground_feet(obj)
            if obj['office_motion'][3] == 1:
                typing_pose(obj)
        elif obj.name.startswith(('Office Chair wheel','Office Desk frame','Desk leg')):
            obj.location.z -= .01
        elif obj.name.startswith('Office Soil'):
            x, y, _ = obj.location
            plant(x, y, 1.55 if x > 4 else 1.2)
        elif obj.name.startswith('Office Coffee cup'):
            x, y, _ = obj.location
            obj.hide_render = True
            bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=.043, depth=.10, location=(x,y,.848))
            mug = bpy.context.object
            mug.name = 'Ceramic mug'
            mug.data.materials.append(obj.data.materials[0])
            bevel = mug.modifiers.new('Rounded edge','BEVEL')
            bevel.width, bevel.segments = .004, 2
            bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=.036, depth=.001, location=(x,y,.898))
            bpy.context.object.data.materials.append(bpy.data.objects['Office Soil'].data.materials[0])
            bpy.ops.mesh.primitive_torus_add(major_radius=.026, minor_radius=.005, major_segments=16,
                minor_segments=6, location=(x+.043,y,.85), rotation=(math.pi/2,0,0))
            bpy.context.object.data.materials.append(obj.data.materials[0])


def typing_pose(obj):
    """Pronate the seated models' wrists over the keyboard, blending down the forearm."""
    x, y = obj['office_motion'][:2]
    for v in obj.data.vertices:
        p = v.co
        forward = y-p.y
        if forward <= .24 or not .68 < p.z < 1.01:
            continue
        weight = min(1., (forward-.24)/.18)
        weight *= weight*(3.-2.*weight)
        angle = weight*math.pi*.5
        side = 1 if p.x>x else -1
        lateral = (p.x-x)*side-.094
        vertical = p.z-.818
        p.x = x + side*(.094 + lateral*math.cos(angle)-vertical*math.sin(angle))
        z = .818 + lateral*math.sin(angle)+vertical*math.cos(angle)+.032*weight
        p.z = max(z,.842+.007*math.cos(30*forward)) if forward>.33 else z
    obj.data.update()


def ground_feet(obj):
    # Correct the imported ankle pitch before baking contact shadows. Blend the
    # correction into the lower calf, keeping the original knee and hip poses.
    x, y, yaw, kind = obj['office_motion']
    for side in (-1, 1):
        shoe = []
        for vertex in obj.data.vertices:
            p = vertex.co
            lateral = -(p.x-x)*math.sin(yaw)+(p.y-y)*math.cos(yaw)
            if p.z>.32 or lateral*side<=0:
                continue
            blend = min(1., max(0., (.32-p.z)/.14))
            if kind==1:
                forward = (p.x-x)*math.cos(yaw)+(p.y-y)*math.sin(yaw)-.32
                a = .43*blend
                delta = forward*(math.cos(a)-1)+(p.z-.1)*math.sin(a)
                p.x += delta*math.cos(yaw)
                p.y += delta*math.sin(yaw)
                p.z = .1+(p.z-.1)*math.cos(a)-forward*math.sin(a)
            shoe.append((p,blend))
        offset = -.01-min(p.z for p,_ in shoe)
        for p,blend in shoe:
            p.z += offset*blend
    obj.data.update()


def complete_room(scene):
    """Close the reverse angles of the orbit without moving any workstations."""
    batches = {}
    def box(name, center, size, rgb):
        points, faces, _ = batches.setdefault(name, ([], [], rgb))
        base = len(points)
        for corner in range(8):
            points.append(tuple(c + d*(.5 if corner & (1 << axis) else -.5)
                                for axis,(c,d) in enumerate(zip(center,size))))
        for face in [(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)]:
            faces.append(tuple(base+i for i in face))

    plaster = (.84,.83,.79)
    trim = (.20,.22,.23)
    wood = (.65,.47,.33)
    box('Ceiling',(0,0,4.18),(14,12,.1),plaster)
    box('Plaster',(0,-5.56,2.1),(14,.12,4.2),plaster)
    box('Plaster',(5.62,0,2.1),(.12,11.2,4.2),plaster)
    box('Plaster',(-5.6,-4.08,2.1),(.12,3.06,4.2),plaster)
    for x in (-5.52,5.54):
        box('Trim',(x,0,.072),(.05,11,.15),trim)
    box('Trim',(0,-5.46,.072),(11,.06,.15),trim)
    for i in range(12):
        box('Oak panel',(-5.06+.92*i,-5.46,1.83),(.911,.072,3.66),wood)
    for x in (-3.6,0,3.6):
        for y in (-3.8,-.6,2.6):
            for dx in (-.93,.93):
                box('Trim',(x+dx,y,3.88),(.012,.012,.50),trim)
            box('Trim',(x,y,3.62),(2.38,.16,.075),trim)
            box('Diffuser',(x,y,3.579),(2.34,.131,.01),(1.,.97,.91))
    # Recessed ceiling joints and a framed acoustic wall on the return.
    for i in range(10):
        box('Trim',(0,-5.4+1.2*i,4.126),(11.1,.012,.009),trim)
    for i in range(8):
        box('Felt',(5.51,-4.55+i*1.3,1.88),(.087,1.272,2.88),(.36,.42,.42))
    for name,(points, faces, rgb) in batches.items():
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(points,[],faces)
        mat = bpy.data.materials.new(name)
        mat.diffuse_color = (*[c**2.2 for c in rgb],1)
        mesh.materials.append(mat)
        scene.collection.objects.link(bpy.data.objects.new(name,mesh))


def plant(x, y, height):
    verts, faces = [], []
    for i in range(30):
        a = i*2.4 + x
        out = Vector((math.cos(a), math.sin(a), 0))
        side = Vector((-out.y, out.x, 0))
        h = height * (.58 + .39 * i/29 + .105*math.sin(1.7*i+x))
        reach = .51 - .32 * i/29 + .07*math.sin(2.7*i)
        for j in range(10):
            t = j/9
            center = Vector((x,y,.45 + h*(1.85*t - (1.13-.31*i/29)*t*t))) + out*(.04 + reach*t*t)
            center += side * (.11*math.sin(i)*t*t)
            width = .003 + .055 * max(0,math.sin(math.pi*max(0,t-.18)/.82))**.82
            for k in (-1,0,1):
                verts.append(center + side*(width*k) + out*(width*.31*abs(k)))
            if j:
                b = len(verts)-6
                faces.extend([(b,b+1,b+4,b+3),(b+1,b+2,b+5,b+4)])
    mesh = bpy.data.meshes.new('Leaves')
    mesh.from_pydata(verts,[],faces)
    obj = bpy.data.objects.new('Leaves',mesh)
    bpy.context.scene.collection.objects.link(obj)
    for i in range(3):
        mesh.materials.append(bpy.data.objects['Office Foliage'+('.00'+str(i) if i else '')].data.materials[0])
    for poly in mesh.polygons:
        poly.material_index = (poly.index//18)%3
        poly.use_smooth = True


def floor_light(vertices, triangles, size=768):
    # Bake ground visibility and directional occlusion for fixed objects only.
    tree = BVHTree.FromPolygons(vertices, triangles, all_triangles=True)
    sun = Vector((.48,1,.46)).normalized()
    up = Vector((0,0,1))
    def samples():
        for row in range(size):
            y = (row+.5)*12/size - 6
            for col in range(size):
                x = (col+.5)*12/size - 6
                origin = (x,y,.002)
                d = tree.ray_cast(origin, up, 2.5)[3]
                yield 0 if d is None else math.exp(-d*2.8)
                yield float(d is not None)
                yield float(tree.ray_cast(origin, sun, 12)[0] is not None)
    raw = np.fromiter(samples(), dtype=np.float32).reshape(size,size,3)

    def blur(a, radius):
        for _ in range(2):
            for axis in (0,1):
                sums = np.pad(a, ((radius+1,radius),(0,0)), mode='edge').cumsum(axis=0)
                a = ((sums[2*radius+1:] - sums[:-2*radius-1])/(2*radius+1)).T
        return a
    ao = .48*blur(raw[:,:,0],2) + .24*blur(raw[:,:,0],8) + .29*blur(raw[:,:,1],15)
    shade = blur(raw[:,:,2],3)
    return np.uint8(255*np.clip(1-np.stack((ao,shade),axis=2),0,1))
