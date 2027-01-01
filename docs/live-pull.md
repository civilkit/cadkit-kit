# Pulling a face: which number moves

Grab a flat face and pull. The number in the history that placed it changes, nothing is added, and what comes after follows.
`packages/live-pull` answers two questions: **which number** (`planPull`) and **what to draw while the pointer moves** (`LivePull`).
Plain TypeScript, no DOM; the kernel is reached through a function it is given.

## Plans

```ts
import { pullFace, planFor } from '@kit/live-pull';
const { plans, reason } = await pullFace(part, 'F4.C0', { request, reply });   // reply: the regen result on screen
plans[0].label          // "Depth 4 mm"
plans[0].labelAt(1)     // "Depth 3 mm": the floor went 1 mm out of the material
plans[0].docAt(1)       // the part with the face moved 1 mm along its outward normal; docAt(0) is the part itself
plans[0].opsAt(1)       // the same as one undo step
plans[0].range          // travel allowed, mm; past it docAt gives the last place allowed
plans[0].sideEffects    // ["2 other faces move"]
```

`plans` is ranked; the others are the choices to offer ("Move the whole pocket"). With no plan, `reason` says why in plain words. A travel
that is known beforehand (a typed value) goes in as `travel`: plans that get there come first. `planFor(plans, d)` is the first plan that
reaches `d`: pull the wall of a slot past the other wall and the whole slot moves instead.

### From the name to the number

A face name says which feature made it and from which sketch line (kernel book, "Persistent names"). `drives.ts` turns that into guesses:

| Face | Numbers tried |
|---|---|
| Far end of an extrude | `depth`; on a mid-plane extrude the depth changes by twice the travel, so it stays symmetric (this side only is offered too) |
| End it starts at | the offset of its sketch plane together with `depth`, so the far end stays; the plane alone moves the whole feature |
| End set by a face | the numbers of that face; the `offset` from it |
| Side from a sketch line | the driving dimensions that place the line, the variables behind them, the free line, its whole outline |
| Wall of a thin feature, inner wall of a shell | the thickness |
| Hole floor, counterbore step | `depth`, `cboreDepth` |
| Chamfer | its distance, or the side it lies on (it then travels along and keeps its size) |
| Loft or sweep end | the plane of the end section, the last line of the path |
| Copy of a pattern | the numbers of the seed, and the spacing |
| Moved face, moved body | the distance or the translation of that step |
| Face of an inserted part | the inserted part's own history, then where it is placed |
| Anything else | every number of the feature that made it and of what it stands on, one at a time |

When a dimension places the whole outline (left edge 10 mm from the origin), pulling the left edge moves the outline; "This side only" is
offered next to it and changes the dimension across as well, so the far side stays.

A number that holds an expression is not overwritten: the variable behind it is solved for (`=half*2+10` asked for 5 more gives `half` 2.5 more).

### Moving a sketch line

`sides.ts` moves one line along its normal the way a person expects: the neighbours keep their lines and get longer or shorter, a round
corner keeps its radius and travels along, the end of a slot opens. Then `solve2d.ts`, the kernel's sketch solver in TypeScript, makes every
constraint hold again (it is what lets `docAt` answer at once, without a round trip). If a dimension holds the line, the free move is
refused and the dimension itself is the plan. A sketch that would fold over is refused.

A drawing can have a hundred constraints, and planning one face asks for dozens of solves, all on the thread that draws. So:

* Most constraints only say that two coordinates are a fixed step apart (ends that meet, level and upright lines, distances along x or y, a tangent on a level
  line). `links.ts` ties such coordinates together; `system.ts` solves what is left, with one unknown for each bundle. The step it takes is the one the whole
  system would take. Only what the change can reach is solved.
* The equations belong to the drawing, not to where things are: they are kept from one solve to the next.
* Which dimension moves a side, and by how much, is read from one factorisation (`reactions`). Alike sides of a sketch where nothing is loose are set in one solve.
* Planning goes in pieces of 5 ms (`pieces.ts`): when its time is up it stops, and later runs through again with the answers it had. Work given to `inPieces`
  must take the same way each time, and everything slow in it goes through `piece`.
* How far a number can go takes some fifty solves. With 12 or more constraints in a sketch that is found in pieces too (`Plan.measure`); until then the window of a pull may end short.

The kernel takes the solved coordinates as they are, so a picture and a rebuild cannot end in two solutions. Only where a variable drives the sketch does
it solve by itself: in a sketch where nothing is loose there is one answer near by; in a loose one the solver here goes the kernel's own way, step by step (`plain`).

### Shapes that look alike

The seven fins of a heat sink can be seven rectangles in one sketch, with nothing in the history that ties them together. `alike.ts` finds the
closed outlines with the same sides and arcs (moved, turned or in a mirror, to 0.003 mm), the repeats inside one outline (straight teeth), and
features made alike from the same shape on the same plane. The face then gets two plans:

