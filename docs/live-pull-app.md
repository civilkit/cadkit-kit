# Pulling a flat face, live

Point at a flat face and a small arrow appears. Pull it: the whole part follows, the number that owns the face ticks beside the pointer
("Width 100 → 132 mm") and its row lights up in the history. Letting go is one undo step, Esc puts everything back, typing digits sets
the number, and Tab takes the next meaning of the same pull (another number that also moves the face). A face that nothing moves says why.

Settings > Layout has two switches: **Pull flat faces, with the part following live** (on) and **Show a frame counter while a face is
pulled** (off). The first also needs the switch for handles on the canvas.

## Where things are

| Piece | Place |
|---|---|
| The gesture, the frame loop, frame sources, the counter | `packages/live-view/src` |
| Which numbers move a face | `packages/live-pull/src` (docs/live-pull.md) |
| The body on screen while it is pulled | `packages/viewport/src/liveLayer.ts`, `slotBuffer.ts` |
| The app's hook, its labels and the edit | `apps/cad/src/livePull` |
| The stand-alone page | `apps/try`, built by `node tools/build_try.mjs <folder> <kernel wasm>` |

## A press

- On the page a press with the first button on a flat face takes hold at once, whether or not its plan is ready: the face lights up and the view
  does not turn (`Viewport.setPressGuard`, `FacePull.press`). The part catches up as soon as the first plan and picture are there. A hand that lets
  go before that has still pulled: the edit is made where it let go, and Esc until then calls it off.
- A press on empty space or a curved face, and the middle and right buttons anywhere, turn or move the view as before. A flat face that nothing
  moves keeps the view still and says why.
- On a phone one finger on a flat face pulls it, at once and without a tap first. Two fingers turn and zoom from anywhere (`TWO: DOLLY_ROTATE`), one
  finger turns the part from beside it, from a curved face and from a face that nothing moves. A second finger within 0.4 s of the first calls the
  pull off and gives both to the view (`HandleLayer.handOver`); a later one is a stray touch and is ignored.
- From the first movement something is under the hand: until the part has caught up, the pulled face alone goes ahead, see-through
  (`LiveStage.ghost`), and it stays there after letting go until the full build is on screen.
- In the app a face is pulled by its arrow, as before: there a drag on a face still turns the view. The arrow can be pressed before its plan is
  ready too.

## All equal shapes, or only this one

When the solver finds shapes equal to the pulled one (the fins of a heat sink drawn as loose rectangles, the slots of a row, the grips of a ring), it gives two
plans: `scope: 'matching'` and `scope: 'one'`. All of them is the first choice when they are evenly spaced. Both show as two buttons while the face
is pointed at, during the pull (Tab changes over) and after letting go: changing over then makes the same pull with the other choice in place of the first, still one
undo step (`FacePull.instead`). The faces that will move along are lit softly before the pull (`LiveStage.glow`). When all together cannot be built any further
and the hand stays well past that place for 0.45 s, only the one under the hand goes on, and the hint says how far all of them could go.

## Ready before the press

When a part is on screen and the workers have nothing to do, `Planner` works out plans for the flat faces that face the viewer, the ones that look
largest first (`facesInView`, `FacePull.prepare`), and builds the part at two places far out along the pull of the first eight. Between those and the part as
it is, every picture can be worked out as long as the shape does not change on the way. A face that is pointed at or pressed goes before all others. During the pull
`PullSource` keeps one build well ahead of the hand (`scout`), besides those the kernel asks for next to it: a build can take as long as the hand needs to get there.
`PullShelf` then gets the first meaning of the six likeliest faces fully ready: a hand can only stop at whole steps of the number (`stopsOf`), so the part is built at each of those
places that the samples there are do not settle already, the nearest first. That is what makes a fin of the heat sink run: its shape changes at six places within 9 mm. Pulls that make the same
parts (any of the seven fins) share their samples. The same goes on for the pull that is pointed at, and in the hand.
Each worker keeps the sample of the part as it lies there (`base.ts`) and hands over only what differs from it (heat sink: 18 kB in the middle, before 207 kB). It goes when the part changes,
because a difference to the part before cannot be read with the new one; the kernel in the page then says so, and the sample is made once more, whole.
The workers also build the other parts of the page once, so that opening one is quick (not with a single worker).

