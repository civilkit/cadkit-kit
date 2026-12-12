# Source: NVIDIA SimReady assets, rewritten as a Sand3D program (dataset Sandflow/sand3d-simready, id simready-climate_shopFan_floorAxial_a01).
# License: CC-BY-4.0 (source CC-BY-4.0). Attribution: NVIDIA SimReady assets: "climate_shopFan_floorAxial_a01" by NVIDIA, https://huggingface.co/datasets/nvidia/simready-assets/tree/653d91e182011f357cf1644013cc94ddf194d349/climate_shopFan_floorAxial_a01, CC BY 4.0; modified: rewritten as a sand3d program
import sand3d as s3d
import math


def drum_fan():
    base = s3d.at(support_frame(), z=26)
    a = s3d.at(wheel(), x=-174, y=-304)
    b = s3d.transform(s3d.copy(a), mirror="x")
    s3d.joint("joint_wheel_01_joint_00", a, s3d.local(base, x=-186, y=-304, z=80), kind="continuous", axis="+X")
    s3d.joint("joint_wheel_02_joint_00", b, s3d.local(base, x=186, y=-304, z=80), kind="continuous", axis="+X")
    c = s3d.at(drum(), x=-9.5, z=117)
    s3d.joint("joint_frame_02_joint_00", c, s3d.local(base, x=0, y=0, z=415), kind="continuous", axis="+Y")
    return s3d.assembly("drum_fan", base, a, b, c)


def support_frame(rail=130,spread=338,height=415,tube=20,axle=408,axle_y=-304,axle_z=79):
    obs=[]
    for y in [-spread,spread]:
        ob=s3d.wire("upright",path=[(-rail,y,27),(-60,y,height),(0,y,height+104),(60,y,height),(rail,y,27)],d=tube,fillet=tube*2)
        obs.append(ob)
        arch=s3d.extrude("pivot_plate",s3d.poly(pts=[(-60,height),(60,height),(45,height+60),(0,height+88),(-45,height+60)]),h=6)
        obs.append(s3d.at(arch,y=y+3,rx=90))
    for x in [-rail,rail]:
        obs.append(s3d.wire("foot_rail",path=[(x,-spread,65),(x,-spread,27),(x,spread,27),(x,spread,65)],d=tube,fillet=tube))
    obs.append(s3d.at(s3d.cylinder("axle",d=24,h=axle),x=-axle/2,y=axle_y,z=axle_z,ry=90))
    plate=s3d.at(s3d.box("base_plate",w=rail*2,d=220,h=3),z=25)
    s3d.pocket(plate,s3d.slot(l=170,d=28),on=s3d.grid(nx=1,ny=3,py=55,on=plate.face("top")))
    obs.append(plate)
    for x in [-rail,rail]:
        obs.append(s3d.at(s3d.extrude("foot_pad",s3d.rect(w=45,d=65,r=12),h=30),x=x,y=220,z=10))
    for y in [-spread,spread]:
        obs.append(s3d.at(s3d.cylinder("pivot_cap",d=46,h=20),y=y+10,z=height,rx=90))
    for ob in obs: s3d.material(ob,"painted_metal",color="#30383b")
    return s3d.group("support_frame",obs)


def wheel(w=58,d=210,rim=142,hub=48,spoke=13,recess=11,web=12):
    tyre=s3d.tube("tyre",d=d,d_in=rim,h=w)
    s3d.fillet(tyre,r=10)
    disc=s3d.at(s3d.tube("wheel_rim",d=rim+4,d_in=112,h=web),z=recess)
    cap=s3d.at(s3d.cylinder("hub",d=hub,h=web+8),z=recess-4)
    arm=s3d.at(s3d.box("spoke",w=spoke,d=rim/2,h=web),y=rim/4,z=recess)
    arms=s3d.at(arm,on=s3d.ring(n=5,r=0))
    s3d.material(tyre,"rubber",color="#202225")
    for ob in [disc,cap]+arms: s3d.material(ob,"painted_metal",color="#596166")
    parts=s3d.group("wheel",tyre,disc,cap,arms)
    return s3d.group("wheel_group",s3d.at(parts,x=-w/2,z=d/2,ry=90))


