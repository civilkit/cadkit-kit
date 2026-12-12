# Source: NVIDIA SimReady assets, rewritten as a Sand3D program (dataset Sandflow/sand3d-simready, id simready-equipment_rolling_tool_cabinet_heavyDuty_b01).
# License: CC-BY-4.0 (source CC-BY-4.0). Attribution: NVIDIA SimReady assets: "equipment_rolling_tool_cabinet_heavyDuty_b01" by NVIDIA, https://huggingface.co/datasets/nvidia/simready-assets/tree/653d91e182011f357cf1644013cc94ddf194d349/equipment_rolling_tool_cabinet_heavyDuty_b01, CC BY 4.0; modified: rewritten as a sand3d program
import sand3d as s3d


def tool_cabinet():
    root = s3d.at(body_01(), x=-9.5, y=-38.5, z=153)
    a = s3d.at(drawer_01(), x=-9, y=-14.5, z=826)
    b = s3d.at(drawer_05(), x=-560.5, y=-21, z=222)
    c = s3d.at(drawer_03(), x=250, y=-21.5, z=540)
    d = s3d.at(drawer_06(), x=249.5, y=-19.5, z=381)
    e = s3d.at(wheel_holder_02(), x=-736.5, y=-273, z=50)
    f = s3d.at(drawer_07(), x=249.5, y=-21.5, z=223)
    g = s3d.at(drawer_02(), x=250, y=-21.5, z=664)
    h = s3d.at(wheel_holder_01(), x=-736.5, y=252, z=50)
    i = s3d.at(drawer_04(), x=-560.5, y=-19, z=593)
    j = s3d.at(wheel_holder_03(), x=718, y=252, z=50)
    k = s3d.at(wheel_holder_04(), x=718, y=-273, z=50)
    s3d.joint('joint_drawer_01_joint_00', a, on=s3d.local(root,x=0.5,y=365.5,z=717),kind='prismatic',axis='+Y',range=(0,552.3))
    s3d.joint('joint_drawer_05_joint_00', b, on=s3d.local(root,x=-552.5,y=357.5,z=294),kind='prismatic',axis='+Y',range=(0,559.2))
    s3d.joint('joint_drawer_03_joint_00', c, on=s3d.local(root,x=259.5,y=357.5,z=400),kind='prismatic',axis='+Y',range=(0,559.2))
    s3d.joint('joint_drawer_06_joint_00', d, on=s3d.local(root,x=259.5,y=360.5,z=258),kind='prismatic',axis='+Y',range=(-1.7,557.5))
    s3d.joint('joint_wheelHolder_02_joint_00', e, on=s3d.local(root,x=-726.5,y=-259.5,z=13),kind='continuous',axis='+Z')
    s3d.joint('joint_drawer_07_joint_00', f, on=s3d.local(root,x=259.5,y=357.5,z=100),kind='prismatic',axis='+Y',range=(0,559.2))
    s3d.joint('joint_drawer_02_joint_00', g, on=s3d.local(root,x=259.5,y=358.5,z=524),kind='prismatic',axis='+Y',range=(0,559.2))
    s3d.joint('joint_wheelHolder_01_joint_00', h, on=s3d.local(root,x=-726.5,y=265.5,z=13),kind='continuous',axis='+Z')
    s3d.joint('joint_drawer_04_joint_00', i, on=s3d.local(root,x=-552.5,y=360.5,z=489),kind='prismatic',axis='+Y',range=(-1.7,557.5))
    s3d.joint('joint_wheelHolder_03_joint_00', j, on=s3d.local(root,x=727.5,y=265.5,z=13),kind='continuous',axis='+Z')
    s3d.joint('joint_wheelHolder_04_joint_00', k, on=s3d.local(root,x=727.5,y=-259.5,z=13),kind='continuous',axis='+Z')
    return s3d.assembly('tool_cabinet',root,a,b,c,d,e,f,g,h,i,j,k)