| | `scope` | |
|---|---|---|
| "All 7 fins alike" | `matching` | the same side of every shape goes the same way out; `count`, `what` |
| "Height 3.7 mm" | `one` | this one only |

`pair` is the id of the other one, `partner` the plan itself once it is confirmed (`onPair` in the context tells when). All alike comes first
with three or more in a row, a grid or a ring, else second. Copies that only moved keep the same side, round a centre it turns along, in a
mirror it is the side of the shape and not the one that faces the same way; of pockets open to the outside it is the wall that exists. The range ends where
an outline would touch another. Driving dimensions are changed when there are any, one for each shape. `planFor` never goes from all to one in the
middle of a pull. Teeth drawn with splines or arcs have no flat face to pull.

### Confirming and ranking

Every guess is built once at a small step. It counts only if the face went straight along its normal and the part has no new error. When the
travel is not the amount asked for (a chamfer moves its face by 0.71 of its distance, a wall with a draft, a formula with a square root)
the scale is measured, and more points are kept when it is not a straight line; `refine(d)` corrects at one travel to 1e-6 mm.

**What a pull means never depends on how fast the machine is.** The guesses are put in order before anything is built, from the history alone
(`effect.ts` works out which other faces a change of numbers will move). They are built in that order, and their answers are looked at in that
order too: the first that moves the face leads and stays; a lower one leads only when every higher one was built and refused. Time (`budgetMs`,
2.5 s) only limits how many further choices are offered. `lead.kernel.test.ts` lets the builds come back in every order. Against the old way, all
guesses built and compared: the same lead on 290 of 299 faces of 97 parts, and now it is there from the start (before: 287 of 299).

Ranking (`plan.ts`, `COST`): other faces that move, tilt or go away; the feature's own number or a driving dimension before a variable
before a free line; the feature that made the face before what it stands on; symmetric numbers stay symmetric; and a plan with
hardly any room (or that breaks the part a few mm on) goes behind a near equal that has it; one that stops within a hundredth of the
part's size goes behind nearly everything.

## Drawing

```ts
const live = new LivePull({ front, workers, plan, known: baseErrors, reach: size * 0.1 });
live.hover();                 // pointing at the face: three builds in the middle
live.grab();                  // the drag starts: build whatever is useful
live.steer(d);                // each pointer event; the latest wins
const f = live.frame(d);      // each animation frame: { kind, proven, reply, bytes }
live.close();
```

`workers` build the part at a few travels (`liveSample`), nearest to the pointer first, and hand the finished bodies to `front`, which
draws any travel in between (`liveFrame`, only the faces that changed). Past the last sample the frame carries on in a straight line and says
`proven: false`; samples are asked for where the pointer will be, from its speed, and what lies ahead of it comes before what lies behind.
A frame that is known to have the pulled face in the wrong place comes back as `held`: keep the last picture. `front` in the same thread answers at once; in a worker, `frame`
gives a promise. The kernel says which travels are worth building (`liveNeed`). When a build has new errors the
last good place is looked for by halving, and `range` ends there. When the drag
stops, rebuild normally: the full rebuild has the last word. `browser.ts` has both ends of a Worker (`workerPort`, `servePort`).

The frame a pointer event asks for is never waited on: before the first sample there is no frame (`kind: 'none'`), keep the old picture.

### No time lost between planning and drawing

`Pool` shares the workers between trials and samples and keeps every body a trial built:

```ts
const pool = new Pool(ports);  await pool.warm(part);              // when the part opens
pullFace(part, face, { request: pool.call, reply, width: 3, onFirst: start });   // start(plan) is called with the first guess that works
new LivePull({ front, workers: pool.seats(), plan, seeds: plan.seeds.map(({ d, part }) => ({ s: d, ...pool.sampleOf(part)! })) });
```

So the first frame needs one changed build after the press, or none when the pointer rested on the face before. The other guesses are compared
behind the drag, for the list of choices; the first one stays.
`src/api.ts` has the whole order.

Start as many ports as `builders()` says, or fewer: one core stays free for the picture, and on four cores or fewer two builds at once are the most.

A port may also have `look(part)` and `make(part)` (`browser.ts` does): the worker then reads the faces out of the reply and packs the
sample itself. A sample goes about as bytes and holds only what differs from the first one of its shape (`like`), a few kB. The front kernel takes it in
pieces of about 2 ms, right after a move, when the next pointer event is furthest away.

Samples are not placed evenly: -x, 0, x cannot tell a bend from a straight line, so the kernel proves nothing from three such.

The kernel is taken first and the travel chosen then, so a sample that waited in a queue is not one for where the pointer was.

