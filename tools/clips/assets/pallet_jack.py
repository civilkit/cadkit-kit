# Source: NVIDIA SimReady assets, rewritten as a Sand3D program (dataset Sandflow/sand3d-simready, id simready-palletJack_lowProfile_a01).
# License: CC-BY-4.0 (source CC-BY-4.0). Attribution: NVIDIA SimReady assets: "palletJack_lowProfile_a01" by NVIDIA, https://huggingface.co/datasets/nvidia/simready-assets/tree/653d91e182011f357cf1644013cc94ddf194d349/palletJack_lowProfile_a01, CC BY 4.0; modified: rewritten as a sand3d program
import sand3d as s3d


def pallet_jack():
    root = s3d.at(main_body(), y=-690.5, z=16)
    tips = s3d.at(tip_rollers(), y=-1382, z=23)
    steer = s3d.at(steering_base(), x=-12, y=62.5, z=72)
    load = s3d.at(load_rollers(), y=-1170)
    tandem = s3d.at(tandem_rollers(), y=-1268)
    s3d.joint('joint_sm_frontwheel3_a01_joint_00', tips, s3d.local(root, 0, -691.5, 32), kind='continuous', axis='+X')
    s3d.joint('joint_sm_rotatingpart_a01_joint_00', steer, s3d.local(root, 0, 690.5, -16), axis='+Z', range=(-1.3, 1.3))
    s3d.joint('joint_sm_frontwheel1_a01_joint_00', load, s3d.local(root, 0, -479.5, 31), kind='continuous', axis='+X')
    s3d.joint('joint_sm_frontwheel2_a01_joint_00', tandem, s3d.local(root, 0, -577.5, 31), kind='continuous', axis='+X')
    return s3d.assembly('pallet_jack', root, tips, steer, load, tandem)


def main_body(fork_w=168,t=4,pitch=474,base_y=-690.5,base_z=16,housing_w=643,top_w=153,housing_h=381,rail_z=43,rail_h=51,rear=-107,tip=-1450,bend=-1319,front_y=-271,top_y=-183,side_d=170,cap_d=210,cap_h=48,cross_d=140,cross_y=-200,ram_z=232,bridge_w=280,bridge_d=130,bridge_z=197,axle_y=-195,axle_z=157,push_w=35,push_l=900,push_h=29,push_y=-650,bracket_w=112,bracket_y=-1073,box_n=100):
    outline=s3d.poly([(-fork_w/2,rear),(-fork_w/2,bend),s3d.spline([(-fork_w/2,bend),(-fork_w/3,tip+cap_h/2-t/2),(0,tip),(fork_w/3,tip+cap_h/2-t/2),(fork_w/2,bend)]),(fork_w/2,rear)])
    fork=s3d.shell(s3d.extrude('fork',outline,h=rail_h),t=t,open='bottom')
    fork=s3d.at(fork,x=pitch/2,y=-base_y,z=rail_z-base_z)
    other=s3d.transform(s3d.copy(fork),mirror='x')
    front=s3d.loft('sloping_front',s3d.station(z=rail_z+rail_h-base_z,w=housing_w,d=t,y=front_y-base_y,n=box_n),s3d.station(z=rail_z+rail_h+housing_h-base_z,w=top_w,d=t,y=top_y-base_y,n=box_n))
    side_top_d=rear+4*t-top_y
    side=s3d.loft('side',s3d.station(z=rail_z+rail_h-base_z,w=t,d=side_d,x=housing_w/2-t/2,y=front_y+side_d/2-t/2-base_y,n=box_n),s3d.station(z=rail_z+rail_h+housing_h-base_z,w=t,d=side_top_d,x=top_w/2-t/2,y=top_y+side_top_d/2-base_y,n=box_n))
    image=s3d.transform(s3d.copy(side),mirror='x')
    top=s3d.shell(s3d.box('top',w=top_w,d=cap_d,h=cap_h),t=t,open='bottom')
    top=s3d.at(top,y=top_y+cap_d/2-base_y,z=rail_z+rail_h+housing_h-base_z-cap_h)
    cross=s3d.at(s3d.box('crossmember',w=housing_w,d=cross_d,h=rail_h),y=cross_y-base_y,z=rail_z-base_z)
    ram=s3d.at(s3d.cylinder('ram',d=rail_z,h=side_d),y=-base_y,z=ram_z-base_z)
    bridge=s3d.at(s3d.box('bridge',w=bridge_w,d=bridge_d,h=cap_h/2-t/2),y=-base_y,z=bridge_z-base_z)
    rod=s3d.at(s3d.cylinder('cross_axle',d=rail_z,h=bridge_w*2),x=-bridge_w,y=axle_y-base_y,z=axle_z-base_z,ry=90)
    push=s3d.at(s3d.box('push_rod',w=push_w,d=push_l,h=push_h),x=pitch/2,y=push_y-base_y,z=cap_h-base_z)
    push_image=s3d.transform(s3d.copy(push),mirror='x')
    bracket=s3d.at(s3d.box('roller_carrier',w=bracket_w,d=push_w,h=rail_h),x=pitch/2,y=bracket_y-base_y,z=rail_z-base_z)
    bracket_image=s3d.transform(s3d.copy(bracket),mirror='x')
    tip_mount=s3d.at(s3d.box('tip_carrier',w=rail_z,d=cap_h,h=push_h),x=pitch/2,y=tip+rail_h-base_y,z=cap_h-base_z)
    tip_image=s3d.transform(s3d.copy(tip_mount),mirror='x')
    link=s3d.loft('lift_link',s3d.station(z=rail_z+rail_h-base_z,w=push_w,d=cap_h,x=pitch/2,y=axle_y-base_y,n=box_n),s3d.station(z=bridge_z-base_z,w=push_h,d=cap_h,x=bridge_w/2,y=-base_y,n=box_n))
    link_image=s3d.transform(s3d.copy(link),mirror='x')
    result=s3d.group('main_body',fork,other,front,side,image,top,cross,ram,bridge,rod,push,push_image,bracket,bracket_image,tip_mount,tip_image,link,link_image)
    s3d.material(result,'painted_metal',color='#dea51c')
    return result


