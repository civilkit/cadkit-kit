# Source: NVIDIA SimReady assets, rewritten as a Sand3D program (dataset Sandflow/sand3d-simready, id simready-conveyor_belt_a08).
# License: CC-BY-4.0 (source CC-BY-4.0). Attribution: NVIDIA SimReady assets: "conveyor_belt_a08" by NVIDIA, https://huggingface.co/datasets/nvidia/simready-assets/tree/653d91e182011f357cf1644013cc94ddf194d349/conveyor_belt_a08, CC BY 4.0; modified: rewritten as a sand3d program
import sand3d as s3d


def roller_conveyor():
    root=s3d.at(conveyor_frame(),x=501.5,y=-1350,z=0)
    parts=[root]
    builders=[roller_01,roller_02,roller_03,roller_04,roller_05,roller_06,roller_07,roller_08,roller_09,roller_10,roller_11,roller_12,roller_13,roller_14,roller_15,roller_16,roller_17,roller_18,roller_19,roller_20,roller_21,roller_22,roller_23,roller_24,roller_25,roller_26,roller_27,roller_28,roller_29,roller_30,roller_31,roller_32,roller_33,roller_34,roller_35,roller_36,roller_37,roller_38,roller_39]
    for i,builder in enumerate(builders,start=1):
        y=-2653+(i-1)*2618/38
        part=s3d.at(builder(),x=501.5,y=y,z=710)
        s3d.joint('joint_sm_roller%02d_a08_joint_00'%i,part,on=s3d.local(root,x=0,y=y+1350,z=740),kind='continuous',axis='+X')
        parts.append(part)
    # Measured selector layouts: identifier, pivot XYZ, box extents XYZ, and angular limits.
    selectors=[(1,223,-2318,434,17,50,51,-3.1,3.1),(2,-37,-1785,686,11,48,25,-1.6,1.6),(3,1040,-1783,686,11,48,25,-1.6,1.6)]
    for i,x,y,z,w,d,h,lo,hi in selectors:
        part=s3d.at(selector(w=w,d=d,h=h),x=x,y=y,z=z-h/2)
        s3d.joint('joint_sm_switcher%d_a08_joint_00'%i,part,on=s3d.local(root,x=x-501.5,y=y+1350,z=z),kind='revolute',axis='+X',range=(lo,hi))
        parts.append(part)
    # Measured button layouts: identifier, pivot XYZ, extents XYZ, guide kind and direction, and limits.
    buttons=[(2,-47,-1736,687,33,48,48,'prismatic','+X',0,16.7),(3,-22,-368,523,17,21,47,'revolute','+Y',-0.01,0.01),(4,-22,-321,523,17,22,47,'revolute','+Y',-0.01,0.01),(5,1026,-368,523,17,21,47,'revolute','+Y',-0.01,0.01),(6,1026,-321,523,17,22,47,'revolute','+Y',-0.01,0.01),(7,1050,-1736,687,33,48,49,'prismatic','+X',-6.5,0)]
    for i,x,y,z,w,d,h,kind,axis,lo,hi in buttons:
        part=s3d.at(control_button(w=w,d=d,h=h),x=x,y=y,z=z-h/2)
        s3d.joint('joint_sm_button%d_a08_joint_00'%i,part,on=s3d.local(root,x=x-501.5,y=y+1350,z=z),kind=kind,axis=axis,range=(lo,hi))
        parts.append(part)
    return s3d.assembly('roller_conveyor',parts)