`openPart` in `api.ts` also plans ahead while the part lies open: the first plan of each flat face, the big ones first, then samples on both sides of
it (more where the structure changes near 0), then the other guesses. It waits up to `aheadMs` (1.5 s) for that before it resolves; the rest goes on behind until a face is pressed.

Where samples go, in this order, while the hand moves:

1. One on each side of 0, as long as nobody knows which way it goes. One well ahead of the hand, when nothing is known there.
2. When the hand is past the last place that can be built: halving between the last good place and the first failed one, by all kernels. The face waits at the
   last good place.
3. Two of one structure near the hand. One alone makes no picture, because nothing tells how it moves.
4. Both sides of a change of structure ahead: where the kernel has computed one (`change` of `liveNeed`), else by halving down to a thousandth of the window.
5. What `liveNeed` asks for, the nearest to where the hand will be first, but not where all pictures are proven already.

What the hand has left behind is not built, unless it turns round.

A picture that is not proven is replaced by a full build at that very travel when builds are quick enough to be there within 13 ms (`LivePull.sure`). Later
than that it is one more sample next to the hand.

The picture does not wait for its volume and area. They are worked out when they are read and not before: the integral of a single long
face can take a second. So do not read them on every step of a drag.

A kernel that says nothing for 15 s (`patienceMs`) ends in a refusal, and its worker is not used again. This cannot help when the calling thread itself loops.

Frames made in threads of their own were tried and were worse on a busy machine (4 cores, load 19.5, 8 pulls each: 38 % of the steps good, against 56 % on
the calling thread), because each step then waits for a core.

## In node

`node packages/live-pull/bundle.mjs out.mjs` makes one file with `openPart({ wasmPath, part, workers })` (`api.ts`), then `hover(face)` and
`pull(face)`: plans, `move(d)` with timings (`d` is the travel shown, `stopped` says the hand is past the end), `settle(d)` for the plain rebuild.

### What is built, and when

* A part built once serves every face: a trial for one of seven fins is the trial of the other six, and a sample of theirs (`Pool.call`).
* While the part opens every kernel works ahead, on builds that will be over by then; after that at least one is kept free for a press.
* On a press nobody foresaw, the first guess is built at three travels at once: its trial, a sample behind it and one further on (`eager`).
* From 200 ms a build on (`SLOW`), `pull` does not wait for that trial. It opens on the guess: `move` answers `shown: false`, `why: 'the first build is under way'`, and `wait` says how
  many ms the first picture takes at least, so a page can say at the press that the shape follows on release (say it from 250 on: on 13 pulls that had to wait, the first picture took
  2.7 times as long as said, median, at load 9). One build goes to each side at once and the third to the side the hand takes,
  as far as `reach`: on 17 of 34 pulls of slow parts the structure right beside 0 was not the one at 0, and then a picture needs two samples on that side. Should the guess be wrong, the next
  one that works takes over (`plan` changes, before anything was shown); when none does, `movable` turns false and `reason` says why. `opened` resolves when that is settled.
* While the first guess is built on a slow part, one kernel builds a second sample of it in place of the trial of the next guess (`width`).
* The speed of the hand is taken over the last 80 ms. Two events right after each other, as they come after a busy moment, say nothing about it.
* When a picture is not certain and a build on the showing kernel fits into the time of a screen refresh, it is made there (`direct`).
* The last six pulls of an open part keep their samples: the same number pulled again goes on where it was.
* Every kernel has the sample of the part as it lies there (`Pool.base`), so the samples of the planner hold only what differs too: 2 to 42 kB in place of 1 to 6 MB
  where the structure stays. A `LivePull` must get that first sample before the others.
* The plans found while the part opens get their pull at once (`prepare`, 40 MB of samples at most), so reading the first samples does not fall into the press.
* While the hand moves, `LivePull` asks the kernel (`liveFrame` with `mesh: false`) whether the way ahead up to the last sample is proven. If it is, nothing is built but one
  sample further on; if not, only from the first place on that is not proven. With the hand at rest everything `liveNeed` asks for is built.
* While something is pulled, planning ahead for other faces rests (`calm`): it runs on the thread that draws.
* On slow parts what each face would try is worked out while nobody pulls (`listAhead`), and the sample
  of the part as it lies there is read in pieces of 8 ms.
* When the hand is 0.4 s from the end of a plan, the plan that takes over gets its samples (`lookAhead`); if it is not found yet, its trial goes first.

A build on the kernel that shows that lost a feature stays among its samples, and the kernel cannot forget one: the good ones are put into a fresh path (`wash`), so that no
picture is made next to it.

## Limits

* Surface bodies are not blended. Those that stay where they are are shown with the blended solid; when the pull moves one, each picture is a plain rebuild
  on the kernel that shows, on parts that build within the time of a screen refresh. On slower parts nothing is shown until the release (`whole.ts`).