def tip_rollers(d=50, width=38, pitch=474):
    wheel = s3d.at(s3d.cylinder('tip_roller',d=d,h=width),x=pitch/2-width/2,z=d/2,ry=90)
    twin = s3d.transform(s3d.copy(wheel),mirror='x')
    result=s3d.group('tip_rollers',wheel,twin)
    s3d.material(result,'plastic',color='#343434')
    return result


def steering_base(cx=12, cy=-62.5, shaft_d=64, shaft_h=150, pump_d=110, pump_h=104, pump_z=218, rear_y=68.5, rear_z=190, spring_h=80):
    lower=s3d.at(s3d.cylinder('lower_shaft',d=50,h=shaft_d),x=cx,y=cy)
    column=s3d.at(s3d.cylinder('hydraulic',d=shaft_d,h=shaft_h),x=cx,y=cy,z=52)
    block=s3d.at(s3d.cylinder('pump_barrel',d=pump_d,h=pump_h),x=cx,y=cy,z=pump_z)
    bearing=s3d.at(s3d.cylinder('bearing',d=100,h=35),x=cx,y=cy,z=151)
    rear=s3d.at(s3d.cylinder('rear_pump',d=100,h=70),x=cx,y=rear_y,z=rear_z)
    spring=s3d.at(s3d.wire('spring',path=s3d.helix(d=64,pitch=20,h=spring_h),d=12),x=cx,y=rear_y,z=rear_z+70)
    link=s3d.at(s3d.box('yoke',w=100,d=170,h=130),x=cx,y=0,z=pump_z)
    opening=s3d.at(s3d.box('yoke_opening',w=120,d=50,h=80),x=cx,y=0,z=pump_z-1)
    link=s3d.cut(link,opening)
    axle=s3d.at(s3d.cylinder('handle_pivot',d=45,h=126),x=cx-63,y=40.5,z=347,ry=90)
    solid=s3d.group('steering_metal',lower,column,block,bearing,rear,spring,link,axle)
    s3d.material(solid,'painted_metal',color='#dba41a')
    wheels=s3d.at(steering_wheels(),x=cx,y=cy,z=-71)
    handle=s3d.at(handle_frame(),x=cx,y=40.5,z=281)
    s3d.joint('joint_sm_backwheel_a01_joint_00',wheels,s3d.local(solid,12,-62.5,23),kind='continuous',axis='+X')
    s3d.joint('joint_sm_handlemain_a01_joint_00',handle,s3d.local(solid,12,40.5,347),axis='+X',range=(-30,0))
    return s3d.group('steering_base',solid,wheels,handle)