def drum(radius=320,depth=234,wall=3.5,axis_x=9.5,axis_z=324,wire=1.6,dish=60,motor_w=145,motor_h=220,shoulder=170,run=105):
    shell=s3d.at(s3d.tube("drum_shell",d=radius*2,d_in=(radius-wall)*2,h=depth),x=axis_x-depth/2,z=axis_z,ry=90)
    obs=[shell]
    for side in [-1,1]:
        x=axis_x+side*depth/2
        obs.append(s3d.at(s3d.torus("guard_rim",d=radius*2,d_wire=wall),x=x,z=axis_z,ry=90))
        if side<0:
            spoke=s3d.wire("guard_spoke",path=s3d.spline(pts=[(45,0,dish),(shoulder,0,dish),(shoulder+run,0,0),(radius,0,0)],tangents=((1,0,0),(1,0,0))),d=wire)
            spokes=s3d.at(spoke,on=s3d.ring(n=32,r=0))
        else:
            spoke=s3d.wire("front_spoke",path=[(0,0,0),(radius,0,0)],d=wire)
            spokes=s3d.at(spoke,on=s3d.ring(n=6,r=0))
            obs.append(s3d.at(s3d.cylinder("guard_badge",d=140,h=wall),x=x,z=axis_z,ry=90))
        for i in range(8,28 if side<0 else 16):
            r=radius*i/28
            inset=dish*(1-max(0,min(1,(r-shoulder)/run))) if side<0 else 0
            obs.append(s3d.at(s3d.torus("guard_ring",d=r*2,d_wire=wire),x=x+inset,z=axis_z,ry=90))
        obs.append(s3d.at(s3d.group("radial_guard",spokes),x=x,z=axis_z,ry=90))
        obs.append(s3d.at(s3d.cylinder("pivot_boss",d=65,h=21),x=axis_x,y=side*radius+(side+1)*21/2,z=axis_z,rx=90))
    motor=s3d.extrude("rear_motor",s3d.rect(w=motor_h,d=motor_w,r=32),h=65)
    obs.append(s3d.at(motor,x=-128.5,z=axis_z+45,ry=90))
    obs.append(s3d.at(s3d.cylinder("motor_flange",d=motor_w+21,h=dish/2),x=-95,z=axis_z,ry=90))
    obs.append(s3d.at(s3d.extrude("handle_mount",s3d.rect(w=motor_h/2,d=40,r=8),h=40),x=11.5,y=-254,z=516))
    for ob in obs: s3d.material(ob,"painted_metal",color="#535e62")
    handle=s3d.at(carry_handle(),x=11.5,y=-253.5,z=532)
    switch=s3d.at(control_switch(),x=-124,z=407)
    blades=s3d.at(rotor(),x=1.5,y=3,z=52)
    result=s3d.group("drum",obs,handle,switch,blades)
    s3d.joint("joint_handle_01_joint_00",handle,s3d.local(result,x=11.5,y=-254,z=545),axis="+X",range=(-45,145))
    s3d.joint("joint_switch_01_joint_00",switch,s3d.local(result,x=-116.5,y=0,z=434),axis="+X",range=(-90,90))
    s3d.joint("joint_blades_01_joint_00",blades,s3d.local(result,x=21.5,y=0,z=326),kind="continuous",axis="+X")
    return result


def carry_handle(w=182,d=23,h=117):
    loop=s3d.wire("handle",path=[(-w/2+d/2,0,d/2),(-w/2+d/2,0,h-d/2),(w/2-d/2,0,h-d/2),(w/2-d/2,0,d/2)],d=d,fillet=d/2)
    s3d.material(loop,"plastic",color="#252c2f")
    return s3d.group("carry_handle",loop)


def control_switch(w=15,d=54):
    knob=s3d.at(s3d.cylinder("switch",d=d,h=w),x=-w/2,z=d/2,ry=90)
    s3d.material(knob,"plastic",color="#17191b")
    return s3d.group("control_switch",knob)


def rotor(radius=290,hub=90,t=4,pitch=25,phase=18):
    blade=s3d.extrude("blade",s3d.poly(pts=[(-28,35),(-65,125),(-55,205),(-55,radius),(25,radius),(100,radius-12),(85,190),(75,95),(28,35)],fillet=12),h=t)
    blade=s3d.at(blade,ry=pitch)
    blades=s3d.at(blade,on=s3d.ring(n=5,r=0,start=phase))
    centre=s3d.at(s3d.cylinder("rotor_hub",d=hub,h=38),z=-19)
    s3d.material(centre,"aluminium",color="#949c9e")
    for ob in blades: s3d.material(ob,"aluminium",color="#a3aaac")
    rotor=s3d.group("rotor",centre,blades)
    return s3d.group("rotor_group",s3d.at(rotor,x=25,z=274,ry=90))