* Pictures whose edges or curves leave their faces are held, also where only the noise of the samples is to blame: that is for the kernel to tell apart.
* A picture whose samples disagree is held, unless the kernel puts them within 1e-3 mm (`err`); then it is shown, not proven: see `DOUBTFUL` in `live.ts`.
* Flat faces only. A face that turns (the end of a partial revolve, the end of a helix) has no plan.
* Constraints of free-form splines (`g1`, `g2`, `g3`, `onCurve`, `tension`) are not known to the solver here; a side tied to one is not moved.
* A constraint that does not hold at the stored coordinates is left out of the solve, as nothing says what it should be.
* The session has no operation for the variable list, so `opsAt` can hold `{ op: 'variables' }`: the app applies it through `docFields.ts`.
* Two faces that lie flush are one face to look at and two in the history: the plan moves the part of it that carries the name.

## Measured

Reference: every number and every free line of the history nudged one at a time, sketches solved again. A pull counts when the first plan puts
the face within 0.001 mm of d with no added feature and no new error, at d = +2, -2 and +10 % of the part's size. Pulls that no single number
can do are left out of the total. "Handed over" is `planFor`, which takes the first plan that reaches d. Machine shared, load 10 to 22.

| Parts | Faces that can move | First plan | Handed over | Refused | Other faces moved without need |
|---|---|---|---|---|---|
| **Samples not looked at before (a third)** | 232 | **609 of 665, 91.6 %** | 97.9 % | 2 | 42 |
| Half of those again, after a fix that came from them | 133 | 356 of 381, 93.4 % | 97.6 % | 1 | 38 |
| Half of the samples used for tuning, final code | 98 | 254 of 272, 93.4 % | 99.6 % | 0 | 0 |
| Kernel fixtures, final code | 129 | 352 of 367, 95.9 % | 100 % | 0 | 1 |
| Samples with dimensions added by a script, final code | 88 | 246 of 249, 98.8 % | 99.6 % | 0 | 7 |

Later, with matching shapes in (commit e4f91cb5), 120 parts drawn by a rule from 373 that had not been used before, up to 6 faces each, load about 19: 100 built in time,
209 faces that can move, **603 of 608 first plans right (99.2 %)**, 99.8 % handed over, none refused, no face moved without need. These are the kernel's own test parts, simpler
than the samples, so this does not say that the first row would now reach 95. One face each of four parts threw on an old form of the variable list (counted as neither right nor wrong when no number was known to move it); that is mended.
On half of the dimensioned samples the same code got 178 of 191 (93.2 %). On five of those parts the code of the first round has nearly the same misses (12, now 13); most come from
a constraint the script added that does not hold, and the solver here leaves such constraints out while the kernel's does not.

Drags, 60 steps a second against cold rebuilds, on parts used for tuning, two versions in turns, 35 pulls each, load 17 to 20: 19.9 % of the steps good, 13.8 % with the version before.
The list has many parts that take long to build: half of all steps passed before the first picture. On a lighter list (18 pulls, load 17 to 26) it was 47.7 % and 44.7 %.

The third round (commit a2fe5c2d, wasm 949ae7bf) against the one before (fe7c7ad1, wasm bc276b01), in turns, steps good. The second list was not looked at while tuning
this round; both are the samples used for tuning in earlier rounds, and both hold more slow and changing parts than usual. Two parts whose faces took minutes were left out of the first.

| List | Pulls | Load | Before | Now | Now, old wasm |
|---|---|---|---|---|---|
| Used for tuning | 26 | 4 to 6 | 67.6 % | 70.5 % | |
| Second list | 22 | 5 to 9 | 67.6 % | 74.3 % | 74.8 % |

Then the broken frames were found out before drawing them ("a broken frame is found out before its picture is drawn"): on a third list, 18 pulls, load 4 to 6, 60.6 % before the round and 70.5 % with it. Under 0.3 s of
cold build this list did not gain (79.5 and 77.2 %, 8 and 9 pulls).

By cold build time on the second list: under 0.3 s 87.4 and 89.4 %, 0.3 to 1 s 64.3 and 73.0 %, over 1 s 27.1 and 44.0 % (3 pulls). One pair of runs moves by several points from run to run.

The goal for the first row was 95. The two halves of it ran on versions a few commits apart. The fix (a line that can hardly slide is not
offered first) was found in the first half, so the second row is no longer a fair test, and the other half was not run again.
What still fails is mostly the end of a slide's travel (a pocket wall reaching the other wall), where the next plan takes over.

Left out: parts that took over 8 s to build at that load (propellers, bottles, outrunner motors, a herringbone pair and a few more), the NIST parts, and
on big parts the faces past a limit of faces and seconds per part. The reference has a time limit too, so on slow parts it can miss a number.

## Tests

`sides.test.ts`, `fields.test.ts`, `alike.kernel.test.ts`, and against the kernel `plan.kernel.test.ts` (every row of the table above that a small part can show).