The page's own kernel never builds. Samples are handed to it in pieces of 2 ms (8 ms until the first picture is there), and the comparison with the full
rebuild after a pull runs in pieces of 6 ms. Shaders are compiled in idle time and kept (`packages/viewport/src/warm.ts`).

Workers: up to three on a computer; two on a phone with at least six cores and 4 GB, else one. A worker kernel needs 5 to 80 MB for these parts and grows with every
build it remembers (a gear: 6 MB each), so past 256 MB it starts afresh. The page's own kernel took 13 to 41 MB.

## One frame

1. At each screen refresh `PullDrag` takes the newest place of the pointer and asks a `FrameSource` for the picture that belongs to it.
2. `PullSource` asks one kernel, which builds nothing and lives in the page itself (`PageKernel`), for `liveFrame`, and has the answer within the
   same refresh. A reply from a worker had to wait until the page had painted: 13 ms in the middle, against 0.4 ms for the frame. The kernel answers with the faces and edges that changed since
   the frame before and says whether the picture is proven. The kernels in the workers build the part at the places `liveNeed` names and hand the
   results over with `liveExport` and `liveImport`. With an older kernel `BetweenSource` does the same from full rebuilds, in JavaScript.
3. `LiveStage.apply` copies those faces and edges into buffers that are already on the graphics card. No geometry, material or picking tree
   is made per frame. A face that outgrows its room moves to the spare room at the end; the buffers are replaced only when that is full.
4. The picture is drawn in that same refresh, and only then does the clock of the frame counter stop.

## When a picture is not proven

- The part is built right where the hand is. When a build of this part is seen to take under 13 ms (`LivePull.sure`), it is taken in whole and is the picture of the next refresh. Until it is done the nearest place that was really built is shown (`near`), and the hint says so. It is a true shape of the part
  but not the one asked for: the frame counter does not count it and its clock runs on.
- When what is on screen is far from the hand and 120 ms have passed (`HOLD_MS`), the kernel's best guess is drawn at less than half strength without an outline, and the hint says it is not checked yet. A guess
  without any measure of its error is not drawn; the last proven picture stays and the hint says so.
- A proven frame in which triangles turned inside out is treated as not proven, and the part is built at that place.
- A picture is always asked for in two steps, and in one place only (`PullSource.ask`): first the frame without it, which takes about 1 ms, then the picture, when the frame is proven or its reason is one of
  the four that say the shape itself is sound (`drawable` in `packages/live-pull/src/live.ts`). With any other reason, a new one too, it is held and never drawn: the kernel can run for ever drawing a broken shape.
  One of the four, "the samples disagree", is drawn (lighter, never as proven) only when the kernel puts the difference at 0.001 mm at most. With more, or when it is not known, it is held and the part waits for a build at that place.
  `pullSource.test.ts` goes through first frame, guess, change of meaning, letting go and restart with a fake kernel that notices every picture asked for otherwise.
- A place where the part does not build ends the pull there. The end is looked for by halving, by all workers, to a fiftieth of the reach; then the hint says why it goes no further, from the
  error of the build just past it (`endReason.ts`: "past this there is no room left for the chamfer").
- While a face is pointed at, the part is also built right beside where it is, both ways: a pull that does not go one way at all is known before the hand moves, and the meaning that would take
  over gets its samples too (`PullSource.feel`, `FacePull.second`).
- Let go past an end that was not known yet: the page saves the last whole step that was seen to work, and says so (`PullHost.shorter`). The app changes nothing then.
- The first meaning stays the first: the solver ranks them before anything is built. Where it does not go the way the hand goes and the others are not all known yet, no number is said and only the face goes
  along (`PullState.unsure`); let go there, the pull is saved once they are known (`FacePull.settle`), and Esc until then calls it off.
- When a meaning cannot go the way the hand goes at all, the next one is taken, once the end is known for sure; when none can, the one that goes at least a little stays,
  else the first comes back, and says that this is as far as it goes. A meaning picked by hand stays.

Letting go always rebuilds the part in full, and that result is what is saved and shown.

## When the page's own kernel fails