def body_01(w=1659,d=729,h=946,t=22,top_w=1671,top_d=749,top_t=54,base=19,border=27,divider_x=-292,divider_h=640,handle_x=919,handle_z=834,handle_d=36,handle_l=547,shelf_z=650,header_h=38,slide_d=590,slide_h=27,floor_h=40,mount_w=149,mount_h=62):
    case=s3d.at(s3d.box('case',w=w,d=d,h=h-top_t-base+t),z=base)
    case=s3d.shell(case,t=t,open='+Y +Z')
    top=s3d.at(s3d.box('worktop',w=top_w,d=top_d,h=top_t),z=h-top_t)
    bottom=s3d.at(s3d.box('plinth',w=w,d=d,h=floor_h),z=base)
    jamb=s3d.at(s3d.box('jamb',w=border,d=t,h=h-top_t-base),x=(w-border)/2,y=(d-t)/2,z=base)
    twin=s3d.transform(s3d.copy(jamb),mirror='x')
    divider=s3d.at(s3d.box('divider',w=border,d=d,h=divider_h),x=divider_x,z=base)
    shelf=s3d.at(s3d.box('shelf',w=w,d=d,h=t),z=shelf_z)
    rail=s3d.at(s3d.box('crossrail',w=w,d=t,h=border),y=(d-t)/2,z=shelf_z-border)
    header=s3d.at(s3d.box('header',w=w,d=t,h=header_h),y=(d-t)/2,z=h-top_t-header_h)
    slides=[]
    for x in (-w/2+border,divider_x-border):
        for z in (294,490):
            slides.append(s3d.at(s3d.box('slide',w=border,d=slide_d,h=slide_h),x=x,z=z))
    for x in (divider_x+border,w/2-border):
        for z in (100,258,400,524):
            slides.append(s3d.at(s3d.box('slide',w=border,d=slide_d,h=slide_h),x=x,z=z))
    mounts=s3d.at(s3d.box('mount',w=mount_w,d=mount_w,h=mount_h),on=s3d.grid(nx=2,ny=2,px=1454,py=525),y=-35.5)
    handle=s3d.at(s3d.cylinder('handle',d=handle_d,h=handle_l),x=handle_x,y=handle_l/2,z=handle_z,rx=90)
    support=s3d.at(s3d.box('handle_mount',w=handle_x-w/2+handle_d/2,d=handle_d,h=handle_d),x=(handle_x+w/2)/2,y=handle_l/2-handle_d/2,z=handle_z-handle_d/2)
    support2=s3d.transform(s3d.copy(support),mirror='y')
    handle=s3d.join(handle,support,support2)
    handle2=s3d.transform(s3d.copy(handle),mirror='x')
    case=s3d.join(case,bottom,jamb,twin,divider,shelf,rail,header,top,mounts)
    result=s3d.group('body_01',case,slides,handle,handle2)
    s3d.material(result,kind='painted_metal',color='#303940')
    return result


def drawer_01(w=1584,d=687,h=184,t=3):
    return s3d.group('drawer_01',drawer_tray(w=w,d=d,h=h,t=t))


def drawer_tray(w,d,h,t):
    tray=s3d.box('tray',w=w,d=d-24,h=h-24)
    tray=s3d.shell(tray,t=t,open='top')
    front=s3d.at(s3d.box('front',w=w,d=18,h=h),y=(d-18)/2)
    lip=s3d.at(s3d.box('pull',w=w,d=30,h=9),y=(d-30)/2,z=h-18)
    tray=s3d.join(tray,front,lip)
    s3d.material(tray,kind='painted_metal',color='#a52226')
    return tray


def drawer_05(w=479,d=688,h=370,t=3):
    return s3d.group('drawer_05',drawer_tray(w=w,d=d,h=h,t=t))


def drawer_03(w=1064,d=687,h=123,t=3):
    return s3d.group('drawer_03',drawer_tray(w=w,d=d,h=h,t=t))


def drawer_06(w=1065,d=687,h=158,t=3):
    return s3d.group('drawer_06',drawer_tray(w=w,d=d,h=h,t=t))