def conveyor_frame(length=2700,rail_span=1003,rail_width=50,rail_h=200,rail_z=598,wall=4,post_x=540,post_ys=1000,post_y=250,post_w=50,post_d=78,height=1171,foot_w=70,foot_d=200,foot_h=12,brace_d=43,brace_h=68,low_z=107,high_z=529,rod_d=25,rod_z=47):
    solids=[]
    channel=s3d.box('side_channel',w=rail_width,d=length,h=rail_h)
    channel=s3d.shell(channel,t=wall,open='-Y +Y -X')
    channel=s3d.at(channel,x=-rail_span/2+rail_width/2,z=rail_z)
    solids.extend([channel,s3d.transform(s3d.copy(channel),mirror='x')])
    for x in (-post_x,post_x):
        for y in (post_y-post_ys,post_y+post_ys):
            post=s3d.box('support_post',w=post_w,d=post_d,h=height)
            post=s3d.shell(post,t=wall,open='top')
            solids.append(s3d.at(post,x=x,y=y))
            solids.append(s3d.at(s3d.box('foot',w=foot_w,d=foot_d,h=foot_h),x=x,y=y))
    for y in (post_y-post_ys,post_y+post_ys):
        for z in (low_z,high_z):
            beam=s3d.box('cross_brace',w=post_x*2,d=brace_d,h=brace_h)
            beam=s3d.shell(beam,t=wall,open='-X +X')
            solids.append(s3d.at(beam,y=y,z=z))
    for x in (-449,-390):
        rod=s3d.cylinder('low_bar',d=rod_d,h=2200)
        solids.append(s3d.at(rod,x=x,y=length/2,z=rod_z,rx=90))
    for x in (390,449):
        rod=s3d.cylinder('low_bar',d=rod_d,h=1333)
        solids.append(s3d.at(rod,x=x,y=length/2,z=rod_z,rx=90))
        path=s3d.spline([(x,17,rod_z),(x-30,-150,rod_z),(x-160,-260,rod_z),(0,-300,rod_z),(-390,-300,rod_z)])
        solids.append(s3d.wire('curved_floor_cable',path=path,d=rod_d/2))
    for y in (-862,-293,993):
        cross=s3d.cylinder('underbed_cross_roller',d=55,h=rail_span-rail_width*2)
        solids.append(s3d.at(cross,x=-rail_span/2+rail_width,y=y,z=666,ry=90))
    for x in (-465,465):
        solids.append(s3d.at(s3d.box('control_housing',w=100,d=226,h=141),x=x,y=1006,z=450))
    solids.append(s3d.at(s3d.box('drive_box',w=280,d=125,h=225),x=-340,y=-1137,z=350))
    solids.append(s3d.at(s3d.box('motor_box',w=95,d=100,h=180),x=-240,y=-967,z=333))
    for x in (-480,480):
        solids.append(s3d.at(s3d.box('hanging_bracket',w=4,d=300,h=200),x=x,y=-1103,z=398))
    loop=s3d.spline([(-240,-967,350),(-275,-1100,180),(-345,-1120,65),(-390,-950,rod_z),(-390,-850,rod_z)])
    solids.append(s3d.wire('loose_cable_loop',path=loop,d=rod_d/2))
    for solid in solids:
        s3d.material(solid,kind='steel',color='#858b90')
    return s3d.group('conveyor_frame',solids)


def roller_01(w=903,d=60):
    return s3d.group('roller_01',roller_shell(w=w,d=d))
def roller_02(w=903,d=60):
    return s3d.group('roller_02',roller_shell(w=w,d=d))
def roller_03(w=903,d=60):
    return s3d.group('roller_03',roller_shell(w=w,d=d))
def roller_04(w=903,d=60):
    return s3d.group('roller_04',roller_shell(w=w,d=d))
def roller_05(w=903,d=60):
    return s3d.group('roller_05',roller_shell(w=w,d=d))
def roller_06(w=903,d=60):
    return s3d.group('roller_06',roller_shell(w=w,d=d))
def roller_07(w=903,d=60):
    return s3d.group('roller_07',roller_shell(w=w,d=d))
def roller_08(w=903,d=60):
    return s3d.group('roller_08',roller_shell(w=w,d=d))
def roller_09(w=903,d=60):
    return s3d.group('roller_09',roller_shell(w=w,d=d))