def steering_wheels(d=190,width=56,pitch=138,hub_d=80,recess_d=135,web=12):
    wheel=s3d.tube('wheel_rim',d=d,d_in=recess_d,h=width)
    hub=s3d.cylinder('wheel_hub',d=hub_d,h=width)
    center=s3d.at(s3d.cylinder('wheel_web',d=recess_d+2,h=web),z=(width-web)/2)
    wheel=s3d.join(wheel,hub,center)
    wheel=s3d.at(wheel,x=pitch/2-width/2,z=d/2,ry=90)
    twin=s3d.transform(s3d.copy(wheel),mirror='x')
    result=s3d.group('steering_wheels',wheel,twin)
    s3d.material(result,'rubber',color='#292929')
    return result


def handle_frame(stem_w=46,stem_d=30,h=921,loop_wire=28,loop_y=20,loop_bottom=650,loop_top=907):
    stem=s3d.at(s3d.box('stem',w=stem_w,d=stem_d,h=h-loop_wire/2),y=loop_y)
    loop=s3d.wire('loop',path=s3d.spline([(0,loop_y,loop_bottom),(100,loop_y,710),(200,loop_y,780),(217,loop_y,850),(170,loop_y,loop_top),(0,loop_y,loop_top)],tangents=((1,0,1),(-1,0,0))),d=loop_wire)
    twin=s3d.transform(s3d.copy(loop),mirror='x')
    loop=s3d.join(loop,twin)
    lower=s3d.loft('reinforced_stem',s3d.station(z=0,w=60,d=60,n=100),s3d.station(z=290,w=stem_w,d=stem_d,y=loop_y,n=100))
    solid=s3d.group('handle_metal',stem,loop,lower)
    s3d.material(solid,'painted_metal',color='#303337')
    lever=s3d.at(release_lever(),x=-66,y=loop_y,z=828)
    s3d.joint('joint_sm_handle_a01_joint_00',lever,s3d.local(solid,-9,20,844),axis='+Y',range=(-10,0))
    return s3d.group('handle_frame',solid,lever)


def release_lever(w=158,d=16,h=24):
    solid=s3d.extrude('release_lever',s3d.poly([(-w/2,0),(-w/2+30,h/2),(w/2,h),(w/2,0)]),h=d)
    solid=s3d.at(solid,rx=90,y=d/2)
    s3d.material(solid,'plastic',color='#252525')
    return s3d.group('release_lever',solid)


def load_rollers(d=95,width=90,pitch=474):
    wheel=s3d.at(s3d.cylinder('load_roller',d=d,h=width),x=pitch/2-width/2,z=d/2,ry=90)
    twin=s3d.transform(s3d.copy(wheel),mirror='x')
    result=s3d.group('load_rollers',wheel,twin)
    s3d.material(result,'plastic',color='#44403a')
    return result


def tandem_rollers(d=95,width=90,pitch=474):
    wheel=s3d.at(s3d.cylinder('tandem_roller',d=d,h=width),x=pitch/2-width/2,z=d/2,ry=90)
    twin=s3d.transform(s3d.copy(wheel),mirror='x')
    result=s3d.group('tandem_rollers',wheel,twin)
    s3d.material(result,'plastic',color='#44403a')
    return result