def wheel_holder_02(w=103,d=234,h=165):
    solid=caster_bracket(w=w,d=d,h=h)
    wheel=s3d.at(wheel_02(),y=23.5,z=-50)
    result=s3d.group('wheel_holder_02',solid,wheel)
    s3d.joint('joint_wheel_02_joint_00',wheel,on=s3d.local(result,x=0.5,y=23,z=20),kind='continuous',axis='-X')
    return result


def caster_bracket(w,d,h,t=6,swivel_d=56,swivel_h=60,axle_y=23,fork_w=68):
    stem=s3d.at(s3d.box('swivel',w=swivel_d,d=swivel_d,h=swivel_h),y=-25,z=h-swivel_h)
    plate=s3d.at(s3d.box('mount_plate',w=74,d=74,h=t),y=-25,z=h-swivel_h-t)
    cheek=s3d.extrude('fork',s3d.poly([(-48,15),(23,0),(43,20),(43,96),(-43,100)]),h=t)
    cheek=s3d.at(cheek,x=-fork_w/2,y=0,z=0,rx=90,rz=90)
    twin=s3d.transform(s3d.copy(cheek),mirror='x')
    brake=s3d.at(s3d.box('brake',w=w-t*2,d=100,h=t),y=67,z=30,rx=35)
    pedal=s3d.at(s3d.box('pedal',w=w-t*2,d=65,h=t),y=-80,z=65,rx=-60)
    bridge=s3d.at(s3d.box('bridge',w=fork_w,d=65,h=t),y=23,z=20)
    result=s3d.join(stem,plate,cheek,twin,brake,pedal,bridge)
    s3d.material(result,kind='steel',color='#8e979e')
    return result


def wheel_02(w=43,d=141):
    return s3d.group('wheel_02',caster_wheel(w=w,d=d))


def caster_wheel(w,d):
    tire=s3d.at(s3d.cylinder('tire',d=d,h=w),x=-w/2,z=d/2,ry=90)
    s3d.material(tire,kind='rubber',color='#242629')
    return tire


def drawer_07(w=1065,d=687,h=156,t=3):
    return s3d.group('drawer_07',drawer_tray(w=w,d=d,h=h,t=t))


def drawer_02(w=1064,d=687,h=123,t=3):
    return s3d.group('drawer_02',drawer_tray(w=w,d=d,h=h,t=t))


def wheel_holder_01(w=103,d=234,h=165):
    solid=caster_bracket(w=w,d=d,h=h)
    wheel=s3d.at(wheel_01(),y=22.5,z=-50)
    result=s3d.group('wheel_holder_01',solid,wheel)
    s3d.joint('joint_wheel_01_joint_00',wheel,on=s3d.local(result,x=0.5,y=23,z=20),kind='continuous',axis='-X')
    return result


def wheel_01(w=43,d=141):
    return s3d.group('wheel_01',caster_wheel(w=w,d=d))


def drawer_04(w=479,d=688,h=194,t=3):
    return s3d.group('drawer_04',drawer_tray(w=w,d=d,h=h,t=t))


def wheel_holder_03(w=104,d=234,h=165):
    solid=caster_bracket(w=w,d=d,h=h)
    wheel=s3d.at(wheel_03(),x=-0.5,y=22.5,z=-50)
    result=s3d.group('wheel_holder_03',solid,wheel)
    s3d.joint('joint_wheel_03_joint_00',wheel,on=s3d.local(result,x=0,y=23,z=20),kind='continuous',axis='-X')
    return result


def wheel_03(w=43,d=141):
    return s3d.group('wheel_03',caster_wheel(w=w,d=d))


def wheel_holder_04(w=104,d=234,h=165):
    solid=caster_bracket(w=w,d=d,h=h)
    wheel=s3d.at(wheel_04(),x=-0.5,y=23.5,z=-50)
    result=s3d.group('wheel_holder_04',solid,wheel)
    s3d.joint('joint_wheel_04_joint_00',wheel,on=s3d.local(result,x=0,y=23,z=20),kind='continuous',axis='-X')
    return result


def wheel_04(w=43,d=141):
    return s3d.group('wheel_04',caster_wheel(w=w,d=d))