A frame is answered on the page's own thread, so a kernel that loops there stops the page. The kernel has its own limits for that (300,000 steps per face, wasm 45cb96ad). On the page's side a frame
that runs past 4 s is cut off the next time the kernel looks at its clock (`PageKernel`); a loop that never does cannot be stopped from the same thread. After that, or after a crash,
the kernel is started again and the pull hands its samples over once more (`PullSource.revive`); the place that brought it down is not asked for again. A crash forced in the middle of a drag was over within five refreshes.
Not guarded: a loop between two looks at the clock without a limit in the kernel. Only a kernel in a worker would be, at the price of a picture that comes a refresh later.

## The edit

A plan answers with the session's own operations. One that changes a variable goes in as document fields (`apps/cad/src/livePull/commit.ts`),
because the session has no operation for variables. Both are one undo step.

## Limits

- Flat faces only. The page says so on a curved face; the app shows no arrow there and says nothing.
- Off while a sketch, an editor, the ball or other handles are on screen: those keep working as they did. A click on a face of a block
  still shows its size box.
- Off for parts that take over 4 s to build once, and when bodies are drawn apart (clear or textured bodies, a posed study).
- The extra kernels start when the first face is pointed at. They cost one compiled module and the memory of each kernel (above).

## Checks

`packages/live-view/src/pullSource.kernel.test.ts` pulls faces of five parts, two of them arrays, and compares every proven frame with a full rebuild of the
document the edit would save: the same faces and edges, no point further away than a thousandth of the part's size (two builds may cut a
curve at other places). The page makes a looser comparison after every pull (two thousandths of the size) and prints
the largest distance it found.

The comparison (`LiveBody.distanceTo`, also behind the line the try page shows after a release) takes all edge pieces between the same two faces as one curve.
A corner that only cuts such a curve in two may lie millimetres further along it in a live frame than after the rebuild; that is not counted and not reported.
Where the curve runs, a missing piece and every corner where another face meets are still compared. While the hand is down nothing snaps to or measures from the edges of a live frame.

## Measured (2026-12-25, 07:20 to 07:34), the build before against this one, in turns

The same drags on twelve parts, headless Chromium, 4 shared cores, load 3 to 5.5, the drawing call left out during the pull. "Before" is the build measured below, with kernel bc276b01; now 3e6dd3da.

| Run | Build | Drags / frames | Frame, median | Within 16.7 ms | Longest block of the page's thread during the pull |
|---|---|---|---|---|---|
| Finger, page's thread 4 times slower | before | 24 / 710 | 14.6 ms (10.1 to 20.7 per drag) | 71% (38 to 95% per drag) | 190 ms, 91 over 50 ms |
| | now | 24 / 740 | 4.8 ms (3.4 to 9.9) | 96% (86 to 100%) | 170 ms, 38 over 50 ms |
| Mouse, 1280 x 800 | before | 23 / 1255 | 1.7 ms, p90 3.0 | 98.4% | |
| | now | 23 / 1256 | 1.0 ms, p90 2.1 | 97.9% | |

What it was at the slow speed: laying out the page in every frame. The ball's empty canvas asked for its size each time, the number beside the pointer was measured whenever it got longer, the hint and the
buttons were written again with the same words, and the history list was worked out twice per frame (now ten times a second). The kernel counted the memory of all samples anew after each one it took in.
The mouse frames that are late wait for a build: the end of the tray, for one, has places between two samples 0.4 mm apart where the kernel cannot prove its picture ("edges leave their faces"), and the clevis below.
The clevis face that did not move: its depth cannot grow at all (the slot would no longer reach the end, and the chamfer runs along its edges). The page now goes over to the height, which has 1.2 to 1.7 mm of room
before the chamfer no longer fits, and says that. The end is found about half a second after the hand is there, so that drag has few frames in time.

## Measured before that, twelve parts

Headless Chromium, 4 shared cores, the drawing call left out during the pull (drawn by the processor here, a real graphics card does it beside the page).

| Run | Load | Drags / frames | Frame, median / p90 | Within 16.7 ms | Longest |
|---|---|---|---|---|---|
| Mouse, 1280 x 800 | 2 | 23 / 1255 | 1.9 / 2.6 ms | 98.8% | 219 ms |
| Finger, 393 x 760, the page's thread 4 times slower, two workers | 1.5 to 2 | 12, one per part | 11 to 20 ms (median per drag) | 37 to 87% per drag | 1125 ms (heat sink) |