def roller_10(w=903,d=60):
    return s3d.group('roller_10',roller_shell(w=w,d=d))
def roller_11(w=903,d=60):
    return s3d.group('roller_11',roller_shell(w=w,d=d))
def roller_12(w=903,d=60):
    return s3d.group('roller_12',roller_shell(w=w,d=d))
def roller_13(w=903,d=60):
    return s3d.group('roller_13',roller_shell(w=w,d=d))
def roller_14(w=903,d=60):
    return s3d.group('roller_14',roller_shell(w=w,d=d))
def roller_15(w=903,d=60):
    return s3d.group('roller_15',roller_shell(w=w,d=d))
def roller_16(w=903,d=60):
    return s3d.group('roller_16',roller_shell(w=w,d=d))
def roller_17(w=903,d=60):
    return s3d.group('roller_17',roller_shell(w=w,d=d))
def roller_18(w=903,d=60):
    return s3d.group('roller_18',roller_shell(w=w,d=d))
def roller_19(w=903,d=60):
    return s3d.group('roller_19',roller_shell(w=w,d=d))
def roller_20(w=903,d=60):
    return s3d.group('roller_20',roller_shell(w=w,d=d))
def roller_21(w=903,d=60):
    return s3d.group('roller_21',roller_shell(w=w,d=d))
def roller_22(w=903,d=60):
    return s3d.group('roller_22',roller_shell(w=w,d=d))
def roller_23(w=903,d=60):
    return s3d.group('roller_23',roller_shell(w=w,d=d))
def roller_24(w=903,d=60):
    return s3d.group('roller_24',roller_shell(w=w,d=d))
def roller_25(w=903,d=60):
    return s3d.group('roller_25',roller_shell(w=w,d=d))
def roller_26(w=903,d=60):
    return s3d.group('roller_26',roller_shell(w=w,d=d))
def roller_27(w=903,d=60):
    return s3d.group('roller_27',roller_shell(w=w,d=d))
def roller_28(w=903,d=60):
    return s3d.group('roller_28',roller_shell(w=w,d=d))
def roller_29(w=903,d=60):
    return s3d.group('roller_29',roller_shell(w=w,d=d))
def roller_30(w=903,d=60):
    return s3d.group('roller_30',roller_shell(w=w,d=d))
def roller_31(w=903,d=60):
    return s3d.group('roller_31',roller_shell(w=w,d=d))
def roller_32(w=903,d=60):
    return s3d.group('roller_32',roller_shell(w=w,d=d))
def roller_33(w=903,d=60):
    return s3d.group('roller_33',roller_shell(w=w,d=d))
def roller_34(w=903,d=60):
    return s3d.group('roller_34',roller_shell(w=w,d=d))
def roller_35(w=903,d=60):
    return s3d.group('roller_35',roller_shell(w=w,d=d))
def roller_36(w=903,d=60):
    return s3d.group('roller_36',roller_shell(w=w,d=d))
def roller_37(w=903,d=60):
    return s3d.group('roller_37',roller_shell(w=w,d=d))
def roller_38(w=903,d=60):
    return s3d.group('roller_38',roller_shell(w=w,d=d))
def roller_39(w=903,d=60):
    return s3d.group('roller_39',roller_shell(w=w,d=d))


def roller_shell(w,d):
    solid=s3d.at(s3d.cylinder('roller',d=d,h=w),x=-w/2,z=d/2,ry=90)
    s3d.material(solid,kind='brushed_steel',color='#a6aaad')
    return solid


def selector(w=17,d=50,h=51):
    solid=s3d.box('selector',w=w,d=d,h=h)
    s3d.material(solid,kind='plastic',color='#242629')
    return s3d.group('selector',solid)


def control_button(w=33,d=48,h=48):
    solid=s3d.at(s3d.cylinder('button',d=d,h=w),x=-w/2,z=h/2,ry=90)
    s3d.material(solid,kind='plastic',color='#b42525')
    return s3d.group('control_button',solid)
