# Suspension and steering

See a double wishbone move: raise and lower the wheel, steer it, and read camber, caster, toe and the forces in the links.

Only the drawing moves. The model is not changed, and measure, section and export use the assembled positions.

## See it move

<video controls muted loop playsinline preload="metadata" width="100%">
  <source src="/cad/whats-new/clips/guide-steering-suspension.webm#t=0.5" type="video/webm">
  <source src="/cad/whats-new/clips/guide-steering-suspension.mp4#t=0.5" type="video/mp4">
</video>

First, the front wheels and wings of a whole car follow the steering, driven as a [motion study](motion.md). Then one front corner goes through its wheel travel while camber, caster and toe update.

## Try the sample

Open the **Motion** tab of the ribbon and press **Steering**. The **Suspension** section appears in the left panel. In a file with no suspension, press **Open the sample double wishbone**.

## Move it

- **Wheel travel** moves the wheel up and down from where it was assembled.
- **Steering rack** slides the rack, which pushes the tie rod.
- **Play** runs the travel up and down until you press **Pause**. **Reset** puts both sliders back to zero.

If the linkage cannot reach a value, the section says where it stopped.

## Read it

- **Camber** is negative when the top of the wheel leans inboard.
- **Caster** is positive when the top of the steering axis leans back.
- **Toe** is positive when the front of the wheel points inboard.
- The three curves show these over the whole travel, or over the whole rack range: choose with **Curves over**. The line marks where the sliders are now. The toe curve over travel is the bump steer.
- **Forces** are for the load shown under the wheel, held by the spring, without movement. Each link says whether it is pulling or pushing.

## Use your own assembly

1. Open the assembly and press **Set up on this assembly**. It starts with the sample's points and no parts.
2. Open **Parts and hardpoints**. For each of Upright, Lower arm, Upper arm, Tie rod and Steering rack, press **Pick** and click the part in the view. Click again on a part you have already added to take it off.
3. For each hardpoint, press **Pick** and click a corner or a face in the view, or type the position. A face gives its centre, so for a ball joint pick the ball, and for a pivot pick the face of its bore.

The setup is saved with the file.

The angles assume X points forward, Y to the left and Z up, so build the corner that way round.

## Stress check

Under the forces, pick a **Part** and a **Material** and press **Check stress**. The part is coloured by stress at the position the sliders show, with the peak stress, the safety factor on yield and the largest deflection. **Hide colours** brings the model back.

It is a quick guide, not a sign-off:

- The part must be one closed solid. Tubes that only overlap must be joined into one body first.
- The forces are for that position, standing still.
- Each joint's force is spread over the face nearest to the joint, so the stress right at a joint is only approximate.

## Where it stops short

One corner, with two wishbones, a tie rod and a spring or load point. No dampers, no motion over time and no contact between parts.