With the finger, the face goes ahead 0.18 to 0.44 s after the press and the part follows after 0.21 to 0.99 s (the knob; the others under 0.3 s). The longest piece of work on the page's thread was 237 ms at this
slowdown, mostly 50 to 90. Only the page's thread was slowed, not the workers. First picture for a press 0.7 s after a part appears: 36 to 189 ms for all twelve (load 1.8).
The side of a heat sink fin, a finger, 12 px: 7 frames of 7 in time, typical 5 ms (134 to 232 ms before).

A picture that is proven is no longer drawn and counted again when new samples arrive: that had added easy frames to the counts below.
Not measured: a real graphics card, a real phone.

## Measured before that (2026-12-25), frames served in the page

Ten parts, one recorded drag each, headless Chromium with software drawing, load 12 to 18 on 4 shared cores.

| Run | Drags / frames | Frame, median / p90 | Within 16.7 ms | Between screen refreshes, median / p90 |
|---|---|---|---|---|
| Everything drawn | 10 / 642 | 4.0 / 11.1 ms | 95.3% | 100 / 183 ms |
| Drawing call left out during the pull | 10 / 568 | 1.6 / 8.0 ms | 95.2% | 16.7 / 33.4 ms |

The clock of a frame stops when the picture has been handed over. What the graphics card then needs is not in it: drawn by the processor, as here,
the screen itself changed only about ten times a second. A real card has to be measured on a real computer. The page says how often the screen changed, under the counter.

Where the time went before: the kernel 0.4 ms, writing the buffers 0.1 ms, and 13 ms (p90 20) in which the finished answer of the worker waited for
the page to be done painting. A press soon after a part appears also waited for shaders to compile.

A press within a tenth of a second of the part appearing: the face lights up in the same moment; first picture at the hand after 3.7 s (bracket and
tray, load about 18), 1.1 to 1.5 s when the part had been on screen for 4 s. Most of that is software drawing, then two rounds of sample builds.

## Measured before that, frames served by a worker

Recorded drags on the page in headless Chromium, ten parts, drawing done by the processor (no graphics card), on 4 cores shared with other
work: load 15 to 19 throughout, never under 4, so the frame times are pessimistic and need a run on a quiet computer.

| Run | Drags / frames | Frame, median / p90 | Within 16.7 ms | The kernel's own part, median / p90 |
|---|---|---|---|---|
| Live, everything drawn | 10 / 590 | 102.9 / 173.5 ms | 1.0% | 0.30 / 1.0 ms |
| Live, drawing call left out during the pull | 19 / 955 | 23.5 / 46.2 ms | 28.2% | 0.30 / 1.1 ms |
| Today (full rebuild per frame), drawing call left out | 10 / 271 | 147.4 / 259.1 ms | 0% | |

Of the 29 live drags, 26 ended on the same shape as a full rebuild. Two (the width of the servo) had no proven frame at the place of
release, because the structure changes there; the page showed the last proven one and said so. One (a face of the clevis that cannot go
outwards) was refused at release and changed nothing. The time from the pointer resting on a face to a first plan was 0.9 to 2.6 s in 38 of
the 39 drags; the last was not timed (the recorder waited for another face than the one it pointed at).
Not measured: a real graphics card, a real phone, the page inside claude.ai.

## Fitting a row to the new size

After a pull that made a part longer or shorter, `refills` (packages/live-pull/src/refill.ts) looks for a row that ended at the pulled
face: the copies of a linear pattern, or equal shapes drawn one by one in a sketch (the fins of the heat sink). The page then offers to keep
it, to fit more or fewer, or to spread the same number out. The margin at the pulled end stays, a filled row never has smaller gaps than
before, every offer was built in full first, and the choice stays part of the same undo step. Not covered: grids, rings, patterns by extent, and
drawn rows whose dimensions tie one shape to another; for these nothing is offered. Holes drawn elsewhere stay where they are.

In the app the same choice stands at the bottom left after the pull (`apps/cad/src/livePull/row.ts`): the pull is taken back and the chosen part goes in as one step, so one Undo
brings back the part before the pull. It goes when anything else changes the part or the next pull starts. If the chosen part cannot be built, the pull stays as it was.
